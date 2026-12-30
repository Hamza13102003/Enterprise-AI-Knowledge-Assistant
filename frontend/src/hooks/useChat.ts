import { useCallback, useEffect, useRef, useState } from 'react'
import { streamRAG } from '../services/rag'
import type { RAGSource } from '../services/rag'

export type MessageStatus = 'streaming' | 'done' | 'error' | 'stopped'

/** What the assistant is doing while a message is streaming. */
export type MessagePhase = 'searching' | 'generating' | 'writing'

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  sources: RAGSource[]
  status: MessageStatus
  phase?: MessagePhase
  error?: string
  durationMs?: number
  createdAt: number
}

export interface Conversation {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  messages: ChatMessage[]
}

interface ChatsState {
  conversations: Conversation[]
  /** null means "a new chat that has not been started yet". */
  activeId: string | null
}

const MAX_CONVERSATIONS = 50
const MAX_MESSAGES_PER_CONVERSATION = 100
const DEFAULT_TOP_K = 6

const storageKey = (userId: string) => `kb-chats:${userId}`
// Older versions stored a single conversation under this key.
const legacyKey = (userId: string) => `kb-chat:${userId}`

let idCounter = 0

function newId(): string {
  idCounter += 1
  return `${Date.now().toString(36)}-${idCounter}`
}

export function makeTitle(question: string): string {
  const clean = question.replace(/\s+/g, ' ').trim()
  return clean.length > 60 ? `${clean.slice(0, 59)}…` : clean || 'New chat'
}

function sortSources(sources: RAGSource[]): RAGSource[] {
  // The backend numbers sources by descending relevance ([Source 1] is the
  // best match), so the UI uses the same order.
  return [...sources].sort((a, b) => b.score - a.score)
}

function settleMessages(messages: ChatMessage[]): ChatMessage[] {
  return messages.map((message) =>
    message.status === 'streaming'
      ? { ...message, status: 'stopped', phase: undefined }
      : message,
  )
}

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as unknown) : null
  } catch {
    return null
  }
}

export function loadStoredConversations(userId: string): ChatsState {
  const stored = readJson(storageKey(userId)) as Partial<ChatsState> | null

  if (stored && Array.isArray(stored.conversations)) {
    const conversations = stored.conversations.map((conversation) => ({
      ...conversation,
      messages: settleMessages(conversation.messages ?? []),
    }))

    const activeId = conversations.some(
      (conversation) => conversation.id === stored.activeId,
    )
      ? (stored.activeId ?? null)
      : null

    return { conversations, activeId }
  }

  const legacy = readJson(legacyKey(userId))

  if (Array.isArray(legacy) && legacy.length > 0) {
    const messages = settleMessages(legacy as ChatMessage[])
    const firstQuestion = messages.find((message) => message.role === 'user')
    const timestamp = messages[messages.length - 1]?.createdAt ?? Date.now()

    const conversation: Conversation = {
      id: newId(),
      title: makeTitle(firstQuestion?.content ?? ''),
      createdAt: messages[0]?.createdAt ?? timestamp,
      updatedAt: timestamp,
      messages,
    }

    return { conversations: [conversation], activeId: conversation.id }
  }

  return { conversations: [], activeId: null }
}

function saveConversations(userId: string, state: ChatsState): void {
  try {
    localStorage.removeItem(legacyKey(userId))

    if (state.conversations.length === 0) {
      localStorage.removeItem(storageKey(userId))
      return
    }

    localStorage.setItem(storageKey(userId), JSON.stringify(state))
  } catch {
    // Storage can be full or disabled; the chat still works without it.
  }
}

export function clearStoredConversations(userId: string): void {
  try {
    localStorage.removeItem(storageKey(userId))
    localStorage.removeItem(legacyKey(userId))
  } catch {
    // ignore
  }
}

export function useChats(userId: string) {
  const [state, setState] = useState<ChatsState>(() =>
    loadStoredConversations(userId),
  )
  const abortRef = useRef<AbortController | null>(null)
  const stateRef = useRef(state)

  const isStreaming = state.conversations.some((conversation) =>
    conversation.messages.some((message) => message.status === 'streaming'),
  )

  const activeConversation =
    state.conversations.find(
      (conversation) => conversation.id === state.activeId,
    ) ?? null

  useEffect(() => {
    stateRef.current = state

    // Persist only once nothing is streaming, so tokens do not cause
    // a storage write each.
    if (!isStreaming) {
      saveConversations(userId, state)
    }
  }, [state, isStreaming, userId])

  useEffect(
    () => () => {
      abortRef.current?.abort()
    },
    [],
  )

  /** Stop any running answer and release the "busy" lock right away. */
  const abortCurrent = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
  }, [])

  const send = useCallback(async (text: string, topK = DEFAULT_TOP_K) => {
    const query = text.trim()

    if (!query || abortRef.current) {
      return
    }

    const now = Date.now()
    const assistantId = newId()

    const userMessage: ChatMessage = {
      id: newId(),
      role: 'user',
      content: query,
      sources: [],
      status: 'done',
      createdAt: now,
    }

    const assistantMessage: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      sources: [],
      status: 'streaming',
      phase: 'searching',
      createdAt: now,
    }

    const current = stateRef.current
    const existing = current.conversations.find(
      (conversation) => conversation.id === current.activeId,
    )
    const conversationId = existing?.id ?? newId()

    if (existing) {
      setState((previous) => ({
        ...previous,
        conversations: previous.conversations.map((conversation) =>
          conversation.id === conversationId
            ? {
                ...conversation,
                updatedAt: now,
                messages: [
                  ...conversation.messages,
                  userMessage,
                  assistantMessage,
                ].slice(-MAX_MESSAGES_PER_CONVERSATION),
              }
            : conversation,
        ),
      }))
    } else {
      const conversation: Conversation = {
        id: conversationId,
        title: makeTitle(query),
        createdAt: now,
        updatedAt: now,
        messages: [userMessage, assistantMessage],
      }

      setState((previous) => ({
        activeId: conversationId,
        conversations: [conversation, ...previous.conversations].slice(
          0,
          MAX_CONVERSATIONS,
        ),
      }))
    }

    const controller = new AbortController()
    abortRef.current = controller
    const startedAt = performance.now()

    // Always patch by conversation id, so an answer that finishes after the
    // user switched chats still lands in the right conversation.
    const patch = (
      changes:
        | Partial<ChatMessage>
        | ((message: ChatMessage) => Partial<ChatMessage>),
    ) => {
      setState((previous) => ({
        ...previous,
        conversations: previous.conversations.map((conversation) =>
          conversation.id === conversationId
            ? {
                ...conversation,
                messages: conversation.messages.map((message) =>
                  message.id === assistantId
                    ? {
                        ...message,
                        ...(typeof changes === 'function'
                          ? changes(message)
                          : changes),
                      }
                    : message,
                ),
              }
            : conversation,
        ),
      }))
    }

    try {
      await streamRAG(
        { query, top_k: topK, signal: controller.signal },
        {
          onSources: (sources) => {
            patch({ sources: sortSources(sources), phase: 'generating' })
          },
          onToken: (token) => {
            patch((message) => ({
              content: message.content + token,
              phase: 'writing',
            }))
          },
        },
      )

      patch({
        status: 'done',
        phase: undefined,
        durationMs: Math.round(performance.now() - startedAt),
      })
    } catch (error) {
      if (controller.signal.aborted) {
        patch({ status: 'stopped', phase: undefined })
      } else {
        patch({
          status: 'error',
          phase: undefined,
          error:
            error instanceof Error
              ? error.message
              : 'Unable to get an answer from the AI assistant.',
        })
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null
      }
    }
  }, [])

  const stop = useCallback(() => {
    abortRef.current?.abort()
  }, [])

  const regenerate = useCallback(
    (topK = DEFAULT_TOP_K) => {
      if (abortRef.current) {
        return
      }

      const { conversations, activeId } = stateRef.current
      const conversation = conversations.find((item) => item.id === activeId)

      if (!conversation) {
        return
      }

      let lastUserIndex = -1

      for (let index = conversation.messages.length - 1; index >= 0; index -= 1) {
        if (conversation.messages[index].role === 'user') {
          lastUserIndex = index
          break
        }
      }

      if (lastUserIndex === -1) {
        return
      }

      const question = conversation.messages[lastUserIndex].content

      setState((previous) => ({
        ...previous,
        conversations: previous.conversations.map((item) =>
          item.id === conversation.id
            ? { ...item, messages: item.messages.slice(0, lastUserIndex) }
            : item,
        ),
      }))

      void send(question, topK)
    },
    [send],
  )

  const newChat = useCallback(() => {
    abortCurrent()
    setState((previous) => ({ ...previous, activeId: null }))
  }, [abortCurrent])

  const selectChat = useCallback(
    (id: string) => {
      abortCurrent()
      setState((previous) => ({ ...previous, activeId: id }))
    },
    [abortCurrent],
  )

  const deleteChat = useCallback(
    (id: string) => {
      abortCurrent()
      setState((previous) => ({
        conversations: previous.conversations.filter(
          (conversation) => conversation.id !== id,
        ),
        activeId: previous.activeId === id ? null : previous.activeId,
      }))
    },
    [abortCurrent],
  )

  const renameChat = useCallback((id: string, title: string) => {
    const clean = title.replace(/\s+/g, ' ').trim()

    if (!clean) {
      return
    }

    setState((previous) => ({
      ...previous,
      conversations: previous.conversations.map((conversation) =>
        conversation.id === id ? { ...conversation, title: clean } : conversation,
      ),
    }))
  }, [])

  return {
    conversations: state.conversations,
    activeId: state.activeId,
    messages: activeConversation?.messages ?? [],
    isStreaming,
    send,
    stop,
    regenerate,
    newChat,
    selectChat,
    deleteChat,
    renameChat,
  }
}
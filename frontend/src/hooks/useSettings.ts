import { useCallback, useState } from 'react'

export interface ChatSettings {
  /** How many document passages are retrieved for every question. */
  topK: number
}

export const MIN_TOP_K = 3
export const MAX_TOP_K = 8
export const DEFAULT_SETTINGS: ChatSettings = { topK: 6 }

const STORAGE_KEY = 'kb-settings'

function clampTopK(value: unknown): number {
  const number = typeof value === 'number' ? value : Number(value)

  if (!Number.isFinite(number)) {
    return DEFAULT_SETTINGS.topK
  }

  return Math.min(MAX_TOP_K, Math.max(MIN_TOP_K, Math.round(number)))
}

export function loadSettings(): ChatSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)

    if (!raw) {
      return DEFAULT_SETTINGS
    }

    const parsed = JSON.parse(raw) as Partial<ChatSettings>
    return { topK: clampTopK(parsed.topK) }
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function useSettings(): [
  ChatSettings,
  (changes: Partial<ChatSettings>) => void,
] {
  const [settings, setSettings] = useState<ChatSettings>(loadSettings)

  const update = useCallback((changes: Partial<ChatSettings>) => {
    setSettings((previous) => {
      const next = {
        topK: clampTopK(changes.topK ?? previous.topK),
      }

      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      } catch {
        // Settings still apply for this session if storage is unavailable.
      }

      return next
    })
  }, [])

  return [settings, update]
}

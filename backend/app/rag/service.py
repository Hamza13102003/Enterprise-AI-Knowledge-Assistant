import logging
import time
from collections.abc import AsyncIterator
from typing import Any
from uuid import UUID

from app.llm.ollama import OllamaLLMService
from app.rag.context import RAGContextBuilder
from app.rag.prompt import RAGPromptBuilder
from app.rag.retriever import RAGRetriever
from app.schemas.rag import RAGResponse, RetrievedChunk

logger = logging.getLogger(__name__)


class RAGService:
    """
    Orchestrates retrieval-augmented generation.
    """

    FALLBACK_ANSWER = "The information is not available in the provided documents."

    def __init__(
        self,
        retriever: RAGRetriever,
        context_builder: RAGContextBuilder,
        prompt_builder: RAGPromptBuilder,
        llm_service: OllamaLLMService,
    ) -> None:
        self.retriever = retriever
        self.context_builder = context_builder
        self.prompt_builder = prompt_builder
        self.llm_service = llm_service

    async def _retrieve(
        self,
        query: str,
        *,
        user_id: UUID,
        top_k: int,
    ) -> tuple[list[RetrievedChunk], float]:
        """
        Retrieve chunks for a query. Returns (chunks, retrieval_seconds).

        Chunks below the configured relevance threshold are already
        removed by the vector store and the retriever, so an empty list
        means "nothing relevant was found".
        """
        start = time.perf_counter()

        chunks = await self.retriever.retrieve(
            query,
            user_id=user_id,
            top_k=top_k,
        )

        elapsed = time.perf_counter() - start

        logger.info(
            "RAG retrieval completed | user_id=%s chunks=%d confidence=%.3f retrieval_time=%.3fs",
            user_id,
            len(chunks),
            self.retriever.calculate_retrieval_confidence(chunks),
            elapsed,
        )

        return chunks, elapsed

    def _build_prompts(
        self,
        query: str,
        chunks: list[RetrievedChunk],
    ) -> tuple[str, str]:
        context = self.context_builder.build(query, chunks)
        return self.prompt_builder.build(context)

    async def answer(
        self,
        query: str,
        *,
        user_id: UUID,
        top_k: int = 5,
    ) -> RAGResponse:
        """
        Retrieve relevant context and generate an evidence-grounded answer.
        """

        total_start = time.perf_counter()

        if not query.strip():
            logger.warning(
                "RAG query rejected | reason=empty_query | user_id=%s",
                user_id,
            )
            return RAGResponse(answer=self.FALLBACK_ANSWER, sources=[])

        chunks, retrieval_time = await self._retrieve(
            query,
            user_id=user_id,
            top_k=top_k,
        )

        if not chunks:
            logger.warning(
                "RAG fallback | reason=no_relevant_chunks | user_id=%s total_time=%.3fs",
                user_id,
                time.perf_counter() - total_start,
            )
            return RAGResponse(answer=self.FALLBACK_ANSWER, sources=[])

        system_prompt, user_prompt = self._build_prompts(query, chunks)

        llm_start = time.perf_counter()

        try:
            answer = await self.llm_service.generate(
                system_prompt=system_prompt,
                user_prompt=user_prompt,
            )
        except Exception:
            logger.exception(
                "RAG LLM generation failed | user_id=%s llm_time=%.3fs",
                user_id,
                time.perf_counter() - llm_start,
            )
            raise

        llm_time = time.perf_counter() - llm_start

        answer = self._clean_answer(answer)

        if not answer:
            logger.warning(
                "RAG fallback | reason=empty_llm_response | user_id=%s",
                user_id,
            )
            answer = self.FALLBACK_ANSWER

        logger.info(
            "RAG query completed | user_id=%s chunks=%d "
            "retrieval_time=%.3fs llm_time=%.3fs total_time=%.3fs",
            user_id,
            len(chunks),
            retrieval_time,
            llm_time,
            time.perf_counter() - total_start,
        )

        return RAGResponse(answer=answer, sources=chunks)

    async def answer_stream(
        self,
        query: str,
        *,
        user_id: UUID,
        top_k: int = 5,
    ) -> AsyncIterator[dict[str, Any]]:
        """
        Stream a RAG answer as events.

        Event types:
          {"type": "sources", "sources": [...]}   sent first
          {"type": "token",   "content": "..."}   one per generated piece
          {"type": "done"}                        always last on success
          {"type": "error",   "message": "..."}   on failure
        """

        if not query.strip():
            yield {"type": "sources", "sources": []}
            yield {"type": "token", "content": self.FALLBACK_ANSWER}
            yield {"type": "done"}
            return

        try:
            chunks, _ = await self._retrieve(
                query,
                user_id=user_id,
                top_k=top_k,
            )

            yield {
                "type": "sources",
                "sources": [chunk.model_dump(mode="json") for chunk in chunks],
            }

            if not chunks:
                yield {"type": "token", "content": self.FALLBACK_ANSWER}
                yield {"type": "done"}
                return

            system_prompt, user_prompt = self._build_prompts(query, chunks)

            produced = False

            async for piece in self.llm_service.stream_chat(
                system_prompt=system_prompt,
                user_prompt=user_prompt,
            ):
                produced = True
                yield {"type": "token", "content": piece}

            if not produced:
                yield {"type": "token", "content": self.FALLBACK_ANSWER}

            yield {"type": "done"}

        except Exception:
            logger.exception("RAG streaming failed | user_id=%s", user_id)
            yield {"type": "error", "message": "RAG query failed."}

    @staticmethod
    def _clean_answer(answer: str) -> str:
        """
        Clean common formatting artifacts from the LLM response.

        This does not change the semantic content of the answer.
        """

        cleaned = answer.strip()

        if not cleaned:
            return ""

        prefixes = (
            "Final Answer:",
            "Final answer:",
            "Answer:",
            "Retrieved Evidence:",
            "Retrieved Context:",
            "Context:",
        )

        for prefix in prefixes:
            if cleaned.startswith(prefix):
                cleaned = cleaned[len(prefix) :].strip()

        return cleaned
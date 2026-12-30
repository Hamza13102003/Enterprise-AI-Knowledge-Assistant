from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pytest

from app.rag.context import RAGContextBuilder
from app.rag.prompt import RAGPromptBuilder
from app.rag.retriever import RetrievedChunk
from app.rag.service import RAGService


@pytest.mark.asyncio
async def test_rag_service_generates_answer() -> None:
    retriever = MagicMock()
    retriever.retrieve = AsyncMock()
    retriever.calculate_retrieval_confidence = MagicMock()

    llm_service = AsyncMock()

    user_id = uuid4()
    document_id = str(uuid4())
    chunk_id = str(uuid4())

    retriever.retrieve.return_value = [
        RetrievedChunk(
            chunk_id=chunk_id,
            document_id=document_id,
            content=("The company uses Kubernetes for container orchestration."),
            score=0.95,
        )
    ]

    retriever.calculate_retrieval_confidence.return_value = 0.95

    llm_service.generate.return_value = "The company uses Kubernetes for container orchestration."

    service = RAGService(
        retriever=retriever,
        context_builder=RAGContextBuilder(),
        prompt_builder=RAGPromptBuilder(),
        llm_service=llm_service,
    )

    result = await service.answer(
        "What does the company use for container orchestration?",
        user_id=user_id,
    )

    assert result.answer == ("The company uses Kubernetes for container orchestration.")

    assert len(result.sources) == 1


async def _collect(stream):  # type: ignore[no-untyped-def]
    return [event async for event in stream]


def _make_service(chunks, pieces):  # type: ignore[no-untyped-def]
    retriever = MagicMock()
    retriever.retrieve = AsyncMock(return_value=chunks)
    retriever.calculate_retrieval_confidence = MagicMock(return_value=0.9)

    async def fake_stream(**kwargs):  # type: ignore[no-untyped-def]
        for piece in pieces:
            yield piece

    llm_service = MagicMock()
    llm_service.stream_chat = fake_stream

    return RAGService(
        retriever=retriever,
        context_builder=RAGContextBuilder(),
        prompt_builder=RAGPromptBuilder(),
        llm_service=llm_service,
    )


@pytest.mark.asyncio
async def test_answer_stream_emits_sources_tokens_and_done() -> None:
    chunk = RetrievedChunk(
        chunk_id=str(uuid4()),
        document_id=str(uuid4()),
        content="Kubernetes is used.",
        score=0.9,
        filename="infra.txt",
    )
    service = _make_service([chunk], ["Kuber", "netes."])

    events = await _collect(service.answer_stream("What is used?", user_id=uuid4()))

    assert [e["type"] for e in events] == ["sources", "token", "token", "done"]
    assert events[0]["sources"][0]["filename"] == "infra.txt"
    assert "".join(e["content"] for e in events if e["type"] == "token") == "Kubernetes."


@pytest.mark.asyncio
async def test_answer_stream_falls_back_when_nothing_relevant() -> None:
    service = _make_service([], ["should not be used"])

    events = await _collect(service.answer_stream("Unknown?", user_id=uuid4()))

    assert events[0] == {"type": "sources", "sources": []}
    assert events[1]["content"] == RAGService.FALLBACK_ANSWER
    assert events[-1] == {"type": "done"}


@pytest.mark.asyncio
async def test_answer_returns_fallback_without_calling_llm_when_no_chunks() -> None:
    service = _make_service([], [])
    service.llm_service.generate = AsyncMock()

    result = await service.answer("Unknown?", user_id=uuid4())

    assert result.answer == RAGService.FALLBACK_ANSWER
    assert result.sources == []
    service.llm_service.generate.assert_not_awaited()

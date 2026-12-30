from uuid import uuid4

from app.rag.context import RAGContextBuilder
from app.schemas.rag import RetrievedChunk


def test_context_builder_combines_chunks() -> None:
    document_id = str(uuid4())
    chunk_id = str(uuid4())

    chunks = [
        RetrievedChunk(
            chunk_id=chunk_id,
            document_id=document_id,
            content="Enterprise AI knowledge content.",
            score=0.91,
        )
    ]

    result = RAGContextBuilder().build(
        "What is the enterprise knowledge system?",
        chunks,
    )

    assert result.query == "What is the enterprise knowledge system?"
    assert len(result.chunks) == 1
    assert "Enterprise AI knowledge content." in result.context
    assert "[Source 1]" in result.context


def test_context_builder_labels_sources_with_filename_and_page() -> None:
    chunks = [
        RetrievedChunk(
            chunk_id=str(uuid4()),
            document_id=str(uuid4()),
            content="Leave policy text.",
            score=0.8,
            filename="handbook.pdf",
            page_number=7,
        ),
        RetrievedChunk(
            chunk_id=str(uuid4()),
            document_id=str(uuid4()),
            content="Old text without metadata.",
            score=0.7,
        ),
    ]

    result = RAGContextBuilder().build("What is the leave policy?", chunks)

    assert "[Source 1] handbook.pdf (page 7)" in result.context
    assert "[Source 2] Unknown document" in result.context
    # Internal ids and scores must not leak into the prompt.
    assert "Chunk ID" not in result.context
    assert "Retrieval Score" not in result.context

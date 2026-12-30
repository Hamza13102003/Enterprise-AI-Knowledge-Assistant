"""Show what the LLM really returns for a question. Run from the backend folder."""

import asyncio
import sys
from uuid import UUID

from app.core.settings import settings
from app.embeddings.ollama import OllamaEmbeddingService
from app.llm.ollama import OllamaLLMService
from app.rag.context import RAGContextBuilder
from app.rag.prompt import RAGPromptBuilder
from app.rag.retriever import RAGRetriever
from app.vector_store.qdrant import QdrantService

QUESTION = " ".join(sys.argv[1:]) or "Which metrics were used on the October holdout?"


async def main() -> None:
    store = QdrantService()
    points, _ = await store.client.scroll(
        collection_name=store.COLLECTION_NAME, limit=1, with_payload=True, with_vectors=False
    )
    owner = UUID(str((points[0].payload or {})["uploaded_by"]))

    retriever = RAGRetriever(embedding_service=OllamaEmbeddingService(), vector_store=store)
    chunks = await retriever.retrieve(QUESTION, user_id=owner, top_k=5)

    context = RAGContextBuilder().build(QUESTION, chunks)
    system_prompt, user_prompt = RAGPromptBuilder().build(context)

    print(f"model={settings.ollama_model} num_ctx={settings.ollama_num_ctx}")
    print(f"chunks={len(chunks)}  prompt_chars={len(system_prompt) + len(user_prompt)}")
    print(f"~prompt_tokens={(len(system_prompt) + len(user_prompt)) // 4}")

    import httpx

    try:
        raw = await OllamaLLMService().generate(
            system_prompt=system_prompt, user_prompt=user_prompt
        )
    except httpx.HTTPStatusError as exc:
        print("\nOLLAMA ERROR BODY:", exc.response.text)
        return
    print("\nRAW MODEL OUTPUT:")
    print(repr(raw))


asyncio.run(main())
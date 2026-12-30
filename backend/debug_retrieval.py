"""Diagnose why a RAG question returns no sources. Run from the backend folder."""

import asyncio
import sys
from uuid import UUID

from app.core.settings import settings
from app.embeddings.ollama import OllamaEmbeddingService
from app.vector_store.qdrant import QdrantService

DEFAULT_QUESTION = (
    "Who prepared this technical report, "
    "and what challenge is it for?"
)
QUESTION = " ".join(sys.argv[1:]) or DEFAULT_QUESTION


async def main() -> None:
    store = QdrantService()
    collection = store.COLLECTION_NAME

    total = await store.client.count(collection_name=collection, exact=True)
    print(f"Threshold in use : {settings.rag_relevance_threshold}")
    print(f"Points in Qdrant : {total.count}")

    points, _ = await store.client.scroll(
        collection_name=collection, limit=3, with_payload=True, with_vectors=False
    )
    if not points:
        print("\nQdrant has NO vectors -> the document is in Postgres but was never indexed.")
        print("Fix: delete the document in the app and upload it again.")
        return

    for p in points:
        payload = p.payload or {}
        print(
            f"  sample: filename={payload.get('filename')} page={payload.get('page_number')} "
            f"owner={payload.get('uploaded_by')}"
        )

    owner = UUID(str((points[0].payload or {})["uploaded_by"]))
    vector = await OllamaEmbeddingService().embed(QUESTION)

    print(f"\nQuestion: {QUESTION}")
    print("Top matches with NO threshold:")
    results = await store.search(vector, user_id=owner, limit=5, score_threshold=0.0)
    for r in results:
        payload = r.payload or {}
        text = str(payload.get("content", "")).replace("\n", " ")[:110]
        print(f"  score={r.score:.3f} page={payload.get('page_number')} | {text}")


asyncio.run(main())
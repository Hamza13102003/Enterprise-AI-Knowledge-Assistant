from uuid import uuid4

import pytest
from qdrant_client import AsyncQdrantClient
from qdrant_client.models import PointStruct

from app.core.settings import settings
from app.vector_store.qdrant import QdrantService


@pytest.mark.asyncio
async def test_search_is_isolated_per_user_and_uses_single_threshold() -> None:
    service = QdrantService()
    service.client = AsyncQdrantClient(":memory:")

    user_a, user_b = uuid4(), uuid4()
    dim = settings.embedding_dimension
    vector = [1.0] + [0.0] * (dim - 1)

    await service.upsert_many(
        [
            PointStruct(
                id=str(uuid4()),
                vector=vector,
                payload={"uploaded_by": str(user_a), "document_id": str(uuid4()), "content": "A"},
            ),
            PointStruct(
                id=str(uuid4()),
                vector=vector,
                payload={"uploaded_by": str(user_b), "document_id": str(uuid4()), "content": "B"},
            ),
        ]
    )

    results_a = await service.search(vector, user_id=user_a)
    results_b = await service.search(vector, user_id=user_b)

    assert [r.payload["content"] for r in results_a] == ["A"]  # type: ignore[index]
    assert [r.payload["content"] for r in results_b] == ["B"]  # type: ignore[index]

    # A vector that is orthogonal to the stored one scores below the threshold.
    orthogonal = [0.0, 1.0] + [0.0] * (dim - 2)
    assert await service.search(orthogonal, user_id=user_a) == []
    assert settings.rag_relevance_threshold > 0
    assert service._collection_ready is True

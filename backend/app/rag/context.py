from app.schemas.rag import RAGContext, RetrievedChunk


class RAGContextBuilder:
    """
    Build a structured, evidence-focused context from retrieved chunks.
    """

    def build(
        self,
        query: str,
        chunks: list[RetrievedChunk],
    ) -> RAGContext:
        """
        Assemble retrieved chunks into an LLM-ready evidence context.

        Chunks are ordered by descending retrieval score. Each source is
        labelled with its document name and page so the model can cite it.
        """

        if not chunks:
            return RAGContext(
                query=query,
                chunks=[],
                context="No relevant documents were found.",
            )

        sorted_chunks = sorted(
            chunks,
            key=lambda chunk: chunk.score,
            reverse=True,
        )

        context_parts: list[str] = []

        for index, chunk in enumerate(sorted_chunks, start=1):
            header = f"[Source {index}] {chunk.filename or 'Unknown document'}"

            if chunk.page_number is not None:
                header += f" (page {chunk.page_number})"

            context_parts.append(f"{header}\n{chunk.content.strip()}")

        return RAGContext(
            query=query,
            chunks=sorted_chunks,
            context="\n\n".join(context_parts),
        )

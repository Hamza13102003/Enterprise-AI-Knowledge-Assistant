import httpx
import pytest
from pytest import MonkeyPatch

from app.llm.ollama import OllamaGenerationService


@pytest.mark.asyncio
async def test_generate_returns_ollama_response(
    monkeypatch: MonkeyPatch,
) -> None:
    service = OllamaGenerationService(
        host="http://localhost:11434",
        model="qwen2.5:3b",
    )

    class MockResponse:
        def raise_for_status(self) -> None:
            pass

        def json(self) -> dict[str, str]:
            return {"response": "This is the generated answer."}

    async def mock_post(
        self: httpx.AsyncClient,
        url: str,
        **kwargs: object,
    ) -> MockResponse:
        assert url == "http://localhost:11434/api/generate"
        return MockResponse()

    monkeypatch.setattr(httpx.AsyncClient, "post", mock_post)

    result = await service.generate("What is RAG?")

    assert result == "This is the generated answer."


@pytest.mark.asyncio
async def test_empty_prompt_returns_empty_string() -> None:
    service = OllamaGenerationService()

    result = await service.generate("   ")

    assert result == ""


def _install_mock_transport(
    monkeypatch: MonkeyPatch,
    handler: object,
) -> None:
    real_client = httpx.AsyncClient

    def factory(*args: object, **kwargs: object) -> httpx.AsyncClient:
        return real_client(transport=httpx.MockTransport(handler))  # type: ignore[arg-type]

    monkeypatch.setattr("app.llm.ollama.httpx.AsyncClient", factory)


@pytest.mark.asyncio
async def test_generate_with_system_and_user_prompt_uses_chat_endpoint(
    monkeypatch: MonkeyPatch,
) -> None:
    seen: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        import json

        seen["path"] = request.url.path
        seen["body"] = json.loads(request.content)
        return httpx.Response(200, json={"message": {"role": "assistant", "content": " Hello. "}})

    _install_mock_transport(monkeypatch, handler)

    service = OllamaGenerationService(host="http://ollama:11434", model="qwen2.5:3b")

    result = await service.generate(system_prompt="Be brief.", user_prompt="Hi")

    assert result == "Hello."
    assert seen["path"] == "/api/chat"
    body = seen["body"]
    assert isinstance(body, dict)
    assert body["messages"][0] == {"role": "system", "content": "Be brief."}
    assert body["messages"][1] == {"role": "user", "content": "Hi"}
    assert body["stream"] is False
    assert body["options"]["num_predict"] > 0


@pytest.mark.asyncio
async def test_stream_chat_yields_tokens(monkeypatch: MonkeyPatch) -> None:
    ndjson = (
        '{"message": {"role": "assistant", "content": "Hel"}, "done": false}\n'
        '{"message": {"role": "assistant", "content": "lo"}, "done": false}\n'
        '{"message": {"role": "assistant", "content": ""}, "done": true}\n'
    )

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/api/chat"
        return httpx.Response(200, content=ndjson.encode())

    _install_mock_transport(monkeypatch, handler)

    service = OllamaGenerationService(host="http://ollama:11434", model="qwen2.5:3b")

    pieces = [piece async for piece in service.stream_chat(system_prompt="s", user_prompt="u")]

    assert pieces == ["Hel", "lo"]

import json
import logging
from collections.abc import AsyncIterator
from typing import Any

import httpx

from app.core.settings import settings

logger = logging.getLogger(__name__)


class OllamaLLMService:
    """
    Service responsible for generating answers using a local Ollama model.

    - ``generate(prompt)``                 -> /api/generate (plain prompt)
    - ``generate(system_prompt=, user_prompt=)`` -> /api/chat (proper roles)
    - ``stream_chat(...)``                 -> /api/chat with token streaming
    """

    def __init__(
        self,
        host: str | None = None,
        model: str | None = None,
        timeout: float | None = None,
    ) -> None:
        self.host = (host or settings.ollama_host).rstrip("/")
        self.model = model or settings.ollama_model
        self.timeout = timeout if timeout is not None else settings.ollama_timeout

    @staticmethod
    def _options() -> dict[str, Any]:
        return {
            "temperature": settings.ollama_temperature,
            "top_p": settings.ollama_top_p,
            "num_predict": settings.ollama_num_predict,
            "num_ctx": settings.ollama_num_ctx,
        }

    @staticmethod
    def _messages(
        system_prompt: str | None,
        user_prompt: str,
    ) -> list[dict[str, str]]:
        messages: list[dict[str, str]] = []

        system = (system_prompt or "").strip()
        if system:
            messages.append({"role": "system", "content": system})

        messages.append({"role": "user", "content": user_prompt})
        return messages

    async def _post(self, path: str, payload: dict[str, Any]) -> dict[str, Any]:
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            response = await client.post(f"{self.host}{path}", json=payload)

            try:
                response.raise_for_status()
            except httpx.HTTPStatusError as exc:
                # Ollama explains the failure in the response body.
                logger.error(
                    "Ollama request failed | path=%s model=%s status=%s body=%s",
                    path,
                    self.model,
                    exc.response.status_code,
                    exc.response.text[:500],
                )
                raise

        data: dict[str, Any] = response.json()
        return data

    async def generate(
        self,
        prompt: str | None = None,
        *,
        system_prompt: str | None = None,
        user_prompt: str | None = None,
    ) -> str:
        """
        Generate a response from the configured Ollama model.

        A plain ``prompt`` uses /api/generate. Separate system/user prompts
        use /api/chat so the model receives real system and user roles.
        """

        if prompt is not None:
            final_prompt = prompt.strip()

            if not final_prompt:
                return ""

            data = await self._post(
                "/api/generate",
                {
                    "model": self.model,
                    "prompt": final_prompt,
                    "stream": False,
                    "options": self._options(),
                },
            )

            response_text = data.get("response")

            if not isinstance(response_text, str):
                raise ValueError("Ollama returned an invalid response.")

            return response_text.strip()

        user = (user_prompt or "").strip()

        if not user:
            return ""

        data = await self._post(
            "/api/chat",
            {
                "model": self.model,
                "messages": self._messages(system_prompt, user),
                "stream": False,
                "options": self._options(),
            },
        )

        message = data.get("message")
        content = message.get("content") if isinstance(message, dict) else None

        if not isinstance(content, str):
            raise ValueError("Ollama returned an invalid chat response.")

        return content.strip()

    async def stream_chat(
        self,
        *,
        system_prompt: str | None = None,
        user_prompt: str,
    ) -> AsyncIterator[str]:
        """
        Stream the answer token-by-token from Ollama's /api/chat endpoint.
        """

        user = user_prompt.strip()

        if not user:
            return

        payload: dict[str, Any] = {
            "model": self.model,
            "messages": self._messages(system_prompt, user),
            "stream": True,
            "options": self._options(),
        }

        async with httpx.AsyncClient(timeout=self.timeout) as client:
            async with client.stream(
                "POST",
                f"{self.host}/api/chat",
                json=payload,
            ) as response:
                try:
                    response.raise_for_status()
                except httpx.HTTPStatusError:
                    body = (await response.aread()).decode(errors="replace")
                    logger.error(
                        "Ollama stream request failed | model=%s status=%s body=%s",
                        self.model,
                        response.status_code,
                        body[:500],
                    )
                    raise

                async for line in response.aiter_lines():
                    if not line.strip():
                        continue

                    data: dict[str, Any] = json.loads(line)

                    if data.get("error"):
                        logger.error(
                            "Ollama stream error | model=%s error=%s",
                            self.model,
                            data["error"],
                        )
                        raise ValueError(f"Ollama error: {data['error']}")

                    message = data.get("message")
                    piece = message.get("content") if isinstance(message, dict) else None

                    if isinstance(piece, str) and piece:
                        yield piece

                    if data.get("done"):
                        break


# Backward-compatible name used by existing tests
# and older code.
OllamaGenerationService = OllamaLLMService
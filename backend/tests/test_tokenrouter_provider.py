import json
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, patch

from app.api.v1.chat import chat_with_ai
from app.schemas.ai import ChatMessage, ChatRequest, GeneratedQuiz
from app.services import llm_router


class TokenRouterProviderTests(unittest.IsolatedAsyncioTestCase):
    def test_openai_client_uses_tokenrouter_base_url_and_key(self):
        with (
            patch.object(llm_router.settings, "TOKENROUTER_API_KEY", "sk-tr-test"),
            patch.object(llm_router.settings, "TOKENROUTER_BASE_URL", "https://api.tokenrouter.com/v1"),
        ):
            client = llm_router._openai_client("tokenrouter", 45.0)
        self.assertEqual(str(client.base_url).rstrip("/"), "https://api.tokenrouter.com/v1")
        self.assertEqual(client.api_key, "sk-tr-test")

    def test_openai_client_respects_custom_tokenrouter_base_url(self):
        with (
            patch.object(llm_router.settings, "TOKENROUTER_API_KEY", "sk-tr-test"),
            patch.object(llm_router.settings, "TOKENROUTER_BASE_URL", "https://custom.tokenrouter.example/v1"),
        ):
            client = llm_router._openai_client("tokenrouter", 45.0)
        self.assertEqual(str(client.base_url).rstrip("/"), "https://custom.tokenrouter.example/v1")

    async def test_generate_structured_uses_tokenrouter_when_only_tokenrouter_configured(self):
        calls: list[dict] = []

        async def fake_create(**kwargs):
            calls.append(kwargs)
            payload = {
                "items": [{
                    "question": "Which HTTP method is idempotent and retrieves a resource?",
                    "quiz_type": "Multiple Choice",
                    "options": ["GET", "POST", "PATCH", "CONNECT"],
                    "answer": "GET",
                    "question_number": 1,
                }]
            }
            return SimpleNamespace(
                choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps(payload)))]
            )

        fake_client = SimpleNamespace(
            chat=SimpleNamespace(completions=SimpleNamespace(create=AsyncMock(side_effect=fake_create)))
        )

        with (
            patch.object(llm_router.settings, "GEMINI_API_KEY", ""),
            patch.object(llm_router.settings, "GROQ_API_KEY", ""),
            patch.object(llm_router.settings, "CEREBRAS_API_KEY", ""),
            patch.object(llm_router.settings, "OPENROUTER_API_KEY", ""),
            patch.object(llm_router.settings, "NVIDIA_API_KEY", ""),
            patch.object(llm_router.settings, "GONKARO_API_KEY", ""),
            patch.object(llm_router.settings, "TOKENROUTER_API_KEY", "sk-tr-only"),
            patch.object(llm_router, "_is_cooldown", AsyncMock(return_value=False)),
            patch.object(llm_router, "_openai_client", return_value=fake_client),
        ):
            res = await llm_router.generate_structured(
                "Generate 1 question about HTTP",
                GeneratedQuiz,
                task="generation",
                generation_mode="complex",
            )

        self.assertEqual(len(res.items), 1)
        self.assertEqual(res.items[0].answer, "GET")
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0]["model"], "deepseek/deepseek-v4.1-flash-1017-free")
        self.assertEqual(calls[0]["response_format"], {"type": "json_object"})

    async def test_chat_endpoint_accepts_tokenrouter_only_configuration(self):
        req = ChatRequest(messages=[ChatMessage(role="user", content="Hello Hero Bot!")])
        with (
            patch("app.api.v1.chat.settings.GEMINI_API_KEY", ""),
            patch("app.api.v1.chat.settings.GROQ_API_KEY", ""),
            patch("app.api.v1.chat.settings.CEREBRAS_API_KEY", ""),
            patch("app.api.v1.chat.settings.OPENROUTER_API_KEY", ""),
            patch("app.api.v1.chat.settings.NVIDIA_API_KEY", ""),
            patch("app.api.v1.chat.settings.GONKARO_API_KEY", ""),
            patch("app.api.v1.chat.settings.TOKENROUTER_API_KEY", "sk-tr-only"),
            patch("app.api.v1.chat.generate_chat", AsyncMock(return_value="Hi! Ready to help.")),
        ):
            resp = await chat_with_ai(req, current_user=None)

        self.assertEqual(resp, {"reply": "Hi! Ready to help."})


if __name__ == "__main__":
    unittest.main()

import json
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, patch

from app.api.v1.chat import chat_with_ai
from app.schemas.ai import ChatMessage, ChatRequest, GeneratedQuiz, OpenEndedGrade
from app.services import llm_router


class CerebrasProviderTests(unittest.IsolatedAsyncioTestCase):
    def test_openai_client_uses_cerebras_base_url_and_key(self):
        with patch.object(llm_router.settings, "CEREBRAS_API_KEY", "csk-test-123"):
            client = llm_router._openai_client("cerebras", 25.0)
        self.assertEqual(str(client.base_url).rstrip("/"), "https://api.cerebras.ai/v1")
        self.assertEqual(client.api_key, "csk-test-123")

    def test_route_order_includes_cerebras(self):
        self.assertEqual(
            llm_router._route_order(is_large_text=False, is_image=False, is_pdf=False),
            ["cerebras", "tokenrouter", "groq", "openrouter", "nvidia", "gonkaro"],
        )
        self.assertEqual(
            llm_router._route_order(is_large_text=False, is_image=True, is_pdf=False),
            ["cerebras", "gemini", "nvidia", "openrouter"],
        )

    async def test_generate_structured_uses_cerebras_when_only_cerebras_configured(self):
        calls: list[dict] = []

        async def fake_create(**kwargs):
            calls.append(kwargs)
            payload = {
                "items": [{
                    "question": "What hardware architecture powers Cerebras inference?",
                    "quiz_type": "Multiple Choice",
                    "options": ["Wafer-Scale Engine", "TPU", "FPGA", "ASIC Miner"],
                    "answer": "Wafer-Scale Engine",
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
            patch.object(llm_router.settings, "OPENROUTER_API_KEY", ""),
            patch.object(llm_router.settings, "NVIDIA_API_KEY", ""),
            patch.object(llm_router.settings, "GONKARO_API_KEY", ""),
            patch.object(llm_router.settings, "CEREBRAS_API_KEY", "csk-only"),
            patch.object(llm_router, "_is_cooldown", AsyncMock(return_value=False)),
            patch.object(llm_router, "_openai_client", return_value=fake_client),
        ):
            res = await llm_router.generate_structured(
                "Generate 1 question about Cerebras",
                GeneratedQuiz,
                task="generation",
            )

        self.assertEqual(len(res.items), 1)
        self.assertEqual(res.items[0].answer, "Wafer-Scale Engine")
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0]["model"], llm_router.CEREBRAS_MODELS["generation"][0])
        self.assertEqual(calls[0]["reasoning_effort"], "low")
        self.assertEqual(calls[0]["extra_body"], {"reasoning_format": "hidden"})
        self.assertEqual(calls[0]["response_format"], {"type": "json_object"})

    async def test_grading_uses_strict_schema_for_gpt_oss_on_cerebras(self):
        calls: list[dict] = []

        async def fake_create(**kwargs):
            calls.append(kwargs)
            return SimpleNamespace(
                choices=[
                    SimpleNamespace(
                        message=SimpleNamespace(
                            content=json.dumps({
                                "is_correct": True,
                                "score": 100.0,
                                "feedback": "Accurate explanation.",
                            })
                        )
                    )
                ]
            )

        fake_client = SimpleNamespace(
            chat=SimpleNamespace(completions=SimpleNamespace(create=AsyncMock(side_effect=fake_create)))
        )

        with (
            patch.object(llm_router.settings, "GEMINI_API_KEY", ""),
            patch.object(llm_router.settings, "GROQ_API_KEY", ""),
            patch.object(llm_router.settings, "OPENROUTER_API_KEY", ""),
            patch.object(llm_router.settings, "NVIDIA_API_KEY", ""),
            patch.object(llm_router.settings, "GONKARO_API_KEY", ""),
            patch.object(llm_router.settings, "CEREBRAS_API_KEY", "csk-only"),
            patch.object(llm_router, "_is_cooldown", AsyncMock(return_value=False)),
            patch.object(llm_router, "_openai_client", return_value=fake_client),
        ):
            res = await llm_router.generate_structured(
                "Grade this answer",
                OpenEndedGrade,
                task="grading",
            )

        self.assertTrue(res.is_correct)
        self.assertEqual(res.score, 100.0)
        self.assertEqual(calls[0]["response_format"]["type"], "json_schema")
        self.assertEqual(calls[0]["extra_body"], {"reasoning_format": "hidden"})

    async def test_chat_endpoint_accepts_cerebras_only_configuration(self):
        req = ChatRequest(messages=[ChatMessage(role="user", content="Hello Hero Bot!")])
        with (
            patch("app.api.v1.chat.settings.GEMINI_API_KEY", ""),
            patch("app.api.v1.chat.settings.GROQ_API_KEY", ""),
            patch("app.api.v1.chat.settings.OPENROUTER_API_KEY", ""),
            patch("app.api.v1.chat.settings.NVIDIA_API_KEY", ""),
            patch("app.api.v1.chat.settings.GONKARO_API_KEY", ""),
            patch("app.api.v1.chat.settings.CEREBRAS_API_KEY", "csk-only"),
            patch("app.api.v1.chat.generate_chat", AsyncMock(return_value="Hi! Ready to help.")),
        ):
            resp = await chat_with_ai(req, current_user=None)

        self.assertEqual(resp, {"reply": "Hi! Ready to help."})


if __name__ == "__main__":
    unittest.main()

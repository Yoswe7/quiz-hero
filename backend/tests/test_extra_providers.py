import json
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, patch

from app.api.v1.chat import chat_with_ai
from app.schemas.ai import ChatMessage, ChatRequest, GeneratedQuiz, OpenEndedGrade
from app.services import llm_router


class ExtraProvidersTests(unittest.IsolatedAsyncioTestCase):
    def test_openai_client_configs(self):
        with (
            patch.object(llm_router.settings, "CEREBRAS_API_KEY", "csk-test-123"),
            patch.object(llm_router.settings, "TOKENROUTER_API_KEY", "sk-tr-test"),
            patch.object(llm_router.settings, "TOKENROUTER_BASE_URL", "https://api.tokenrouter.com/v1"),
            patch.object(llm_router.settings, "CLOUDFLARE_ACCOUNT_ID", "acct-123"),
            patch.object(llm_router.settings, "CLOUDFLARE_API_TOKEN", ""),
            patch.object(llm_router.settings, "CLOUDFLARE_API_KEY", "cfut-test-456"),
        ):
            cb = llm_router._openai_client("cerebras", 25.0)
            tr = llm_router._openai_client("tokenrouter", 40.0)
            cf = llm_router._openai_client("cloudflare", 30.0)

        self.assertEqual(str(cb.base_url).rstrip("/"), "https://api.cerebras.ai/v1")
        self.assertEqual(cb.api_key, "csk-test-123")
        self.assertEqual(str(tr.base_url).rstrip("/"), "https://api.tokenrouter.com/v1")
        self.assertEqual(tr.api_key, "sk-tr-test")
        self.assertEqual(
            str(cf.base_url).rstrip("/"),
            "https://api.cloudflare.com/client/v4/accounts/acct-123/ai/v1",
        )
        self.assertEqual(cf.api_key, "cfut-test-456")

    async def test_generate_structured_uses_cerebras_only(self):
        calls: list[dict] = []

        async def fake_create(**kwargs):
            calls.append(kwargs)
            payload = {
                "items": [{
                    "question": "What hardware powers Cerebras inference?",
                    "quiz_type": "Multiple Choice",
                    "options": ["Wafer-Scale Engine", "TPU", "FPGA", "ASIC"],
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
            patch.object(llm_router.settings, "TOKENROUTER_API_KEY", ""),
            patch.object(llm_router.settings, "CLOUDFLARE_ACCOUNT_ID", ""),
            patch.object(llm_router.settings, "CLOUDFLARE_API_TOKEN", ""),
            patch.object(llm_router.settings, "CLOUDFLARE_API_KEY", ""),
            patch.object(llm_router.settings, "CEREBRAS_API_KEY", "csk-only"),
            patch.object(llm_router, "_is_cooldown", AsyncMock(return_value=False)),
            patch.object(llm_router, "_openai_client", return_value=fake_client),
        ):
            res = await llm_router.generate_structured("Generate 1 question", GeneratedQuiz, task="generation")

        self.assertEqual(len(res.items), 1)
        self.assertEqual(calls[0]["model"], llm_router.CEREBRAS_MODELS["generation"][0])
        self.assertEqual(calls[0]["reasoning_effort"], "low")
        self.assertEqual(calls[0]["extra_body"], {"reasoning_format": "hidden"})
        self.assertEqual(calls[0]["response_format"], {"type": "json_object"})

    async def test_cerebras_grading_uses_strict_schema_for_gpt_oss(self):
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
            patch.object(llm_router.settings, "TOKENROUTER_API_KEY", ""),
            patch.object(llm_router.settings, "CLOUDFLARE_ACCOUNT_ID", ""),
            patch.object(llm_router.settings, "CLOUDFLARE_API_TOKEN", ""),
            patch.object(llm_router.settings, "CLOUDFLARE_API_KEY", ""),
            patch.object(llm_router.settings, "CEREBRAS_API_KEY", "csk-only"),
            patch.object(llm_router, "_is_cooldown", AsyncMock(return_value=False)),
            patch.object(llm_router, "_openai_client", return_value=fake_client),
        ):
            res = await llm_router.generate_structured("Grade this answer", OpenEndedGrade, task="grading")

        self.assertTrue(res.is_correct)
        self.assertEqual(calls[0]["response_format"]["type"], "json_schema")

    async def test_generate_structured_uses_tokenrouter_only(self):
        calls: list[dict] = []

        async def fake_create(**kwargs):
            calls.append(kwargs)
            payload = {
                "items": [{
                    "question": "Which HTTP method is idempotent?",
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
            patch.object(llm_router.settings, "CLOUDFLARE_ACCOUNT_ID", ""),
            patch.object(llm_router.settings, "CLOUDFLARE_API_TOKEN", ""),
            patch.object(llm_router.settings, "CLOUDFLARE_API_KEY", ""),
            patch.object(llm_router.settings, "TOKENROUTER_API_KEY", "sk-tr-only"),
            patch.object(llm_router, "_is_cooldown", AsyncMock(return_value=False)),
            patch.object(llm_router, "_openai_client", return_value=fake_client),
        ):
            res = await llm_router.generate_structured("Generate 1 question", GeneratedQuiz, task="generation")

        self.assertEqual(res.items[0].answer, "GET")
        self.assertEqual(calls[0]["model"], "deepseek/deepseek-v4.1-flash-1017-free")

    async def test_generate_structured_uses_cloudflare_only(self):
        calls: list[dict] = []

        async def fake_create(**kwargs):
            calls.append(kwargs)
            payload = {
                "items": [{
                    "question": "What does DNS resolve?",
                    "quiz_type": "Multiple Choice",
                    "options": ["Domain names to IP addresses", "MAC to port", "HTML to CSS", "SQL to CSV"],
                    "answer": "Domain names to IP addresses",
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
            patch.object(llm_router.settings, "TOKENROUTER_API_KEY", ""),
            patch.object(llm_router.settings, "OPENROUTER_API_KEY", ""),
            patch.object(llm_router.settings, "NVIDIA_API_KEY", ""),
            patch.object(llm_router.settings, "GONKARO_API_KEY", ""),
            patch.object(llm_router.settings, "CLOUDFLARE_ACCOUNT_ID", "acct-only"),
            patch.object(llm_router.settings, "CLOUDFLARE_API_TOKEN", ""),
            patch.object(llm_router.settings, "CLOUDFLARE_API_KEY", "cfut-only"),
            patch.object(llm_router, "_is_cooldown", AsyncMock(return_value=False)),
            patch.object(llm_router, "_openai_client", return_value=fake_client),
        ):
            res = await llm_router.generate_structured("Generate 1 question", GeneratedQuiz, task="generation")

        self.assertEqual(res.items[0].answer, "Domain names to IP addresses")
        self.assertEqual(calls[0]["model"], "@cf/meta/llama-3.3-70b-instruct-fp8-fast")

    async def test_cloudflare_skips_when_account_id_missing(self):
        with (
            patch.object(llm_router.settings, "CLOUDFLARE_ACCOUNT_ID", ""),
            patch.object(llm_router.settings, "CLOUDFLARE_API_TOKEN", ""),
            patch.object(llm_router.settings, "CLOUDFLARE_API_KEY", "cfut-only"),
        ):
            attempt, reason = await llm_router._attempt_provider("cloudflare", "chat")

        self.assertIsNone(attempt)
        self.assertEqual(reason, "cloudflare account id not configured")

    async def test_chat_endpoint_accepts_each_new_provider_alone(self):
        req = ChatRequest(messages=[ChatMessage(role="user", content="Hello Hero Bot!")])
        base_patches = {
            "app.api.v1.chat.settings.GEMINI_API_KEY": "",
            "app.api.v1.chat.settings.GROQ_API_KEY": "",
            "app.api.v1.chat.settings.OPENROUTER_API_KEY": "",
            "app.api.v1.chat.settings.NVIDIA_API_KEY": "",
            "app.api.v1.chat.settings.GONKARO_API_KEY": "",
            "app.api.v1.chat.settings.CEREBRAS_API_KEY": "",
            "app.api.v1.chat.settings.TOKENROUTER_API_KEY": "",
            "app.api.v1.chat.settings.CLOUDFLARE_ACCOUNT_ID": "",
            "app.api.v1.chat.settings.CLOUDFLARE_API_TOKEN": "",
            "app.api.v1.chat.settings.CLOUDFLARE_API_KEY": "",
        }
        cases = [
            {"app.api.v1.chat.settings.CEREBRAS_API_KEY": "csk-only"},
            {"app.api.v1.chat.settings.TOKENROUTER_API_KEY": "sk-tr-only"},
            {
                "app.api.v1.chat.settings.CLOUDFLARE_ACCOUNT_ID": "acct-only",
                "app.api.v1.chat.settings.CLOUDFLARE_API_KEY": "cfut-only",
            },
        ]
        for overrides in cases:
            cfg = {**base_patches, **overrides}
            with (
                patch("app.api.v1.chat.generate_chat", AsyncMock(return_value="Hi! Ready to help.")),
                patch.multiple("app.api.v1.chat.settings", **{k.split(".")[-1]: v for k, v in cfg.items()}),
            ):
                resp = await chat_with_ai(req, current_user=None)
            self.assertEqual(resp, {"reply": "Hi! Ready to help."})


if __name__ == "__main__":
    unittest.main()

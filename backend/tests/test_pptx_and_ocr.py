import asyncio
import base64
import unittest
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from app.schemas.ai import GeneratedQuiz
from app.schemas.quiz import QuizRequest
from app.services import llm_router, quiz_service


def _build_pdf(pages: list[str]) -> bytes:
    """Create a minimal text PDF, one stream per page."""
    writer = PdfWriter()
    for page_text in pages:
        page = writer.add_blank_page(width=612, height=792)
        escaped = page_text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        stream = DecodedStreamObject()
        stream.set_data(f"BT /F1 12 Tf 72 720 Td ({escaped}) Tj ET".encode("latin-1"))
        font_dict = DictionaryObject({
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type1"),
            NameObject("/BaseFont"): NameObject("/Helvetica"),
        })
        page[NameObject("/Resources")] = DictionaryObject({
            NameObject("/Font"): DictionaryObject({
                NameObject("/F1"): writer._add_object(font_dict),
            }),
        })
        page[NameObject("/Contents")] = writer._add_object(stream)

    buf = BytesIO()
    writer.write(buf)
    return buf.getvalue()


def _sample_quiz() -> GeneratedQuiz:
    return GeneratedQuiz(items=[{
        "question": "What does normalization reduce?",
        "quiz_type": "Multiple Choice",
        "options": ["Redundancy", "Indexes", "Backups", "Latency"],
        "answer": "Redundancy",
        "question_number": 1,
    }])


def _file_request(raw: bytes, mime: str, name: str) -> QuizRequest:
    return QuizRequest(
        topic="Lecture",
        question_count=1,
        quiz_type="Multiple Choice",
        source_type="file",
        file_base64=base64.b64encode(raw).decode("ascii"),
        file_mime_type=mime,
        file_name=name,
    )


class PptxExtractionTests(unittest.TestCase):
    def test_group_shapes_are_walked_recursively(self):
        nested_text = SimpleNamespace(
            has_text_frame=True,
            has_table=False,
            text_frame=SimpleNamespace(text="Nested group text"),
            shapes=[],
        )
        group_shape = SimpleNamespace(
            has_text_frame=False,
            has_table=False,
            shapes=[nested_text],
        )
        self.assertEqual(
            llm_router._pptx_shape_chunks([group_shape]),
            ["Nested group text"],
        )

    def test_corrupt_file_returns_empty_text(self):
        self.assertEqual(llm_router._extract_pptx_text(b"not a real pptx"), "")

    def test_corrupt_pptx_returns_clean_400(self):
        req = _file_request(b"not a real pptx", llm_router.PPTX_MIME, "deck.pptx")
        with self.assertRaises(HTTPException) as ctx:
            quiz_service.validate_source_payload(req)
        self.assertEqual(ctx.exception.status_code, 400)
        self.assertIn("No readable text", ctx.exception.detail)

    def test_legacy_ppt_returns_clean_400(self):
        req = _file_request(
            b"legacy binary presentation",
            "application/vnd.ms-powerpoint",
            "deck.ppt",
        )
        with self.assertRaises(HTTPException) as ctx:
            quiz_service.validate_source_payload(req)
        self.assertEqual(ctx.exception.status_code, 400)
        self.assertIn("Legacy .ppt", ctx.exception.detail)


class PdfRoutingTests(unittest.IsolatedAsyncioTestCase):
    async def test_text_pdf_routes_to_cerebras_first(self):
        pdf_bytes = _build_pdf([
            "Comprehensive lecture notes about database normalization, "
            "functional dependencies, and lossless join decomposition. " * 3
        ])
        calls: list[str] = []

        async def fake_call(provider, model, task, **kwargs):
            calls.append(provider)
            self.assertIn("SOURCE MATERIAL:", kwargs["prompt"])
            return _sample_quiz()

        with (
            patch.object(llm_router.settings, "CEREBRAS_API_KEY", "fake-cerebras"),
            patch.object(llm_router.settings, "TOKENROUTER_API_KEY", ""),
            patch.object(llm_router.settings, "GROQ_API_KEY", ""),
            patch.object(llm_router.settings, "OPENROUTER_API_KEY", ""),
            patch.object(llm_router.settings, "NVIDIA_API_KEY", ""),
            patch.object(llm_router.settings, "GONKARO_API_KEY", ""),
            patch.object(llm_router, "_is_cooldown", AsyncMock(return_value=False)),
            patch.object(llm_router, "_call_openai_compatible", side_effect=fake_call),
        ):
            result = await llm_router.generate_structured(
                "Generate 1 question",
                GeneratedQuiz,
                task="generation",
                file_bytes=pdf_bytes,
                mime_type=llm_router.PDF_MIME,
                generation_mode="fast",
                batch_size=1,
            )

        self.assertEqual(len(result.items), 1)
        self.assertEqual(calls[0], "cerebras")

    async def test_watermarked_scan_triggers_ocr_on_low_chars_per_page(self):
        # 5 pages x 30 chars = 150 total chars, so old total-based logic
        # (>= 100) would treat this as a text PDF. Per-page density (30 < 40)
        # must mark it as scanned and trigger OCR after Gemini fails.
        watermark = "WATERMARK-HEADER-COPYRIGHT-2026"  # 29 chars
        pdf_bytes = _build_pdf([watermark] * 5)
        calls: list[str] = []

        async def fake_gemini(model, task, **kwargs):
            raise RuntimeError("429 RESOURCE_EXHAUSTED")

        async def fake_call(provider, model, task, **kwargs):
            calls.append(provider)
            self.assertIn("Scanned lecture content", kwargs["prompt"])
            return _sample_quiz()

        ocr = AsyncMock(return_value="Scanned lecture content about normalization.")
        with (
            patch.object(llm_router.settings, "CEREBRAS_API_KEY", "fake-cerebras"),
            patch.object(llm_router.settings, "GEMINI_API_KEY", "fake-gemini"),
            patch.object(llm_router.settings, "TOKENROUTER_API_KEY", ""),
            patch.object(llm_router.settings, "GROQ_API_KEY", ""),
            patch.object(llm_router.settings, "OPENROUTER_API_KEY", ""),
            patch.object(llm_router.settings, "NVIDIA_API_KEY", ""),
            patch.object(llm_router.settings, "GONKARO_API_KEY", ""),
            patch.object(llm_router, "_is_cooldown", AsyncMock(return_value=False)),
            patch.object(llm_router, "_mark_cooldown", AsyncMock()),
            patch.object(llm_router, "_call_gemini", side_effect=fake_gemini),
            patch.object(llm_router, "_call_openai_compatible", side_effect=fake_call),
            patch.object(llm_router, "_ocr_scanned_pdf", ocr),
        ):
            result = await llm_router.generate_structured(
                "Generate 1 question",
                GeneratedQuiz,
                task="generation",
                file_bytes=pdf_bytes,
                mime_type=llm_router.PDF_MIME,
                generation_mode="fast",
                batch_size=1,
            )

        self.assertEqual(len(result.items), 1)
        self.assertEqual(ocr.await_count, 1)
        self.assertEqual(calls[0], "cerebras")


class GroqCooldownTests(unittest.IsolatedAsyncioTestCase):
    async def test_expired_groq_key_is_skipped_without_retry_after_first_401(self):
        class AuthError(Exception):
            status_code = 401

        attempts: list[str] = []

        async def fake_call(provider, model, task, **kwargs):
            attempts.append(provider)
            if provider == "groq":
                raise AuthError("401 Invalid API Key: expired_api_key")
            return _sample_quiz()

        with (
            patch.object(llm_router.settings, "CEREBRAS_API_KEY", ""),
            patch.object(llm_router.settings, "TOKENROUTER_API_KEY", ""),
            patch.object(llm_router.settings, "GROQ_API_KEY", "expired-groq"),
            patch.object(llm_router.settings, "OPENROUTER_API_KEY", "good-openrouter"),
            patch.object(llm_router.settings, "NVIDIA_API_KEY", ""),
            patch.object(llm_router.settings, "GONKARO_API_KEY", ""),
            patch.object(llm_router, "_redis", return_value=None),
            patch.object(llm_router, "_cooldowns", {}),
            patch.object(llm_router, "_cooldown_lock", asyncio.Lock()),
            patch.object(llm_router, "_call_openai_compatible", side_effect=fake_call),
        ):
            for _ in range(2):
                result = await llm_router.generate_structured(
                    "Generate 1 question",
                    GeneratedQuiz,
                    task="generation",
                    generation_mode="fast",
                    batch_size=1,
                )
                self.assertEqual(len(result.items), 1)

        self.assertEqual(attempts.count("groq"), 1)
        self.assertEqual(attempts.count("openrouter"), 2)


if __name__ == "__main__":
    unittest.main()

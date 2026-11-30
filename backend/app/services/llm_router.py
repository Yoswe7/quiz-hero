from __future__ import annotations

import asyncio
import base64
import hashlib
import io
import json
import logging
from pathlib import Path
import re
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional, Type

import pypdf
from google import genai
from google.genai import types
from openai import AsyncOpenAI
from pydantic import BaseModel

from app.core.config import (
    CEREBRAS_MODELS,
    GONKARO_MODELS,
    NVIDIA_MODELS,
    TOKENROUTER_MODELS,
    settings,
)

logger = logging.getLogger("quiz_hero.llm")
logger.setLevel(logging.INFO)

if not logger.handlers:
    _console = logging.StreamHandler()
    _console.setFormatter(logging.Formatter("%(levelname)s quiz_hero.llm: %(message)s"))
    logger.addHandler(_console)
    logger.propagate = False

GEN_TIMEOUT = 25.0
COMPLEX_GEMINI_TIMEOUT = 35.0
OVERALL_GENERATION_DEADLINE = 65.0
GRADE_TIMEOUT = 12.0
CHAT_TIMEOUT = 10.0

_PLACEHOLDER_KEY_MARKERS = (
    "your_",
    "your-",
    "change_me",
    "change-me",
    "changeme",
    "placeholder",
    "replace_me",
    "replace-me",
    "insert_",
    "paste_",
)


def has_usable_key(value: Optional[str]) -> bool:
    """True when a provider key is present and is not an .env placeholder.

    Placeholders (``YOUR_CEREBRAS_API_KEY_HERE``, ``change-me``, ...) must not
    make the router believe a provider is configured, otherwise startup or the
    first request pays for a guaranteed auth failure.
    """
    if not value:
        return False
    key = value.strip()
    if not key:
        return False
    lowered = key.lower()
    if lowered in {"...", "none", "null", "todo"}:
        return False
    if lowered.startswith("your") or lowered.endswith(("_here", "-here")):
        return False
    return not any(marker in lowered for marker in _PLACEHOLDER_KEY_MARKERS)


def _timeout_for(provider: str, task: str, generation_mode: str = "fast") -> float:
    """Per-provider request deadline. Complex Mode Gemini calls get 35s for deeper
    reasoning/vision parsing, while slow fallback hosts are capped to fit inside
    the overall wall-clock budget."""
    if provider == "gemini" and task == "generation" and generation_mode == "complex":
        return COMPLEX_GEMINI_TIMEOUT
    if provider == "nvidia":
        return {"generation": 45.0, "grading": 45.0, "chat": 30.0}.get(task, GEN_TIMEOUT)
    if provider == "gonkaro":
        return {"generation": 65.0, "grading": 45.0, "chat": 30.0}.get(task, GEN_TIMEOUT)
    if provider == "tokenrouter":
        return {"generation": 40.0, "grading": 25.0, "chat": 20.0}.get(task, GEN_TIMEOUT)
    return GEN_TIMEOUT if task == "generation" else (GRADE_TIMEOUT if task == "grading" else CHAT_TIMEOUT)
PDF_MIME = "application/pdf"
DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation"
DOCX_TEXT_MAX_CHARS = 25_000
IMAGE_MIMES = {"image/jpeg", "image/png", "image/webp"}
MAX_TEXT_CHARS_ROUTING = 24_000
PDF_OCR_MIN_CHARS_PER_PAGE = 40
DAILY_COOLDOWN = 60 * 60  # suspected daily (RPD) quota exhaustion
DEFAULT_COOLDOWN = 15 * 60

GEMINI_MODELS = {
    "generation": settings.GEMINI_GENERATION_MODELS,
    "grading": settings.GEMINI_GRADING_MODELS,
    "chat": settings.GEMINI_CHAT_MODELS,
}
GROQ_MODELS = {
    "generation": settings.GROQ_GENERATION_MODELS,
    "grading": settings.GROQ_GRADING_MODELS,
    "chat": settings.GROQ_CHAT_MODELS,
}
OPENROUTER_MODELS = {
    "general": settings.OPENROUTER_GENERAL_MODELS,
    "vision": settings.OPENROUTER_VISION_MODELS,
}


class LLMRouterError(RuntimeError):
    """Raised when every candidate provider failed for a request."""


# ---------------------------------------------------------------- cooldowns
_cooldowns: dict[str, datetime] = {}
_cooldown_lock = asyncio.Lock()
_redis_client = None
_redis_attempted = False


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _redis():
    global _redis_client, _redis_attempted
    if _redis_attempted:
        return _redis_client
    _redis_attempted = True
    try:
        if settings.REDIS_URL:
            import redis.asyncio as redis_asyncio
            _redis_client = redis_asyncio.from_url(
                settings.REDIS_URL, decode_responses=True, socket_timeout=3
            )
    except Exception as exc:  # pragma: no cover - redis optional path
        logger.warning("Redis unavailable for LLM cooldowns: %s", type(exc).__name__)
        _redis_client = None
    return _redis_client


def _cooldown_key(provider: str, model: str) -> str:
    return f"{provider}:{model}".strip()


def _classify(exc: BaseException) -> str:
    code = getattr(exc, "status_code", None) or getattr(exc, "code", None)
    if isinstance(exc, (asyncio.TimeoutError, TimeoutError)):
        return "timeout"
    text = str(exc).lower()
    if code in (401, 403):
        return "auth"
    if code == 429 or "resource_exhausted" in text or "rate limit" in text:
        return "rate_limit"
    if code in (502, 503, 504):
        return "unavailable"
    if code == 400:
        return "bad_request"
    if code is not None:
        return f"http_{code}"
    return "error"


def _rejects_response_format(exc: BaseException) -> bool:
    """True when a provider refused response_format/json mode rather than the
    request itself. Used to retry once without structured mode."""
    code = getattr(exc, "status_code", None) or getattr(exc, "code", None)
    if code not in (None, 400, 422):
        return False
    text = str(exc).lower()
    return any(
        token in text
        for token in ("response_format", "json mode", "json_object", "guided", "structured output")
    )


_RETRY_PATTERNS = [    re.compile(r"retryDelay[\"']?\s*[:=]\s*[\"']?(\d+)\s*s"),
    re.compile(r"[Rr]etry[-_ ][Aa]fter[\"'\s:=]*(\d+)"),
    re.compile(r"retry in\s+(\d+)\s*s"),
]


def _cooldown_seconds(exc: BaseException) -> int:
    text = str(exc)
    for pattern in _RETRY_PATTERNS:
        match = pattern.search(text)
        if match:
            return max(60, min(6 * 3600, int(match.group(1)) + 5))
    lowered = text.lower()
    if "perday" in lowered or "per day" in lowered or "rpd" in lowered or "day" in lowered:
        return DAILY_COOLDOWN
    return DEFAULT_COOLDOWN


async def _is_cooldown(provider: str, model: str) -> bool:
    key = _cooldown_key(provider, model)
    async with _cooldown_lock:
        until = _cooldowns.get(key)
        if until and until > _utcnow():
            return True
        _cooldowns.pop(key, None)
    client = _redis()
    if client:
        try:
            value = await client.get(f"quiz-hero:llm-cooldown:{key}")
            if value and float(value) > time.time():
                return True
        except Exception:
            pass
    return False


def _should_set_cooldown(exc: BaseException) -> bool:
    return _classify(exc) in {"auth", "rate_limit", "unavailable", "timeout"}


async def _mark_cooldown(provider: str, model: str, exc: BaseException) -> None:
    secs = _cooldown_seconds(exc)
    async with _cooldown_lock:
        _cooldowns[_cooldown_key(provider, model)] = _utcnow() + timedelta(seconds=secs)
    client = _redis()
    if client:
        try:
            await client.setex(
                f"quiz-hero:llm-cooldown:{_cooldown_key(provider, model)}",
                secs,
                str(time.time() + secs),
            )
        except Exception:
            pass
    logger.warning(
        "llm_router cooldown %s (%ss) classifier=%s",
        _cooldown_key(provider, model),
        secs,
        _classify(exc),
    )


# ------------------------------------------------------------- schemas
def _normalize_strict(node: object) -> None:
    if isinstance(node, dict):
        props = node.get("properties")
        if isinstance(props, dict):
            node["additionalProperties"] = False
            node["required"] = list(props.keys())
        for value in list(node.values()):
            _normalize_strict(value)
    elif isinstance(node, list):
        for item in node:
            _normalize_strict(item)


def strict_json_schema(schema: Type[BaseModel]) -> dict:
    """Build a strict (additionalProperties:false, all-required) JSON schema."""
    schema_dict = schema.model_json_schema()
    _normalize_strict(schema_dict)
    return schema_dict


_FENCE_RE = re.compile(r"^```(?:json)?\s*|\s*```$", re.IGNORECASE | re.MULTILINE)


def _strip_fences(text: str) -> str:
    cleaned = _FENCE_RE.sub("", (text or "").strip()).strip()
    return cleaned


def _schema_instruction(schema: Type[BaseModel]) -> str:
    return (
        "\n\nRespond with ONLY a single valid JSON object (no markdown fences) "
        "matching this JSON schema:\n" + json.dumps(schema.model_json_schema())
    )


def _content_parts(prompt: str, file_bytes: Optional[bytes], mime_type: Optional[str]) -> list:
    parts: list[dict] = [{"type": "text", "text": prompt}]
    if file_bytes and mime_type in IMAGE_MIMES:
        b64 = base64.b64encode(file_bytes).decode()
        parts.append(
            {"type": "image_url", "image_url": {"url": f"data:{mime_type};base64,{b64}"}}
        )
    return parts


# ---------------------------------------------------------- extraction
def _extract_docx_text(file_bytes: bytes) -> str:
    """Extract text from a .docx (python-docx), capped like PDF text."""
    try:
        from docx import Document
        document = Document(io.BytesIO(file_bytes))
        text = "\n".join(p.text for p in document.paragraphs)
    except Exception as exc:
        logger.warning("docx extraction failed (%s)", type(exc).__name__)
        return ""
    return text.strip()[:DOCX_TEXT_MAX_CHARS]


def _pptx_shape_chunks(shapes) -> list[str]:
    """Walk a slide's shape tree, including nested group shapes."""
    chunks: list[str] = []
    for shape in shapes:
        try:
            if getattr(shape, "has_text_frame", False):
                text = (shape.text_frame.text or "").strip()
                if text:
                    chunks.append(text)
            if getattr(shape, "has_table", False):
                for row in shape.table.rows:
                    cells = [cell.text.strip() for cell in row.cells]
                    line = " | ".join(cell for cell in cells if cell)
                    if line:
                        chunks.append(line)
            nested_shapes = getattr(shape, "shapes", None)
            if nested_shapes is not None:
                chunks.extend(_pptx_shape_chunks(nested_shapes))
        except Exception as exc:  # noqa: BLE001 - skip one bad shape, keep the rest
            logger.info("pptx shape skipped (%s)", type(exc).__name__)
    return chunks


def _extract_pptx_text(file_bytes: bytes) -> str:
    """Extract slide/title/table text from a .pptx (python-pptx).

    Output is grouped per slide and capped like PDF/DOCX text so it stays
    within the same routing and prompt-size limits. Grouped shapes are
    traversed recursively.
    """
    try:
        from pptx import Presentation
        presentation = Presentation(io.BytesIO(file_bytes))
        slides: list[str] = []
        for index, slide in enumerate(presentation.slides, start=1):
            chunks = _pptx_shape_chunks(slide.shapes)
            if chunks:
                slides.append(f"--- Slide {index} ---\n" + "\n".join(chunks))
        text = "\n\n".join(slides)
    except Exception as exc:
        logger.warning("pptx extraction failed (%s)", type(exc).__name__)
        return ""
    return text.strip()[:DOCX_TEXT_MAX_CHARS]


def _extract_pdf_text(file_bytes: bytes) -> str:
    try:
        reader = pypdf.PdfReader(io.BytesIO(file_bytes))
        pages = [(page.extract_text() or "") for page in reader.pages]
        return "\n".join(pages).strip()
    except Exception as exc:
        logger.warning("pypdf extraction failed: %s", type(exc).__name__)
        return ""


def _resolve_pdf_obj(obj):
    return obj.get_object() if hasattr(obj, "get_object") else obj


def _analyze_pdf(file_bytes: bytes, generation_mode: str = "fast") -> dict:
    """Inspect a PDF's text density and non-decorative images to decide whether
    it requires Gemini's native document/vision route or fast plain-text routing."""
    try:
        reader = pypdf.PdfReader(io.BytesIO(file_bytes))
        page_texts = [(page.extract_text() or "") for page in reader.pages]
        text = "\n".join(page_texts).strip()
        page_count = max(1, len(reader.pages))
        chars_per_page = len(text) / page_count

        # Track large image objects and which pages they appear on so repeated
        # template headers/logos/watermarks across slide decks are ignored.
        image_pages: dict[tuple, set[int]] = defaultdict(set)
        for page_idx, page in enumerate(reader.pages):
            resources = _resolve_pdf_obj(page.get("/Resources"))
            if not isinstance(resources, dict):
                continue
            xobjects = _resolve_pdf_obj(resources.get("/XObject"))
            if not isinstance(xobjects, dict):
                continue
            for ref in xobjects.values():
                obj = _resolve_pdf_obj(ref)
                if not isinstance(obj, dict) or obj.get("/Subtype") != "/Image":
                    continue
                try:
                    width = int(obj.get("/Width", 0) or 0)
                    height = int(obj.get("/Height", 0) or 0)
                except (TypeError, ValueError):
                    width, height = 0, 0
                if width < 250 and height < 250:
                    continue

                raw_stream = getattr(obj, "_data", None)
                if isinstance(raw_stream, (bytes, bytearray)):
                    sig = hashlib.sha256(bytes(raw_stream[:4096])).hexdigest()[:16]
                    key = (width, height, len(raw_stream), sig)
                elif hasattr(ref, "idnum"):
                    key = ("ref", ref.idnum, getattr(ref, "generation", 0))
                else:
                    key = ("obj", id(obj), width, height)
                image_pages[key].add(page_idx)

        has_meaningful_images = any(
            page_count == 1 or len(pages_seen) == 1
            for pages_seen in image_pages.values()
        )
    except Exception as exc:
        logger.warning("pypdf analysis failed: %s", type(exc).__name__)
        return {
            "text": "",
            "page_count": 1,
            "chars_per_page": 0.0,
            "has_meaningful_images": False,
            "use_raw_pdf": True,
        }

    if not text:
        use_raw_pdf = True
    elif generation_mode == "fast":
        use_raw_pdf = chars_per_page < 50
    else:
        use_raw_pdf = (chars_per_page < 150) or has_meaningful_images

    return {
        "text": text,
        "page_count": page_count,
        "chars_per_page": chars_per_page,
        "has_meaningful_images": has_meaningful_images,
        "use_raw_pdf": use_raw_pdf,
    }


# ----------------------------------------------------------- providers
def _gemini_config(
    task: Literal["generation", "grading", "chat"],
    schema: Optional[Type[BaseModel]] = None,
    system_prompt: Optional[str] = None,
    max_output_tokens: Optional[int] = None,
    *,
    model_name: Optional[str] = None,
    generation_mode: str = "fast",
    batch_size: Optional[int] = None,
    temperature: Optional[float] = None,
) -> types.GenerateContentConfig:
    effective_temp = (0.7 if task == "chat" else 0.0) if temperature is None else temperature
    kwargs: dict = dict(temperature=effective_temp)
    if system_prompt is not None:
        kwargs["system_instruction"] = system_prompt
    if max_output_tokens is not None:
        kwargs["max_output_tokens"] = max_output_tokens
    if task == "chat":
        kwargs["thinking_config"] = types.ThinkingConfig(thinking_level=types.ThinkingLevel.LOW)
    elif task == "grading":
        kwargs["thinking_config"] = types.ThinkingConfig(thinking_level=types.ThinkingLevel.MINIMAL)
    elif (
        task == "generation"
        and generation_mode == "complex"
        and "3.8" in (model_name or "")
        and batch_size is not None
        and batch_size <= 10
    ):
        kwargs["thinking_config"] = types.ThinkingConfig(thinking_level=types.ThinkingLevel.MEDIUM)
    else:
        kwargs["thinking_config"] = types.ThinkingConfig(thinking_level=types.ThinkingLevel.LOW)
    if schema is not None:
        kwargs["response_mime_type"] = "application/json"
        kwargs["response_schema"] = schema
    return types.GenerateContentConfig(**kwargs)


async def _call_gemini(
    provider_model: str,
    task: Literal["generation", "grading", "chat"],
    *,
    prompt: Optional[str] = None,
    schema: Optional[Type[BaseModel]] = None,
    file_bytes: Optional[bytes] = None,
    mime_type: Optional[str] = None,
    system_prompt: Optional[str] = None,
    messages: Optional[list[dict]] = None,
    max_output_tokens: Optional[int] = None,
    timeout: float,
    generation_mode: str = "fast",
    batch_size: Optional[int] = None,
    temperature: Optional[float] = None,
):
    client = genai.Client(api_key=settings.GEMINI_API_KEY)
    config = _gemini_config(
        task,
        schema,
        system_prompt,
        max_output_tokens,
        model_name=provider_model,
        generation_mode=generation_mode,
        batch_size=batch_size,
        temperature=temperature,
    )

    if messages is not None:
        contents = [
            types.Content(
                role=("user" if m["role"].lower() == "user" else "model"),
                parts=[types.Part(text=m["content"])],
            )
            for m in messages
        ]
    elif file_bytes:
        contents = [
            types.Part.from_bytes(data=file_bytes, mime_type=mime_type or PDF_MIME),
            types.Part.from_text(text=prompt or ""),
        ]
    else:
        contents = prompt or ""

    def _invoke():
        return client.models.generate_content(
            model=provider_model, contents=contents, config=config
        )

    response = await asyncio.wait_for(asyncio.to_thread(_invoke), timeout=timeout)

    if schema is None:
        return response.text or ""
    parsed = getattr(response, "parsed", None)
    if isinstance(parsed, schema):
        return parsed
    return schema.model_validate_json(response.text or "")


def _openai_client(provider: str, timeout: float) -> AsyncOpenAI:
    if provider == "groq":
        base_url, api_key = "https://api.groq.com/openai/v1", settings.GROQ_API_KEY
    elif provider == "nvidia":
        base_url, api_key = "https://integrate.api.nvidia.com/v1", settings.NVIDIA_API_KEY
    elif provider == "gonkaro":
        base_url, api_key = "https://api.gonkarouter.io/v1", settings.GONKARO_API_KEY
    elif provider == "cerebras":
        base_url = settings.CEREBRAS_BASE_URL or "https://api.cerebras.ai/v1"
        api_key = settings.CEREBRAS_API_KEY
    elif provider == "tokenrouter":
        base_url = settings.TOKENROUTER_BASE_URL or "https://api.tokenrouter.com/v1"
        api_key = settings.TOKENROUTER_API_KEY
    else:
        base_url, api_key = "https://openrouter.ai/api/v1", settings.OPENROUTER_API_KEY
    return AsyncOpenAI(base_url=base_url, api_key=api_key, timeout=timeout, max_retries=0)


def _is_strict_model(provider: str, model: str, task: str = "generation") -> bool:
    if provider == "groq":
        # Groq's strict json_schema grammar measurably inflates output (~1,300
        # vs ~780 completion tokens on a 15-question quiz) and was ~40% slower
        # than json_object in repeated trials. Generation uses the loose path
        # (schema instruction + existing validation/retry); grading keeps
        # strict because its output is tiny and correctness matters more.
        if task == "generation":
            return False
        return model.startswith(("openai/gpt-oss-120b", "openai/gpt-oss-20b"))
    if provider == "cerebras":
        # Same trade-off as Groq: Cerebras' strict grammar slows and inflates
        # generation, but grading output is tiny and benefits from strictness.
        if task == "generation":
            return False
        return model.startswith("gpt-oss")
    return provider == "openrouter"


def _cerebras_reasoning_effort(
    task: str,
    model: str,
    generation_mode: str = "fast",
    batch_size: Optional[int] = None,
) -> str:
    """Mirror _gemini_config's thinking levels via OpenAI's reasoning_effort.

    Only qwen-3.8-27b gets medium thinking for small Complex Mode batches;
    gpt-oss-120b stays low so the fast path is not taxed by extra reasoning.
    """
    if task == "chat":
        return "low"
    if task == "grading":
        return "low"
    if (
        "qwen" in (model or "").lower()
        and generation_mode == "complex"
        and batch_size is not None
        and batch_size <= 10
    ):
        return "medium"
    return "low"


def _openai_reasoning_kwargs(
    provider: str,
    model: str,
    task: str,
    generation_mode: str = "fast",
    batch_size: Optional[int] = None,
) -> dict:
    if provider == "groq" and model.startswith("openai/gpt-oss"):
        return {"reasoning_effort": "low"}
    if provider == "cerebras":
        return {
            "reasoning_effort": _cerebras_reasoning_effort(
                task, model, generation_mode, batch_size
            )
        }
    return {}


def _extra_body(provider: str, model: str = "") -> Optional[dict]:
    if provider == "cerebras":
        # gpt-oss supports hiding reasoning traces; qwen-3.8-27b rejects the
        # "hidden" format with HTTP 400, so only send it for gpt-oss models.
        if model.startswith("gpt-oss"):
            return {"reasoning_format": "hidden"}
        return None
    if provider == "openrouter":
        return {"provider": {"require_parameters": True}}
    return None


def _chat_messages(
    prompt: Optional[str],
    system_prompt: Optional[str],
    history: Optional[list[dict]],
    file_bytes: Optional[bytes],
    mime_type: Optional[str],
    json_object_only: bool = False,
    schema_instruction: Optional[str] = None,
) -> list[dict]:
    messages: list[dict] = []
    if system_prompt:
        messages.append({"role": "system", "content": system_prompt})
    if history:
        for m in history:
            role = "assistant" if m["role"].lower() == "model" else "user"
            messages.append({"role": role, "content": m["content"]})
    if prompt is not None:
        text = prompt + (schema_instruction or "")
        if file_bytes and mime_type in IMAGE_MIMES:
            messages.append({"role": "user", "content": _content_parts(text, file_bytes, mime_type)})
        else:
            messages.append({"role": "user", "content": text})
    return messages


async def _call_openai_compatible(
    provider: str,
    model: str,
    task: Literal["generation", "grading", "chat"],
    *,
    prompt: Optional[str] = None,
    schema: Optional[Type[BaseModel]] = None,
    file_bytes: Optional[bytes] = None,
    mime_type: Optional[str] = None,
    system_prompt: Optional[str] = None,
    messages: Optional[list[dict]] = None,
    max_output_tokens: Optional[int] = None,
    timeout: float,
    temperature: Optional[float] = None,
    generation_mode: str = "fast",
    batch_size: Optional[int] = None,
):
    client = _openai_client(provider, timeout)
    effective_temp = (0.7 if task == "chat" else 0.0) if temperature is None else temperature
    is_vision = bool(file_bytes) and mime_type in IMAGE_MIMES
    # gpt-oss defaults to a "medium" reasoning budget on some hosts. For
    # schema-constrained tasks that reasoning is wasted: measured on a
    # 15-question generation it added ~850 output tokens and doubled latency.
    reasoning_kwargs = _openai_reasoning_kwargs(
        provider, model, task, generation_mode, batch_size
    )
    extra_body = _extra_body(provider, model)

    if schema is not None:
        max_output_tokens = max_output_tokens if max_output_tokens is not None else (
            8192 if task == "generation" else 1024
        )
        if is_vision:
            response_format = {"type": "json_object"}
            instruction = _schema_instruction(schema)
            request_messages = _chat_messages(
                prompt, system_prompt, messages, file_bytes, mime_type, False, instruction
            )
            response = await client.chat.completions.create(
                model=model,
                messages=request_messages,
                response_format=response_format,
                temperature=effective_temp,
                max_tokens=max_output_tokens,
                extra_body=extra_body,
                **reasoning_kwargs,
            )
            text = _strip_fences(response.choices[0].message.content or "")
            return schema.model_validate_json(text)

        if _is_strict_model(provider, model, task):
            strict_schema = strict_json_schema(schema)
            response_format = {
                "type": "json_schema",
                "json_schema": {
                    "name": schema.__name__,
                    "strict": True,
                    "schema": strict_schema,
                },
            }
            request_messages = _chat_messages(
                prompt, system_prompt, messages, None, None
            )
            try:
                response = await client.chat.completions.create(
                    model=model,
                    messages=request_messages,
                    response_format=response_format,
                    temperature=effective_temp,
                    max_tokens=max_output_tokens,
                    extra_body=extra_body,
                    **reasoning_kwargs,
                )
                return schema.model_validate_json(_strip_fences(response.choices[0].message.content or ""))
            except Exception as exc:
                message = str(exc).lower()
                if "json_schema" not in message and "structured" not in message and not isinstance(exc, ValueError):
                    # Not a format rejection; do not burn a fallback call.
                    raise
                # fall through to json_object below
                logger.info("openrouter/%s rejected json_schema; falling back to json_object", model)

        # json_object + schema instruction fallback path
        response_format = {"type": "json_object"}
        instruction = _schema_instruction(schema)
        request_messages = _chat_messages(
            prompt, system_prompt, messages, None, None, True, instruction
        )
        request_kwargs = dict(
            model=model,
            messages=request_messages,
            response_format=response_format,
            temperature=effective_temp,
            max_tokens=max_output_tokens,
            extra_body=extra_body,
            **reasoning_kwargs,
        )
        try:
            response = await client.chat.completions.create(**request_kwargs)
        except Exception as exc:
            # Some hosts (notably individual NVIDIA NIM models) reject
            # json_object mode. Retry once without response_format; the schema
            # instruction embedded in the prompt still constrains the output.
            if not _rejects_response_format(exc):
                raise
            logger.info(
                "%s/%s rejected json_object; retrying without response_format",
                provider,
                model,
            )
            request_kwargs.pop("response_format", None)
            response = await client.chat.completions.create(**request_kwargs)
        return schema.model_validate_json(_strip_fences(response.choices[0].message.content or ""))
    # chat path: free-form, no structured mode
    request_messages = _chat_messages(
        prompt, system_prompt, messages, file_bytes, mime_type, False, None
    )
    response = await client.chat.completions.create(
        model=model,
        messages=request_messages,
        temperature=effective_temp,
        max_tokens=max_output_tokens if max_output_tokens is not None else 1024,
        **reasoning_kwargs,
    )
    return (response.choices[0].message.content or "").strip()


# --------------------------------------------------------- scanned PDF OCR
async def _ocr_image_text(image_bytes: bytes) -> str:
    """Extract text from a single image using a vision-capable provider."""
    # Cerebras qwen-3.8-27b is the preferred OCR provider (verified for vision).
    try:
        result = await _call_openai_compatible(
            "cerebras",
            "qwen-3.8-27b",
            "chat",
            prompt=(
                "Extract all readable text from this image. "
                "Return only the extracted text, with no commentary."
            ),
            file_bytes=image_bytes,
            mime_type="image/png",
            timeout=45.0,
            temperature=0.0,
            generation_mode="fast",
        )
        if isinstance(result, str) and result.strip():
            return result.strip()
    except Exception as exc:  # noqa: BLE001 - try next provider
        logger.info("cerebras OCR failed: %s", type(exc).__name__)
    # TokenRouter is listed as an OCR fallback; its configured model may not
    # support vision, so failures here are expected and non-fatal.
    try:
        result = await _call_openai_compatible(
            "tokenrouter",
            "deepseek/deepseek-v4.1-flash-1017-free",
            "chat",
            prompt=(
                "Extract all readable text from this image. "
                "Return only the extracted text, with no commentary."
            ),
            file_bytes=image_bytes,
            mime_type="image/png",
            timeout=45.0,
            temperature=0.0,
            generation_mode="fast",
        )
        if isinstance(result, str) and result.strip():
            return result.strip()
    except Exception as exc:  # noqa: BLE001 - OCR fallback exhausted
        logger.info("tokenrouter OCR failed: %s", type(exc).__name__)
    return ""


_OCR_CACHE_PATH = Path(__file__).resolve().parents[1] / ".ocr_cache.json"


def _ocr_cache_load() -> dict:
    try:
        return json.loads(_OCR_CACHE_PATH.read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001 - cache is optional
        return {}


def _ocr_cache_save(cache: dict) -> None:
    try:
        _OCR_CACHE_PATH.write_text(
            json.dumps(cache, ensure_ascii=False), encoding="utf-8"
        )
    except Exception:  # noqa: BLE001 - cache write is best-effort
        pass


async def _ocr_scanned_pdf(file_bytes: bytes, max_pages: int = 5) -> str:
    """Render scanned PDF pages to images and OCR them.

    Results are cached by SHA-256 of the file bytes so retries/re-uploads do
    not call the OCR provider again.
    """
    file_hash = hashlib.sha256(file_bytes).hexdigest()
    cache = _ocr_cache_load()
    cached = cache.get(file_hash)
    if isinstance(cached, str) and cached.strip():
        logger.info("OCR cache hit for scanned PDF (%s...)", file_hash[:12])
        return cached

    try:
        import pypdfium2 as pdfium
    except Exception as exc:  # noqa: BLE001 - optional dependency
        logger.warning("pypdfium2 unavailable for scanned-PDF OCR: %s", type(exc).__name__)
        return ""

    try:
        document = pdfium.PdfDocument(file_bytes)
    except Exception as exc:  # noqa: BLE001 - corrupt/unreadable PDF
        logger.warning("could not open scanned PDF for OCR: %s", type(exc).__name__)
        return ""

    pages: list[str] = []
    try:
        page_count = min(len(document), max_pages)
        for index in range(page_count):
            try:
                page = document[index]
                bitmap = page.render(scale=2.0)
                image = bitmap.to_pil()
                buffer = io.BytesIO()
                image.save(buffer, format="PNG")
                text = await _ocr_image_text(buffer.getvalue())
                if text:
                    pages.append(f"--- Page {index + 1} ---\n{text}")
            except Exception as exc:  # noqa: BLE001 - continue with next page
                logger.info("OCR failed on page %d: %s", index + 1, type(exc).__name__)
    finally:
        document.close()

    result = "\n\n".join(pages)
    if result.strip():
        cache[file_hash] = result
        _ocr_cache_save(cache)
    return result


# --------------------------------------------------------- routing
def _route_order(
    is_large_text: bool,
    is_image: bool,
    is_pdf: bool,
    has_pdf_text: bool = False,
) -> list[str]:
    # gonkaro is always last: its GLM model works but is much slower than the
    # other providers, so it is a genuine fallback rather than a peer.
    if is_pdf:
        # Raw/visual PDFs only. Text-based PDFs are extracted to plain text
        # before routing and start at Cerebras, not Gemini.
        if not has_pdf_text:
            return ["gemini"]
        return ["gemini", "openrouter", "groq", "nvidia", "gonkaro"]
    if is_image:
        return ["cerebras", "gemini", "nvidia", "openrouter"]
    if is_large_text:
        return ["cerebras", "tokenrouter", "openrouter", "groq", "nvidia", "gonkaro"]
    # Cerebras is the primary fast/general provider. Groq remains as a fallback
    # (and is cooled down quickly when its key is expired/invalid).
    return ["cerebras", "tokenrouter", "groq", "openrouter", "nvidia", "gonkaro"]


async def _attempt_provider(
    provider: str,
    task: Literal["generation", "grading", "chat"],
    *,
    prompt: Optional[str] = None,
    schema: Optional[Type[BaseModel]] = None,
    file_bytes: Optional[bytes] = None,
    mime_type: Optional[str] = None,
    system_prompt: Optional[str] = None,
    messages: Optional[list[dict]] = None,
    max_output_tokens: Optional[int] = None,
    pdf_text: Optional[str] = None,
    generation_mode: str = "fast",
    batch_size: Optional[int] = None,
    timeout_cap: Optional[float] = None,
    temperature: Optional[float] = None,
):
    is_image = bool(file_bytes) and mime_type in IMAGE_MIMES

    def _effective_timeout(provider_name: str) -> float:
        base_timeout = _timeout_for(provider_name, task, generation_mode)
        return min(base_timeout, timeout_cap) if timeout_cap is not None else base_timeout

    def _prompt_for(provider_name: str) -> str:
        if task == "chat":
            return prompt or ""
        if mime_type == PDF_MIME and pdf_text is not None:
            text_chunk = (
                pdf_text[:MAX_TEXT_CHARS_ROUTING]
                if provider_name == "groq" and len(pdf_text) > MAX_TEXT_CHARS_ROUTING
                else pdf_text
            )
            return f"{prompt}\n\nSOURCE MATERIAL:\n{text_chunk}"
        return prompt or ""

    if provider == "gemini":
        if not has_usable_key(settings.GEMINI_API_KEY):
            logger.info("llm_router skip gemini: GEMINI_API_KEY not configured")
            return None, "gemini key not configured"
        base_models = list(GEMINI_MODELS[task])
        if task == "generation" and generation_mode == "complex":
            models = sorted(base_models, key=lambda m: (0 if "3.8" in m else 1))
        else:
            models = base_models
        timeout = _effective_timeout(provider)
        return (
            lambda model: _call_gemini(
                model,
                task,
                prompt=prompt,
                schema=schema,
                file_bytes=file_bytes,
                mime_type=mime_type,
                system_prompt=system_prompt,
                messages=messages,
                max_output_tokens=max_output_tokens,
                timeout=timeout,
                generation_mode=generation_mode,
                batch_size=batch_size,
                temperature=temperature,
            ),
            models,
        )

    if provider == "groq":
        if not has_usable_key(settings.GROQ_API_KEY):
            logger.info("llm_router skip groq: GROQ_API_KEY not configured")
            return None, "groq key not configured"
        if is_image:
            return None, "groq models do not support this image input"
        if mime_type == PDF_MIME and not pdf_text:
            return None, "pdf requires native document support"
        models = GROQ_MODELS[task]
        timeout = _effective_timeout(provider)
        effective_prompt = _prompt_for("groq")
        return (
            lambda model: _call_openai_compatible(
                provider,
                model,
                task,
                prompt=effective_prompt if task != "chat" else None,
                schema=schema,
                file_bytes=None,
                mime_type=None,
                system_prompt=system_prompt,
                messages=messages,
                max_output_tokens=max_output_tokens,
                timeout=timeout,
                temperature=temperature,
            ),
            models,
        )

    if provider == "nvidia":
        if not has_usable_key(settings.NVIDIA_API_KEY):
            logger.info("llm_router skip nvidia: NVIDIA_API_KEY not configured")
            return None, "nvidia key not configured"
        if mime_type == PDF_MIME and not pdf_text:
            return None, "pdf requires native document support"
        models = NVIDIA_MODELS["vision"] if is_image else NVIDIA_MODELS[task]
        timeout = _effective_timeout(provider)
        effective_prompt = _prompt_for("nvidia")
        return (
            lambda model: _call_openai_compatible(
                provider,
                model,
                task,
                prompt=effective_prompt if task != "chat" else None,
                schema=schema,
                file_bytes=file_bytes if is_image else None,
                mime_type=mime_type if is_image else None,
                system_prompt=system_prompt,
                messages=messages,
                max_output_tokens=max_output_tokens,
                timeout=timeout,
                temperature=temperature,
            ),
            models,
        )

    if provider == "gonkaro":
        if not has_usable_key(settings.GONKARO_API_KEY):
            logger.info("llm_router skip gonkaro: GONKARO_API_KEY not configured")
            return None, "gonkaro key not configured"
        if mime_type == PDF_MIME and not pdf_text:
            return None, "pdf requires native document support"
        models = GONKARO_MODELS[task]
        timeout = _effective_timeout(provider)
        effective_prompt = _prompt_for("gonkaro")
        return (
            lambda model: _call_openai_compatible(
                provider,
                model,
                task,
                prompt=effective_prompt if task != "chat" else None,
                schema=schema,
                file_bytes=file_bytes if is_image else None,
                mime_type=mime_type if is_image else None,
                system_prompt=system_prompt,
                messages=messages,
                max_output_tokens=max_output_tokens,
                timeout=timeout,
                temperature=temperature,
            ),
            models,
        )

    if provider == "openrouter":
        if not has_usable_key(settings.OPENROUTER_API_KEY):
            logger.info("llm_router skip openrouter: OPENROUTER_API_KEY not configured")
            return None, "openrouter key not configured"
        if mime_type == PDF_MIME and not pdf_text:
            return None, "pdf requires native document support"
        models = OPENROUTER_MODELS["vision"] if is_image else OPENROUTER_MODELS["general"]
        timeout = _effective_timeout(provider)
        effective_prompt = _prompt_for("openrouter")
        return (
            lambda model: _call_openai_compatible(
                provider,
                model,
                task,
                prompt=effective_prompt if task != "chat" else None,
                schema=schema,
                file_bytes=file_bytes if is_image else None,
                mime_type=mime_type if is_image else None,
                system_prompt=system_prompt,
                messages=messages,
                max_output_tokens=max_output_tokens,
                timeout=timeout,
                temperature=temperature,
            ),
            models,
        )

    if provider == "cerebras":
        if not has_usable_key(settings.CEREBRAS_API_KEY):
            logger.info("llm_router skip cerebras: CEREBRAS_API_KEY not configured")
            return None, "cerebras key not configured"
        if mime_type == PDF_MIME and not pdf_text:
            return None, "pdf requires native document support"
        models = CEREBRAS_MODELS["vision"] if is_image else CEREBRAS_MODELS[task]
        timeout = _effective_timeout(provider)
        effective_prompt = _prompt_for("cerebras")
        return (
            lambda model: _call_openai_compatible(
                provider,
                model,
                task,
                prompt=effective_prompt if task != "chat" else None,
                schema=schema,
                file_bytes=file_bytes if is_image else None,
                mime_type=mime_type if is_image else None,
                system_prompt=system_prompt,
                messages=messages,
                max_output_tokens=max_output_tokens,
                timeout=timeout,
                temperature=temperature,
                generation_mode=generation_mode,
                batch_size=batch_size,
            ),
            models,
        )

    if provider == "tokenrouter":
        if not has_usable_key(settings.TOKENROUTER_API_KEY):
            logger.info("llm_router skip tokenrouter: TOKENROUTER_API_KEY not configured")
            return None, "tokenrouter key not configured"
        if is_image:
            return None, "tokenrouter model does not support image input"
        if mime_type == PDF_MIME and not pdf_text:
            return None, "pdf requires native document support"
        models = TOKENROUTER_MODELS[task]
        timeout = _effective_timeout(provider)
        effective_prompt = _prompt_for("tokenrouter")
        return (
            lambda model: _call_openai_compatible(
                provider,
                model,
                task,
                prompt=effective_prompt if task != "chat" else None,
                schema=schema,
                file_bytes=None,
                mime_type=None,
                system_prompt=system_prompt,
                messages=messages,
                max_output_tokens=max_output_tokens,
                timeout=timeout,
                temperature=temperature,
                generation_mode=generation_mode,
                batch_size=batch_size,
            ),
            models,
        )

    return None, f"unknown provider {provider}"


async def generate_structured(
    prompt: str,
    schema: Type[BaseModel],
    *,
    task: Literal["generation", "grading"],
    file_bytes: Optional[bytes] = None,
    mime_type: Optional[str] = None,
    system_prompt: Optional[str] = None,
    generation_mode: str = "fast",
    batch_size: Optional[int] = None,
    temperature: Optional[float] = None,
) -> BaseModel:
    if not isinstance(schema, type) or not issubclass(schema, BaseModel):
        raise TypeError("schema must be a Pydantic BaseModel subclass")

    is_image = bool(file_bytes) and mime_type in IMAGE_MIMES
    is_pdf = bool(file_bytes) and mime_type == PDF_MIME
    is_word = bool(file_bytes) and mime_type == DOCX_MIME
    is_presentation = bool(file_bytes) and mime_type == PPTX_MIME
    is_large_text = (not file_bytes) and len(prompt) > MAX_TEXT_CHARS_ROUTING

    pdf_text: Optional[str] = None
    pdf_chars_per_page: Optional[float] = None
    if is_word or is_presentation:
        # .docx/.pptx are text-based: extract once and take the same fast
        # plain-text route as text PDFs (Cerebras first).
        office_text = _extract_docx_text(file_bytes) if is_word else _extract_pptx_text(file_bytes)
        logger.info("llm_router office text extracted (%d chars)", len(office_text))
        if office_text:
            prompt = f"SOURCE MATERIAL:\n{office_text}\n\n--- END OF SOURCE MATERIAL ---\n\n{prompt}"
        file_bytes = None
        mime_type = None
        is_large_text = len(prompt) > MAX_TEXT_CHARS_ROUTING
    if is_pdf:
        pdf_info = _analyze_pdf(file_bytes, generation_mode)
        extracted_text = pdf_info["text"]
        pdf_chars_per_page = pdf_info["chars_per_page"]
        if not pdf_info["use_raw_pdf"] and extracted_text:
            # Text-based PDFs are far faster as plain text: Cerebras and the
            # other text providers can read the extracted text directly, and
            # we avoid shipping the binary document when no meaningful
            # visuals require vision.
            prompt = f"{prompt}\n\nSOURCE MATERIAL:\n{extracted_text}"
            file_bytes = None
            mime_type = None
            is_pdf = False
            pdf_text = extracted_text
            is_large_text = len(prompt) > MAX_TEXT_CHARS_ROUTING
        else:
            # Visual/scanned PDF: send raw PDF to Gemini first, but keep any
            # meaningful extracted text (>= 40 chars/page) for plain-text
            # fallback. Per-page density avoids watermarks/footers hiding a
            # scanned document behind a handful of repeated tokens.
            pdf_text = (
                extracted_text
                if pdf_chars_per_page >= PDF_OCR_MIN_CHARS_PER_PAGE
                else None
            )

    notes: list[str] = []
    last_error: Optional[BaseException] = None
    has_pdf_text = bool(
        pdf_text
        and pdf_chars_per_page is not None
        and pdf_chars_per_page >= PDF_OCR_MIN_CHARS_PER_PAGE
    )

    if pdf_text is not None and not is_pdf:
        logger.info(
            "llm_router pdf text extracted (%d chars) -> routing as plain text",
            len(pdf_text),
        )

    deadline = (
        time.monotonic() + OVERALL_GENERATION_DEADLINE
        if task == "generation"
        else None
    )

    async def run_route(route_list: list[str]):
        nonlocal last_error
        for provider in route_list:
            remaining: Optional[float] = None
            if deadline is not None:
                remaining = deadline - time.monotonic()
                if remaining <= 0.5:
                    notes.append("overall deadline exceeded")
                    break
            attempt, models = await _attempt_provider(
                provider,
                task,
                prompt=prompt,
                schema=schema,
                file_bytes=file_bytes,
                mime_type=mime_type,
                system_prompt=system_prompt,
                pdf_text=pdf_text,
                generation_mode=generation_mode,
                batch_size=batch_size,
                timeout_cap=remaining,
                temperature=temperature,
            )
            if attempt is None:
                continue
            for model in models:
                if deadline is not None:
                    remaining = deadline - time.monotonic()
                    if remaining <= 0.5:
                        notes.append("overall deadline exceeded")
                        break
                if await _is_cooldown(provider, model):
                    logger.info("llm_router skip %s:%s (on cooldown)", provider, model)
                    notes.append(f"{provider}:{model} cooldown")
                    continue
                try:
                    logger.info("llm_router attempt %s:%s (task=%s)", provider, model, task)
                    started = time.perf_counter()
                    if remaining is not None:
                        result = await asyncio.wait_for(attempt(model), timeout=remaining)
                    else:
                        result = await attempt(model)
                    logger.info(
                        "llm_router success %s:%s (task=%s) in %.1fs",
                        provider, model, task, time.perf_counter() - started,
                    )
                    return result
                except asyncio.TimeoutError as exc:
                    last_error = exc
                    await _mark_cooldown(provider, model, exc)
                    notes.append(f"{provider}:{model} timeout")
                except Exception as exc:
                    last_error = exc
                    kind = _classify(exc)
                    if kind == "auth":
                        for m in models:
                            await _mark_cooldown(provider, m, exc)
                        notes.append(f"{provider}:{model} failed (auth)")
                        break
                    if _should_set_cooldown(exc):
                        await _mark_cooldown(provider, model, exc)
                    notes.append(f"{provider}:{model} failed ({kind})")
            if deadline is not None and (deadline - time.monotonic()) <= 0.5:
                break

        logger.warning("llm_router exhausted for task=%s; notes=%s", task, notes)
        raise LLMRouterError(
            f"All providers failed to produce a response for task '{task}'. "
            + ("; ".join(notes) if notes else "no configured provider keys.")
        ) from last_error

    # Scanned/raw PDFs: try Gemini's native PDF support first. If it fails
    # (e.g. rate limit), OCR the pages with Cerebras vision and continue
    # through the normal text provider chain.
    is_scanned_pdf = is_pdf and not has_pdf_text
    if is_scanned_pdf:
        try:
            return await run_route(["gemini"])
        except LLMRouterError as gemini_err:
            ocr_text = await _ocr_scanned_pdf(file_bytes)
            if ocr_text and ocr_text.strip():
                prompt = f"{prompt}\\n\\nSOURCE MATERIAL:\\n{ocr_text}"
                pdf_text = ocr_text
                is_pdf = False
                is_large_text = len(prompt) > MAX_TEXT_CHARS_ROUTING
                has_pdf_text = True
                file_bytes = None
                mime_type = None
            else:
                raise gemini_err

    route = _route_order(is_large_text, is_image, is_pdf, has_pdf_text=has_pdf_text)
    return await run_route(route)


async def generate_chat(
    messages: list[dict],
    *,
    system_prompt: str,
    max_output_tokens: int = 1024,
) -> str:
    total_chars = sum(len(str(m.get("content", ""))) for m in messages) + len(system_prompt)
    is_large_text = total_chars > MAX_TEXT_CHARS_ROUTING

    last_error: Optional[BaseException] = None
    notes: list[str] = []

    for provider in _route_order(is_large_text, False, False):
        attempt, models = await _attempt_provider(
            provider,
            "chat",
            prompt=None,
            messages=messages,
            system_prompt=system_prompt,
            max_output_tokens=max_output_tokens,
        )
        if attempt is None:
            continue
        for model in models:
            if await _is_cooldown(provider, model):
                logger.info("llm_router chat skip %s:%s (on cooldown)", provider, model)
                notes.append(f"{provider}:{model} cooldown")
                continue
            try:
                logger.info("llm_router chat attempt %s:%s", provider, model)
                started = time.perf_counter()
                reply = await attempt(model)
                logger.info(
                    "llm_router chat success %s:%s in %.1fs",
                    provider, model, time.perf_counter() - started,
                )
                return reply
            except asyncio.TimeoutError as exc:
                last_error = exc
                await _mark_cooldown(provider, model, exc)
                notes.append(f"{provider}:{model} timeout")
            except Exception as exc:
                last_error = exc
                kind = _classify(exc)
                if kind == "auth":
                    # A bad key affects every model on this provider; cool the
                    # whole provider down and move on instead of retrying it.
                    for m in models:
                        await _mark_cooldown(provider, m, exc)
                    notes.append(f"{provider}:{model} failed (auth)")
                    break
                await _mark_cooldown(provider, model, exc)
                notes.append(f"{provider}:{model} failed ({kind})")

    logger.warning("llm_router chat exhausted; notes=%s", notes)
    raise LLMRouterError(
        "Hero Bot could not reach any LLM provider. " + ("; ".join(notes) if notes else "no keys configured.")
    ) from last_error

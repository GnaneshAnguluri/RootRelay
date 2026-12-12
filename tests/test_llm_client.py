from __future__ import annotations

import json
from types import SimpleNamespace
from unittest.mock import patch

import pytest

from backend.agent.llm import (
    DEFAULT_GEMINI_MODEL,
    FALLBACK_GEMINI_MODEL,
    GEMINI_OPENAI_BASE_URL,
    LLMFailSafeError,
    RootRelayLLMClient,
    clear_gemini_model_cache,
)


@pytest.fixture(autouse=True)
def _reset_gemini_model_cache():
    clear_gemini_model_cache()
    yield
    clear_gemini_model_cache()
from backend.agent.schemas import ToolPlanOutput
from backend.evidence.schema import EvidenceRecord


def _sample_record() -> EvidenceRecord:
    return EvidenceRecord(
        id="EV-001",
        incident_id="INC-0001",
        tool="get_alerts",
        args={"since": "15m"},
        collected_at="2026-12-11T12:00:00Z",
        status="ok",
        summary="1 active alert: Checkout500Spike",
        facts={"alert_count": 1},
        excerpt=[],
        untrusted=False,
    )


def test_gemini_env_key_auto_detected(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "AIzaFakeGeminiKey123")
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    monkeypatch.delenv("LLM_BASE_URL", raising=False)
    monkeypatch.delenv("LLM_MODEL", raising=False)
    monkeypatch.setenv("LLM_PROVIDER", "auto")

    client = RootRelayLLMClient()
    assert client.uses_live_llm is True
    assert client.is_gemini is True
    assert client.base_url == GEMINI_OPENAI_BASE_URL
    assert client.model == DEFAULT_GEMINI_MODEL
    assert client.mode_label == f"gemini:{DEFAULT_GEMINI_MODEL}"


def test_aiza_key_in_llm_api_key_auto_routes_to_gemini(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setenv("LLM_API_KEY", "AIzaKeyInGenericVar")
    monkeypatch.setenv("LLM_BASE_URL", "https://api.openai.com/v1")
    monkeypatch.setenv("LLM_MODEL", "gpt-4o-mini")
    monkeypatch.setenv("LLM_PROVIDER", "auto")

    client = RootRelayLLMClient()
    assert client.is_gemini is True
    assert client.base_url == GEMINI_OPENAI_BASE_URL
    assert client.model == DEFAULT_GEMINI_MODEL


def test_custom_truefoundry_gateway_overrides_gemini(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "AIzaShouldNotOverride")
    monkeypatch.setenv("LLM_API_KEY", "tf-token-abc")
    monkeypatch.setenv("LLM_BASE_URL", "https://gateway.truefoundry.example/v1")
    monkeypatch.setenv("LLM_MODEL", "gemini-2.5-pro")
    monkeypatch.setenv("LLM_PROVIDER", "auto")

    client = RootRelayLLMClient()
    assert client.is_gemini is False
    assert client.base_url == "https://gateway.truefoundry.example/v1"
    assert client.model == "gemini-2.5-pro"
    assert client.mode_label == "openai-compatible:gemini-2.5-pro"


def test_tool_plan_normalizes_enough_evidence_tool_name():
    out = ToolPlanOutput(decision="call_tool", tool="enough_evidence", args={}, reason="done")
    assert out.decision == "enough_evidence"
    assert out.tool is None


def test_structured_call_retries_once_and_fails_safe(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "AIzaKey1,AIzaKey2")
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    monkeypatch.delenv("LLM_BASE_URL", raising=False)
    monkeypatch.setenv("LLM_PROVIDER", "auto")

    calls: list[dict] = []

    class FakeCompletions:
        def create(self, **kwargs):
            calls.append(kwargs)
            content = json.dumps(
                {"decision": "call_tool", "tool": "get_metrics", "args": {"window": "10m"}, "reason": "Check metrics"}
            )
            if len(calls) == 1:
                content = "not-json"
            return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=content))])

    fake_openai = SimpleNamespace(chat=SimpleNamespace(completions=FakeCompletions()))
    client = RootRelayLLMClient()
    with patch("backend.agent.llm.OpenAI", return_value=fake_openai):
        plan = client.plan_next_tool({"name": "Checkout500Spike"}, [_sample_record()], 1, 8)
    assert plan.tool == "get_metrics"
    assert len(calls) == 2

    # Both attempts fail -> raises LLMFailSafeError
    class AlwaysBadCompletions:
        def create(self, **kwargs):
            return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content="bad"))])

    bad_openai = SimpleNamespace(chat=SimpleNamespace(completions=AlwaysBadCompletions()))
    with patch("backend.agent.llm.OpenAI", return_value=bad_openai):
        with pytest.raises(LLMFailSafeError):
            client.plan_next_tool({"name": "Checkout500Spike"}, [_sample_record()], 1, 8)


def test_hydrogen_falls_back_to_3_8_flash_in_test_connection(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "AIzaFakeHydrogenTest1")
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    monkeypatch.delenv("LLM_BASE_URL", raising=False)
    monkeypatch.setenv("GEMINI_MODEL", "gemini-4-hydrogen")
    monkeypatch.setenv("LLM_PROVIDER", "auto")

    seen_models: list[str] = []

    class FallbackCompletions:
        def create(self, **kwargs):
            seen_models.append(kwargs["model"])
            if kwargs["model"] == DEFAULT_GEMINI_MODEL:
                raise RuntimeError("Error code: 404 - models/gemini-4-hydrogen is not found")
            return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content='{"ok": true}'))])

    fake_openai = SimpleNamespace(chat=SimpleNamespace(completions=FallbackCompletions()))
    client = RootRelayLLMClient()
    assert client.model == DEFAULT_GEMINI_MODEL
    with patch("backend.agent.llm.OpenAI", return_value=fake_openai):
        res = client.test_connection()

    assert res["ok"] is True
    assert res["model"] == FALLBACK_GEMINI_MODEL
    assert seen_models == [DEFAULT_GEMINI_MODEL, FALLBACK_GEMINI_MODEL]
    # Cached for subsequent instances with the same key/base
    assert RootRelayLLMClient().model == FALLBACK_GEMINI_MODEL
    assert RootRelayLLMClient().mode_label == f"gemini:{FALLBACK_GEMINI_MODEL}"


def test_hydrogen_falls_back_to_3_8_flash_in_structured_call(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "AIzaFakeHydrogenTest2")
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    monkeypatch.delenv("LLM_BASE_URL", raising=False)
    monkeypatch.delenv("GEMINI_MODEL", raising=False)
    monkeypatch.setenv("LLM_PROVIDER", "auto")

    seen_models: list[str] = []

    class FallbackStructured:
        def create(self, **kwargs):
            seen_models.append(kwargs["model"])
            if kwargs["model"] == DEFAULT_GEMINI_MODEL:
                raise RuntimeError("404 model gemini-4-hydrogen not supported")
            content = json.dumps(
                {"decision": "call_tool", "tool": "get_metrics", "args": {"window": "10m"}, "reason": "Check metrics"}
            )
            return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=content))])

    fake_openai = SimpleNamespace(chat=SimpleNamespace(completions=FallbackStructured()))
    client = RootRelayLLMClient()
    with patch("backend.agent.llm.OpenAI", return_value=fake_openai):
        plan = client.plan_next_tool({"name": "Checkout500Spike"}, [_sample_record()], 1, 8)

    assert plan.tool == "get_metrics"
    assert seen_models == [DEFAULT_GEMINI_MODEL, FALLBACK_GEMINI_MODEL]
    assert client.model == FALLBACK_GEMINI_MODEL

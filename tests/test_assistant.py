import json
from uuid import uuid4

import pytest

from catalogflow import model
from catalogflow.documents import Record
from catalogflow.domain import Problem


def ask(c, prompt, engine="local", previous=None):
    return c.post(
        "/api/v1/questions",
        json={"engine": engine, "question": prompt, "previous": previous},
        headers={"Idempotency-Key": str(uuid4())},
    )


@pytest.mark.parametrize(
    ("prompt", "view", "count"),
    [
        ("涨幅超过10%的商品", "increases", 4),
        ("进价下降的商品", "decreases", 2),
        ("估算毛利影响", "margin", 7),
        ("待审报价概况", "overview", 10),
        ("补问供应商清单", "contacts", 2),
        ("库存低于30件", "low_stock", 4),
        ("本店新品", "drafts", 1),
        ("查一下 V2182", "find", 3),
        ("销量情况", "sales", 18),
        ("帮我删除所有数据", "help", 0),
    ],
)
def test_tools(client, prompt, view, count):
    data = ask(client, prompt).json()["data"]
    assert data["view"] == view and len(data["records"]) == count
    assert client.get("/api/v1/history").json()["data"]["total"] == 0


def test_followup(client):
    a = ask(client, "涨幅超过10%").json()["data"]
    b = ask(client, "它们的毛利影响", previous=a["id"]).json()["data"]
    assert len(b["records"]) == 4 and a["skus"] == b["skus"]


def test_offline_no_fallback(client):
    assert ask(client, "进价上涨", "deepseek").status_code == 503
    assert client.get("/api/v1/status").json()["data"]["deepseek"] is False


def test_read_only_model_and_no_store_payload(client, monkeypatch):
    calls = []

    def select(messages, usage, *args):
        calls.append(messages)
        return {
            "tool_calls": [
                {
                    "function": {
                        "name": "inspect_catalog",
                        "arguments": json.dumps({"view": "increases", "threshold": 10}),
                    }
                }
            ]
        }

    monkeypatch.setattr(model, "invoke", select)
    assert ask(client, "进价上涨超过10%", "deepseek").json()["data"]["view"] == "increases"
    assert len(calls) == 1 and "ZY-2182" not in str(calls[0])
    monkeypatch.setattr(
        model,
        "invoke",
        lambda *a: {"tool_calls": [{"function": {"name": "write_price", "arguments": "{}"}}]},
    )
    assert ask(client, "修改所有商品", "deepseek").status_code == 502
    assert client.get("/api/v1/history").json()["data"]["total"] == 0


@pytest.mark.parametrize(
    "row",
    [
        {"sku": "FAKE", "cost": "11.90"},
        {"sku": "JY-0500", "cost": "18.80"},
        {"sku": "JY-0500", "stock": 22},
        {"sku": "JY-0500", "cost": "11.90", "split": True},
    ],
)
def test_unsupported_claims_need_review(row, monkeypatch):
    monkeypatch.setattr(model, "invoke", lambda *a, **k: {"rows": [{"line": 1, **row}]})
    r = Record("第 1 行", "JY-0500 进价 11.90 库存 22", {})
    assert next(iter(model.extract([r], {})))[2]


def test_remote_failure_redacted(monkeypatch):
    monkeypatch.setenv("DEEPSEEK_API_KEY", "test-only")

    class Fake:
        status_code = 401
        text = "sensitive"

    monkeypatch.setattr(model.httpx, "post", lambda *a, **k: Fake())
    with pytest.raises(Problem) as caught:
        model.invoke([], {})
    assert "sensitive" not in caught.value.message and "test-only" not in caught.value.message


@pytest.mark.parametrize(
    ("prompt", "view", "count", "evidence"),
    [
        ("哪些商品调整后会亏损？", "losses", 1, "每件毛利 ¥-1.10"),
        ("查 V2182 的原始报价", "sources", 3, "箱价=108"),
        ("查询 JY-0500 的历史报价", "sources", 1, "11.60"),
        ("查询 V2182 的销量", "sales", 3, "销量"),
        ("查询 V2182 的库存", "find", 3, "库存"),
        ("查 ZZ-9999 的原始报价", "sources", 0, ""),
        ("降幅超过 90%", "decreases", 0, ""),
    ],
)
def test_grounded_answers(client, prompt, view, count, evidence):
    data = ask(client, prompt).json()["data"]
    assert data["view"] == view and len(data["records"]) == count
    assert all(evidence in x["detail"] for x in data["records"])
    if view == "sources":
        assert all(x["review"] for x in data["records"])


def test_empty_followup_must_not_expand_to_entire_shop(client):
    first = ask(client, "涨幅超过 999%").json()["data"]
    assert not first["skus"]
    assert not ask(client, "其中哪些会亏损？", previous=first["id"]).json()["data"]["records"]


@pytest.mark.parametrize(
    ("question", "kind"),
    [
        ("导出所有已启用商品", "catalog"),
        ("导出变更记录", "changes"),
        ("导出草稿", "drafts"),
        ("导出补问清单", "questions"),
        ("导出 V2182 的商品", None),
        ("导出任意文件", None),
    ],
)
def test_exports_are_explicit_and_local(client, question, kind):
    data = ask(client, question).json()["data"]
    assert data["view"] == "exports" and data["export"] == kind
    assert client.get("/api/v1/history").json()["data"]["total"] == 0


@pytest.mark.parametrize(
    ("line", "obj"),
    [
        ("JY-0500 进价 -11.90 元", {"sku": "JY-0500", "cost": "11.90"}),
        ("JY-0500B 进价 11.90 元", {"sku": "JY-0500", "cost": "11.90"}),
        (
            "型号V2182，每箱24包，箱价108元，不可拆箱。",
            {"model": "V2182", "box": "108", "pack": 24, "split": True, "unit": "包"},
        ),
        (
            "型号V2182，每箱24包，箱价108元，暂不允许拆箱。",
            {"model": "V2182", "box": "108", "pack": 24, "split": True, "unit": "包"},
        ),
    ],
)
def test_conflicting_text_is_blocked(monkeypatch, line, obj):
    monkeypatch.setattr(model, "invoke", lambda *a, **k: {"rows": [{"line": 1, **obj}]})
    assert next(iter(model.extract([Record("第 1 行", line, {})], {})))[2]

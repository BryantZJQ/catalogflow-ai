from concurrent.futures import ThreadPoolExecutor
from datetime import date
from io import BytesIO
from uuid import uuid4

import pytest
from openpyxl import load_workbook

from catalogflow.demo import to_xlsx

BASE = "/api/v1/"


def get(c, path, space="demo"):
    r = c.get(BASE + path, headers={"X-Workspace": space})
    assert r.status_code == 200
    assert r.json()["code"] == 0
    return r.json()["data"]


def post(c, path, key=None, space="demo", **kwargs):
    return c.post(
        BASE + path, headers={"X-Workspace": space, "Idempotency-Key": key or str(uuid4())}, **kwargs
    )


def rows(c, space="demo"):
    return get(c, "reviews?pageSize=100", space)["items"]


def items(c, space="demo"):
    return {p["sku"]: p for p in get(c, "products?pageSize=100", space)["items"]}


def bysku(c, sku):
    return next(x for x in rows(c) if x["old"] and x["old"]["sku"] == sku)


def approve(c, row, key=None, **extra):
    return post(
        c, "reviews/decisions", key, json={"decisions": [{"action": "approve", "id": row["id"], **extra}]}
    )


def import_file(c, name, data, space="demo", path="imports", engine="local"):
    return post(
        c,
        path,
        space=space,
        files={"files" if path == "imports" else "file": (name, data)},
        data={"vendor": "样例公司", "engine": engine},
    )


def test_seed(client):
    assert get(client, "products")["total"] == 18
    assert get(client, "products?page=2&pageSize=10")["items"][0]["sku"] == "ZY-0100"
    assert get(client, "reviews")["total"] == 12
    assert get(client, "products", "local")["total"] == 0
    assert bysku(client, "ZY-2182-03")["changes"] == {"cost": 1350}
    assert bysku(client, "ZY-2182-18")["changes"] == {"cost": 8100}
    assert bysku(client, "ZY-2182-48")["kind"] == "blocked"
    assert bysku(client, "JY-2100")["changes"] == {"cost": 3120}


def test_atomic_idempotent_versioned_update_and_undo(client):
    r, b = bysku(client, "ZY-2182-03"), bysku(client, "ZY-2182-48")
    k = "approval-A"
    res = post(
        client,
        "reviews/decisions",
        json={"decisions": [{"id": x["id"], "action": "approve"} for x in [r, b]]},
    )
    assert res.status_code == 400
    assert items(client)["ZY-2182-03"]["cost"] == 900 and get(client, "history")["total"] == 0
    old_sales = get(client, "analytics")
    result = approve(client, r, k)
    assert result.status_code == 200
    assert approve(client, r, k).json() == result.json()
    assert approve(client, b, k).status_code == 409
    assert approve(client, r).status_code == 409
    assert get(client, "analytics") == old_sales
    product = items(client)["ZY-2182-03"]
    assert (product["revision"], product["cost"], product["price"]) == (2, 1350, 1590)
    history = get(client, "history")
    assert history["total"] == 1
    path = "history/" + history["items"][0]["id"] + "/reversals"
    assert post(client, path, json={"version": 1}).status_code == 409
    assert post(client, path, json={"version": 2}).status_code == 200
    assert post(client, path, json={"version": 2}).status_code == 409
    product = items(client)["ZY-2182-03"]
    assert (product["revision"], product["cost"]) == (3, 900)
    assert get(client, "history")["total"] == 2


def test_simultaneous_replay(client):
    r = bysku(client, "ZY-2182-03")
    with ThreadPoolExecutor(5) as t:
        results = list(t.map(lambda _: approve(client, r, "same-write").status_code, range(5)))
    assert results == [200] * 5
    assert get(client, "history")["total"] == 1


def test_loss_requires_specific_ack_and_no_batch(client):
    row = bysku(client, "ZY-2182-18")
    other = bysku(client, "ZY-2182-03")
    assert approve(client, row).status_code == 409
    assert (
        post(
            client,
            "reviews/decisions",
            json={
                "decisions": [
                    {"action": "approve", "id": r["id"], "acceptLoss": True} for r in [other, row]
                ]
            },
        ).status_code
        == 409
    )
    assert approve(client, row, acceptLoss=True).status_code == 200
    assert items(client)["ZY-2182-03"]["cost"] == 900


def test_cross_batch_conflict_and_stale(client):
    data = "商品编码,进价\nXY-0500,11.70"
    assert import_file(client, "overlap.csv", data).status_code == 201
    new, old = [x for x in rows(client) if (x.get("old") or {}).get("sku") == "XY-0500"]
    assert approve(client, old).status_code == 409
    assert (
        post(
            client,
            "reviews/decisions",
            json={
                "decisions": [
                    {
                        "id": new["id"],
                        "action": "correct",
                        "sku": "XY-0500",
                        "cost": 1170,
                        "version": 1,
                        "reason": "核对原件",
                    }
                ]
            },
        ).status_code
        == 200
    )
    assert approve(client, old).status_code == 409
    assert items(client)["XY-0500"]["cost"] == 1170


def test_duplicate_in_upload(client):
    table = "商品编码,进价\nQJ-0004,3.12\nQJ-0004,3.20"
    r = import_file(client, "overlap.csv", table)
    assert r.status_code == 201 and r.json()["data"]["blocked"] == 2


def test_inspection_and_draft(client):
    r = next(x for x in rows(client) if x["kind"] == "new")
    draft = post(client, "reviews/" + r["id"] + "/descriptions", json={}).json()["data"]
    assert "白茶" in draft["description"]
    payload = {
        "id": r["id"],
        "action": "create",
        "item": {
            "name": "白茶沐浴露",
            "sku": "new3",
            "status": "active",
            "spec": "白茶 350ml",
            "cost": 1500,
            "price": 2990,
        },
    }
    assert post(client, "reviews/decisions", json={"decisions": [payload]}).status_code == 200
    assert items(client)["NEW3"]["status"] == "draft"
    assert post(client, "products/NEW3/activations", json={"version": 1}).status_code == 200
    assert items(client)["NEW3"]["status"] == "active"
    assert post(client, "products/NEW3/activations", json={"version": 1}).status_code == 409
    assert get(client, "history", "local")["total"] == 0


def test_alias_is_explicit_and_scoped(client):
    data = "商品名称,进价\n小店专属柠香液,10.00"
    r = import_file(client, "q.csv", data)
    assert r.status_code == 201
    rec = rows(client)[0]
    payload = {
        "id": rec["id"],
        "action": "correct",
        "sku": "JY-1200",
        "version": 1,
        "reason": "店长核对",
        "cost": 1000,
        "remember": True,
    }
    assert post(client, "reviews/decisions", json={"decisions": [payload]}).status_code == 200
    assert import_file(client, "q2.csv", data.replace("10.00", "10.10")).status_code == 201
    assert rows(client)[0]["match"] == "已确认映射"
    assert rows(client)[0]["changes"] == {"cost": 1010}
    assert (
        post(
            client, "imports", data={"vendor": "其他供应商"}, files={"files": ("q.csv", data)}
        ).status_code
        == 201
    )
    assert rows(client)[0]["old"] is None


def test_base_and_daily_imports(client):
    for fmt in ("csv", "xlsx"):
        src = client.get(BASE + "exports/baseline?format=" + fmt).content
        res = import_file(client, "catalog." + fmt, src, "local", "products/imports")
        if fmt == "csv":
            assert res.status_code == 201
        else:
            assert res.status_code == 409
    assert len(items(client, "local")) == 18
    assert items(client, "local")["ZY-2182-48"]["sealed"]
    sample = client.get(BASE + "exports/sample").content
    assert import_file(client, "test.xlsx", sample, "local").status_code == 201
    assert len(rows(client, "local")) == 7
    sales = client.get(BASE + "exports/sales").content
    assert import_file(client, "sales.xlsx", sales, "local", "sales/imports").status_code == 201
    assert import_file(client, "sales.xlsx", sales, "local", "sales/imports").status_code == 409
    assert get(client, "analytics", "local")["bySku"]["ZY-2182-03"]["qty"] == 77
    assert items(client, "local")["ZY-2182-03"]["stock"] == 162
    assert (
        post(client, "demos/resets", space="local", json={"confirmation": "RESET-DEMO"}).status_code
        == 403
    )
    assert post(client, "demos/resets", json={"confirmation": "RESET-DEMO"}).status_code == 200
    assert len(rows(client, "local")) == 7 and len(rows(client)) == 12


def test_sales_rollback(client):
    assert (
        import_file(
            client, "b.xlsx", client.get(BASE + "exports/baseline").content, "local", "products/imports"
        ).status_code
        == 201
    )
    t = to_xlsx(
        [
            ["日期", "商品编码", "销量", "成交单价", "成交成本"],
            [date.today().isoformat(), "XY-0500", 10, 19, 14],
            [date.today().isoformat(), "UNKNOWN", 2, 10, 5],
        ]
    )
    assert import_file(client, "sales.xlsx", t, "local", "sales/imports").status_code == 400
    assert get(client, "analytics", "local")["bySku"] == {}


@pytest.mark.parametrize(
    "fmt", ["catalog", "drafts", "changes", "questions", "sample", "baseline", "sales"]
)
def test_files(client, fmt):
    raw = client.get(BASE + "exports/" + fmt)
    assert raw.content[:2] == b"PK" and raw.status_code == 200
    assert load_workbook(BytesIO(raw.content)).active.max_row >= 1
    assert client.get(BASE + "exports/" + fmt + "?format=csv").content.startswith(b"\xef\xbb\xbf")


@pytest.mark.parametrize(
    "path",
    [
        "reviews?pageSize=101",
        "products?page=0",
        "imports?pageSize=0",
        "runs?page=-1",
        "exports/sample?format=pdf",
    ],
)
def test_invalid_list(client, path):
    r = client.get(BASE + path)
    assert r.status_code == 400 and r.json()["code"] != 0 and r.json()["data"] is None


def test_write_scope(client):
    assert client.post(BASE + "questions", json={"question": "a"}).status_code == 400
    assert (
        client.post(
            BASE + "questions",
            json={"question": "a"},
            headers={"Origin": "https://example.com", "Idempotency-Key": str(uuid4())},
        ).status_code
        == 403
    )
    assert client.get(BASE + "products", headers={"X-Workspace": "test"}).status_code == 400
    assert client.get(BASE + "products", headers={"Host": "unsafesite.example"}).status_code == 403
    assert post(client, "reviews/decisions", json={"decisions": []}).status_code == 400
    assert (
        post(
            client, "reviews/decisions", json={"decisions": [{"id": "a", "action": "ignore"}] * 101}
        ).status_code
        == 400
    )
    assert (
        post(
            client, "reviews/decisions", json={"decisions": [{"id": "missing", "action": "ignore"}]}
        ).status_code
        == 404
    )


def test_independent_eval_and_stable_replay(client):
    k = "sample-eval-001"
    a = post(client, "evaluations", key=k, space="local").json()["data"]
    b = post(client, "evaluations", key=k, space="local").json()["data"]
    assert a == b
    assert a["evaluation"]["passed"] == a["evaluation"]["total"] == 20
    assert get(client, "runs", "local")["total"] == 1
    for name in ["products", "imports", "history", "reviews"]:
        assert get(client, name, "local")["total"] == 0


@pytest.mark.parametrize("resource", ["products", "reviews", "history", "imports", "runs"])
def test_paging_matches_full_order(client, resource):
    whole = get(client, resource)
    paged = []
    for i in range(1, whole["total"] // 3 + 2):
        page = get(client, resource + f"?page={i}&pageSize=3")
        assert page["page"] == i and page["total"] == whole["total"]
        paged.extend(page["items"])
    assert paged == whole["items"]


def test_conflicting_name_or_duplicate_leaves_no_proposed_write(client):
    for raw in [
        "商品编码,商品名称,进价\nJY-0500,柔韧抽纸,64.90",
        "商品编码,进价\nJY-0500,10\nJY-0500,15",
    ]:
        x = import_file(client, "quote.csv", raw).json()["data"]
        batch = [r for r in rows(client) if r["batch"] == x["id"]]
        assert batch and all(r["kind"] == "blocked" and not r["changes"] and r["raw"] for r in batch)
        assert approve(client, batch[0]).status_code == 400
    assert get(client, "history")["total"] == 0

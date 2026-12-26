"""Reproducible regression cases on a clean, isolated, in-memory demo catalog."""

import time
from contextlib import closing

from . import assistant, store
from .demo import seed
from .documents import local_extract, records

# Expected labels are authored by hand. The examples intentionally include unsafe proposals.
QUOTES = [
    ("编码和单价", "商品编码=JY-0500，进价=11.90", ["JY-0500:change:1190"]),
    ("供应商库存", "商品编码=JY-0500，进价=11.60，库存=500", ["JY-0500:same"]),
    ("明确店铺库存", "商品编码=JY-0500，店铺库存=0", ["JY-0500:change:stock=0"]),
    ("同型号多规格", "型号=V2182，进价=15.00", ["?:blocked"]),
    (
        "单箱折算",
        "型号=V2182，箱价=108，每箱数量=24包，允许拆箱=是",
        ["ZY-2182-03:change:1350", "ZY-2182-18:change:8100", "ZY-2182-48:blocked"],
    ),
    ("缺少箱规", "型号=W60，箱价=90，单位=包", ["ZY-0060:blocked"]),
    ("型号矛盾", "店铺SKU=JY-0500，型号=G501，进价=10", ["JY-0500:blocked"]),
    ("单位冲突", "商品编码=JY-0500，进价=10，单位=箱", ["JY-0500:blocked"]),
    ("同批重复", "商品编码=JY-0500，进价=10\n商品编码=JY-0500，进价=12", ["JY-0500:blocked"] * 2),
    ("新品", "型号=X215，品名=柚香护手霜，规格=50 ml，进价=8.50", ["?:new"]),
]

QUERIES = [
    ("哪些商品进价上涨超过 10%？", "increases", 4),
    ("估算毛利影响", "margin", 7),
    ("哪些商品调价后会亏损？", "losses", 1),
    ("查 V2182 的原始报价", "sources", 3),
    ("帮我补问供应商", "contacts", 2),
    ("查看 V2182 的销量", "sales", 3),
    ("库存低于 30 件", "low_stock", 4),
    ("新品待整理", "drafts", 1),
    ("降幅超过 90%", "decreases", 0),
    ("帮我删除商品库", "help", 0),
]


def signature(row):
    sku = (row["old"] or {}).get("sku", "?")
    parts = [sku, row["kind"]]
    for field, value in sorted(row["changes"].items()):
        parts.append(str(value) if field == "cost" else f"{field}={value}")
    return ":".join(parts)


def evaluate():
    start = time.monotonic()
    cases = []

    def compare(group, name, expected, actual):
        cases.append(
            {
                "group": group,
                "name": name,
                "expected": expected,
                "actual": actual,
                "passed": expected == actual,
            }
        )

    with closing(store.connect(":memory:")) as c:
        c.executescript(store.DDL)
        seed(c)
        for name, text, expected in QUOTES:
            src = records("评测.txt", text.encode(), "local")
            claims = [("评测.txt", *rec) for rec in local_extract(src)]
            actual = [signature(row) for row in store.classify(c, "评测供应商", claims)]
            compare("资料匹配", name, " · ".join(expected), " · ".join(actual))
        items, reviews = store.products(c), store.reviews(c)
        sales = assistant.metrics(c)["bySku"]
        for q, view, count in QUERIES:
            plan = assistant.plan(q, "local", None, {})
            out = assistant.run_query(plan, q, items, reviews, sales)
            compare("只读问答", q, f"{view} × {count}", f"{out['view']} × {len(out['records'])}")

    return {
        "passed": sum(x["passed"] for x in cases),
        "total": len(cases),
        "durationMs": round((time.monotonic() - start) * 1000),
        "cases": cases,
    }


if __name__ == "__main__":
    report = evaluate()
    for case in report["cases"]:
        print("PASS" if case["passed"] else "FAIL", case["name"], case["actual"])
        if not case["passed"]:
            print("  expected", case["expected"])
    print(f"{report['passed']}/{report['total']} offline regression cases")
    raise SystemExit(int(report["passed"] != report["total"]))

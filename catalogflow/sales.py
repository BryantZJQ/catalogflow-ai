"""Sales snapshots preserve historic unit costs. Import never deducts stock twice."""

from datetime import date, timedelta

from .documents import records
from .domain import Problem, fen, key
from .store import products, trace

HEADERS = ["日期", "商品编码", "销量", "成交单价", "成交成本"]


def template():
    return [HEADERS] + [
        [(date.today() - timedelta(days=i)).isoformat(), sku, qty + i, price, cost]
        for i in range(6, -1, -1)
        for sku, qty, price, cost in [
            ("ZY-2182-03", 8, "15.90", "9.00"),
            ("ZR-0003", 4, "32.90", "18.50"),
            ("QJ-0030", 7, "7.90", "3.90"),
        ]
    ]


def parse(name, blob):
    if not name.lower().endswith((".csv", ".tsv", ".xlsx")):
        raise Problem("销售日报只接受 Excel 或 CSV")
    rows = []
    seen = set()
    for r in records(name, blob, "local"):
        try:
            data = r.cells or {}
            raw_date, code, qty, price, cost = (data[k] for k in HEADERS)
            day = date.fromisoformat(raw_date.removesuffix(" 00:00:00"))
            if day > date.today() or day < date.today() - timedelta(days=29):
                raise ValueError
            if not qty.isdecimal() or not 0 <= int(qty) <= 1_000_000:
                raise ValueError
            pair = (day.isoformat(), key(code))
            if pair in seen:
                raise Problem(r.place + " 同日、同一 SKU 只能有一条汇总")
            seen.add(pair)
            a, b = fen(price), fen(cost)
            if a is None or b is None:
                raise ValueError
            rows.append((*pair, int(qty), a, b))
        except (KeyError, ValueError) as exc:
            raise Problem(
                r.place + " 数据无效，请核对近30天日期、商品编码、整数销量、成交单价和成交成本"
            ) from exc
    return rows


def insert(c, name, rows):
    active = {p["sku"] for p in products(c) if p["status"] == "active"}
    for day, sku, qty, price, cost in rows:
        if sku not in active:
            raise Problem(f"未找到在售商品 {sku}，请先核对店铺底表")
        if c.execute("SELECT 1 FROM sales WHERE day=? AND sku=?", (day, sku)).fetchone():
            raise Problem(f"{sku} 在 {day} 已有日报。整批未写入，请移除重复项", 409)
        c.execute("INSERT INTO sales VALUES(?,?,?,?,?)", (day, sku, qty, price, cost))
    trace(
        c,
        "导入销售日报",
        "local",
        [{"label": "历史销售快照", "detail": f"{name} · {len(rows)} 行 · 未改库存"}],
    )
    return {"count": len(rows)}

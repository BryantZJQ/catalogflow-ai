"""SQLite workspace and optimistic, all-or-nothing decisions."""

import hashlib
import json
import sqlite3
from collections import defaultdict
from contextlib import contextmanager
from pathlib import Path

from .domain import Item, Problem, alias_key, candidates, match, now, rules, uid, words

DDL = """
CREATE TABLE IF NOT EXISTS products(
 sku TEXT PRIMARY KEY, revision INTEGER NOT NULL, doc TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS batches(
 id TEXT PRIMARY KEY, created TEXT NOT NULL, doc TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reviews(
 id TEXT PRIMARY KEY, batch TEXT NOT NULL REFERENCES batches(id), state TEXT NOT NULL,
 doc TEXT NOT NULL, decided TEXT
);
CREATE INDEX IF NOT EXISTS reviews_batch ON reviews(batch,state);
CREATE TABLE IF NOT EXISTS history(
 id TEXT PRIMARY KEY, created TEXT NOT NULL, sku TEXT NOT NULL, review TEXT,
 action TEXT NOT NULL, original TEXT, updated TEXT, reason TEXT NOT NULL, undone TEXT
);
CREATE INDEX IF NOT EXISTS history_sku ON history(sku);
CREATE TABLE IF NOT EXISTS aliases(alias TEXT PRIMARY KEY, sku TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sales(day TEXT, sku TEXT, qty INTEGER, price INTEGER, cost INTEGER,
 PRIMARY KEY(day,sku));
CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, created TEXT NOT NULL, doc TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS requests(key TEXT PRIMARY KEY, digest TEXT, response TEXT);
CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY,value TEXT);
"""


def dump(d):
    return json.dumps(d, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def digest(*parts):
    h = hashlib.sha256()
    for s in parts:
        b = s if isinstance(s, bytes) else dump(s).encode()
        h.update(len(b).to_bytes(8, "big"))
        h.update(b)
    return h.hexdigest()


def connect(path):
    c = sqlite3.connect(path, timeout=12, isolation_level=None)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA foreign_keys=ON")
    return c


@contextmanager
def db(path, write=False):
    c = connect(path)
    try:
        c.execute("BEGIN IMMEDIATE" if write else "BEGIN")
        yield c
        c.commit()
    except BaseException:
        c.rollback()
        raise
    finally:
        c.close()


def initialize(path, demo=False):
    Path(path).parent.mkdir(exist_ok=True, parents=True)
    c = connect(path)
    try:
        c.execute("PRAGMA journal_mode=WAL")
        c.executescript(DDL)
    finally:
        c.close()
    with db(path, True) as c:
        if not c.execute("SELECT 1 FROM meta WHERE key='init'").fetchone():
            if demo:
                from .demo import seed

                seed(c)
            c.execute("INSERT INTO meta VALUES ('init','1')")


def replay(c, k, h):
    old = c.execute("SELECT * FROM requests WHERE key=?", (k,)).fetchone()
    if old:
        if old["digest"] != h:
            raise Problem("同一幂等键不能用于不同请求", 409)
        return json.loads(old["response"])


def remember(c, k, h, result):
    c.execute("INSERT INTO requests VALUES(?,?,?)", (k, h, dump(result)))
    return result


def read_item(row):
    return {**json.loads(row["doc"]), "revision": row["revision"]}


def read_review(row):
    return {**json.loads(row["doc"]), "state": row["state"], "decided": row["decided"]}


def read_event(row):
    return {**dict(row), "original": json.loads(row["original"]), "updated": json.loads(row["updated"])}


def read_doc(row):
    return json.loads(row["doc"])


# Only identifiers and sort orders from this fixed registry reach SQL.
COLLECTIONS = {
    "products": ("products", "rowid", read_item),
    "reviews": ("reviews", "(state='pending') DESC,rowid DESC", read_review),
    "history": ("history", "rowid DESC", read_event),
    "imports": ("batches", "rowid DESC", read_doc),
    "runs": ("runs", "rowid DESC", read_doc),
}


def fetch(c, resource, limit=-1, offset=0):
    table, order, decode = COLLECTIONS[resource]
    rows = c.execute(f"SELECT * FROM {table} ORDER BY {order} LIMIT ? OFFSET ?", (limit, offset))
    return [decode(row) for row in rows]


def page_of(c, resource, page, size):
    table, _, _ = COLLECTIONS[resource]
    total = c.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
    items = fetch(c, resource, size, (page - 1) * size)
    return {"items": items, "total": total, "page": page, "pageSize": size}


def products(c):
    return fetch(c, "products")


def reviews(c):
    return fetch(c, "reviews")


def history(c):
    return fetch(c, "history")


def product(c, sku):
    row = c.execute("SELECT * FROM products WHERE sku=?", (sku,)).fetchone()
    if not row:
        raise Problem("商品不存在或已撤销", 404)
    return read_item(row)


def review(c, rid):
    row = c.execute("SELECT * FROM reviews WHERE id=?", (rid,)).fetchone()
    if not row:
        raise Problem("审核记录不存在", 404)
    return read_review(row)


def trace(c, kind, engine, steps, **extra):
    run = {"id": uid("run"), "created": now(), "kind": kind, "engine": engine, "steps": steps, **extra}
    c.execute("INSERT INTO runs VALUES(?,?,?)", (run["id"], run["created"], dump(run)))
    return run


def classify(c, vendor, rows):
    items = products(c)
    aliases = {a["alias"]: a["sku"] for a in c.execute("SELECT * FROM aliases")}
    grouped = defaultdict(list)
    pending = []
    for source, record, o, error in rows:
        alias = alias_key(vendor, o)
        hits, why = match(o, items, aliases.get(alias))
        base = {
            "file": source,
            "place": record.place,
            "raw": record.text,
            "offer": o.model_dump(),
            "alias": alias,
            "match": why,
            "vendor": vendor,
            "old": None,
            "changes": {},
            "options": [],
        }
        if not hits:
            near = candidates(o, items)
            new = bool(o.name and not error and why != "同型号对应多个规格" and not near)
            reason = error or ("检查候选商品，或确认为新品" if not new else "新商品需核对售价与规格")
            pending.append(
                {**base, "kind": "new" if new else "blocked", "options": near, "reasons": [reason]}
            )
            continue
        for item in hits:
            changes, errors = rules(o, item)
            if error:
                errors.append(error)
            if (
                o.name
                and why != "已确认映射"
                and words(o.name)
                and words(item["name"])
                and not words(o.name).intersection(words(item["name"]))
            ):
                errors.append("品名与店铺商品缺少共同描述，请核实匹配")
            k = "blocked" if errors else "change" if changes else "same"
            if item["status"] != "active":
                k = "blocked"
                errors.append("商品尚未在本地启用")
            row = {**base, "old": item, "changes": changes, "kind": k, "reasons": errors}
            grouped[item["sku"]].append(row)
            pending.append(row)
    for group in grouped.values():
        if len(group) > 1:
            for row in group:
                row["kind"] = "blocked"
                row["reasons"].insert(0, "本批有多行指向同一 SKU，需核对或忽略重复行")
    # Never expose rejected deltas as actionable, including duplicate sources.
    for row in pending:
        if row["kind"] == "blocked":
            row["changes"] = {}
    return pending


def save_batch(c, vendor, files, rows, engine, steps, usage):
    batch = uid("in")
    dt = now()
    entries = classify(c, vendor, rows)
    if len(entries) > 1500:
        raise Problem("本批影响超过 1500 条商品规格，请拆分后再试")
    meta = {
        "id": batch,
        "vendor": vendor,
        "files": files,
        "engine": engine,
        "created": dt,
        "lines": len(rows),
        "count": len(entries),
    }
    c.execute("INSERT INTO batches VALUES(?,?,?)", (batch, dt, dump(meta)))
    for x in reversed(entries):
        x.update(id=uid("rev"), batch=batch, created=dt, engine=engine)
        c.execute(
            "INSERT INTO reviews VALUES(?,?,?,?,NULL)",
            (x["id"], batch, "same" if x["kind"] == "same" else "pending", dump(x)),
        )
    stats = {k: sum(x["kind"] == k for x in entries) for k in ("blocked", "change", "new", "same")}
    steps.append(
        {
            "label": "规格匹配与成本核算",
            "detail": f"{stats['change']} 条变更 · {stats['new']} 条新品 · {stats['blocked']} 条需核实 · {stats['same']} 条未变",
        }
    )
    trace(c, "导入资料", engine, steps, batch=batch, **usage)
    return {**meta, **stats}


def write_item(c, item, revision):
    payload = Item.model_validate({k: v for k, v in item.items() if k != "revision"}).model_dump()
    c.execute(
        "INSERT INTO products(sku,revision,doc) VALUES(?,?,?) ON CONFLICT(sku) DO UPDATE SET revision=excluded.revision,doc=excluded.doc",
        (payload["sku"], revision, dump(payload)),
    )
    return {**payload, "revision": revision}


def event(c, action, before, after, why="", ref=None):
    eid = uid("evt")
    c.execute(
        "INSERT INTO history VALUES(?,?,?,?,?,?,?,?,NULL)",
        (eid, now(), (after or before)["sku"], ref, action, dump(before), dump(after), why),
    )
    return eid


def check_version(p, version):
    if p["revision"] != version:
        raise Problem("商品在此期间已变化，请刷新并复核最新版本", 409)


def add(c, item: Item, ref=None, reason=""):
    if c.execute(
        "SELECT 1 FROM products WHERE sku=? UNION ALL SELECT 1 FROM history WHERE sku=?",
        (item.sku, item.sku),
    ).fetchone():
        raise Problem("该 SKU 已使用过，请分配新的 SKU", 409)
    data = item.model_dump()
    data["status"] = "draft"
    data["art"] = -1
    out = write_item(c, data, 1)
    event(c, "新建草稿", None, out, reason, ref)
    return out


def decide(c, choices):
    done = []
    changed = set()
    competing = defaultdict(int)
    for pending in c.execute("SELECT doc FROM reviews WHERE state='pending'"):
        x = json.loads(pending["doc"])
        if x["kind"] == "change" and x["old"]:
            competing[x["old"]["sku"], x["old"]["revision"]] += 1
    for d in choices:
        r = review(c, d.id)
        if r["state"] != "pending":
            raise Problem("已有记录被处理，整批未提交，请刷新", 409)
        before = r["old"]
        state = "applied"
        if d.action == "ignore":
            state = "ignored"
        elif d.action == "create":
            if not d.item or before:
                raise Problem("请选择未匹配的记录并填写新品资料")
            out = add(c, d.item, d.id, d.reason)
            changed.add(out["sku"])
            state = "draft"
        else:
            if d.action == "approve":
                if r["kind"] != "change" or not before:
                    raise Problem("仅可直接确认已匹配的变更")
                current = product(c, before["sku"])
                check_version(current, before["revision"])
                if competing[current["sku"], current["revision"]] > 1:
                    raise Problem("多份报价指向同一规格，请先排除冲突", 409)
                delta = r["changes"]
            else:
                if not d.sku or not d.reason:
                    raise Problem("人工核对请指定目标 SKU 和依据")
                current = product(c, d.sku)
                check_version(current, d.version)
                if current["status"] != "active":
                    raise Problem("草稿不能接收进价更新")
                delta = {k: v for k, v in {"cost": d.cost, "stock": d.stock}.items() if v is not None}
                if not delta:
                    raise Problem("请输入核实后的进价或店铺库存")
                if d.remember and r["alias"]:
                    c.execute("INSERT OR REPLACE INTO aliases VALUES(?,?)", (r["alias"], current["sku"]))
            if (
                "cost" in delta
                and delta["cost"] >= current["price"]
                and (len(choices) != 1 or not d.acceptLoss)
            ):
                raise Problem("新进价达到或超过售价，请单独核对并确认毛利风险", 409)
            if current["sku"] in changed:
                raise Problem("同一次确认不可重复修改同一 SKU", 409)
            changed.add(current["sku"])
            after = write_item(c, {**current, **delta}, current["revision"] + 1)
            event(c, "人工核对" if d.action == "correct" else "确认变更", current, after, d.reason, d.id)
        c.execute("UPDATE reviews SET state=?,decided=? WHERE id=?", (state, now(), d.id))
        done.append(d.id)
    return {"processed": len(done), "skus": sorted(changed)}


def activate(c, sku, version):
    current = product(c, sku)
    check_version(current, version)
    if current["status"] != "draft":
        raise Problem("该商品已经启用", 409)
    updated = write_item(c, {**current, "status": "active"}, version + 1)
    event(c, "启用商品", current, updated)
    return updated


def undo(c, eid, version):
    e = c.execute("SELECT * FROM history WHERE id=?", (eid,)).fetchone()
    if not e or e["undone"] or e["action"] == "撤销":
        raise Problem("该变更无法再次撤销", 409)
    last = product(c, e["sku"])
    check_version(last, version)
    if json.loads(e["updated"]) != last:
        raise Problem("商品已有后续修改，不能覆盖新版本", 409)
    target = json.loads(e["original"])
    if (not target or target.get("status") == "draft") and c.execute(
        "SELECT 1 FROM sales WHERE sku=?", (e["sku"],)
    ).fetchone():
        raise Problem("该商品已有销售流水，不能撤销商品状态", 409)
    if target:
        target = write_item(c, target, last["revision"] + 1)
    else:
        c.execute("DELETE FROM products WHERE sku=?", (e["sku"],))
    back = event(c, "撤销", last, target, "撤销 " + eid, e["review"])
    c.execute("UPDATE history SET undone=? WHERE id=?", (back, eid))
    if e["review"]:
        r = review(c, e["review"])
        c.execute("UPDATE reviews SET state='undone',decided=? WHERE id=?", (now(), e["review"]))
        if r["alias"]:
            c.execute("DELETE FROM aliases WHERE alias=? AND sku=?", (r["alias"], e["sku"]))
    return {"id": back, "sku": e["sku"]}

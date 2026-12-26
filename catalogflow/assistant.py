"""Read-only tools return grounded answers. The LLM chooses a tool but cannot mutate the catalog."""

import collections
import json
import re
import time
from datetime import date, timedelta
from typing import Literal

from pydantic import Field, ValidationError

from . import model, store
from .domain import Problem, Schema, norm


def money(value):
    return f"¥{value / 100:,.2f}"


def metrics(c):
    since = (date.today() - timedelta(days=29)).isoformat()
    rows = c.execute(
        "SELECT * FROM sales WHERE day>=? AND day<=? ORDER BY day", (since, date.today().isoformat())
    )
    by_day = collections.defaultdict(lambda: {"revenue": 0, "profit": 0, "qty": 0})
    by_item = collections.defaultdict(lambda: {"revenue": 0, "profit": 0, "qty": 0})
    for row in rows:
        for summary in (by_day[row["day"]], by_item[row["sku"]]):
            summary["qty"] += row["qty"]
            summary["revenue"] += row["price"] * row["qty"]
            summary["profit"] += (row["price"] - row["cost"]) * row["qty"]
    days = (
        [(date.fromisoformat(since) + timedelta(days=n)).isoformat() for n in range(30)] if by_day else []
    )
    covered = len(by_day)
    return {
        "daily": [{"date": day, **by_day[day]} for day in days],
        "bySku": dict(by_item),
        "covered": covered,
    }


class Query(Schema):
    view: Literal[
        "overview",
        "increases",
        "decreases",
        "exceptions",
        "drafts",
        "low_stock",
        "margin",
        "losses",
        "sources",
        "exports",
        "find",
        "contacts",
        "sales",
        "help",
    ]
    term: str = Field(default="", max_length=60)
    threshold: int | None = Field(default=None, ge=0, le=1000000, strict=True)
    follow: bool = False


TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "inspect_catalog",
            "description": "只读查询商品、待审报价、异常、库存、毛利和销售情况，准备补问清单。",
            "parameters": {
                "type": "object",
                "properties": {
                    "view": {
                        "type": "string",
                        "enum": list(Query.model_fields["view"].annotation.__args__),
                        "description": "概况 overview，进价上涨 increases，下降 decreases，异常 exceptions，新品 drafts，低库存 low_stock，模拟变更后的毛利 margin，进价达到或超过售价 losses，历史原始报价依据 sources，准备导出表格 exports，查商品 find，向供货商补问 contacts，近30天经营 sales，无法回答 help",
                    },
                    "term": {
                        "type": "string",
                        "description": "原问题中的品名关键词、品牌、供应商关键词或 SKU，无则空串，别填泛称",
                    },
                    "threshold": {
                        "type": "integer",
                        "description": "用户明确给出的涨跌百分比下限或库存件数上限，没说请省略",
                    },
                    "follow": {"type": "boolean", "description": "仅当指代上次的结果时为 true"},
                },
                "required": ["view"],
                "additionalProperties": False,
            },
        },
    }
]


def plan(q, engine, previous, usage):
    if engine == "deepseek":
        msg = model.invoke(
            [
                {
                    "role": "system",
                    "content": "只调用一次 inspect_catalog，严禁操作写入。识别用户对本店的查询。不能支持的任务使用 help。只提取关键词，不把‘所有’‘商品’‘待审’‘供货商’‘本月’当作关键词。毛利影响选 margin，问到亏损、倒挂或不赚钱选 losses。原始报价、历史来源和依据选 sources。导出清单选 exports。补问/询问清单选 contacts。",
                },
                {
                    "role": "user",
                    "content": json.dumps({"previous": previous, "question": q}, ensure_ascii=False),
                },
            ],
            usage,
            TOOLS,
            500,
        )
        try:
            tool = msg["tool_calls"][0]["function"]
            if tool["name"] != "inspect_catalog" or len(msg["tool_calls"]) != 1:
                raise ValueError
            params = json.loads(tool["arguments"])
            if not isinstance(params, dict):
                raise TypeError
            if params.get("threshold") is None:
                params.pop("threshold", None)
            if params.get("term") is None:
                params.pop("term", None)
            return Query.model_validate(params)
        except (KeyError, IndexError, TypeError, ValueError, ValidationError) as e:
            raise Problem("模型未选择有效的只读查询，请换一种问法", 502) from e
    view = "help"
    for needle, key in [
        (r"导出|下载表|生成表格", "exports"),
        (r"依据|原文|原始报价|历史报价|报价来源|溯源|查来源", "sources"),
        (r"亏|负毛利|倒挂|不赚钱|进价.{0,5}(?:超|高于|达到).{0,2}售价", "losses"),
        (r"补问|追问|询问|邮件|联系|问供应商", "contacts"),
        (r"异常|拦截|冲突|核实|缺失|缺资料", "exceptions"),
        (r"毛利|影响|损失|利润", "margin"),
        (r"涨|变贵|增加|上升", "increases"),
        (r"跌|下降|降低|降价|降幅", "decreases"),
        (r"库存.{0,6}(?:不足|低|少|[<小])|低库存|补货|缺货", "low_stock"),
        (r"新增|新品|草稿", "drafts"),
        (r"营收|销售|销量|畅销|热销|经营", "sales"),
        (r"总览|概况|待审|总结|今日|今天|工作台", "overview"),
    ]:
        if re.search(needle, q):
            view = key
            break
    m = re.search(r"(\d{1,6})\s*(?:[%％]|件|个|套|包|瓶|提|盒|$)", q)
    return Query(
        view=view,
        threshold=int(m[1]) if m and view in {"low_stock", "increases", "decreases"} else None,
        follow=bool(re.search("这些|上面|它们|其中|刚才|这批|上述", q)),
    )


def valid_rows(items, rows):
    versions = {p["sku"]: p["revision"] for p in items}
    grouped = collections.Counter(
        r["old"]["sku"]
        for r in rows
        if r["old"] and r["kind"] == "change" and versions.get(r["old"]["sku"]) == r["old"]["revision"]
    )
    return [
        r
        for r in rows
        if r["kind"] == "change"
        and r["old"]
        and grouped[r["old"]["sku"]] == 1
        and versions.get(r["old"]["sku"]) == r["old"]["revision"]
    ]


def run_query(query, question, items, all_reviews, sales, prior=None):
    live = [p for p in items if p["status"] == "active"]
    rows = [r for r in all_reviews if r["state"] == "pending"]
    eligible = valid_rows(live, rows)

    def rid(r):
        return (r["old"] or {}).get("sku", "")

    term = norm(query.term)
    if not term:
        explicit = re.search(
            r"(?<![a-zA-Z0-9_-])[a-zA-Z]{1,12}[-_]?\d{2,15}(?:[-_]\w{1,8})?(?![a-zA-Z0-9_-])",
            question,
            flags=re.ASCII,
        )
        term = norm(explicit.group()) if explicit else ""
    if not term:
        hits = [
            norm(v)
            for p in items
            for v in (p["sku"], p["model"], p["brand"], p["vendor"], p["name"], p["category"])
            if len(norm(v)) >= 2 and norm(v) in norm(question)
        ]
        if hits:
            term = max(hits, key=len)
    if not term and query.view == "help":
        content = norm(question)
        for n in [4, 3, 2]:
            for i in range(len(content) - n + 1):
                t = content[i : i + n]
                if any(t in norm(p["name"]) for p in items):
                    term = t
                    break
            if term:
                break
    scope = set(prior["skus"]) if prior and query.follow else None

    def accept(p):
        return (scope is None or p["sku"] in scope) and (
            not term
            or any(
                term in norm(p[k])
                for k in ("name", "sku", "model", "vendor", "brand", "spec", "category")
            )
        )

    def accepts_row(r):
        return (
            not term or term in norm(r["vendor"] + " " + r["raw"]) or (r["old"] and accept(r["old"]))
        ) and (scope is None or rid(r) in scope)

    live = [p for p in live if accept(p)]
    rows = [r for r in rows if accepts_row(r)]
    eligible = [r for r in eligible if accepts_row(r)]
    view = "find" if query.view == "help" and term else query.view
    records = []
    skus = []

    def result(title, detail, p=None, r=None):
        if p:
            skus.append(p["sku"])
        if len(records) < 50:
            records.append(
                {
                    "title": title,
                    "detail": detail,
                    "sku": p["sku"] if p else None,
                    "review": r["id"] if r else None,
                }
            )

    threshold = query.threshold
    export = None
    if view in ("increases", "decreases", "margin", "losses"):
        total = 0
        count = 0
        impact = 0
        for r in eligible:
            p = r["old"]
            if "cost" not in r["changes"]:
                continue
            cost = r["changes"]["cost"]
            diff = cost - p["cost"]
            if view == "increases" and diff * 100 <= (threshold or 0) * p["cost"]:
                continue
            if view == "decreases" and -diff * 100 <= (threshold or 0) * p["cost"]:
                continue
            if view == "losses" and cost < p["price"]:
                continue
            a, b = 100 - 100 * p["cost"] / p["price"], 100 - 100 * cost / p["price"]
            qty = sales.get(p["sku"], {}).get("qty")
            if qty is not None:
                impact -= diff * qty
                count += 1
            total += 1
            detail = f"{money(p['cost'])} → {money(cost)}（{diff / p['cost']:+.1%}） · 毛利率 {a:.1f}% → {b:.1f}%"
            if view == "losses":
                detail += f" · 售价 {money(p['price'])}，每件毛利 {money(p['price'] - cost)}"
            result(p["name"] + " " + p["spec"], detail, p, r)
        desc = {
            "increases": f"进价涨幅超过 {threshold or 0}%",
            "decreases": f"进价降幅超过 {threshold or 0}%",
            "margin": "进价变动",
            "losses": "调整后进价达到或超过售价，需单独核实",
        }[view]
        answer = f"有 {total} 个商品规格{desc}。仅比较当前有效、无冲突的待审报价。"
        if count:
            answer += f" 若售价与近 30 天销量不变，有销量的 {count} 个规格合计毛利预计{'减少' if impact < 0 else '增加'} {money(abs(impact))}。"
    elif view == "sources":
        # One source line may generate separate reviews for several sale units.
        sources = set()
        for r in all_reviews:
            if not accepts_row(r):
                continue
            sources.add((r["batch"], r["file"], r["place"]))
            p = r["old"]
            title = f"{r['vendor']} · {r['file']} · {r['place']}"
            result(title, ((p["spec"] + " ｜ ") if p else "") + r["raw"], p, r)
        answer = (
            f"找到 {len(sources)} 处原始资料。以下按关联规格展示，包含已处理记录，请以最新审核状态为准。"
        )
    elif view == "exports":
        if scope is not None or term:
            answer = "导出模板仅支持整张表，无法按查询结果筛选。可使用复制功能保留查询明细。"
        else:
            export, label = next(
                (
                    (name, label)
                    for pattern, name, label in [
                        ("补问|异常|核实", "questions", "待核实问题"),
                        ("变更|更新记录|改动", "changes", "变更记录"),
                        ("草稿|新品", "drafts", "新品草稿"),
                        ("商品|在售|启用|店铺", "catalog", "已启用商品"),
                    ]
                    if re.search(pattern, question)
                ),
                (None, None),
            )
            answer = (
                f"可下载「{label}」全表。文件按点击时的本地数据生成，不含其他工作区。"
                if export
                else "请指定导出已启用商品、新品草稿、待核实问题或变更记录。"
            )
    elif view in ("exceptions", "contacts"):
        bad = [r for r in rows if r["kind"] == "blocked"]
        for r in bad:
            p = r["old"]
            item = (p or r["offer"])["name"] or r["place"]
            issue = " / ".join(r["reasons"])
            detail = (
                f"请核实「{item}」{(p or {}).get('spec', '')}的报价，{issue}。请回复完整型号、包装数量和适用价格。"
                if view == "contacts"
                else issue
            )
            result(r["vendor"] + " · " + item, detail, p, r)
        answer = f"整理出 {len(bad)} 条需核实的记录，涉及 {len({r['vendor'] for r in bad})} 家供应商。"
        if view == "contacts":
            answer += " 补问内容仅为草稿，未发送。"
    elif view == "sales":
        by_qty = bool(re.search(r"销量|畅销|热销|卖得|卖出", question))
        sort_key, sort_label = ("qty", "销量") if by_qty else ("revenue", "销售额")
        active = sorted(live, key=lambda p: -sales.get(p["sku"], {}).get(sort_key, 0))
        gross = profit = 0
        for p in active:
            if not (s := sales.get(p["sku"])):
                continue
            gross += s["revenue"]
            profit += s["profit"]
            result(
                p["name"] + " " + p["spec"],
                f"销售额 {money(s['revenue'])} · 销量 {s['qty']} · 毛利 {money(s['profit'])}",
                p,
            )
        answer = (
            f"近 30 天销售额 {money(gross)}，商品毛利 {money(profit)}，已按{sort_label}排序。"
            if records
            else "暂无相应的销售记录。"
        )
    elif view == "drafts":
        for r in rows:
            if r["kind"] == "new":
                result(r["offer"]["name"], "等待整理 · " + r["vendor"], r=r)
        for p in items:
            if p["status"] == "draft" and accept(p):
                result(p["name"], "草稿 · " + p["sku"], p)
        answer = f"有 {sum(r['kind'] == 'new' for r in rows)} 条待整理新品，{len(skus)} 个本地草稿。"
    elif view in ("low_stock", "find"):
        limit = threshold if threshold is not None else 30
        for p in sorted(live, key=lambda p: p["stock"]):
            if view == "low_stock" and p["stock"] >= limit:
                continue
            result(
                p["name"] + " " + p["spec"],
                f"{p['sku']} · 库存 {p['stock']} · 成本 {money(p['cost'])} · 售价 {money(p['price'])}",
                p,
            )
        answer = (
            f"有 {len(skus)} 个规格库存低于 {limit}。"
            if view == "low_stock"
            else f"找到 {len(skus)} 个在售规格。"
        )
    elif view == "overview":
        answer = f"当前有 {len(live)} 个在售规格，{len(rows)} 条待审，含 {sum(r['kind'] == 'blocked' for r in rows)} 条需核实和 {sum(r['kind'] == 'new' for r in rows)} 条新品。"
        for r in rows:
            result(
                (r["old"] or r["offer"])["name"] or r["place"],
                " · ".join(r["reasons"]) or r["file"],
                r["old"],
                r,
            )
    else:
        answer = "我可以查商品、库存、待审涨跌、销量和毛利，或起草供应商补问清单。请到审核中心确认变更。"
    if len(records) >= 50:
        answer += " 最多展示前 50 条。"
    return {
        "answer": answer,
        "records": records,
        "skus": list(dict.fromkeys(skus)),
        "view": view,
        "export": export,
    }


def respond(c, request, prior, query, usage):
    start = time.monotonic()
    result = run_query(
        query, request.question, store.products(c), store.reviews(c), metrics(c)["bySku"], prior
    )
    args = query.model_dump(exclude_none=True)
    steps = [
        {"label": "识别查询意图", "detail": json.dumps(args, ensure_ascii=False)},
        {
            "label": "inspect_catalog · 只读",
            "detail": f"{result['view']} · 返回 {len(result['records'])} 条明细",
            "ms": int((time.monotonic() - start) * 1000),
        },
        {"label": "核算与引用", "detail": "金额来自本地账本，回答附有商品或报价定位"},
    ]
    return store.trace(
        c,
        "运营问答",
        request.engine,
        steps,
        question=request.question,
        previous=request.previous,
        **result,
        **usage,
    )

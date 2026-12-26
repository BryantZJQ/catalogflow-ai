"""Local HTTP API. Importing data never applies a supplier's proposal."""

import json
import os
import re
import sqlite3
import threading
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal
from urllib.parse import urlparse

from fastapi import FastAPI, Form, Query, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import ValidationError
from starlette.exceptions import HTTPException

from . import assistant, model, sales, store
from .demo import example_rows, to_csv, to_xlsx
from .documents import as_offer, local_extract, records
from .domain import Ask, BatchDecision, DraftRequest, Item, Problem, Revision, Schema, key

ROOT = Path(__file__).resolve().parents[1]
API = "/api/v1"
LOCKS = [threading.Lock() for i in range(41)]


def result(data=None, message="ok", status=200, code=0):
    return JSONResponse({"code": code, "message": message, "data": data}, status_code=status)


def response_file(blob, name):
    t = (
        "text/csv; charset=utf-8"
        if name.endswith(".csv")
        else "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )
    from fastapi import Response

    return Response(
        blob, media_type=t, headers={"Content-Disposition": 'attachment; filename="' + name + '"'}
    )


def mutate(req, signature, op, prepare=None):
    k = req.headers.get("Idempotency-Key", "")
    if not re.fullmatch(r"[a-zA-Z0-9_.:-]{8,120}", k):
        raise Problem("请提供有效的 Idempotency-Key")
    h = store.digest(req.url.path, signature)
    path = req.state.path
    with LOCKS[hash(k) % len(LOCKS)]:
        with store.db(path) as c:
            if (res := store.replay(c, k, h)) is not None:
                return res
        extra = prepare() if prepare else None
        with store.db(path, True) as c:
            if (res := store.replay(c, k, h)) is not None:
                return res
            return store.remember(c, k, h, op(c, extra))


def blobs(files):
    payload = []
    if not 1 <= len(files) <= 5:
        raise Problem("每批请上传 1 至 5 个文件")
    for f in files:
        name = (f.filename or "").replace("\\", "/").split("/")[-1].strip()
        if not name or len(name) > 120 or any(ord(ch) < 32 for ch in name):
            raise Problem("文件名无效或过长")
        raw = f.file.read(5 * 1024 * 1024 + 1)
        if not raw or len(raw) > 5 * 1024 * 1024:
            raise Problem("单个文件不能为空或超过 5 MB")
        if name in [n for n, _ in payload]:
            raise Problem("同批文件名不能重复")
        payload.append((name, raw))
    if sum(len(r) for n, r in payload) > 12 * 1024 * 1024:
        raise Problem("单批总大小不能超过 12 MB")
    return payload


def read_claims(payload, engine):
    entries = []
    steps = []
    usage = {}
    for name, data in payload:
        parts = records(name, data, engine)
        extracted = model.extract(parts, usage) if engine == "deepseek" else local_extract(parts)
        rows = list(extracted)
        if not any(o.name or o.sku or o.model for _, o, _ in rows):
            raise Problem(f"{name} 没有识别到有效商品。请检查模板，或选择 DeepSeek 读取自然语言")
        entries.extend((name, *row) for row in rows)
        steps.append({"label": "提取资料", "detail": f"{name} · {len(parts)} 行输入，{len(rows)} 条记录"})
    if len(entries) > 1000:
        raise Problem("每批最多 1000 行，请拆分后导入")
    return entries, steps, usage


def export_items(products):
    return [
        [
            "商品编码",
            "商品名称",
            "型号",
            "品牌",
            "分类",
            "规格",
            "单位",
            "每规格数量",
            "原箱",
            "进价",
            "售价",
            "店铺库存",
            "供应商",
            "状态",
            "商品描述",
        ]
    ] + [
        [
            p["sku"],
            p["name"],
            p["model"],
            p["brand"],
            p["category"],
            p["spec"],
            p["unit"],
            p["units"],
            "是" if p["sealed"] else "否",
            f"{p['cost'] / 100:.2f}",
            f"{p['price'] / 100:.2f}",
            p["stock"],
            p["vendor"],
            "启用" if p["status"] == "active" else "草稿",
            p["description"],
        ]
        for p in products
    ]


def read_catalog(name, data):
    if not name.lower().endswith((".xlsx", ".csv", ".tsv")):
        raise Problem("商品底表需为 Excel 或 CSV")
    parts = records(name, data, "local")
    if len(parts) > 1000:
        raise Problem("一次最多导入 1000 条商品")
    items = []
    for part in parts:
        try:
            o = as_offer(part.fields)
            source = part.cells or {}
            if not o.sku or not o.name or not o.spec or not o.cost or not o.retail:
                raise ValueError
            if source.get("原箱", "否") not in ("是", "否") or source.get("状态", "启用") not in (
                "启用",
                "草稿",
            ):
                raise ValueError
            items.append(
                Item(
                    sku=o.sku,
                    name=o.name,
                    model=o.model,
                    brand=o.brand,
                    category=o.category or "其他",
                    spec=o.spec,
                    unit=o.unit or "件",
                    units=int(source.get("每规格数量", 1)),
                    sealed=source.get("原箱") == "是",
                    cost=o.cost,
                    price=o.retail,
                    stock=o.stock or 0,
                    vendor=source.get("供应商", ""),
                    status="draft" if source.get("状态") == "草稿" else "active",
                    description=source.get("商品描述", ""),
                )
            )
        except (Problem, ValueError, ValidationError) as exc:
            raise Problem(
                part.place + " 无效。请按底表模板填写商品编码、名称、规格、进价和售价等字段"
            ) from exc
    if len({i.sku for i in items}) != len(items):
        raise Problem("底表含重复商品编码")
    return items


class Confirmation(Schema):
    confirmation: Literal["RESET-DEMO"]


def create_app(directory=None):
    base = Path(directory or os.getenv("CATALOGFLOW_DATA", ROOT / "data"))

    @asynccontextmanager
    async def lifespan(app):
        for n in ("demo", "local"):
            store.initialize(base / (n + ".db"), n == "demo")
        yield

    app = FastAPI(
        title="CatalogFlow", version="0.1.0", lifespan=lifespan, docs_url="/docs", redoc_url=None
    )

    @app.middleware("http")
    async def scope(req, call_next):
        if req.url.hostname not in {"127.0.0.1", "localhost", "testserver", "::1"}:
            return result(None, "仅限本机访问", 403, 40301)
        if req.method not in {"GET", "HEAD"}:
            origin = req.headers.get("origin")
            if origin and (
                urlparse(origin).netloc != req.headers.get("host")
                or urlparse(origin).scheme not in ("http", "https")
            ):
                return result(None, "请从本地工作台提交", 403, 40301)
            length = req.headers.get("content-length", "0")
            if not length.isdigit() or len(length) > 10 or int(length) > 13 * 1024 * 1024:
                return result(None, "请求体过大", 413, 41301)
        req.state.space = req.headers.get("X-Workspace", "demo")
        if req.state.space not in ("demo", "local"):
            return result(None, "未知工作区", 400, 40001)
        req.state.path = base / (req.state.space + ".db")
        res = await call_next(req)
        res.headers["X-Content-Type-Options"] = "nosniff"
        res.headers["X-Frame-Options"] = "DENY"
        res.headers["Referrer-Policy"] = "no-referrer"
        if req.url.path.startswith(API):
            res.headers["Cache-Control"] = "no-store"
        return res

    @app.exception_handler(Problem)
    async def handle(req, e):
        return result(None, e.message, e.status, e.code)

    @app.exception_handler(RequestValidationError)
    async def bad_args(req, e):
        return result(None, "参数不符合要求，请核对必填项、金额、数量和文件格式", 400, 40002)

    @app.exception_handler(HTTPException)
    async def bad_route(req, e):
        return result(
            None,
            {404: "资源不存在", 405: "不支持该操作"}.get(e.status_code, "请求无效"),
            e.status_code,
            e.status_code * 100 + 1,
        )

    @app.exception_handler(Exception)
    async def fallback(req, e):
        if isinstance(e, sqlite3.OperationalError):
            return result(None, "本地数据库暂不可用，请稍后重试", 503, 50302)
        return result(None, "处理失败，未完成当前请求", 500, 50001)

    @app.get(API + "/status")
    def status(req: Request):
        return result({"workspace": req.state.space, "deepseek": model.available(), "model": model.MODEL})

    @app.get(API + "/analytics")
    def analytics(req: Request):
        with store.db(req.state.path) as c:
            return result(assistant.metrics(c))

    @app.get(API + "/exports/{kind}")
    def export(
        req: Request,
        kind: Literal["catalog", "drafts", "changes", "questions", "sample", "baseline", "sales"],
        format: Literal["xlsx", "csv"] = "xlsx",
    ):
        from .demo import catalog

        with store.db(req.state.path) as c:
            if kind == "sample":
                rows = example_rows()
            elif kind == "sales":
                rows = sales.template()
            elif kind == "baseline":
                rows = export_items([i.model_dump() for i, d in catalog()])
            elif kind in ("catalog", "drafts"):
                rows = export_items(
                    [p for p in store.products(c) if (p["status"] == "draft") == (kind == "drafts")]
                )
            elif kind == "changes":
                rows = [
                    [
                        "商品编码",
                        "操作",
                        "原成本（元）",
                        "新成本（元）",
                        "原库存",
                        "新库存",
                        "时间",
                        "文件",
                        "位置",
                        "说明",
                        "已撤销",
                    ]
                ]
                refs = {r["id"]: r for r in store.reviews(c)}
                for e in store.history(c):
                    a, b = e["original"], e["updated"]
                    ref = refs.get(e["review"], {})
                    rows.append(
                        [
                            e["sku"],
                            e["action"],
                            f"{a['cost'] / 100:.2f}" if a else "",
                            f"{b['cost'] / 100:.2f}" if b else "",
                            a["stock"] if a else "",
                            b["stock"] if b else "",
                            e["created"],
                            ref.get("file", ""),
                            ref.get("place", ""),
                            e["reason"],
                            "是" if e["undone"] else "否",
                        ]
                    )
            else:
                rows = [["供应商", "品名", "来源", "位置", "待确认问题", "原文"]] + [
                    [
                        r["vendor"],
                        (r["old"] or r["offer"])["name"],
                        r["file"],
                        r["place"],
                        " / ".join(r["reasons"]),
                        r["raw"],
                    ]
                    for r in store.reviews(c)
                    if r["state"] == "pending" and r["kind"] == "blocked"
                ]
        return response_file(
            to_xlsx(rows) if format == "xlsx" else to_csv(rows), f"catalogflow-{kind}.{format}"
        )

    @app.post(API + "/imports", status_code=201)
    def imports(
        req: Request,
        files: list[UploadFile],
        vendor: Annotated[str, Form(min_length=1, max_length=64)],
        engine: Annotated[Literal["local", "deepseek"], Form()] = "local",
    ):
        vendor = vendor.strip()
        if not vendor:
            raise Problem("请填写供应商")
        payload = blobs(files)
        s = [vendor, engine, [[n, store.digest(d)] for n, d in payload]]

        def save(c, work):
            rows, steps, usage = work
            return store.save_batch(
                c, vendor, [name for name, data in payload], rows, engine, steps, usage
            )

        return result(mutate(req, s, save, lambda: read_claims(payload, engine)), status=201)

    @app.post(API + "/sales/imports", status_code=201)
    def import_sales(req: Request, file: UploadFile):
        name, raw = blobs([file])[0]
        return result(
            mutate(
                req,
                [name, store.digest(raw)],
                lambda c, rows: sales.insert(c, name, rows),
                lambda: sales.parse(name, raw),
            ),
            status=201,
        )

    @app.post(API + "/products/imports", status_code=201)
    def baseline(req: Request, file: UploadFile):
        name, raw = blobs([file])[0]

        def init(c, items):
            for item in items:
                out = store.add(c, item, reason="来自底表 " + name)
                if item.status == "active":
                    store.activate(c, item.sku, out["revision"])
            return {"count": len(items)}

        return result(
            mutate(req, [name, store.digest(raw)], init, lambda: read_catalog(name, raw)), status=201
        )

    @app.post(API + "/reviews/decisions")
    def decisions(req: Request, body: BatchDecision):
        return result(mutate(req, body.model_dump(), lambda c, _: store.decide(c, body.decisions)))

    @app.post(API + "/reviews/{rid}/descriptions", status_code=201)
    def draft(req: Request, rid: str, body: DraftRequest):
        def prepare():
            with store.db(req.state.path) as c:
                r = store.review(c, rid)
            usage = {}
            info = model.listing(r, body.engine, usage)
            return info, usage

        def save(c, output):
            info, usage = output
            run = store.trace(
                c,
                "整理新品",
                body.engine,
                [{"label": "生成标题与描述", "detail": info["name"]}],
                review=rid,
                **usage,
            )
            return {**info, "run": run["id"]}

        return result(mutate(req, body.model_dump(), save, prepare), status=201)

    @app.post(API + "/products/{sku}/activations")
    def activate(req: Request, sku: str, body: Revision):
        return result(
            mutate(req, body.model_dump(), lambda c, _: store.activate(c, key(sku), body.version))
        )

    @app.post(API + "/history/{eid}/reversals")
    def reverse(req: Request, eid: str, body: Revision):
        return result(mutate(req, body.model_dump(), lambda c, _: store.undo(c, eid, body.version)))

    @app.post(API + "/questions", status_code=201)
    def ask(req: Request, body: Ask):
        def prepare():
            prior = None
            if body.previous:
                with store.db(req.state.path) as c:
                    record = c.execute("SELECT doc FROM runs WHERE id=?", (body.previous,)).fetchone()
                    if not record:
                        raise Problem("上次查询不存在", 404)
                    prior = json.loads(record["doc"])
                    if "question" not in prior:
                        raise Problem("上次记录并非对话")
            usage = {}
            q = assistant.plan(body.question, body.engine, prior["question"] if prior else None, usage)
            return prior, q, usage

        return result(
            mutate(req, body.model_dump(), lambda c, x: assistant.respond(c, body, *x), prepare),
            status=201,
        )

    @app.post(API + "/evaluations", status_code=201)
    def evaluations(req: Request):
        from .evaluation import evaluate

        def save(c, report):
            detail = f"独立样例通过 {report['passed']} / {report['total']} · {report['durationMs']} ms"
            return store.trace(
                c, "离线评测", "local", [{"label": "回归检查", "detail": detail}], evaluation=report
            )

        return result(mutate(req, {}, save, evaluate), status=201)

    @app.post(API + "/demos/resets")
    def reset(req: Request, body: Confirmation):
        if req.state.space != "demo":
            raise Problem("仅可重置演示数据", 403)

        def clear(c, _):
            from .demo import seed

            for t in (
                "history",
                "reviews",
                "batches",
                "runs",
                "products",
                "sales",
                "aliases",
                "requests",
            ):
                c.execute("DELETE FROM " + t)
            seed(c)
            return {"workspace": "demo"}

        return result(mutate(req, body.model_dump(), clear))

    @app.get(API + "/{resource}")
    def collection(
        req: Request,
        resource: Literal["products", "reviews", "imports", "history", "runs"],
        page: int = Query(1, ge=1, le=100000),
        pageSize: int = Query(20, ge=1, le=100),
    ):
        with store.db(req.state.path) as c:
            return result(store.page_of(c, resource, page, pageSize))

    ui = ROOT / "web" / "dist"
    if (ui / "index.html").is_file():

        @app.get("/")
        def home():
            return FileResponse(ui / "index.html", headers={"Cache-Control": "no-cache"})

        app.mount("/", StaticFiles(directory=ui), name="static")
    return app


app = create_app()

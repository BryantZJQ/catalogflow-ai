"""Opt-in paid smoke test: synthetic inputs, temporary databases, no actual shop access."""

import os
import sys
import tempfile
from pathlib import Path
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fastapi.testclient import TestClient

from catalogflow.api import create_app


def run():
    if not os.getenv("DEEPSEEK_API_KEY"):
        raise SystemExit("Set DEEPSEEK_API_KEY before running")
    with tempfile.TemporaryDirectory() as tmp, TestClient(create_app(tmp)) as c:

        def request(path, **data):
            r = c.post("/api/v1/" + path, headers={"Idempotency-Key": str(uuid4())}, **data)
            obj = r.json()
            if obj["code"]:
                raise RuntimeError(obj["message"])
            return obj["data"]

        q = request("questions", json={"question": "哪些商品采购进价涨幅超过10%？", "engine": "deepseek"})
        print("Tool", q["steps"][0], q["tokens"], q["answer"])
        assert q["view"] == "increases" and len(q["records"]) == 4
        name = "清屿玻璃清洁剂店铺SKU为JY-0500，本期每瓶进价14.80元。"
        b = request(
            "imports",
            files=[("files", ("brief.txt", name.encode(), "text/plain"))],
            data={"vendor": "Example", "engine": "deepseek"},
        )
        r = next(x for x in c.get("/api/v1/reviews").json()["data"]["items"] if x["batch"] == b["id"])
        print("Extraction", r["offer"], r["kind"], r["reasons"])
        assert r["changes"] == {"cost": 1480}
        new = next(x for x in c.get("/api/v1/reviews").json()["data"]["items"] if x["kind"] == "new")
        text = request("reviews/" + new["id"] + "/descriptions", json={"engine": "deepseek"})
        print("New listing", text)
        assert text["name"] and text["description"]
        photo = Path(__file__).resolve().parents[1] / "examples" / "quote.png"
        image = request(
            "imports",
            files=[("files", ("quote.png", photo.read_bytes(), "image/png"))],
            data={"vendor": "Example", "engine": "deepseek"},
        )
        record = next(
            x for x in c.get("/api/v1/reviews").json()["data"]["items"] if x["batch"] == image["id"]
        )
        print("Image", record["offer"]["sku"], record["offer"]["cost"], record["reasons"])
        assert record["offer"]["sku"] == "JY-0500" and record["offer"]["cost"] == 1480
        assert record["kind"] == "blocked" and not record["changes"]
        assert c.get("/api/v1/history").json()["data"]["total"] == 0
        print("OK · 4 calls · synthetic inputs only")


if __name__ == "__main__":
    run()

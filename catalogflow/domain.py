"""Domain invariants. All monetary values on the wire and in storage are fen."""

import re
import unicodedata
from datetime import UTC, datetime
from decimal import Decimal, InvalidOperation
from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, field_validator

MAX_PRICE = 100_000_000
MAX_STOCK = 10_000_000


class Problem(Exception):
    def __init__(self, message: str, status: int = 400, code: int | None = None):
        self.message, self.status, self.code = message, status, code or status * 100 + 1
        super().__init__(message)


def now():
    return datetime.now(UTC).astimezone().isoformat(timespec="milliseconds")


def uid(tag):
    return tag + "-" + uuid4().hex[:16]


def norm(value):
    return re.sub(
        r"[\s_·,，\-×*/.()（）]+", "", unicodedata.normalize("NFKC", str(value or "")).casefold()
    )


def key(value):
    return unicodedata.normalize("NFKC", str(value or "")).strip().upper()


def fen(text):
    if text is None or not str(text).strip():
        return None
    try:
        raw = unicodedata.normalize("NFKC", str(text)).strip()
        if not re.fullmatch(
            r"[¥￥]?\s*(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)(?:\.[0-9]{1,2})?\s*(?:元)?(?:[/每](?:箱|瓶|包|件|个|提|套|袋|支|盒|卷))?",
            raw,
        ):
            raise ValueError
        val = Decimal(re.sub(r"[^0-9.]", "", raw)) * 100
        if not 0 < val <= MAX_PRICE:
            raise ValueError
        return int(val)
    except (ValueError, InvalidOperation):
        raise Problem("金额需为正数，最多两位小数且不超过 100 万元")


class Schema(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Item(Schema):
    sku: str = Field(min_length=1, max_length=40, pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]*$")
    name: str = Field(min_length=1, max_length=100)
    brand: str = Field(default="", max_length=40)
    model: str = Field(default="", max_length=50)
    spec: str = Field(min_length=1, max_length=80)
    category: str = Field(default="其他", min_length=1, max_length=30)
    vendor: str = Field(default="", max_length=64)
    unit: str = Field(default="件", min_length=1, max_length=8)
    units: int = Field(default=1, ge=1, le=10000, strict=True)
    sealed: bool = False
    cost: int = Field(gt=0, le=MAX_PRICE, strict=True)
    price: int = Field(gt=0, le=MAX_PRICE, strict=True)
    stock: int = Field(default=0, ge=0, le=MAX_STOCK, strict=True)
    art: int = Field(default=-1, ge=-1, le=15)
    description: str = Field(default="", max_length=800)
    status: Literal["active", "draft"] = "draft"

    @field_validator("sku", mode="before")
    @classmethod
    def code(cls, v):
        return key(v)


class Offer(Schema):
    """A claim from a supplier, never an instruction to write to the store."""

    name: str = Field(default="", max_length=160)
    sku: str = Field(default="", max_length=64)
    brand: str = Field(default="", max_length=50)
    model: str = Field(default="", max_length=50)
    category: str = Field(default="", max_length=40)
    spec: str = Field(default="", max_length=100)
    unit: str = Field(default="", max_length=8)
    box: int | None = Field(None, gt=0, le=MAX_PRICE, strict=True)
    pack: int | None = Field(None, ge=1, le=10000, strict=True)
    split: bool | None = None
    cost: int | None = Field(None, gt=0, le=MAX_PRICE, strict=True)
    stock: int | None = Field(None, ge=0, le=MAX_STOCK, strict=True)
    retail: int | None = Field(None, gt=0, le=MAX_PRICE, strict=True)
    vendorStock: int | None = Field(None, ge=0, le=MAX_STOCK, strict=True)
    note: str = Field(default="", max_length=400)


class Decision(Schema):
    id: str = Field(max_length=40)
    action: Literal["approve", "ignore", "create", "correct"]
    item: Item | None = None
    sku: str | None = Field(default=None, max_length=40)
    version: int | None = Field(default=None, ge=1, strict=True)
    cost: int | None = Field(default=None, gt=0, le=MAX_PRICE, strict=True)
    stock: int | None = Field(default=None, ge=0, le=MAX_STOCK, strict=True)
    reason: str = Field(default="", max_length=200)
    remember: bool = False
    acceptLoss: bool = Field(False, strict=True)


class BatchDecision(Schema):
    decisions: list[Decision] = Field(min_length=1, max_length=100)


class Ask(Schema):
    question: str = Field(min_length=1, max_length=500)
    engine: Literal["local", "deepseek"] = "local"
    previous: str | None = Field(default=None, max_length=40)


class DraftRequest(Schema):
    engine: Literal["local", "deepseek"] = "local"


class Revision(Schema):
    version: int = Field(ge=1, strict=True)


def rules(offer: Offer, item: dict):
    """The same box may supply split units but is never a replacement for a different sealed pack."""
    changes = {}
    errors = []
    if offer.model and item["model"] and key(offer.model) != key(item["model"]):
        errors.append("型号与店铺记录不一致")
    if offer.brand and item["brand"] and norm(offer.brand) != norm(item["brand"]):
        errors.append("品牌不一致")
    if offer.unit and offer.unit != item["unit"]:
        errors.append("计量单位不一致")
    if offer.spec and norm(offer.spec) != norm(item["spec"]):
        errors.append("规格与店铺记录不一致")
    amt = offer.cost
    if offer.box is not None:
        if not offer.pack:
            errors.append("缺少每箱数量")
        elif not offer.unit:
            errors.append("未注明箱内计量单位")
        elif item["sealed"] and offer.pack != item["units"]:
            errors.append("原箱包数与销售规格不符")
        elif offer.pack != item["units"] and offer.split is not True:
            errors.append("未确认可以拆箱配货")
        else:
            total, rem = divmod(offer.box * item["units"], offer.pack)
            if rem or not 0 < total <= MAX_PRICE:
                errors.append("折算后不是有效的整分金额")
            elif amt is not None and amt != total:
                errors.append("箱价与直接进价冲突")
            else:
                amt = total
    if amt is not None and amt != item["cost"]:
        changes["cost"] = amt
    if offer.stock is not None and offer.stock != item["stock"]:
        changes["stock"] = offer.stock
    if amt is None and offer.box is None and offer.stock is None:
        errors.append("没有可用进价或店铺库存")
    if errors:
        return {}, errors
    return changes, []


def words(text):
    text = norm(text)
    return {text[i : i + 2] for i in range(len(text) - 1)}


def candidates(offer, items):
    a = words(offer.name + offer.model + offer.spec)

    def score(p):
        b = words(p["name"] + p["model"] + p["spec"])
        return len(a & b) / max(1, len(a | b))

    return [p["sku"] for p in sorted(items, key=score, reverse=True) if score(p) >= 0.14][:5]


def alias_key(vendor, offer):
    if not (offer.name and vendor):
        return ""
    return "|".join(
        [
            vendor.casefold(),
            key(offer.sku),
            key(offer.model),
            key(offer.name),
            key(offer.spec),
            offer.unit,
        ]
    )


def match(offer: Offer, items: list[dict], alias=None):
    by_sku = {p["sku"]: p for p in items}
    if offer.sku:
        if key(offer.sku) in by_sku:
            return [by_sku[key(offer.sku)]], "店铺 SKU"
        return [], "未登记的 SKU"
    if alias in by_sku:
        return [by_sku[alias]], "已确认映射"
    if offer.model:
        found = [p for p in items if key(p["model"]) == key(offer.model)]
        if not found:
            return [], "新型号"
        if len(found) > 1 and offer.spec:
            found = [p for p in found if norm(offer.spec) == norm(p["spec"])]
            return found, "型号和规格"
        if len(found) > 1 and (offer.box is None or offer.cost is not None or offer.stock is not None):
            return [], "同型号对应多个规格"
        return found, "按型号折算" if len(found) > 1 else "型号"
    matched = [p for p in items if norm(p["name"]) == norm(offer.name)]
    if len(matched) == 1 and offer.spec and norm(offer.spec) == norm(matched[0]["spec"]):
        return matched, "品名和规格"
    return [], "需核对款式"

"""Convert supported formats into located records. No raw uploads are written to disk."""

import base64
import csv
import io
import re
import zipfile
from dataclasses import dataclass
from pathlib import Path

from defusedxml.ElementTree import fromstring
from openpyxl import load_workbook
from PIL import Image
from pydantic import ValidationError
from pypdf import PdfReader

from .domain import Offer, Problem, fen, norm

COLUMN_NAMES = {
    "sku": "sku|店铺sku|店铺编码|商品编码|商家编码|货号",
    "model": "型号|产品型号|model|商品型号",
    "brand": "品牌|brand",
    "category": "分类|类目|category|商品分类",
    "name": "商品名称|品名|产品名称|商品名|名称|name|title",
    "spec": "规格|销售规格|规格型号|spec",
    "cost": "进价|成本价|单件进价|采购价|cost|单件成本|供货价|采购单价|进货价",
    "retail": "售价|建议零售价|零售价|price|retail|建议售价",
    "stock": "店铺库存|本店库存|门店库存|可售库存",
    "vendorStock": "供货库存|供应商库存|库存|stock",
    "unit": "计量单位|单位|unit|基本单位",
    "box": "箱价|整箱价|每箱价格|含税箱价|box",
    "pack": "每箱数量|每箱包数|装箱数|箱规|pack|每箱件数",
    "split": "允许拆箱|可拆箱|可拆售|允许拆零|split|拆箱",
    "note": "备注|说明|note|描述",
}
LABELS = {norm(v): k for k, seq in COLUMN_NAMES.items() for v in seq.split("|")}


def label(s):
    return LABELS.get(norm(re.sub(r"[(（]元(?:/[^)）]+)?[）)]$", "", s)))


@dataclass
class Record:
    place: str
    text: str
    fields: dict
    image: str | None = None
    cells: dict[str, str] | None = None


def rows_to_records(rows, source):
    headers = []
    for i, row in enumerate(rows, 1):
        if i > 1001:
            raise Problem("每张表最多 1000 行数据")
        cells = [str(x).strip() if x is not None else "" for x in row]
        while cells and not cells[-1]:
            cells.pop()
        if not cells:
            continue
        if len(cells) > 60 or any(len(x) > 1500 for x in cells):
            raise Problem("表格列数或单元格内容超过限制")
        if not headers:
            if sum(bool(label(c)) for c in cells) >= 2:
                headers = cells
                labels = [label(c) for c in cells if label(c)]
                if len(set(labels)) != len(labels):
                    raise Problem("存在重复业务字段，请检查表头")
                continue
            if len(cells) == 1 and i < 4:
                continue
            headers = cells
            continue
        row_data = {}
        raw = {}
        chunks = []
        for col, value in enumerate(cells):
            if not value:
                continue
            header = headers[col] if col < len(headers) and headers[col] else "列" + str(col + 1)
            if header in row_data:
                raise Problem("存在重复表头，请合并后重试")
            row_data[header] = value
            chunks.append(f"{header}={value}")
            if name := label(header):
                raw[name] = value
        if chunks:
            yield Record(f"{source} · 第 {i} 行", " ｜ ".join(chunks), raw, cells=row_data)


def text_records(text, source):
    for i, line in enumerate(text.splitlines(), 1):
        line = line.strip()
        if line:
            yield Record(f"{source} · 第 {i} 行", line, {})


def validate_zip(payload):
    with zipfile.ZipFile(io.BytesIO(payload)) as z:
        if len(z.infolist()) > 400 or sum(f.file_size for f in z.infolist()) > 24 * 1024 * 1024:
            raise Problem("Office 文件解压后过大，请拆分后上传")


def records(filename, raw, engine):
    if not raw or len(raw) > 5 * 1024 * 1024:
        raise Problem("单个文件不能为空或超过 5 MB")
    ext = Path(filename).suffix.lower()
    f = io.BytesIO(raw)
    parts = []
    try:
        if ext in (".txt", ".csv", ".tsv"):
            try:
                text = raw.decode("utf-8-sig")
            except UnicodeDecodeError:
                text = raw.decode("gb18030")
            if ext == ".txt":
                parts = list(text_records(text, "正文"))
            else:
                sep = "\t" if ext == ".tsv" or "\t" in text.splitlines()[0] else ","
                parts = list(
                    rows_to_records(csv.reader(io.StringIO(text), delimiter=sep, strict=True), "表格")
                )
        elif ext == ".xlsx":
            validate_zip(raw)
            wb = load_workbook(f, read_only=True, data_only=False, keep_links=False)
            try:
                if len(wb.worksheets) > 8:
                    raise Problem("一次最多解析 8 张工作表")
                for sheet in wb.worksheets:
                    if sheet.sheet_state != "visible":
                        continue
                    if (sheet.max_row or 0) > 1001 or (sheet.max_column or 0) > 60:
                        raise Problem("工作表最多 1000 行数据、60 列")
                    parts.extend(
                        rows_to_records(sheet.iter_rows(values_only=True, max_col=60), sheet.title)
                    )
            finally:
                wb.close()
        elif ext == ".docx":
            validate_zip(raw)
            with zipfile.ZipFile(f) as z:
                body = fromstring(z.read("word/document.xml")).find("{*}body")
                for i, el in enumerate(body, 1):
                    if el.tag.endswith("}p"):
                        text = "".join(t.text or "" for t in el.findall(".//{*}t")).strip()
                        if text:
                            parts.append(Record(f"正文 · 段落 {i}", text, {}))
                    if el.tag.endswith("}tbl"):
                        rows = [
                            [
                                "".join(t.text or "" for t in c.findall(".//{*}t"))
                                for c in tr.findall("{*}tc")
                            ]
                            for tr in el.findall("{*}tr")
                        ]
                        parts.extend(rows_to_records(rows, f"表 {i}"))
        elif ext == ".pdf":
            pdf = PdfReader(f)
            if pdf.is_encrypted or len(pdf.pages) > 20:
                raise Problem("PDF 需未加密且最多 20 页")
            for i, page in enumerate(pdf.pages, 1):
                text = page.extract_text() or ""
                if not text.strip():
                    raise Problem(f"第 {i} 页无文本，请将扫描页另存为图片后用 DeepSeek 识别")
                parts.extend(text_records(text, f"第 {i} 页"))
        elif ext in (".png", ".jpg", ".jpeg", ".webp"):
            if engine != "deepseek":
                raise Problem("图片需选择 DeepSeek 识别，或改用本地表格")
            with Image.open(f) as im:
                if im.format not in ("PNG", "JPEG", "WEBP") or im.width * im.height > 12_000_000:
                    raise Problem("请选择 1200 万像素以内的 PNG、JPEG 或 WebP")
                im.verify()
                url = "data:" + Image.MIME[im.format] + ";base64," + base64.b64encode(raw).decode()
                parts = [Record("图片", "图片内容由 DeepSeek 转录，请与原图核对", {}, url)]
        else:
            raise Problem("仅支持 XLSX、CSV、TSV、TXT、DOCX、文本 PDF 和图片")
    except Problem:
        raise
    except Exception as e:
        raise Problem("文件无法读取，请检查编码、文件格式或密码") from e
    if not parts:
        raise Problem("未读取到商品行，请检查表头和内容")
    if (
        len(parts) > 1000
        or sum(len(p.text) for p in parts) > 500_000
        or max(len(p.text) for p in parts) > 2000
    ):
        raise Problem("单份资料最多 1000 行、50 万字符，每行最多 2000 字符")
    return parts


def parse_kv(text):
    fields = {}
    for token in re.split(r"[,，;；|｜\t\n]+", text):
        pair = re.split("[:：=]", token, maxsplit=1)
        if len(pair) == 2 and (k := label(pair[0].strip())):
            if k in fields:
                raise Problem("同一行出现多份同名字段")
            fields[k] = pair[1].strip()
    return fields


def as_offer(fields):
    values = {k: v for k, v in fields.items() if k in COLUMN_NAMES and v is not None and v != ""}
    for k in ("cost", "retail", "box"):
        if k in values:
            values[k] = fen(values[k])
    for k in ("pack", "stock", "vendorStock"):
        if k not in values:
            continue
        s = str(values[k]).strip()
        m = re.fullmatch(r"([0-9]{1,8})(包|个|瓶|卷|件|提|袋|套|支|盒)?(?:/箱)?", s)
        if not m:
            raise Problem("数量或箱规无法确定")
        values[k] = int(m[1])
        if m[2] and k == "pack":
            if values.get("unit") and values["unit"] != m[2]:
                raise Problem("箱规单位冲突")
            values["unit"] = m[2]
    if "split" in values:
        flag = str(values["split"]).lower()
        if flag in ["可", "是", "允许", "可拆箱", "可以", "true", "1", "yes"]:
            values["split"] = True
        elif flag in ["否", "不允许", "不拆箱", "不可", "否定", "false", "0", "no"]:
            values["split"] = False
        elif flag in ["未知", "未注明", "null"]:
            values.pop("split")
        else:
            raise Problem("拆箱条件不明确")
    for field in ["name", "brand", "model", "sku", "spec", "note", "category", "unit"]:
        if field in values:
            values[field] = str(values[field])
    try:
        offer = Offer.model_validate(values)
    except ValidationError as e:
        raise Problem("商品字段超出有效范围") from e
    if not (offer.name or offer.sku or offer.model):
        raise Problem("没有识别到品名、SKU 或型号")
    return offer


def local_extract(parts):
    for p in parts:
        try:
            values = p.fields or parse_kv(p.text)
            offer = as_offer(values)
            yield p, offer, ""
        except Problem as exc:
            yield p, Offer(), exc.message

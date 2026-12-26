import io
import zipfile
from xml.sax.saxutils import escape

import pytest
from openpyxl import load_workbook
from PIL import Image
from pypdf import PdfWriter

from catalogflow.demo import catalog, to_csv, to_xlsx
from catalogflow.documents import as_offer, local_extract, records
from catalogflow.domain import Offer, Problem, fen, match, rules


@pytest.mark.parametrize(
    ("raw", "amount"),
    [
        ("￥12.30", 1230),
        ("0.01", 1),
        ("1,299", 129900),
        ("11元/包", 1100),
        ("１２０", 12000),
        (0.1, 10),
        ("", None),
    ],
)
def test_valid_currency(raw, amount):
    assert fen(raw) == amount


@pytest.mark.parametrize(
    "raw",
    [
        "-1",
        "0",
        "0.005",
        "1.2.3",
        "1e5",
        "¥8-12",
        "NaN",
        "一百",
        "8美元",
        "10,0",
        "=1+1",
        "9999999999999",
    ],
)
def test_invalid_currency(raw):
    with pytest.raises(Problem):
        fen(raw)


def test_table_and_units():
    content = to_xlsx(
        [
            ["示例清单"],
            ["商品名称", "型号", "每箱数量", "可拆箱", "箱价（元）"],
            ["柔韧抽纸", "V2182", "24包", "允许", 108],
        ]
    )
    part, o, error = next(local_extract(records("e.xlsx", content, "local")))
    assert not error and part.place == "商品明细 · 第 3 行"
    assert (o.box, o.pack, o.unit) == (10800, 24, "包")
    hits, m = match(o, [p.model_dump() for p, d in catalog()])
    assert len(hits) == 3 and m == "按型号折算"
    assert [rules(o, p)[0].get("cost") for p in hits] == [1350, 8100, None]
    assert rules(o, hits[2])[1]


@pytest.mark.parametrize(
    "overrides",
    [
        {"pack": None},
        {"split": None},
        {"split": False},
        {"unit": "瓶"},
        {"cost": 900},
        {"box": 10801},
        {"model": "V2182B"},
        {"spec": "150抽x4包"},
        {"brand": "别家"},
    ],
)
def test_no_unsafe_match(overrides):
    o = Offer(**({"box": 10800, "unit": "包", "split": True, "pack": 24, "model": "V2182"} | overrides))
    p = next(catalog())[0].model_dump()
    delta, errors = rules(o, p)
    assert not delta and errors


def test_unknown_and_similar():
    items = [p.model_dump() for p, _ in catalog()]
    for o in [
        Offer(model="V2182", cost=1000),
        Offer(name="云朵柔韧抽纸"),
        Offer(sku="new", model="H500"),
    ]:
        assert not match(o, items)[0]


@pytest.mark.parametrize(
    ("name", "raw"),
    [
        ("x.xlsx", b"invalid"),
        ("x.csv", b""),
        ("x.zip", b"z"),
        ("x.txt", b"x" * 2200),
        ("x.jpg", b"x"),
        ("x.txt", b"x" * (5 * 1024 * 1024 + 1)),
        ("x.csv", "进价,成本价\n10,20".encode()),
    ],
)
def test_exceptions(name, raw):
    with pytest.raises(Problem):
        records(name, raw, "local")


def test_docx_and_location():
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr(
            "word/document.xml",
            '<w:document xmlns:w="urn:word"><w:body><w:p><w:r><w:t>'
            + escape("店铺SKU=XY-0500，进价=10.2")
            + "</w:t></w:r></w:p></w:body></w:document>",
        )
    part, o, error = next(local_extract(records("letter.docx", buf.getvalue(), "local")))
    assert not error and "段落 1" in part.place and o.cost == 1020


def test_blank_page_is_explicit():
    f = io.BytesIO()
    pdf = PdfWriter()
    pdf.add_blank_page(120, 200)
    pdf.write(f)
    with pytest.raises(Problem, match="无文本"):
        records("empty.pdf", f.getvalue(), "local")


def test_pdf_text():
    from pypdf.generic import DecodedStreamObject, DictionaryObject
    from pypdf.generic import NameObject as N

    f = io.BytesIO()
    pdf = PdfWriter()
    p = pdf.add_blank_page(500, 200)
    font = DictionaryObject(
        {N("/Type"): N("/Font"), N("/Subtype"): N("/Type1"), N("/BaseFont"): N("/Helvetica")}
    )
    p[N("/Resources")] = DictionaryObject({N("/Font"): DictionaryObject({N("/F1"): font})})
    stream = DecodedStreamObject()
    stream.set_data(b"BT /F1 13 Tf 20 80 Td (SKU=JY-0500,cost=11.99) Tj ET")
    p[N("/Contents")] = stream
    pdf.write(f)
    part, o, error = next(local_extract(records("ok.pdf", f.getvalue(), "local")))
    assert not error and "第 1 页" in part.place and o.cost == 1199


def test_image_gating():
    f = io.BytesIO()
    Image.new("RGB", (128, 64)).save(f, "PNG")
    rec = records("image.png", f.getvalue(), "deepseek")[0]
    assert rec.image.startswith("data:image/png;base64,")
    with pytest.raises(Problem):
        records("image.png", f.getvalue(), "local")


def test_gbk_and_non_store_stock():
    row = records("a.csv", "商品编码,库存,进价\nJY-0500,700,9.00".encode("gb18030"), "local")[0]
    o = as_offer(row.fields)
    assert o.vendorStock == 700 and o.stock is None
    p = next(i.model_dump() for i, d in catalog() if i.sku == o.sku)
    assert rules(o, p) == ({"cost": 900}, [])
    assert rules(Offer(stock=0), p) == ({"stock": 0}, [])


def test_escaped_files():
    assert "'=3*5" in to_csv([["=3*5"]]).decode("utf-8-sig")
    assert load_workbook(io.BytesIO(to_xlsx([["=3*5"]]))).active["A1"].data_type == "s"

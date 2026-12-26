"""Fictional shop, reproducible fixtures, no commercial records."""

import csv
import io
from datetime import date, timedelta
from random import Random

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill

from .documents import local_extract, records
from .domain import Item
from .store import save_batch, write_item

SOURCE = [
    # SKU · title · brand · model · spec · selling unit · base qty · sealed · cost · price · stock · avg sales · art
    (
        "ZY-2182-03",
        "云朵柔韧抽纸",
        "云朵",
        "V2182",
        "150 抽 × 3 包",
        "包",
        3,
        False,
        900,
        1590,
        162,
        18,
        0,
    ),
    ("JY-2100", "海盐清香洗衣液", "清屿", "L2100", "海盐香 · 2 kg", "瓶", 1, False, 2850, 4690, 83, 9, 1),
    ("XY-0500", "甜橙泡沫洗手液", "森序", "H500", "甜橙 · 500 ml", "瓶", 1, False, 1230, 1990, 52, 7, 2),
    ("ZY-0236", "原色厨房吸水纸", "云朵", "K236", "70 节 × 2 卷", "提", 1, False, 650, 1290, 36, 6, 3),
    (
        "JY-1200",
        "青柠餐具洗洁精",
        "清屿",
        "D1200",
        "青柠 · 1.2 kg",
        "瓶",
        1,
        False,
        1080,
        1690,
        142,
        11,
        4,
    ),
    ("XY-0080", "樱花香清洁湿巾", "森序", "W80", "80 片 / 罐", "罐", 1, False, 980, 1680, 21, 5, 5),
    ("ZY-0060", "小兔手口湿巾", "云朵", "W60", "60 片 / 包", "包", 1, False, 570, 990, 180, 12, 6),
    ("ZY-0012", "竹纤维本色卷纸", "云朵", "B12", "140 克 × 12 卷", "提", 1, False, 2210, 3390, 34, 5, 7),
    ("XY-0600", "草本平衡洗发露", "森序", "S600", "草本 · 600 ml", "瓶", 1, False, 3250, 5990, 12, 4, 8),
    ("ZR-0003", "珊瑚绒毛巾套装", "织然", "T03", "三色 · 3 条装", "套", 1, False, 1850, 3290, 95, 4, 9),
    ("ZY-0100", "棉柔洁面巾", "云朵", "C100", "100 抽 / 盒", "盒", 1, False, 980, 1690, 125, 9, 10),
    ("JY-0500", "绿茶玻璃清洁剂", "清屿", "G500", "喷雾 · 500 ml", "瓶", 1, False, 1160, 2190, 42, 3, 11),
    ("QJ-0030", "加厚抽绳垃圾袋", "日用研习", "GB30", "30 只 / 卷", "卷", 1, False, 390, 790, 103, 8, 12),
    ("JY-0036", "紫藤香洗衣凝珠", "清屿", "L36", "36 颗 / 袋", "袋", 1, False, 2580, 3990, 17, 6, 13),
    ("QJ-0050", "加厚密封保鲜袋", "日用研习", "Z50", "50 只 / 盒", "盒", 1, False, 590, 1090, 44, 5, 14),
    ("QJ-0004", "双面清洁海绵", "日用研习", "SP4", "4 片 / 组", "组", 1, False, 420, 790, 70, 4, 15),
    (
        "ZY-2182-18",
        "云朵柔韧抽纸",
        "云朵",
        "V2182",
        "150 抽 × 18 包",
        "包",
        18,
        False,
        5400,
        7990,
        33,
        3,
        0,
    ),
    (
        "ZY-2182-48",
        "云朵柔韧抽纸",
        "云朵",
        "V2182",
        "150 抽 × 48 包原箱",
        "包",
        48,
        True,
        14400,
        18900,
        8,
        1,
        0,
    ),
]
CATS = [
    "纸品湿巾",
    "衣物洗护",
    "个护清洁",
    "厨房用品",
    "厨房用品",
    "纸品湿巾",
    "纸品湿巾",
    "纸品湿巾",
    "个护清洁",
    "家居日用",
    "个护清洁",
    "家居日用",
    "家居日用",
    "衣物洗护",
    "厨房用品",
    "厨房用品",
]
VENDORS = {
    "云朵": "云朵纸业",
    "清屿": "清屿家清",
    "森序": "森序生活",
    "织然": "织然家居",
    "日用研习": "日用研习社",
}


def catalog():
    for sku, name, brand, model, spec, unit, units, sealed, cost, price, stock, daily, art in SOURCE:
        yield (
            Item(
                sku=sku,
                name=name,
                brand=brand,
                model=model,
                spec=spec,
                unit=unit,
                units=units,
                sealed=sealed,
                cost=cost,
                price=price,
                stock=stock,
                art=art,
                vendor=VENDORS[brand],
                category=CATS[art],
                status="active",
            ),
            daily,
        )


def seed(c):
    rng = Random(725)
    for item, avg in catalog():
        write_item(c, item.model_dump(), 1)
        for i in range(30):
            day = date.today() - timedelta(days=29 - i)
            qty = round(avg * rng.uniform(0.58, 1.42) * (1.24 if day.weekday() >= 5 else 1))
            c.execute(
                "INSERT INTO sales VALUES(?,?,?,?,?)",
                (day.isoformat(), item.sku, qty, item.price, item.cost),
            )
    for name, rows in [
        (
            "森序生活",
            [
                ["型号", "品名", "品牌", "分类", "规格", "进价", "建议售价", "备注"],
                [
                    "H500",
                    "甜橙泡沫洗手液",
                    "森序",
                    "个护清洁",
                    "甜橙 · 500 ml",
                    "11.50",
                    "19.90",
                    "泵头装",
                ],
                ["S600", "草本平衡洗发露", "森序", "个护清洁", "草本 · 600 ml", "32.50", "", "维持原价"],
                ["B350", "白茶沐浴露", "森序", "个护清洁", "白茶 · 350 ml", "16.50", "29.90", "按压瓶"],
            ],
        ),
        (
            "清屿家清",
            [
                ["商品编码", "商品名称", "进价", "库存", "备注"],
                ["JY-2100", "海盐清香洗衣液", "31.20", 360, "新批次 · 2 kg"],
                ["JY-1200", "青柠餐具洗洁精", "9.60", 680, "新报价含税"],
                ["JY-0500", "绿茶玻璃清洁剂", "11.60", 42, "维持原价"],
                ["JY-0036", "紫藤香洗衣凝珠", "29.80", 75, "36 颗 / 袋"],
            ],
        ),
        (
            "云朵纸业",
            [
                ["型号", "品名", "箱价", "每箱数量", "单位", "允许拆箱", "备注"],
                ["V2182", "云朵柔韧抽纸", 108, 24, "包", "是", "150 抽，3 包一提，整提配货"],
                ["K236", "原色厨房吸水纸", 86.4, 12, "提", "是", "2 卷装"],
                ["W60", "小兔手口湿巾", 90, "", "包", "是", "新包装，箱规待定"],
            ],
        ),
    ]:
        filename = name + " · 供货清单.xlsx"
        docs = records(filename, to_xlsx(rows), "local")
        claims = [(filename, *x) for x in local_extract(docs)]
        save_batch(
            c,
            name,
            [filename],
            claims,
            "local",
            [{"label": "读取 Excel", "detail": f"{len(claims)} 行 · 演示资料"}],
            {},
        )


def example_rows():
    return [
        [
            "商品编码",
            "型号",
            "商品名称",
            "规格",
            "进价",
            "箱价",
            "每箱数量",
            "单位",
            "可拆售",
            "建议售价",
            "品牌",
            "分类",
            "备注",
        ],
        ["", "V2182", "云朵柔韧抽纸", "", "", 108, 24, "包", "是", "", "云朵", "纸品湿巾", "三包一提"],
        [
            "ZR-0003",
            "T03",
            "珊瑚绒毛巾套装",
            "三色 · 3 条装",
            17.2,
            "",
            "",
            "套",
            "",
            "",
            "织然",
            "家居日用",
            "更新进货价",
        ],
        [
            "QJ-0030",
            "GB30",
            "加厚抽绳垃圾袋",
            "30 只 / 卷",
            4.8,
            "",
            "",
            "卷",
            "",
            "",
            "日用研习",
            "家居日用",
            "新批次",
        ],
        [
            "QJ-0004",
            "SP4",
            "双面清洁海绵",
            "4 片 / 组",
            "",
            "72",
            "",
            "组",
            "是",
            "",
            "日用研习",
            "厨房用品",
            "待补箱规",
        ],
        ["", "X215", "柚香护手霜", "50 ml", 8.5, "", "", "支", "", "15.90", "青栀", "个护清洁", "便携装"],
    ]


def to_xlsx(rows):
    wb = Workbook()
    ws = wb.active
    ws.title = "商品明细"
    ws.freeze_panes = "B2"
    for idx, row in enumerate(rows, 1):
        for j, value in enumerate(row, 1):
            cell = ws.cell(idx, j, value)
            if isinstance(value, str):
                cell.data_type = "s"
            cell.font = Font(
                name="Microsoft YaHei", size=11, bold=idx == 1, color="FFFFFF" if idx == 1 else "1B3640"
            )
            cell.fill = PatternFill(
                "solid", fgColor="007D68" if idx == 1 else ("F1F8F6" if idx % 2 else "FFFFFF")
            )
            cell.alignment = Alignment(vertical="center")
            ws.column_dimensions[cell.column_letter].width = min(
                55, max(ws.column_dimensions[cell.column_letter].width, 15, len(str(value)) * 2 + 4)
            )
        ws.row_dimensions[idx].height = 26
    ws.auto_filter.ref = ws.dimensions
    f = io.BytesIO()
    wb.save(f)
    return f.getvalue()


def to_csv(rows):
    f = io.StringIO(newline="")
    w = csv.writer(f)
    for row in rows:
        w.writerow(
            [
                (
                    "'" + v
                    if isinstance(v, str)
                    and v.lstrip().startswith(("=", "-", "+", "@", "＝", "＋", "－", "＠"))
                    else v
                )
                for v in row
            ]
        )
    return f.getvalue().encode("utf-8-sig")

# CatalogFlow · AI 电商运营工作台

供应商把一箱纸从 48 包改成 24 包，整箱报价从 144 元降到了 108 元。店里有 3 包装、18 包装、48 包原箱三种卖法。能直接更新成本吗？

CatalogFlow 从供货资料中提取报价，按店铺实际销售规格换算成本。运营人员可以追溯原文、核实冲突、批量确认或撤销，也可以整理新品、查看毛利变化，用自然语言追问数据。

**Python · FastAPI · SQLite · React · TypeScript · DeepSeek**　｜　单人本机应用　｜　无密钥可体验

[快速启动](#快速启动) · [报价审核](docs/shots/decision.png) · [搜索与命令](docs/shots/commands.png) · [DeepSeek 追问](docs/shots/deepseek-query.png) · [工具调用](docs/shots/trace.png) · [经营分析](docs/shots/trends.png) · [手机布局](docs/shots/narrow.png)

![工作台并排显示待审报价、抽纸的进价和毛利率变化，以及供应商报价原文的字段](docs/shots/workbench.png)

## 快速启动

准备 [uv](https://docs.astral.sh/uv/getting-started/installation/) 和 [Node.js](https://nodejs.org/) 22.12+，建议使用 Node 22 LTS。首次安装依赖需要联网。以下命令均在项目根目录执行。

```sh
git clone https://github.com/BryantZJQ/catalogflow-ai.git
cd catalogflow-ai
```

**Windows** 直接双击 [start.cmd](start.cmd)。脚本准备 Python 3.12 虚拟环境、在需要时构建前端，然后打开工作台。已有环境中也可以用 `.\start.cmd --offline --port 8796` 强制关闭模型并手动打开浏览器。

**macOS、Linux 或 Windows 终端** 可逐步执行以下命令。

```sh
uv sync --frozen --python 3.12
npm --prefix web ci
npm --prefix web run build
uv run --frozen python -m catalogflow --offline
```

访问 [运营工作台](http://127.0.0.1:8796/) 或 [API 文档](http://127.0.0.1:8796/docs)。按 Ctrl+C 停止。端口被占用时加 `--port 8797`。PowerShell 若拦截 npm 脚本，改用 `npm.cmd`。

## 现场演示

首次运行生成「拾光日用」演示店铺，含 18 个在售规格、3 份虚构供应商资料和近 30 天模拟销售日报。点击侧栏底部的店铺名可以切换工作区或重置演示店铺。重置会清空该工作区的手动操作。

### 一行报价，三种处理

在工作台点选「云朵柔韧抽纸」，或按 Ctrl+K 搜 `V2182`，从「待审核」中选一条。右侧的「来源依据」显示每箱 24 包，箱价 108 元，允许拆箱。点击「展开原文」可以对照供应商表格的第 2 行。

桌面端可拖动分隔线调整详情栏宽度，刷新后保留设置。用 ↑ / ↓ 或 J / K 切换报价，按 Enter 单独查看。手机上点选一行即可[核对报价](docs/shots/narrow-review.png)。勾选可更新的行后出现批量操作栏，亏损、冲突和已过期的报价无法勾选。

| 销售规格 | 现成本 | 新报价折算 | 审核结果 |
| --- | ---: | ---: | --- |
| 3 包 | ¥9.00 | 108 ÷ 24 × 3 = ¥13.50 | 可勾选，等待人工确认 |
| 18 包 | ¥54.00 | 108 ÷ 24 × 18 = ¥81.00 | 售价 ¥79.90，每件亏 ¥1.10，单独确认风险 |
| 48 包原箱 | ¥144.00 | 无适用箱规 | 两箱 24 包无法替代一箱 48 包，要求核实 |

![18 包装每件将亏损 1.10 元，需单独确认风险](docs/shots/decision.png)

1. 在 **AI 助手** 问「哪些商品进价上涨超过 10%？」再问「其中哪些调整后会亏损？」。初始数据分别返回 4 个和 1 个规格。点击结果查看原文或带着结果进入审核中心。
2. 在 **审核中心** 确认 3 包装，再到 **变更记录** 查看前后快照，撤销这次修改。撤销会生成新版本，老报价不会自动恢复为可执行状态。
3. 在 **新品** 标签找到白茶沐浴露，点击「创建草稿」和「整理文案」。核对编码、进价、售价和描述后保存，再到商品库单独启用。
4. 在 **经营分析** 切换销售额和商品毛利，查看各规格对毛利的影响。历史毛利用成交时的成本。报价的模拟影响为 `（当前进价 − 建议进价）× 近 30 天销量`，假设售价、销量不变，未扣平台、物流和营销费用。
5. 在 **开发者中心** 打开一次运行，查看工具参数、返回条数、耗时和用量。点击「运行离线评测」核对 [20 个标注场景](docs/shots/report.png)。

## 导入自己的资料

切换到「我的店铺」，按 **商品库 → 导入底表 → 资料中心 → 导入资料 → 审核中心** 操作。先下载底表模板试跑，再用自己的脱敏数据替换样例行。底表按新 SKU 导入，已有 SKU 会使整批失败。日常调价请走供应商资料入口。

| 场景 | 文件和约束 |
| --- | --- |
| 商品底表 | XLSX、CSV 或 TSV。至少填写商品编码、商品名称、规格、进价、售价。按箱折算时还需正确填写型号、单位、每规格数量和原箱标记 |
| 供应商报价 | [Excel 示例](examples/supplier.xlsx)、CSV、TSV、TXT、DOCX 或带文字层的 PDF。本地按表头或逐行 `商品编码=JY-0500，进价=14.80` 解析 |
| 图片与非结构化资料 | [虚构报价图](examples/quote.png)、JPEG、WebP 或自然语言。图片需启用 DeepSeek，转录结果需逐条人工核对。扫描 PDF 请先将页面另存为图片 |
| 销售日报 | 从「经营分析」下载模板，每个日期和 SKU 一条，含销量、成交单价、成交成本。接受近 30 天日报，重复行整批拒绝，导入不扣库存 |
| 导出 | 已启用商品、新品草稿、变更记录、需补问问题可导出 XLSX 或 CSV。模板为本项目通用格式，未对接任何店铺平台 |

每批供应商资料最多 5 个文件、合计 12 MB，单个文件不超过 5 MB。每批最多 1,000 条输入记录，DeepSeek 单文件限 40 行和 18,000 字符。普通「库存」按供货方库存处理，只有明确的店铺库存能形成库存更新。系统不会根据供应商建议零售价修改现有商品售价。

## DeepSeek 与数据边界

服务端从环境变量 `DEEPSEEK_API_KEY` 读取密钥。配置后重新启动，省略 `--offline`。如果已在本机设置，直接运行以下命令即可。

```sh
uv run --frozen python -m catalogflow --open
```

- **本地模式** 使用表头映射、字段规则和关键词查询。无密钥也能进行审核、建品、导出、分析和离线评测。
- **资料提取** 使用 [DeepSeek JSON Output](https://api-docs.deepseek.com/zh-cn/guides/json_mode/)。用户在上传窗口选择模型并确认后，发送提取的文本或整张图片。整理文案时发送对应原文。程序复核来源行、关键数字与单位，模型结果仍需人审。
- **运营问答** 使用 [Tool Calls](https://api-docs.deepseek.com/zh-cn/guides/tool_calls/)。有密钥时问答默认选中 DeepSeek，发送本轮问题及上一轮问题。服务端只接受一次 `inspect_catalog` 只读调用，校验意图与参数后查询本地数据，用确定性模板生成回答。追问可以沿用上一轮 SKU 集合。导出仍需点击下载，补问内容仅生成草稿。
- **使用记录** 成功调用保留工具参数、耗时和 token 数。服务返回缓存细分数据时，界面按 [DeepSeek 公开费率](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/) 快照估算费用范围，以账户账单为准。失败时明确报错，不会静默改用其他模型。
- **本地存储** `data/demo.db` 和 `data/local.db` 分开保存商品、原文片段、对话、审核与操作记录。应用不保留整份上传文件，图片留存的是转录片段。可用环境变量 `CATALOGFLOW_DATA` 更换目录。请自行保管原件，上传前移除敏感信息。密钥、数据库、测试产物不进入仓库。

![实际 DeepSeek 两轮问答，先查涨价，再定位亏损规格](docs/shots/deepseek-query.png)

## 从原文到变更记录

| 入口 | 职责 |
| --- | --- |
| [documents.py](catalogflow/documents.py) / [model.py](catalogflow/model.py) | `records` 生成带位置的行，本地或模型提取为 `Offer`。原文与推断分开保存 |
| [domain.py](catalogflow/domain.py) | `match` 按 SKU、已确认映射、型号与规格等匹配。相似候选只用于人工核对。`rules` 用整数分换算箱价，不整分、缺箱规、单位冲突会拦截 |
| [store.py](catalogflow/store.py) | `classify` 检查同批冲突。`decide` 在 SQLite 事务中复核待审状态、竞争报价、版本与毛利风险，最多 100 条一次提交。`undo` 检查原快照，避免覆盖后续操作 |
| [assistant.py](catalogflow/assistant.py) / [sales.py](catalogflow/sales.py) | `plan` 选择只读意图，`run_query` 关联报价和商品，`metrics` 汇总历史日报 |
| [api.py](catalogflow/api.py) / [web/src](web/src) | FastAPI 提供版本化接口，React 处理多选、来源对照、审批和导出 |
| [evaluation.py](catalogflow/evaluation.py) | 内存中建立独立样例库，比较人工标注的规则结果、问答意图和条数 |

本机接口以 `/api/v1` 开头。`X-Workspace` 取 `demo` 或 `local`，默认 `demo`。写操作需带 `Idempotency-Key`，相同键和请求内容重复提交会重放结果，换内容会返回 409。JSON 金额以分计，表格以人民币元计。列表接受 `page` 和 `pageSize`，默认每页 20 条，上限 100。以下命令只查询演示数据。

```sh
curl "http://127.0.0.1:8796/api/v1/reviews?page=1&pageSize=3"
```

应用面向单人在本机使用，默认仅监听回环地址，没有多用户认证。请勿直接暴露到公网。浏览器按页取回工作区明细后在本地筛选，适合小规模商品库。新品启用和审核只更新本地库。

## 验证

```sh
uv sync --frozen --python 3.12
uv run --frozen pytest -q
uv run --frozen python -m catalogflow.evaluation
uv run --frozen ruff check
cd web
npm ci
npm run build
npx playwright install chromium
npm run e2e
```

浏览器测试会临时启动离线服务，使用独立数据目录和 18786 端口。电脑已有 Chrome 时可跳过安装 Chromium，在 PowerShell 运行 `$env:CF_BROWSER = "chrome"` 后执行 `npm.cmd run e2e`。

[后端测试](tests) 覆盖解析、防重复提交、并发审批、回滚、跨工作区隔离和模型失败。[浏览器测试](web/e2e/workflows.spec.ts) 覆盖分栏与键盘操作、筛选与多选、亏损确认、撤销、建品、导入导出、追问和窄屏操作。离线评测只检验随仓库附带的 20 个固定场景，无法据此推算真实业务准确率。

如需验证真实模型，在仓库根目录配置好密钥后，主动执行 `uv run --frozen python scripts/live_check.py`。该脚本用虚构样例在临时数据库中验证工具选择、文本提取、文案生成和图片核实，通常发起 4 次计费请求，不参与默认测试。

## 界面与开源组件

工作台参考了 [Linear 的导航设计](https://linear.app/now/behind-the-latest-design-refresh)、[Shopify 的批量操作](https://help.shopify.com/en/manual/shopify-admin/productivity-tools/bulk-actions) 和 [Ant Design 的数据列表规范](https://ant.design/docs/spec/data-list-cn/)。

- [报价列表与分栏](web/src/Dashboard.tsx) 使用 [Ant Design](https://github.com/ant-design/ant-design) 的 Table、Splitter 和 Dropdown。[导入窗口](web/src/Merch.tsx) 使用 Upload.Dragger，确认后才提交文件。
- [搜索与命令](web/src/Shell.tsx) 使用 [cmdk](https://github.com/dip/cmdk)，可搜索商品、报价、页面和常用操作。
- [经营趋势图](web/src/SalesChart.tsx) 使用 [Recharts](https://github.com/recharts/recharts)，进入经营分析时加载。
- 图标来自 [Lucide](https://lucide.dev/)。字体 [Geist](web/public/geist-license.txt) 和 [Noto Sans SC](web/public/noto-license.txt) 随前端资源在本地加载。

商品、店铺、供应商和销售流水均为虚构示例。商品缩略图由 AI 生成。

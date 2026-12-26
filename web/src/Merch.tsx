import { useState } from 'react'
import { Upload, Grid, Table, type TableColumnsType } from 'antd'
import {
  ArrowRight,
  ChevronRight,
  FileDown,
  FileUp,
  Download,
  X,
  CircleCheck,
  Check,
  Plus,
  FolderInput,
} from 'lucide-react'
import {
  Head,
  UploadBtn,
  ExportBtn,
  Empty,
  FileIcon,
  Field,
  EngineToggle,
  Dialog,
  Thumb,
  SearchBox,
  Select,
  Tabs,
  useSlice,
  Loading,
} from './ui'
import { useApp, when, find, margin, money, type Engine, type Item, type ImportBatch } from './core'

export function Imports() {
  const { data, go, save, open } = useApp()
  const [q, set] = useState('')
  const rows = data.imports.filter((b) => find(q, b.vendor, ...b.files))
  const { page, controls } = useSlice(rows, q)
  return (
    <>
      <Head title="资料中心" sub="按供应商导入资料，提取商品明细后再逐条核对。">
        <button className="btn" onClick={() => save('sample')}>
          <FileDown />
          报价样表
        </button>
        <button className="btn" onClick={() => open({ type: 'base' })}>
          <FolderInput />
          导入底表
        </button>
        <UploadBtn />
      </Head>

      <section className="panel">
        <div className="toolbar">
          <h2>导入批次</h2>
          <div className="spacer" />
          <SearchBox q={q} set={set} placeholder="搜索文件或供应商…" />
        </div>
        {page.map((b) => {
          const rem = data.reviews.filter((r) => r.batch === b.id && r.state === 'pending').length
          return (
            <button className="listRow" key={b.id} onClick={() => go('reviews', b.id)}>
              <FileIcon name={b.files[0]} />
              <span className="grow">
                <strong className="cut">{b.files.join('、')}</strong>
                <small>
                  {b.vendor} · {when(b.created)} · {b.lines} 行
                </small>
              </span>
              <span className="muted hideSmall">{b.engine === 'local' ? '本地规则' : 'DeepSeek'}</span>
              <span className={'badge ' + (rem ? 'change' : 'applied')}>
                {rem ? rem + ' 条待审核' : '已处理'}
              </span>
              <ChevronRight />
            </button>
          )
        })}
        {rows.length ? controls : <Empty text="没有匹配的资料批次" />}
      </section>
    </>
  )
}

export function ImportDialog({ base = false, sales = false }: { base?: boolean; sales?: boolean }) {
  const { data, space, go, save, act, notice, busy } = useApp()
  const [vendor, setVendor] = useState(''),
    [engine, setEngine] = useState<Engine>('local'),
    [files, setFiles] = useState<File[]>([])
  const [confirmed, check] = useState(false)
  function choose(raw: File[]) {
    if (!raw?.length) return
    const selected = Array.from(raw)
    if (selected.length + files.length > (base ? 1 : 5)) return notice('超出可上传的文件数量', true)
    if (selected.some((f) => !f.size || f.size > 5 * 1024 * 1024))
      return notice('每个文件应非空且不超过 5 MB', true)
    const all = files.concat(selected)
    if (new Set(all.map((f) => f.name)).size !== all.length) return notice('同一批次不能包含同名文件', true)
    if (all.reduce((n, f) => n + f.size, 0) > 12 * 1024 * 1024) return notice('文件合计不能超过 12 MB', true)
    if (!base && !vendor)
      setVendor(
        selected[0].name
          .replace(/\.[^.]+$/, '')
          .split(/[·_]/)[0]
          .trim()
          .slice(0, 64),
      )
    setFiles([...files, ...selected])
    check(false)
  }
  const image = files.some((f) => /\.(jpe?g|png|webp)$/i.test(f.name))
  function submit() {
    if (!files.length || (!base && !vendor.trim())) return notice('请填写供应商并选择资料', true)
    const f = new FormData()
    files.forEach((file) => f.append(base ? 'file' : 'files', file))
    if (!base) {
      f.append('vendor', vendor)
      f.append('engine', engine)
    }
    if (sales)
      act<{ count: number }>('sales/imports', f, (x) => {
        notice('已导入 ' + x.count + ' 条销售日报')
        go('analytics')
      })
    else if (base)
      act<{ count: number }>('products/imports', f, (x) => {
        notice('底表已添加 ' + x.count + ' 个商品规格')
        go('products')
      })
    else
      act<ImportBatch>('imports', f, (x) => {
        notice('已处理 ' + x.lines + ' 条资料，生成 ' + x.count + ' 条记录')
        go('reviews', x.id)
      })
  }
  return (
    <Dialog
      title={sales ? '导入销售日报' : base ? '导入商品底表' : '导入供应商资料'}
      footer={
        <>
          <button className="link" onClick={() => save(sales ? 'sales' : base ? 'baseline' : 'sample')}>
            <Download />
            下载样表
          </button>
          <div className="spacer" />
          <button
            className="btn primary"
            onClick={submit}
            disabled={
              busy ||
              !files.length ||
              (base
                ? !confirmed
                : !vendor.trim() || (image && engine === 'local') || (engine === 'deepseek' && !confirmed))
            }
          >
            {busy ? <Loading /> : <ArrowRight />}
            {busy ? '正在处理…' : base ? '确认添加' : '解析并预览'}
          </button>
        </>
      }
    >
      {sales ? (
        <div className="note">
          每个在售 SKU 每天汇总一行，限近 30
          天。成交单价与成交成本均按销售规格填元。已有日报将阻止整批写入，导入不扣减库存。
        </div>
      ) : base ? (
        <div className="note">
          仅添加新
          SKU，遇到重复会取消整批。按表中「状态」决定在售或草稿，留空默认在售。每个规格必须有唯一商品编码。
        </div>
      ) : (
        <>
          <Field title="供应商" value={vendor} onChange={setVendor} max={64} placeholder="例如，云朵纸业" />
          <div className="between wrap">
            <strong>解析方式</strong>
            <EngineToggle
              value={engine}
              set={(v) => {
                setEngine(v)
                check(false)
              }}
            />
          </div>
          {!data.status.deepseek && <small>当前为离线模式。服务端配置 DEEPSEEK_API_KEY 后可启用模型。</small>}
        </>
      )}
      <Upload.Dragger
        disabled={busy}
        aria-label="选择资料"
        multiple={!base}
        openFileDialogOnClick
        showUploadList={false}
        fileList={[]}
        accept={base ? '.xlsx,.csv,.tsv' : '.xlsx,.csv,.tsv,.docx,.txt,.pdf,.jpg,.jpeg,.png,.webp'}
        beforeUpload={(file, list) => {
          if (file === list[0]) choose(list)
          return Upload.LIST_IGNORE
        }}
      >
        <div className="dropzone">
          <FileUp />
          <b>拖放文件到这里，或点击选择</b>
          <small>
            {base
              ? '单个 XLSX、CSV 或 TSV 文件'
              : engine === 'local'
                ? 'XLSX、CSV、TSV、TXT、DOCX、文本 PDF'
                : '表格、文档、JPG、PNG、WebP'}{' '}
            · 单文件上限 5 MB
          </small>
          {!base && (
            <small>最多 5 份 · 合计 12 MB · {engine === 'local' ? '合计 1000 行' : '每份 40 行'}</small>
          )}
        </div>
      </Upload.Dragger>
      {files.map((f, i) => (
        <div className="row" key={i}>
          <FileIcon name={f.name} />
          <span className="grow cut">{f.name}</span>
          <button
            className="iconBtn"
            aria-label="移除文件"
            onClick={() => {
              setFiles(files.filter((_, j) => j !== i))
              check(false)
            }}
            disabled={busy}
          >
            <X />
          </button>
        </div>
      ))}
      {base ? (
        <label className="row">
          <input type="checkbox" checked={confirmed} onChange={(e) => check(e.target.checked)} />
          我已核对数据，确认添加至{space === 'demo' ? '演示店铺' : '我的店铺'}
        </label>
      ) : engine === 'deepseek' ? (
        <label className="note row">
          <input type="checkbox" checked={confirmed} onChange={(e) => check(e.target.checked)} />
          同意将所选文件的提取文本或整张图片发给 DeepSeek，按 API 用量计费。请先脱敏。
        </label>
      ) : image ? (
        <div className="note warning">图片需要选择 DeepSeek，或先移除图片。</div>
      ) : (
        <div className="note">
          本地规则读取标准表头，纯文本每行可写「型号=H500，进价=11.50」。自然语言请选
          DeepSeek。导入完成后仍需审核，商品库不会自动修改。
        </div>
      )}
    </Dialog>
  )
}

export function ExportDialog() {
  const { save, space } = useApp()
  const [format, set] = useState('xlsx')
  return (
    <Dialog title="导出数据">
      <div className="between">
        <span>{space === 'demo' ? '演示店铺' : '我的店铺'}</span>
        <Select label="文件格式" value={format} set={set}>
          <option value="xlsx">Excel 工作簿</option>
          <option value="csv">CSV · UTF-8</option>
        </Select>
      </div>
      {[
        ['catalog', '在售商品表', '当前生效的价格和库存，可作为店铺底表'],
        ['drafts', '新品草稿', '待核对的标题、规格、描述和价格'],
        ['changes', '变更流水', '原值、新值、操作时间与来源位置'],
        ['questions', '供应商补问清单', '待核实的原文与问题'],
      ].map(([key, title, desc]) => (
        <button key={key} className="listRow flat" onClick={() => save(key, format)}>
          <FileIcon name={'export.' + format} />
          <span className="grow">
            <b>{title}</b>
            <small>{desc}</small>
          </span>
          <Download />
        </button>
      ))}
      <div className="note">导出通用商品表，不会连接或发布到外部商城。</div>
    </Dialog>
  )
}

export function Products() {
  const { data, open, target } = useApp()
  const [q, setQ] = useState(''),
    [tab, set] = useState(target === 'draft' ? 'draft' : 'active'),
    [cat, category] = useState('')
  const list = data.products.filter(
    (p) => (!cat || cat === p.category) && find(q, p.sku, p.name, p.brand, p.model, p.spec, p.vendor),
  )
  const rows = list.filter((p) => p.status === tab)
  const screen = Grid.useBreakpoint()
  const columns: TableColumnsType<Item> = [
    {
      title: '商品',
      key: 'name',
      sorter: (a, b) => a.name.localeCompare(b.name, 'zh-CN'),
      render: (_, p) => (
        <button
          className="itemName"
          aria-label={'查看商品 ' + p.sku}
          onClick={(e) => {
            e.stopPropagation()
            open({ type: 'item', id: p.sku })
          }}
        >
          <Thumb art={p.art} />
          <span>
            <b className="cut">{p.name}</b>
            <small className="cut">
              {p.spec}
              {!screen.lg && ' · ' + p.sku}
            </small>
          </span>
        </button>
      ),
    },
  ]
  if (screen.lg)
    columns.push({
      title: '商品编码',
      dataIndex: 'sku',
      width: 155,
      ellipsis: true,
      sorter: (a, b) => a.sku.localeCompare(b.sku),
    })
  if (screen.xl)
    columns.push({
      title: '供应商',
      dataIndex: 'vendor',
      ellipsis: true,
      width: 139,
      render: (v) => v || '—',
    })
  if (screen.sm)
    columns.push({
      title: '进价',
      width: 95,
      align: 'right',
      dataIndex: 'cost',
      render: money,
      sorter: (a, b) => a.cost - b.cost,
    })
  columns.push({
    title: '售价',
    dataIndex: 'price',
    align: 'right',
    width: screen.sm ? 100 : 83,
    sorter: (a, b) => a.price - b.price,
    render: (v, p) => (
      <span className="priceCell">
        {money(v)}
        {!screen.sm && <small>进 {money(p.cost)}</small>}
      </span>
    ),
  })
  if (screen.md)
    columns.push({
      title: '毛利率',
      key: 'margin',
      width: 108,
      align: 'right',
      sorter: (a, b) => b.cost / b.price - a.cost / a.price,
      render: (_, p) => (
        <span className={p.cost >= p.price ? 'negative' : ''}>{margin(p.cost, p.price)}</span>
      ),
    })
  columns.push({
    title: '库存',
    dataIndex: 'stock',
    align: 'right',
    width: screen.sm ? 109 : 66,
    sorter: (a, b) => a.stock - b.stock,
    render: (n) => <span className={n < 30 ? 'alertText' : ''}>{n}</span>,
  })
  return (
    <>
      <Head title="商品库" sub="按销售规格管理本地商品，供应商库存与店铺库存分开记录。">
        <ExportBtn />
        <button className="btn primary" onClick={() => open({ type: 'base' })}>
          <Plus />
          导入底表
        </button>
      </Head>
      <section className="panel">
        <div className="toolbar">
          <SearchBox q={q} set={setQ} />
          <Select label="分类" value={cat} set={category}>
            <option value="">全部分类</option>
            {[...new Set(data.products.map((p) => p.category))].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </Select>
        </div>
        <Tabs
          values={[
            ['active', '在售商品', list.filter((p) => p.status === 'active').length],
            ['draft', '新品草稿', list.filter((p) => p.status === 'draft').length],
          ]}
          value={tab}
          set={set}
        />
        {rows.length ? (
          <Table<Item>
            key={tab + cat + q}
            className="catalogTable"
            rowKey="sku"
            columns={columns}
            dataSource={rows}
            size="small"
            tableLayout="fixed"
            onRow={(p) => ({ className: 'catalogRow', onClick: () => open({ type: 'item', id: p.sku }) })}
            pagination={{
              pageSize: 12,
              showSizeChanger: false,
              hideOnSinglePage: true,
              size: 'small',
              simple: { readOnly: true },
              showTotal: (n) => '共 ' + n + ' 条',
            }}
          />
        ) : (
          <Empty text={tab === 'draft' ? '还没有符合条件的新品草稿' : '暂无商品，请调整筛选条件或导入底表'} />
        )}
      </section>
    </>
  )
}

export function ItemDialog({ p }: { p: Item }) {
  const { data, open, notice, act, close, busy } = useApp()
  const hist = data.history.filter((e) => e.sku === p.sku)
  const linked = data.reviews.filter((r) => r.state === 'pending' && r.old?.sku === p.sku)
  const sale = data.analytics.bySku[p.sku]
  return (
    <Dialog
      title="商品档案"
      drawer
      footer={
        p.status === 'draft' ? (
          <button
            className="btn primary"
            disabled={busy}
            onClick={() =>
              act('products/' + p.sku + '/activations', { version: p.revision }, () => {
                close()
                notice('已在本地商品库启用')
              })
            }
          >
            <Check />
            在本地启用
          </button>
        ) : (
          <small>当前版本 v{p.revision}</small>
        )
      }
    >
      <div className="focusItem">
        <Thumb art={p.art} large />
        <div>
          <h2>{p.name}</h2>
          <p>
            {p.sku} · {p.spec}
          </p>
        </div>
      </div>
      <div className="dataGrid">
        {[
          ['品牌', p.brand],
          ['品类型号', p.category + ' · ' + p.model],
          ['供应商', p.vendor],
          ['销售规格', p.units + p.unit + (p.sealed ? '（原箱）' : '')],
          ['进价', money(p.cost)],
          ['售价', money(p.price)],
          ['商品毛利率', margin(p.cost, p.price)],
          ['店铺库存', String(p.stock)],
          ['近 30 天销量', sale ? String(sale.qty) : '—'],
          ['近 30 天销售额', sale ? money(sale.revenue) : '—'],
        ].map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <b>{v || '—'}</b>
          </div>
        ))}
      </div>
      {p.description && <p className="source">{p.description}</p>}
      {!!linked.length && (
        <section>
          <h3>关联待审报价</h3>
          {linked.map((r) => (
            <button className="listRow flat" key={r.id} onClick={() => open({ type: 'review', id: r.id })}>
              <FileIcon name={r.file} />
              <span className="grow">
                {r.vendor} · {r.place}
              </span>
              <ChevronRight />
            </button>
          ))}
        </section>
      )}
      <section>
        <h3>变更记录</h3>
        {!hist.length && <p className="muted">暂无变更</p>}
        {hist.map((e) => (
          <button className="listRow flat" key={e.id} onClick={() => open({ type: 'event', id: e.id })}>
            <CircleCheck />
            <span className="grow">
              {e.action} · {when(e.created)}
            </span>
            <ChevronRight />
          </button>
        ))}
      </section>
    </Dialog>
  )
}

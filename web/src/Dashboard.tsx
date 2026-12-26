import { useEffect, useRef, useState } from 'react'
import {
  Button,
  Dropdown,
  Grid,
  Input,
  Pagination,
  Select,
  Splitter,
  Table,
  Tooltip,
  type TableColumnsType,
} from 'antd'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  PanelRight,
  SlidersHorizontal,
  Search,
  X,
  ArrowDownWideNarrow,
  Maximize2,
  CornerDownLeft,
} from 'lucide-react'
import { useApp, find, label, validRows, loss, change, money, forecast, when, type Review } from './core'
import { Thumb, Flag, Quote, Delta, Empty, Tabs, Dialog, Loading } from './ui'
import { ReviewDetail } from './Reviews'

const sortLabels = {
  recent: '最新导入',
  rise: '涨幅从高到低',
  drop: '降幅从高到低',
  vendor: '按供应商',
  cost: '新进价从高到低',
}
type Sort = keyof typeof sortLabels
function compare(a: Review, b: Review, by: Sort) {
  if (by === 'vendor') return a.vendor.localeCompare(b.vendor, 'zh-CN')
  if (by === 'cost') return (b.changes.cost ?? b.offer.cost ?? 0) - (a.changes.cost ?? a.offer.cost ?? 0)
  if (!a.changes.cost || !a.old) return b.changes.cost ? 1 : 0
  if (!b.changes.cost || !b.old) return -1
  return (by === 'rise' ? -1 : 1) * (change(a.old.cost, a.changes.cost) - change(b.old.cost, b.changes.cost))
}
export function Reviews() {
  return <QuoteQueue full />
}
export function Dashboard() {
  return <QuoteQueue />
}

function QuoteQueue({ full = false }: { full?: boolean }) {
  const { data, target, go, busy, act, notice, open, space } = useApp()
  const screen = Grid.useBreakpoint()
  const narrow = !screen.md
  const [visible, setVisible] = useState(() => localStorage.getItem('cf.preview') !== 'hidden')
  const [portion, resize] = useState(() =>
    Math.min(45, Math.max(28, Number(localStorage.getItem('cf.width')) || 33)),
  )
  const show = !!screen.lg && !full && visible
  const runId = target.startsWith('run-') ? target : ''
  const run = data.runs.find((x) => x.id === runId)
  const scope = new Set(run?.records?.map((r) => r.review))
  const [tab, set] = useState(target.startsWith('in-') ? 'batch' : runId ? '' : target)
  const [query, setQ] = useState('')
  const [searching, setSearching] = useState(false)
  const [batch, setB] = useState(target.startsWith('in-') ? target : '')
  const [vendor, setVendor] = useState('')
  const [sort, order] = useState<Sort>('recent')
  const [idx, setIdx] = useState(1)
  const [selection, update] = useState<string[]>([])
  const [confirm, setConfirm] = useState(false)
  const [active, focus] = useState('')
  const [offset, move] = useState(0)
  const work = useRef<HTMLDivElement>(null)
  const size = full ? 20 : 15
  const source = data.reviews.filter(
    (r) =>
      (!runId || scope.has(r.id)) &&
      (!batch || r.batch === batch) &&
      (!vendor || vendor === r.vendor) &&
      find(
        query,
        label(r),
        r.old?.sku,
        r.old?.spec,
        r.old?.model,
        r.offer.spec,
        r.vendor,
        r.offer.model,
        r.offer.sku,
        r.file,
      ),
  )
  const pending = source.filter((r) => r.state === 'pending')
  const rows =
    tab === 'batch'
      ? source
      : tab === 'done'
        ? source.filter((r) => r.state !== 'pending')
        : pending.filter((r) => !tab || r.kind === tab)
  if (sort !== 'recent') rows.sort((a, b) => compare(a, b, sort))
  const cur = Math.min(idx, Math.ceil(rows.length / size) || 1)
  const page = rows.slice((cur - 1) * size, cur * size)
  const index = page.findIndex((r) => r.id === active)
  const selected = index >= 0 ? index : Math.min(offset, page.length - 1)
  const current = page[selected]
  const position = (cur - 1) * size + selected
  const good = new Set(
    validRows(data)
      .filter((r) => !loss(r))
      .map((r) => r.id),
  )
  const chosen = rows.filter((r) => good.has(r.id) && selection.includes(r.id))
  const { net, deltas } = forecast(data)
  const canEstimate = deltas.some(({ r }) => !!data.analytics.bySku[r.old!.sku])
  const vendors = Array.from(
    new Set(data.reviews.filter((r) => full || r.state === 'pending').map((r) => r.vendor)),
  )
  function reset() {
    update([])
    setIdx(1)
    move(0)
    focus('')
    if (work.current) work.current.scrollTop = 0
  }
  function inspect(id: string) {
    const i = rows.findIndex((row) => row.id === id)
    if (busy) return
    if (!show || i === -1) {
      open({ type: 'review', id })
      return
    }
    focus(id)
    move(i % size)
    setIdx(1 + Math.floor(i / size))
  }
  function step(n: number) {
    const next = rows[position + n]
    if (next) inspect(next.id)
  }
  function advance() {
    move(Math.max(0, selected))
    focus('')
    update([])
  }
  function preview() {
    setVisible(!visible)
    localStorage.setItem('cf.preview', visible ? 'hidden' : 'visible')
  }
  useEffect(() => {
    if (show && current && work.current) {
      const row = work.current.querySelector<HTMLElement>('tr.focused')
      const frame = work.current.getBoundingClientRect()
      if (row) {
        const box = row.getBoundingClientRect()
        if (box.top < frame.top + 40) work.current.scrollTop += box.top - frame.top - 40
        if (box.bottom > frame.bottom) work.current.scrollTop += box.bottom - frame.bottom + 4
      }
    }
  }, [show, current?.id, cur])
  useEffect(() => {
    if (!show || !current || busy || confirm) return
    const handle = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (
        e.defaultPrevented ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        document.querySelector('dialog[open],.ant-dropdown:not(.ant-dropdown-hidden),.ant-select-open') ||
        target.closest(
          'input,button:not(.itemName),textarea,select,[contenteditable],[role="menu"],.editArea',
        )
      )
        return
      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault()
        step(1)
      }
      if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault()
        step(-1)
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        open({ type: 'review', id: current.id })
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  })
  function approve() {
    if (!chosen.length) return
    act('reviews/decisions', { decisions: chosen.map((r) => ({ id: r.id, action: 'approve' })) }, () => {
      setConfirm(false)
      update([])
      notice('已更新 ' + chosen.length + ' 个规格，可在变更记录中撤销')
    })
  }
  const columns: TableColumnsType<Review> = [
    {
      key: 'product',
      title: '商品',
      render: (_, r) => (
        <button
          aria-label={'查看 ' + label(r) + ' ' + (r.old?.spec || r.offer.spec)}
          className="itemName"
          onClick={(e) => {
            e.stopPropagation()
            inspect(r.id)
          }}
        >
          <Thumb art={r.old?.art} />
          <span>
            <strong className="cut">{label(r)}</strong>
            <small className="cut">
              {r.old?.spec || r.offer.spec || r.offer.model || r.place}
              {r.old?.sku && <span className="itemSku"> · {r.old.sku}</span>}
            </small>
          </span>
        </button>
      ),
    },
  ]
  if (!narrow && (!show || screen.xxl || (screen.xl && portion <= 35)))
    columns.push({ title: '供应商', dataIndex: 'vendor', width: full ? 142 : 96, ellipsis: true })
  if (full && screen.xl)
    columns.push({
      title: '导入时间',
      dataIndex: 'created',
      width: 132,
      render: (v) => <span className="muted">{when(v)}</span>,
    })
  if (narrow)
    columns.push({
      key: 'proposal',
      title: '报价 / 状态',
      width: 116,
      align: 'right',
      render: (_, r) => (
        <div className="tinyPrice">
          {r.changes.cost != null ? (
            <b>
              {r.old && <s>{money(r.old.cost)}</s>}
              {money(r.changes.cost)}
            </b>
          ) : r.changes.stock != null ? (
            <b>库存 {r.changes.stock}</b>
          ) : null}
          <Flag r={r} />
        </div>
      ),
    })
  else {
    columns.push({
      key: 'price',
      title: '进价变动',
      align: 'right',
      width: full ? 192 : 154,
      render: (_, r) => <Quote r={r} />,
    })
    columns.push({
      key: 'delta',
      title: '涨跌幅',
      align: 'right',
      width: full ? 105 : 82,
      render: (_, r) => <Delta r={r} />,
    })
    columns.push({
      key: 'status',
      title: '状态',
      width: full ? 121 : 102,
      className: 'statusColumn',
      render: (_, r) => <Flag r={r} />,
    })
  }
  const values: [string, string, number?][] = [
    ['', full ? '待审核' : '全部', pending.length],
    ['change', '变更', pending.filter((r) => r.kind === 'change').length],
    ['blocked', '需核实', pending.filter((r) => r.kind === 'blocked').length],
    ['new', '新品', pending.filter((r) => r.kind === 'new').length],
  ]
  if (full)
    values.push(['done', '已处理', source.length - pending.length], ['batch', '全部记录', source.length])
  const hasFilter = !!(batch || vendor || query || sort !== 'recent')
  const hasData = data.products.length > 0 || data.imports.length > 0
  const inputs = (searching || full) && (
    <div className="queueInputs">
      <Input
        prefix={<Search size={15} />}
        aria-label="搜索报价"
        allowClear
        value={query}
        autoFocus={!full}
        placeholder="搜索商品、SKU、供应商或文件"
        onChange={(e) => {
          setQ(e.target.value)
          reset()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setSearching(false)
            setQ('')
            reset()
          }
        }}
      />
      {full && (
        <Select
          aria-label="导入批次"
          value={batch}
          onChange={(v) => {
            setB(v)
            set(v ? 'batch' : '')
            reset()
          }}
          options={[
            { value: '', label: '全部批次' },
            ...data.imports.map((b) => ({
              value: b.id,
              label: b.vendor + ' · ' + when(b.created) + ' · ' + b.id.slice(-4),
            })),
          ]}
        />
      )}
    </div>
  )
  const list = (
    <section className={'queueList' + (full ? ' fullList' : '')} aria-label="报价列表">
      {runId && (
        <div className="contextRow">
          <span className="grow">{run ? '来自 AI 助手 · ' + run.question : '查询已失效'}</span>
          <button className="link" onClick={() => go('reviews')}>
            显示全部报价
          </button>
        </div>
      )}
      <div className="queueTools">
        <div className="between">
          {full ? inputs : <h2>待审报价</h2>}
          <div className="row queueButtons">
            {!full && (
              <Tooltip title="搜索列表">
                <Button
                  type="text"
                  aria-label="搜索列表"
                  icon={<Search />}
                  onClick={() => {
                    if (searching) {
                      setQ('')
                      reset()
                    }
                    setSearching(!searching)
                  }}
                />
              </Tooltip>
            )}
            <Dropdown
              trigger={['click']}
              menu={{
                selectable: true,
                selectedKeys: [vendor],
                items: [{ key: '', label: '全部供应商' }, ...vendors.map((v) => ({ key: v, label: v }))],
                onClick: ({ key }) => {
                  setVendor(key)
                  reset()
                },
              }}
            >
              <Button icon={<SlidersHorizontal />} type={vendor ? 'primary' : 'text'} aria-label="筛选供应商">
                <span className="toolLabel">筛选</span>
              </Button>
            </Dropdown>
            <Dropdown
              trigger={['click']}
              menu={{
                selectable: true,
                selectedKeys: [sort],
                items: Object.entries(sortLabels).map(([key, label]) => ({ key, label })),
                onClick: ({ key }) => {
                  order(key as Sort)
                  reset()
                },
              }}
            >
              <Button
                icon={<ArrowDownWideNarrow />}
                aria-label="排序"
                type={sort !== 'recent' ? 'primary' : 'text'}
              >
                <span className="toolLabel">排序</span>
              </Button>
            </Dropdown>
            {!full && screen.lg && (
              <>
                <span className="divider" />
                <Tooltip title={visible ? '收起详情' : '展开详情'}>
                  <Button
                    icon={<PanelRight />}
                    aria-label={visible ? '收起详情' : '展开详情'}
                    type="text"
                    aria-pressed={visible}
                    onClick={preview}
                  />
                </Tooltip>
              </>
            )}
          </div>
        </div>
        {!full && inputs}
        {(vendor || sort !== 'recent') && (
          <div className="filterChips">
            {vendor && (
              <button
                onClick={() => {
                  setVendor('')
                  reset()
                }}
              >
                {vendor}
                <X />
              </button>
            )}
            {sort !== 'recent' && (
              <button
                onClick={() => {
                  order('recent')
                  reset()
                }}
              >
                {sortLabels[sort]}
                <X />
              </button>
            )}
          </div>
        )}
        <Tabs
          values={values}
          value={tab}
          set={(v) => {
            set(v)
            reset()
          }}
        />
      </div>
      {!!chosen.length && (
        <div className="selectionBar" role="region" aria-label="批量操作">
          <span>已选 {chosen.length} 条</span>
          <Button size="small" type="text" onClick={() => update([])}>
            取消选择
          </Button>
          <div className="spacer" />
          <Button size="small" type="primary" disabled={busy} onClick={() => setConfirm(true)}>
            批量确认 ({chosen.length})
          </Button>
        </div>
      )}
      <div className="tableScroll" ref={work}>
        {page.length ? (
          <Table<Review>
            className="quoteTable"
            tableLayout="fixed"
            pagination={false}
            rowKey="id"
            dataSource={page}
            columns={columns}
            size="small"
            rowClassName={(r) => (show && current?.id === r.id ? 'focused' : '')}
            onRow={(r) => ({ onClick: () => inspect(r.id) })}
            rowSelection={{
              selectedRowKeys: chosen.map((r) => r.id),
              preserveSelectedRowKeys: true,
              columnWidth: narrow ? 32 : 40,
              getTitleCheckboxProps: () => ({ 'aria-label': '全选本页可确认项' }),
              getCheckboxProps: (r) => ({
                disabled: !good.has(r.id),
                'aria-label': '选择 ' + label(r) + ' ' + (r.old?.spec || r.offer.spec),
              }),
              onCell: () => ({ onClick: (e) => e.stopPropagation() }),
              onChange: (keys) => {
                if (keys.length > 100) {
                  notice('一次最多确认 100 条，请分批提交', true)
                  return
                }
                update(keys.map(String))
              },
            }}
          />
        ) : (
          <Empty
            text={
              hasFilter
                ? '没有符合条件的报价'
                : !hasData
                  ? '还没有导入资料'
                  : tab
                    ? '这里暂时没有记录'
                    : '待审报价已处理完'
            }
            extra={
              hasFilter ? (
                <Button
                  onClick={() => {
                    setQ('')
                    setVendor('')
                    order('recent')
                    setB('')
                    set('')
                    reset()
                  }}
                >
                  清空筛选
                </Button>
              ) : !hasData && space === 'local' ? (
                <Button type="primary" onClick={() => open({ type: 'base' })}>
                  导入商品底表
                </Button>
              ) : null
            }
          />
        )}
      </div>
      <div className="queuePager">
        <span>共 {rows.length} 条</span>
        {rows.length > size && (
          <Pagination
            size="small"
            total={rows.length}
            pageSize={size}
            current={cur}
            simple={{ readOnly: true }}
            showSizeChanger={false}
            onChange={(i) => {
              setIdx(i)
              move(0)
              focus('')
              if (work.current) work.current.scrollTop = 0
            }}
          />
        )}
        {!full && (
          <button className="link" onClick={() => go('reviews')}>
            查看全部 <ArrowRight />
          </button>
        )}
        {full && batch && (
          <button className="link" onClick={() => go('imports')}>
            返回资料中心
          </button>
        )}
      </div>
      {!full && !!deltas.length && (
        <div className="impactRow">
          <button className="impactLink" onClick={() => go('analytics')}>
            {canEstimate ? (
              <>
                <span>
                  预计毛利变化 <small>近 30 天</small>
                </span>
                <b className={net < 0 ? 'negative' : 'positive'}>
                  {net < 0 ? '−' : net > 0 ? '+' : ''}
                  {money(Math.abs(net))}
                </b>
              </>
            ) : (
              <>比较 {deltas.length} 个规格的毛利率</>
            )}
            <ArrowUpRight />
          </button>
          <button
            className="textBtn"
            aria-label="问问 AI 助手"
            onClick={() => go('assistant', '待审报价对毛利有什么影响？')}
          >
            分析原因 <ArrowRight />
          </button>
        </div>
      )}
    </section>
  )
  const detail =
    show && current ? (
      <aside className="inspector" aria-label="报价详情">
        <div className="detailBar">
          <h2>报价详情</h2>
          <span className="spacer" />
          <span className="position">
            {position + 1} / {rows.length}
          </span>
          <Tooltip title="上一条 ↑">
            <Button
              type="text"
              aria-label="上一条"
              icon={<ChevronUp />}
              disabled={!position || busy}
              onClick={() => step(-1)}
            />
          </Tooltip>
          <Tooltip title="下一条 ↓">
            <Button
              type="text"
              aria-label="下一条"
              icon={<ChevronDown />}
              disabled={position >= rows.length - 1 || busy}
              onClick={() => step(1)}
            />
          </Tooltip>
          <span className="divider" />
          <Tooltip
            title={
              <span>
                单独查看 <CornerDownLeft size={12} />
              </span>
            }
          >
            <Button
              type="text"
              icon={<Maximize2 />}
              aria-label="单独查看"
              onClick={() => open({ type: 'review', id: current.id })}
            />
          </Tooltip>
        </div>
        <ReviewDetail inline key={current.id} r={current} advance={advance} inspect={inspect} />
      </aside>
    ) : null
  return (
    <>
      <div className={'quoteWorkspace ' + (full ? 'expanded' : '')}>
        {detail ? (
          <Splitter
            className="queueSplit"
            lazy
            onResizeEnd={([l, r]) => {
              const pct = Math.round((100 * r) / (r + l))
              localStorage.setItem('cf.width', String(pct))
              resize(pct)
            }}
          >
            <Splitter.Panel min={545}>{list}</Splitter.Panel>
            <Splitter.Panel min={354} max="45%" defaultSize={portion + '%'}>
              {detail}
            </Splitter.Panel>
          </Splitter>
        ) : (
          list
        )}
      </div>
      {confirm && (
        <Dialog
          title={'确认 ' + chosen.length + ' 条变更'}
          footer={
            <>
              <button className="btn" disabled={busy} onClick={() => setConfirm(false)}>
                取消
              </button>
              <button disabled={busy} className="btn primary" onClick={approve}>
                {busy ? <Loading /> : <Check />}写入本地商品库
              </button>
            </>
          }
        >
          <p className="note">按当前版本一次提交。任意一条过期时整批取消，零售价保持不变。</p>
          {chosen.map((r) => (
            <div className="stackRow" key={r.id}>
              <strong>
                {r.old!.name} · {r.old!.spec}
              </strong>
              <div>
                {r.changes.cost != null && (
                  <span>
                    进价 {money(r.old!.cost)} → {money(r.changes.cost)}　
                  </span>
                )}
                {r.changes.stock != null && (
                  <span>
                    库存 {r.old!.stock} → {r.changes.stock}
                  </span>
                )}
              </div>
            </div>
          ))}
        </Dialog>
      )}
    </>
  )
}

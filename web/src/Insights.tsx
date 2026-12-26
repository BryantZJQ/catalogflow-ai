import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUp,
  ChevronRight,
  Sparkles,
  Layers3,
  Terminal,
  Copy,
  CircleCheck,
  Plus,
  MessageSquare,
} from 'lucide-react'
import { Head, Empty, Thumb, EngineToggle, Dialog, Loading, SearchBox, useSlice, Tabs } from './ui'
import { useApp, type Run, type Engine, type Sale, forecast, margin, money, when, find } from './core'

function Chart({ rows }: { rows: (Sale & { date: string })[] }) {
  const [key, metric] = useState<'profit' | 'revenue'>('revenue')
  const [selected, move] = useState<number | null>(null)
  const data = rows.map((r) => r[key])
  const min = Math.min(0, ...data)
  const max = Math.max(0, ...data)
  const extent = max - min || 1
  const scale = (value: number) => 163 - ((value - min) / extent) * 151
  const zero = scale(0)
  const point = (i: number) => [(i * 1000) / Math.max(1, data.length - 1), scale(data[i])]
  const path = data.map((_, i) => (i ? 'L' : 'M') + point(i).join(',')).join(' ')
  const idx = selected == null ? rows.length - 1 : Math.min(rows.length - 1, selected)
  if (!rows.length) return <Empty text="暂无销售流水" />
  return (
    <div className="chartWrap">
      <div className="between wrap">
        <h2>销售走势</h2>
        <div className="engine">
          <button aria-pressed={key === 'revenue'} onClick={() => metric('revenue')}>
            销售额
          </button>
          <button aria-pressed={key === 'profit'} onClick={() => metric('profit')}>
            毛利
          </button>
        </div>
      </div>
      <div className="chartLabel">
        {rows[idx].date} <b>{money(data[idx])}</b>
      </div>
      <div
        className="chart"
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          move(
            Math.max(
              0,
              Math.min(rows.length - 1, Math.round(((e.clientX - box.left) * (rows.length - 1)) / box.width)),
            ),
          )
        }}
        onPointerLeave={() => move(null)}
      >
        <svg viewBox="0 0 1000 170" preserveAspectRatio="none" aria-hidden>
          <defs>
            <linearGradient id="area" x2="0" y2="1">
              <stop stopColor="#56c99c" stopOpacity=".32" />
              <stop offset="1" stopColor="#56c99c" stopOpacity=".025" />
            </linearGradient>
          </defs>
          {[0, 42, 84, 126, 169].map((y) => (
            <path
              key={y}
              d={'M0 ' + y + 'H1000'}
              stroke="#e3ebe9"
              strokeDasharray="4 4"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <path d={path + 'L1000 ' + zero + ' H0Z'} fill="url(#area)" />
          <path
            d={path}
            fill="none"
            stroke="#059779"
            strokeWidth="2.5"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          {min < 0 && <line x1={0} x2={1000} y1={zero} y2={zero} stroke="#909a99" strokeDasharray="5 4" />}
          <line
            x1={point(idx)[0]}
            x2={point(idx)[0]}
            y1={point(idx)[1]}
            y2={170}
            stroke="#51bba3"
            strokeDasharray="4"
          />
        </svg>
        <span style={{ left: point(idx)[0] / 10 + '%', top: (point(idx)[1] * 100) / 170 + '%' }} />
      </div>
      <div className="between chartTicks">
        {rows
          .filter((_, i) => i % Math.ceil(rows.length / 5) === 0 || i === rows.length - 1)
          .map((x) => (
            <span key={x.date}>{x.date.slice(5)}</span>
          ))}
      </div>
    </div>
  )
}
export function Analytics() {
  const { data, go, open, space } = useApp()
  const [range, set] = useState('30')
  const daily = data.analytics.daily.slice(-Number(range))
  const sales = daily.reduce(
    (s, r) => ({ profit: s.profit + r.profit, revenue: s.revenue + r.revenue, qty: s.qty + r.qty }),
    { profit: 0, revenue: 0, qty: 0 },
  )
  const { net, deltas } = forecast(data)
  return (
    <>
      <Head
        title="经营分析"
        sub={
          space === 'demo'
            ? '演示店铺 · 销售流水为模拟数据，商品毛利未扣除平台费用和其他支出。'
            : data.analytics.covered
              ? '近 30 天已有 ' + data.analytics.covered + ' 天日报，未上传日期按零显示。'
              : '请先导入商品底表，再添加实际销售日报。'
        }
      >
        {space === 'local' && (
          <button className="btn primary" onClick={() => open({ type: 'sales' })}>
            导入销售日报
          </button>
        )}
        <button className="btn" onClick={() => go('assistant', '待审报价对毛利有什么影响？')}>
          <Sparkles />
          查询毛利影响
        </button>
      </Head>
      {daily.length > 0 && (
        <section className="panel">
          <Tabs
            value={range}
            set={set}
            values={[
              ['7', '近 7 天'],
              ['30', '近 30 天'],
            ]}
          />
          <div className="salesStrip">
            {[
              ['销售额', money(sales.revenue)],
              ['商品毛利', money(sales.profit)],
              ['已售件数', String(sales.qty)],
              ['毛利率', sales.revenue ? ((sales.profit * 100) / sales.revenue).toFixed(1) + '%' : '—'],
            ].map(([k, v]) => (
              <div key={k}>
                <small>{k}</small>
                <b>{v}</b>
              </div>
            ))}
          </div>
          <Chart rows={daily} />
        </section>
      )}
      <section className="panel">
        <div className="panelHead wrap">
          <h2>待审报价影响</h2>
          <b className={net < 0 ? 'negative' : 'positive'}>
            {daily.length
              ? '预计毛利变化 ' + (net < 0 ? '−' : '+') + money(Math.abs(net))
              : '仅比较单品毛利率'}
          </b>
        </div>
        <p className="panelDesc">
          以当前进价为基准，假设售价与近 30 天销量不变。相同 SKU 的竞争报价、过期版本和未核实项不计入。
        </p>
        {deltas.length ? (
          [...deltas]
            .sort((a, b) => a.impact - b.impact)
            .map(({ r, impact }) => {
              const p = r.old!
              return (
                <button key={r.id} className="listRow" onClick={() => open({ type: 'review', id: r.id })}>
                  <Thumb art={p.art} />
                  <span className="grow">
                    <b>{p.name}</b>
                    <small>{p.spec}</small>
                  </span>
                  <span>
                    {margin(p.cost, p.price)} → {margin(r.changes.cost!, p.price)}
                  </span>
                  <b className={'impactVal ' + (impact < 0 ? 'negative' : 'positive')}>
                    {data.analytics.bySku[p.sku] ? (impact < 0 ? '−' : '+') + money(Math.abs(impact)) : '—'}
                  </b>
                  <ChevronRight />
                </button>
              )
            })
        ) : (
          <Empty text="目前没有可直接比较的报价" />
        )}
      </section>
    </>
  )
}

const prompts = [
  '哪些商品进价上涨超过 10%？',
  '待审报价对毛利有什么影响？',
  '整理供应商补问清单',
  '哪些商品库存低于 30 件？',
  '哪些商品调整后会亏损？',
  '查 V2182 的原始报价',
  '导出已启用商品表',
]
function Answer({ run }: { run: Run }) {
  const { open, notice, go, save, data } = useApp()
  const [expand, set] = useState(false)
  const records = run.records || []
  const ids = new Set(records.map((r) => r.review))
  const pending = data.reviews.filter((r) => r.state === 'pending' && ids.has(r.id)).length
  return (
    <div className="turn">
      <div className="question">{run.question}</div>
      <div className="answer">
        <div className="row">
          <span className="avatarAI">
            <Sparkles />
          </span>
          <b>{run.engine === 'deepseek' ? 'DeepSeek' : '本地查询'}</b>
          <span className="muted">{when(run.created)}</span>
        </div>
        <p>{run.answer}</p>
        {!!records.length && (
          <div className="evidence">
            {records.slice(0, expand ? 50 : 4).map((r, i) => (
              <button
                key={i}
                className="listRow"
                onClick={() =>
                  r.review
                    ? open({ type: 'review', id: r.review })
                    : r.sku && open({ type: 'item', id: r.sku })
                }
              >
                <span className="grow">
                  <strong>{r.title}</strong>
                  <small>{r.detail}</small>
                </span>
                <ChevronRight />
              </button>
            ))}
            {records.length > 4 && (
              <button className="panelFoot" onClick={() => set(!expand)}>
                {expand ? '收起明细' : '查看其余 ' + (records.length - 4) + ' 条'}
              </button>
            )}
          </div>
        )}
        <div className="row wrap">
          {pending > 0 && (
            <button className="btn" onClick={() => go('reviews', run.id)}>
              去审核这 {pending} 条报价 <ArrowRight />
            </button>
          )}
          {run.export && (
            <button className="btn" onClick={() => save(run.export!)}>
              下载 Excel <ArrowRight />
            </button>
          )}
          <button className="textBtn" onClick={() => open({ type: 'run', id: run.id })}>
            <Terminal />
            运行详情
          </button>
          <button
            className="textBtn"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(
                  [run.answer, ...records.map((x) => x.title + '　' + x.detail)].join('\n'),
                )
                notice('已复制结果')
              } catch {
                notice('请手动复制结果', true)
              }
            }}
          >
            <Copy />
            复制
          </button>
        </div>
      </div>
    </div>
  )
}
export function Assistant() {
  const { data, act, busy, target } = useApp()
  const [engine, set] = useState<Engine>(data.status.deepseek ? 'deepseek' : 'local')
  const [text, write] = useState(target)
  const [current, select] = useState('')
  const container = useRef<HTMLDivElement>(null)
  const runs = data.runs.filter((x) => x.question)
  const chain: Run[] = []
  let item = runs.find((x) => x.id === current)
  while (item && chain.length < 20) {
    chain.unshift(item)
    const id = item.previous
    item = runs.find((x) => x.id === id)
  }
  useEffect(() => {
    if (current) container.current?.scrollTo(0, container.current.scrollHeight)
  }, [current, busy])
  function ask(q: string) {
    if (!q.trim() || busy) return
    act<Run>('questions', { question: q.trim(), engine, previous: current || null }, (x) => {
      select(x.id)
      write('')
    })
  }
  return (
    <section className="panel assistantBox">
      <div className="assistantBar between wrap">
        <div className="row">
          <span className="avatarAI">
            <Sparkles />
          </span>
          <h2>AI 运营助手</h2>
        </div>
        <div className="row">
          <select
            aria-label="最近查询"
            className="recentQ"
            value={current}
            onChange={(e) => {
              select(e.target.value)
              write('')
            }}
          >
            <option value="">最近查询</option>
            {runs.map((x) => (
              <option key={x.id} value={x.id}>
                {when(x.created)} · {x.question}
              </option>
            ))}
          </select>
          <button
            className="btn"
            onClick={() => {
              select('')
              write('')
            }}
          >
            <Plus />
            新对话
          </button>
        </div>
      </div>
      <div ref={container} className="chatBody">
        {!chain.length && !busy ? (
          <div className="suggest">
            <div className="bigSpark">
              <Sparkles size={35} />
            </div>
            <h2>今天想了解哪些商品？</h2>
            <p>从店铺数据和待审报价中查找答案，点击明细即可核对来源。</p>
            <div className="suggestions">
              {prompts.map((p) => (
                <button onClick={() => write(p)} key={p}>
                  <MessageSquare />
                  {p}
                  <ArrowRight />
                </button>
              ))}
            </div>
          </div>
        ) : (
          chain.map((x) => <Answer run={x} key={x.id} />)
        )}
        {busy && (
          <div className="row thinking">
            <Loading />
            正在查询店铺数据…
          </div>
        )}
      </div>
      <div className="composer">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            ask(text)
          }}
        >
          <textarea
            aria-label="问题"
            maxLength={500}
            rows={2}
            value={text}
            onChange={(e) => write(e.target.value)}
            placeholder="输入问题，或选择一条常用查询…"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                ask(text)
              }
            }}
          />
          <div className="between">
            <EngineToggle value={engine} set={set} />
            <button className="send" disabled={!text.trim() || busy} aria-label="发送问题">
              {busy ? <Loading /> : <ArrowUp />}
            </button>
          </div>
        </form>
        <small>
          {engine === 'deepseek'
            ? '向 DeepSeek 发送本次和上一轮问题以选择只读工具，数据在本地核算。'
            : '本地关键词查询，可问进价、商品、毛利、库存、销量或补问清单。'}
        </small>
      </div>
    </section>
  )
}
export function Runs() {
  const { data, open, act, busy } = useApp()
  const [q, set] = useState('')
  const logs = data.runs.filter((x) =>
    find(q, x.kind, x.model, x.engine, x.question, x.steps.map((s) => s.detail).join(' ')),
  )
  const { page, controls } = useSlice(logs, q)
  const calls = data.runs.reduce((n, r) => n + (r.tokens || 0), 0)
  return (
    <>
      <Head title="开发者中心" sub="检查每次成功运行的数据来源、工具选择和核算步骤。仅统计本工作区。">
        <button
          className="btn primary"
          disabled={busy}
          onClick={() => act<Run>('evaluations', {}, (x) => open({ type: 'run', id: x.id }))}
        >
          {busy ? <Loading /> : <CircleCheck />}运行离线评测
        </button>
      </Head>
      <section className="panel salesStrip">
        <div>
          <small>模型接入</small>
          <b>{data.status.deepseek ? '密钥已配置' : '仅本地'}</b>
        </div>
        <div>
          <small>服务端模型</small>
          <b>{data.status.model}</b>
        </div>
        <div>
          <small>运行记录</small>
          <b>{data.runs.length}</b>
        </div>
        <div>
          <small>已记录 tokens</small>
          <b>{calls.toLocaleString()}</b>
        </div>
      </section>
      <section className="panel">
        <div className="toolbar">
          <h2>运行轨迹</h2>
          <div className="spacer" />
          <SearchBox q={q} set={set} placeholder="搜索任务、工具或问题…" />
        </div>
        {page.map((x) => (
          <button className="listRow" key={x.id} onClick={() => open({ type: 'run', id: x.id })}>
            <span className="avatarAI">{x.engine === 'deepseek' ? <Sparkles /> : <Layers3 />}</span>
            <span className="grow">
              <b className="cut">{x.question || x.steps[0].detail}</b>
              <small>
                {x.kind} · {when(x.created)}
              </small>
            </span>
            <span className="muted hideSmall">
              {x.ms ? x.ms + ' ms · ' + x.tokens + ' tokens' : '本地计算'}
            </span>
            <span className="badge applied">{x.engine === 'local' ? '规则' : 'DeepSeek'}</span>
            <ChevronRight />
          </button>
        ))}
        {logs.length ? controls : <Empty text="暂无匹配的运行" />}
      </section>
    </>
  )
}
// Snapshot of the public Flash tariff, CNY per million tokens.
// Show a range, since the actual bill depends on the provider's calendar.
function Usage({ r }: { r: Run }) {
  if (
    r.model !== 'deepseek-flash' ||
    r.inputTokens == null ||
    r.outputTokens == null ||
    r.cacheTokens == null
  )
    return null
  const low = (r.cacheTokens * 0.02 + (r.inputTokens - r.cacheTokens) + r.outputTokens * 4) / 1e6
  return (
    <div className="source">
      <h3>本次用量</h3>
      <p>
        输入 {r.inputTokens} tokens，含缓存命中 {r.cacheTokens}。输出 {r.outputTokens} tokens。
      </p>
      <p>
        参考费用 ¥{low.toFixed(6)} ～ ¥{(2 * low).toFixed(6)}
      </p>
      <small>
        按 2026-12-26 的闲时与高峰单价估算，以{' '}
        <a href="https://api-docs.deepseek.com/zh-cn/quick_start/pricing/" target="_blank" rel="noreferrer">
          DeepSeek 实际账单
        </a>{' '}
        为准。
      </small>
    </div>
  )
}
export function RunDetail({ r }: { r: Run }) {
  const { go, open } = useApp()
  return (
    <Dialog title="运行详情" drawer>
      <div>
        <h2>{r.kind}</h2>
        <p>
          {r.id} · {when(r.created)}
        </p>
      </div>
      <div className="dataGrid">
        <div>
          <small>处理方式</small>
          <b>{r.model || '本地规则'}</b>
        </div>
        <div>
          <small>模型耗时与用量</small>
          <b>{r.model ? r.ms + ' ms / ' + r.tokens + ' tokens' : '未调用模型'}</b>
        </div>
      </div>
      <Usage r={r} />
      {r.question && <div className="note">{r.question}</div>}
      {r.steps.map((s, i) => (
        <div className="source" key={i}>
          <h3>
            <CircleCheck />
            {s.label}
          </h3>
          <blockquote>{s.detail}</blockquote>
        </div>
      ))}
      {r.evaluation && (
        <>
          <p className="panelDesc">
            下列样例使用独立的临时店铺，核对规则匹配结果、查询意图和返回条数。评测不调用模型，也不改动当前店铺。通过比例仅代表这组用例。
          </p>
          {r.evaluation.cases.map((x) => (
            <div className="source" key={x.name}>
              <div className="between wrap">
                <b>
                  {x.group} · {x.name}
                </b>
                <span className={x.passed ? 'positive' : 'negative'}>{x.passed ? '通过' : '未通过'}</span>
              </div>
              <blockquote>
                预期 {x.expected}
                {'\n'}实际 {x.actual}
              </blockquote>
            </div>
          ))}
        </>
      )}
      {r.answer && <p>{r.answer}</p>}
      {r.batch && (
        <button className="link" onClick={() => go('reviews', r.batch)}>
          打开对应批次 <ArrowRight />
        </button>
      )}
      {r.review && (
        <button className="link" onClick={() => open({ type: 'review', id: r.review! })}>
          查看新品来源 <ArrowRight />
        </button>
      )}
    </Dialog>
  )
}

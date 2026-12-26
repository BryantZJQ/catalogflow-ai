import { useState } from 'react'
import {
  Package,
  ClipboardList,
  ShieldAlert,
  PackagePlus,
  ArrowRight,
  Sparkles,
  ChevronRight,
  ArrowUpRight,
  TrendingUp,
  TrendingDown,
} from 'lucide-react'
import { useApp, forecast, label, money, when, type Review } from './core'
import { Head, ExportBtn, UploadBtn, Empty, Tabs, FileIcon, Thumb, Quote, Delta, Flag } from './ui'

function Parcel() {
  return (
    <svg className="parcel" viewBox="0 0 165 146" fill="none" aria-hidden>
      <defs>
        <linearGradient id="a" x2=".8" y2="1">
          <stop stopColor="#aeedda" />
          <stop offset="1" stopColor="#55c4a8" />
        </linearGradient>
        <linearGradient id="b" x2=".2" y2="1">
          <stop stopColor="#73d7bb" />
          <stop offset="1" stopColor="#18a087" />
        </linearGradient>
        <linearGradient id="c" x2="0" y2="1">
          <stop stopColor="white" />
          <stop offset="1" stopColor="#d3f2eb" />
        </linearGradient>
      </defs>
      <ellipse cx="92" cy="120" rx="69" ry="16" fill="#408674" opacity=".07" />
      <path d="m26 72 54-21 53 16-47 29z" fill="#187c68" />
      <path d="m26 72 54-21-16-15-53 21zm54-21 53 16 14-16-51-16z" fill="url(#a)" />
      <g transform="rotate(14 95 50)">
        <rect x="74" y="8" width="54" height="73" rx="6" fill="#60bfa9" />
        <rect x="72" y="7" width="54" height="73" rx="6" fill="url(#c)" />
        <path d="M82 23h21m-21 9h33m-33 9h30" stroke="#92d7c8" strokeWidth="4" strokeLinecap="round" />
      </g>
      <g transform="rotate(-12 62 63)">
        <rect x="40" y="26" width="54" height="65" rx="6" fill="url(#c)" stroke="#caeae3" />
        <path
          d="M51 40h16m-16 10h31m-31 9h31m-31 9h14"
          stroke="#80d0b9"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </g>
      <path d="m26 72 60 16v49l-57-17q-3-1-3-5z" fill="url(#a)" />
      <path d="m86 88 47-21v44q0 4-4 6l-43 20z" fill="url(#b)" />
      <path d="m86 88-15 17-61-18 16-15zm0 0 47-21 18 12-47 23z" fill="#b5efda" stroke="#ddfff5" />
      <path d="m41 105 21 6v10l-21-6z" fill="#effff8" />
      <path
        d="M25 7q0 12 12 13-12 1-12 13-1-12-13-13Q24 19 25 7m117 24q0 10 10 11-10 0-10 10-1-10-11-10 10-1 11-11"
        fill="#16af88"
      />
    </svg>
  )
}

export function ReviewTable({
  rows,
  select,
  toggle,
  all,
  checked = false,
  can,
}: {
  rows: Review[]
  select?: Set<string>
  toggle?: (s: string) => void
  all?: () => void
  checked?: boolean
  can?: (r: Review) => boolean
}) {
  const { open } = useApp()
  if (!rows.length) return <Empty text="这里暂时没有记录" />
  return (
    <div className={'reviewTable' + (select ? ' selectable' : '')}>
      <div className="reviewRow tblHead">
        {select && <input type="checkbox" aria-label="全选本页可确认项" onChange={all} checked={checked} />}
        <span>商品信息</span>
        <span className="sourceCol">供应商</span>
        <span>成本变动</span>
        <span className="deltaCol">涨跌幅</span>
        <span className="flagCol">状态</span>
        <span />
      </div>
      {rows.map((r) => (
        <div className="reviewRow" key={r.id} onClick={() => open({ type: 'review', id: r.id })}>
          {select && (
            <input
              type="checkbox"
              aria-label={'选择 ' + label(r)}
              disabled={!can?.(r)}
              checked={select.has(r.id)}
              onClick={(e) => e.stopPropagation()}
              onChange={() => toggle?.(r.id)}
            />
          )}
          <button className="itemName" aria-label={'查看 ' + label(r) + ' ' + (r.old?.spec || r.offer.spec)}>
            <Thumb art={r.old?.art} />
            <span>
              <strong className="cut">{label(r)}</strong>
              <small className="cut">{r.old?.spec || r.offer.spec || r.offer.model || r.place}</small>
            </span>
          </button>
          <span className="sourceCol cut">{r.vendor}</span>
          <div className="costCol">
            <Quote r={r} />
          </div>
          <div className="deltaCol">
            <Delta r={r} />
          </div>
          <div className="flagCol">
            <Flag r={r} />
          </div>
          <ChevronRight className="chev" size={16} />
        </div>
      ))}
    </div>
  )
}

export function Dashboard() {
  const { data, go, open } = useApp()
  const [tab, set] = useState('')
  const pending = data.reviews.filter((r) => r.state === 'pending')
  const blocked = pending.filter((r) => r.kind === 'blocked').length
  const drafts = pending.filter((r) => r.kind === 'new').length
  const active = data.products.filter((p) => p.status === 'active')
  const { deltas, up, net } = forecast(data)
  const seen = new Set<string>()
  const grouped: Review[] = []
  const unique = pending
    .filter((r) => !tab || r.kind === tab)
    .filter((r) => {
      const origin = [r.batch, r.file, r.place].join('|')
      if (seen.has(origin)) {
        grouped.push(r)
        return false
      }
      seen.add(origin)
      return true
    })
  const filtered = tab
    ? [...unique, ...grouped]
    : [...pending.slice(0, 1), ...grouped.slice(0, 1), ...unique.slice(1), ...grouped.slice(1)]
  const today = new Date().toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  })
  return (
    <>
      <Head title="运营工作台" sub={today}>
        <ExportBtn />
        <UploadBtn />
      </Head>
      <div className="panel stats">
        {[
          {
            key: 'mint',
            title: '在售规格',
            value: active.length,
            Icon: Package,
            click: () => go('products'),
          },
          {
            key: 'blue',
            title: '待审核',
            value: pending.length,
            Icon: ClipboardList,
            click: () => go('reviews'),
          },
          {
            key: 'orange',
            title: '异常待核实',
            value: blocked,
            Icon: ShieldAlert,
            click: () => go('reviews', 'blocked'),
          },
          {
            key: 'purple',
            title: '待建新品',
            value: drafts,
            Icon: PackagePlus,
            click: () => go('reviews', 'new'),
          },
        ].map(({ key, title, value, Icon, click }) => (
          <button key={key} onClick={click} className="stat">
            <span className={'statIcon ' + key}>
              <Icon />
            </span>
            <span>
              <span>{title}</span>
              <b>{value}</b>
            </span>
            <ArrowUpRight size={15} />
          </button>
        ))}
      </div>
      <div className="dashGrid">
        <section className="panel dashQueue">
          <div className="panelHead">
            <h2>待审核商品</h2>
            <button className="link" onClick={() => go('reviews', tab)}>
              查看全部 <ArrowRight />
            </button>
          </div>
          <Tabs
            values={[
              ['', '全部', pending.length],
              ['change', '变更', pending.length - blocked - drafts],
              ['blocked', '需核实', blocked],
              ['new', '新品', drafts],
            ]}
            value={tab}
            set={set}
          />
          {filtered.length ? (
            <ReviewTable rows={filtered.slice(0, 7)} />
          ) : (
            <Empty
              text={pending.length ? '当前分类没有待审记录' : '待审资料已处理完毕'}
              extra={<UploadBtn />}
            />
          )}
          {filtered.length > 7 && (
            <button className="panelFoot" onClick={() => go('reviews', tab)}>
              还有 {filtered.length - 7} 条待审记录 <ChevronRight />
            </button>
          )}
        </section>
        <aside className="dashSide">
          <section className="brief">
            <Parcel />
            <div className="briefTitle">
              <Sparkles size={17} />
              运营简报
            </div>
            {deltas.length ? (
              <>
                <h3>{up} 个规格进价上涨</h3>
                <p>{deltas.length} 条有效报价待确认</p>
              </>
            ) : (
              <>
                <h3>暂无可比报价</h3>
                <p>导入报价后查看影响</p>
              </>
            )}
            <div className="impact">
              <div className="sub">按近 30 天销量预估毛利变化</div>
              {data.analytics.daily.length && deltas.length ? (
                <b className={net < 0 ? 'negative' : 'positive'}>
                  {net < 0 ? '−' : net > 0 ? '+' : ''}
                  {money(Math.abs(net))}
                  {net < 0 ? <TrendingDown /> : <TrendingUp />}
                </b>
              ) : (
                <b>—</b>
              )}
            </div>
            <button className="briefLink" onClick={() => go('assistant', '待审报价对毛利有什么影响？')}>
              <Sparkles size={16} />
              问问 AI 助手 <ArrowRight size={16} />
            </button>
          </section>
          <section className="panel recent">
            <div className="panelHead">
              <h2>最近导入</h2>
              <button className="iconBtn" aria-label="全部导入记录" onClick={() => go('imports')}>
                <ArrowRight />
              </button>
            </div>
            {data.imports.slice(0, 4).map((b) => (
              <button key={b.id} className="recentRow" onClick={() => go('reviews', b.id)}>
                <FileIcon name={b.files[0]} />
                <span>
                  <strong className="cut">{b.files[0]}</strong>
                  <small>
                    {when(b.created)} <span>·</span> {b.lines} 行
                  </small>
                </span>
                <ChevronRight size={15} />
              </button>
            ))}
            {!data.imports.length && <Empty text="还没有导入资料" />}
            <button className="panelFoot" onClick={() => open({ type: 'import' })}>
              导入供应商资料 <ChevronRight />
            </button>
          </section>
        </aside>
      </div>
    </>
  )
}

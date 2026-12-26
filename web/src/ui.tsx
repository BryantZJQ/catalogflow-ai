import { useEffect, useRef, type ReactNode, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Box,
  Download,
  Upload,
  Search,
  X,
  FileSpreadsheet,
  FileText,
  FileImage,
  Inbox,
  CircleCheck,
  AlertTriangle,
  Clock3,
  ArrowDownRight,
  Sparkles,
  Computer,
  LoaderCircle,
} from 'lucide-react'
import { type Engine, type Review, useApp, money, change, pct, loss, kinds, states } from './core'

export function Thumb({ art = -1, large = false }: { art?: number; large?: boolean }) {
  return (
    <span className={'thumb' + (large ? ' big' : '')} aria-hidden>
      {art >= 0 ? (
        <span
          style={{ backgroundPosition: ((art % 4) * 100) / 3 + '% ' + (Math.floor(art / 4) * 100) / 3 + '%' }}
        />
      ) : (
        <Box size={large ? 36 : 22} />
      )}
    </span>
  )
}
export function Head({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="pageHead">
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      <div className="row actions">{children}</div>
    </div>
  )
}
export function UploadBtn() {
  const { open } = useApp()
  return (
    <button className="btn primary" onClick={() => open({ type: 'import' })}>
      <Upload />
      导入资料
    </button>
  )
}
export function ExportBtn() {
  const { open } = useApp()
  return (
    <button className="btn" onClick={() => open({ type: 'export' })}>
      <Download />
      导出数据
    </button>
  )
}
export function Empty({ text, extra }: { text: string; extra?: ReactNode }) {
  return (
    <div className="empty">
      <Inbox size={34} strokeWidth={1.5} />
      <p>{text}</p>
      {extra}
    </div>
  )
}
export function Loading() {
  return <LoaderCircle className="rotate" size={16} />
}
export function SearchBox({
  q,
  set,
  placeholder = '搜索商品名称、SKU 或型号…',
  focus = false,
}: {
  q: string
  set: (q: string) => void
  placeholder?: string
  focus?: boolean
}) {
  return (
    <div className="search">
      <Search />
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        value={q}
        onChange={(e) => set(e.target.value)}
        autoFocus={focus}
      />
      {q && (
        <button aria-label="清空搜索" onClick={() => set('')}>
          <X />
        </button>
      )}
    </div>
  )
}
export function Select({
  label,
  value,
  set,
  children,
}: {
  label: string
  value: string
  set: (v: string) => void
  children: ReactNode
}) {
  return (
    <div className="select">
      <select aria-label={label} value={value} onChange={(e) => set(e.target.value)}>
        {children}
      </select>
      <ChevronDown />
    </div>
  )
}
export function Tabs({
  values,
  value,
  set,
}: {
  values: [string, string, number?][]
  value: string
  set: (s: string) => void
}) {
  return (
    <div className="tabs">
      {values.map(([key, title, n]) => (
        <button key={key} onClick={() => set(key)} aria-pressed={value === key}>
          {title}
          {n != null && <span>{n}</span>}
        </button>
      ))}
    </div>
  )
}
export function Flag({ r }: { r: Review }) {
  if (r.state === 'pending' && r.kind === 'change' && loss(r))
    return (
      <span className="badge loss">
        <AlertTriangle />
        毛利预警
      </span>
    )
  const kind = r.state !== 'pending' ? r.state : r.kind
  return (
    <span className={'badge ' + kind}>
      {kind === 'blocked' ? (
        <AlertTriangle />
      ) : kind === 'change' ? (
        <Clock3 />
      ) : kind === 'new' ? (
        <Sparkles />
      ) : kind === 'applied' ? (
        <CircleCheck />
      ) : null}
      {r.state === 'pending' ? kinds[r.kind] : states[r.state]}
    </span>
  )
}
export function Quote({ r }: { r: Review }) {
  const { old, offer, changes } = r
  if (r.kind === 'blocked') return <span className="cut alertText">{r.reasons[0]}</span>
  if (!old) return <span className="muted">{offer.cost ? '进价 ' + money(offer.cost) : '填写新品资料'}</span>
  if (changes.cost != null)
    return (
      <div className="row numbers quote">
        <span className="muted">{money(old.cost)}</span>
        <ArrowRight size={13} />
        <strong>{money(changes.cost)}</strong>
      </div>
    )
  if (changes.stock != null)
    return (
      <span>
        库存 {old.stock} → {changes.stock}
      </span>
    )
  return <span className="muted">价格与库存未变</span>
}
export function Delta({ r }: { r: Review }) {
  if (!r.old || !r.changes.cost || r.kind === 'blocked') return <span className="muted">—</span>
  const n = change(r.old.cost, r.changes.cost)
  return (
    <span className={'delta ' + (n > 0 ? 'up' : 'down')}>
      {n > 0 ? <ArrowUpRight /> : <ArrowDownRight />}
      {pct(n).replace(/^[+-]/, '')}
    </span>
  )
}
export function FileIcon({ name }: { name: string }) {
  const ext = name.split('.').at(-1)?.toLowerCase() || ''
  const Pic = ['csv', 'tsv', 'xlsx'].includes(ext)
    ? FileSpreadsheet
    : ['png', 'jpg', 'jpeg', 'webp'].includes(ext)
      ? FileImage
      : FileText
  return (
    <span className={'fileIcon ' + ext}>
      <Pic size={19} />
    </span>
  )
}
export function useSlice<T>(rows: T[], key: string, n = 12) {
  const [cursor, set] = useState({ key, idx: 1 })
  const pages = Math.max(1, Math.ceil(rows.length / n))
  const idx = cursor.key === key ? Math.min(cursor.idx, pages) : 1
  const page = rows.slice((idx - 1) * n, idx * n)
  const controls = (
    <div className="pagebar">
      <span>共 {rows.length} 条</span>
      {pages > 1 && (
        <div className="row">
          <button
            className="iconBtn"
            aria-label="上一页"
            disabled={idx <= 1}
            onClick={() => set({ key, idx: idx - 1 })}
          >
            <ChevronLeft />
          </button>
          {idx} / {pages}
          <button
            className="iconBtn"
            aria-label="下一页"
            disabled={idx >= pages}
            onClick={() => set({ key, idx: idx + 1 })}
          >
            <ChevronRight />
          </button>
        </div>
      )}
    </div>
  )
  return { page, controls }
}
export function EngineToggle({ value, set }: { value: Engine; set: (v: Engine) => void }) {
  const { data, busy } = useApp()
  return (
    <div className="engine">
      <button disabled={busy} aria-pressed={value === 'local'} onClick={() => set('local')} type="button">
        <Computer />
        本地规则
      </button>
      <button
        disabled={!data.status.deepseek || busy}
        title={!data.status.deepseek ? '需要在服务端配置 DEEPSEEK_API_KEY' : data.status.model}
        aria-pressed={value === 'deepseek'}
        type="button"
        onClick={() => set('deepseek')}
      >
        <Sparkles />
        DeepSeek
      </button>
    </div>
  )
}
export function Dialog({
  title,
  children,
  footer,
  wide = false,
  drawer = false,
}: {
  title: string
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
  drawer?: boolean
}) {
  const { back, busy } = useApp()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={'dialog' + (wide ? ' wide' : '') + (drawer ? ' drawer' : '')}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) back()
      }}
      onMouseDown={(e) => {
        if (e.target === ref.current && !busy) {
          const rect = ref.current.getBoundingClientRect()
          if (
            e.clientX < rect.left ||
            e.clientX > rect.right ||
            e.clientY < rect.top ||
            e.clientY > rect.bottom
          )
            back()
        }
      }}
    >
      <header className="between">
        <h2>{title}</h2>
        <button className="iconBtn" disabled={busy} aria-label="关闭" onClick={back}>
          <X />
        </button>
      </header>
      <div className="dialogBody">{children}</div>
      {footer && <footer>{footer}</footer>}
    </dialog>
  )
}
export function Field({
  title,
  value,
  onChange,
  type = 'text',
  placeholder = '',
  required = false,
  max = 100,
}: {
  title: string
  value: string
  onChange: (v: string) => void
  type?: string
  placeholder?: string
  required?: boolean
  max?: number
}) {
  return (
    <label className="field">
      {title}
      <input
        className="input"
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={max}
        min={type === 'number' ? 0 : undefined}
        step={type === 'number' ? 0.01 : undefined}
        required={required}
        placeholder={placeholder}
      />
    </label>
  )
}

import { useEffect, useRef, type ReactNode, useState } from 'react'
import { Button, Input, Pagination, Segmented } from 'antd'
import {
  ArrowRight,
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
    <div className="pageHead" aria-label={title}>
      <div>{sub && <p>{sub}</p>}</div>
      <div className="row actions">{children}</div>
    </div>
  )
}
export function UploadBtn() {
  const { open } = useApp()
  return (
    <Button
      className="uploadAction"
      type="primary"
      icon={<Upload size={15} />}
      onClick={() => open({ type: 'import' })}
    >
      导入资料
    </Button>
  )
}
export function ExportBtn() {
  const { open } = useApp()
  return (
    <Button
      className="exportAction"
      aria-label="导出数据"
      icon={<Download size={15} />}
      onClick={() => open({ type: 'export' })}
    >
      导出数据
    </Button>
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
    <Input
      className="search"
      prefix={<Search size={15} />}
      aria-label={placeholder}
      autoFocus={focus}
      allowClear
      placeholder={placeholder}
      value={q}
      onChange={(e) => set(e.target.value)}
    />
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
  const state = r.state !== 'pending' ? r.state : loss(r) ? 'loss' : r.kind
  const text = r.state !== 'pending' ? states[r.state] : loss(r) ? '毛利预警' : kinds[r.kind]
  return <span className={'badge ' + state}>{text}</span>
}
export function Quote({ r }: { r: Review }) {
  const { old, offer, changes } = r
  if (r.kind === 'blocked')
    return (
      <span className="cut alertText" title={r.reasons[0]}>
        {r.reasons[0] === '原箱包数与销售规格不符' ? '原箱规格不符' : r.reasons[0]}
      </span>
    )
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
  return <span className={'delta ' + (n > 0 ? 'up' : 'down')}>{pct(n)}</span>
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
        <Pagination
          current={idx}
          onChange={(idx) => set({ key, idx })}
          total={rows.length}
          pageSize={n}
          showSizeChanger={false}
          size="small"
          simple={{ readOnly: true }}
        />
      )}
    </div>
  )
  return { page, controls }
}
export function EngineToggle({ value, set }: { value: Engine; set: (v: Engine) => void }) {
  const { busy, data } = useApp()
  return (
    <Segmented<Engine>
      aria-label="选择处理方式"
      disabled={busy}
      value={value}
      onChange={set}
      options={[
        { value: 'local', label: '本地规则' },
        {
          value: 'deepseek',
          label: 'DeepSeek',
          disabled: !data.status.deepseek,
          title: data.status.deepseek ? data.status.model : '未配置服务端密钥',
        },
      ]}
    />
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

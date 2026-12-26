import { createContext, useContext } from 'react'

export type Item = {
  sku: string
  name: string
  brand: string
  model: string
  spec: string
  units: number
  unit: string
  category: string
  vendor: string
  sealed: boolean
  price: number
  cost: number
  stock: number
  art: number
  description: string
  status: 'active' | 'draft'
  revision: number
}
export type Engine = 'local' | 'deepseek'
export type Space = 'demo' | 'local'
export type Review = {
  id: string
  batch: string
  vendor: string
  file: string
  place: string
  raw: string
  match: string
  created: string
  engine: Engine
  offer: Pick<Item, 'model' | 'sku' | 'name' | 'spec' | 'unit' | 'brand' | 'category'> & {
    cost: number | null
    box: number | null
    pack: number | null
    stock: number | null
    retail: number | null
    vendorStock: number | null
    split: boolean | null
    note: string
  }
  old: Item | null
  changes: { cost?: number; stock?: number }
  kind: 'change' | 'new' | 'blocked' | 'same'
  state: 'pending' | 'applied' | 'ignored' | 'same' | 'undone' | 'draft'
  reasons: string[]
  options: string[]
  alias: string
}
export type ImportBatch = {
  id: string
  files: string[]
  vendor: string
  engine: Engine
  created: string
  lines: number
  count: number
}
export type EventRow = {
  id: string
  created: string
  sku: string
  original: Item | null
  updated: Item | null
  review: string | null
  action: string
  reason: string
  undone: string | null
}
export type Run = {
  id: string
  created: string
  kind: string
  engine: Engine
  model?: string
  tokens?: number
  inputTokens?: number
  cacheTokens?: number
  outputTokens?: number
  ms?: number
  batch?: string
  review?: string
  evaluation?: {
    passed: number
    total: number
    durationMs: number
    cases: { name: string; group: string; expected: string; actual: string; passed: boolean }[]
  }
  question?: string
  answer?: string
  export?: 'catalog' | 'changes' | 'drafts' | 'questions'
  previous?: string
  steps: { label: string; detail: string; ms?: number }[]
  records?: { title: string; detail: string; sku?: string; review?: string }[]
}
export type Sale = { revenue: number; profit: number; qty: number }
export type Data = {
  products: Item[]
  reviews: Review[]
  imports: ImportBatch[]
  history: EventRow[]
  runs: Run[]
  status: { workspace: Space; deepseek: boolean; model: string }
  analytics: { covered: number; daily: (Sale & { date: string })[]; bySku: Record<string, Sale> }
}
export const pages = {
  home: '工作台',
  imports: '资料中心',
  products: '商品库',
  reviews: '审核中心',
  analytics: '经营分析',
  assistant: 'AI 助手',
  history: '变更记录',
  runs: '开发者中心',
}
export type Page = keyof typeof pages
export type Overlay =
  | { type: 'review' | 'item' | 'draft' | 'run' | 'event'; id: string }
  | {
      type:
        'import' | 'export' | 'search' | 'help' | 'workspace' | 'reset' | 'base' | 'sales' | 'notifications'
    }
export const kinds = { change: '待确认', new: '新品', blocked: '需核实', same: '无变化' }
export const states = {
  applied: '已确认',
  same: '无变化',
  draft: '已建草稿',
  ignored: '已忽略',
  undone: '已撤销',
  pending: '待审核',
}
export const money = (n: number) =>
  '¥' + (n / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const priceOf = (s: string) => {
  if (!/^\d+(\.\d{1,2})?$/.test(s)) throw Error('请输入有效金额，最多两位小数')
  return Math.round(Number(s) * 100)
}
export const change = (a: number, b: number) => (b / a - 1) * 100
export const pct = (n: number) => (n > 0 ? '+' : '') + Number(n.toFixed(1)) + '%'
export const margin = (c: number, p: number) => ((1 - c / p) * 100).toFixed(1) + '%'
export const when = (s: string) =>
  new Date(s).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
export const find = (s: string, ...vals: (string | undefined)[]) =>
  s
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((part) => vals.some((x) => x?.toLowerCase().includes(part)))
export const label = (r: Review) =>
  r.old?.name || r.offer.name || r.offer.model || r.offer.sku || '无法识别的商品'
export const fresh = (r: Review, data: Data) =>
  !r.old || r.old.revision === data.products.find((p) => p.sku === r.old!.sku)?.revision
export const loss = (r: Review) => !!(r.old && r.changes.cost != null && r.changes.cost >= r.old.price)
export function validRows(d: Data) {
  const versions = new Map(d.products.map((p) => [p.sku, p.revision]))
  const rows = d.reviews.filter(
    (r) =>
      r.state === 'pending' && r.kind === 'change' && r.old && versions.get(r.old.sku) === r.old.revision,
  )
  const counts = new Map<string, number>()
  rows.forEach((r) => counts.set(r.old!.sku, 1 + (counts.get(r.old!.sku) || 0)))
  return rows.filter((r) => counts.get(r.old!.sku) === 1)
}
export function forecast(d: Data) {
  const costs = validRows(d).filter((r) => r.changes.cost != null)
  const deltas = costs.map((r) => ({
    r,
    diff: r.changes.cost! - r.old!.cost,
    impact: (r.old!.cost - r.changes.cost!) * (d.analytics.bySku[r.old!.sku]?.qty || 0),
  }))
  return {
    deltas,
    net: deltas.reduce((n, x) => n + x.impact, 0),
    up: deltas.filter((x) => x.diff > 0).length,
  }
}

const base = '/api/v1/'
export async function api<T>(space: Space, path: string, body?: unknown, token?: string): Promise<T> {
  const headers: Record<string, string> = { 'X-Workspace': space }
  const opts: RequestInit = { headers }
  if (body !== undefined) {
    opts.method = 'POST'
    headers['Idempotency-Key'] = token || crypto.randomUUID()
    if (body instanceof FormData) opts.body = body
    else {
      headers['Content-Type'] = 'application/json'
      opts.body = JSON.stringify(body)
    }
  }
  const response = await fetch(base + path, opts).catch(() => {
    throw new Error('无法连接本地服务，请检查 CatalogFlow 是否在运行')
  })
  if (!response.headers.get('content-type')?.includes('json')) throw Error('服务暂不可用，请刷新重试')
  const obj = await response.json()
  if (!response.ok || obj.code !== 0) throw Error(obj.message || '请求失败，请稍后重试')
  return obj.data
}
async function list<T>(space: Space, route: string) {
  const out: T[] = []
  for (let page = 1; page <= 100000; page++) {
    const { items, total } = await api<{ items: T[]; total: number }>(
      space,
      route + '?page=' + page + '&pageSize=100',
    )
    out.push(...items)
    if (out.length >= total || items.length < 100) break
  }
  return out
}
export async function load(space: Space): Promise<Data> {
  const [products, reviews, imports, history, runs, status, analytics] = await Promise.all([
    list<Item>(space, 'products'),
    list<Review>(space, 'reviews'),
    list<ImportBatch>(space, 'imports'),
    list<EventRow>(space, 'history'),
    list<Run>(space, 'runs'),
    api<Data['status']>(space, 'status'),
    api<Data['analytics']>(space, 'analytics'),
  ])
  return { products, reviews, imports, history, runs, status, analytics }
}
export async function download(space: Space, kind: string, format = 'xlsx') {
  const response = await fetch(base + 'exports/' + kind + '?format=' + format, {
    headers: { 'X-Workspace': space },
  })
  if (!response.ok) throw Error('导出失败，请重试')
  const url = URL.createObjectURL(await response.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = 'catalogflow-' + kind + '.' + format
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
export type Session = {
  data: Data
  space: Space
  busy: boolean
  page: Page
  target: string
  go: (p: Page, t?: string) => void
  open: (d: Overlay) => void
  close: () => void
  back: () => void
  switchTo: (s: Space) => void
  notice: (m: string, error?: boolean) => void
  refresh: () => Promise<void>
  act: <T>(path: string, body: unknown, then: (value: T) => void) => Promise<void>
  save: (kind: string, format?: string) => void
}
export const Ctx = createContext<Session>(null!)
export const useApp = () => useContext(Ctx)

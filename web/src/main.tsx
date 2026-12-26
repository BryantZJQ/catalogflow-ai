import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createPortal } from 'react-dom'
import {
  LayoutDashboard,
  FolderDown,
  Package,
  ClipboardCheck,
  ChartNoAxesCombined,
  Sparkles,
  History,
  SquareTerminal,
  ChevronsUpDown,
  Store,
  Search,
  Bell,
  Menu,
  PanelLeft,
  ChevronRight,
  ArrowRight,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Check,
  X,
  HelpCircle,
} from 'lucide-react'
import '@fontsource-variable/manrope'
import './style.css'
import './controls.css'
import './responsive.css'
import {
  Ctx,
  type Data,
  type Overlay,
  type Space,
  type Page,
  pages,
  load,
  api,
  download,
  find,
  label,
  useApp,
} from './core'
import { Dialog, Loading, SearchBox, Thumb, Empty, UploadBtn, Flag } from './ui'
import { Dashboard } from './Dashboard'
import { Reviews, ReviewDetail, History as ChangeHistory, NewDraft, EventDetail } from './Reviews'
import { Imports, ImportDialog, Products, ItemDialog, ExportDialog } from './Merch'
import { Analytics, Assistant, Runs, RunDetail } from './Insights'

const NAV = {
  home: LayoutDashboard,
  imports: FolderDown,
  products: Package,
  reviews: ClipboardCheck,
  analytics: ChartNoAxesCombined,
  assistant: Sparkles,
  history: History,
  runs: SquareTerminal,
}
const SCREENS = {
  home: Dashboard,
  imports: Imports,
  products: Products,
  reviews: Reviews,
  analytics: Analytics,
  assistant: Assistant,
  history: ChangeHistory,
  runs: Runs,
}
function locationState() {
  const [route, target] = location.hash.slice(1).split('?')
  const page: Page = Object.hasOwn(SCREENS, route) ? (route as Page) : 'home'
  return { page, target: new URLSearchParams(target).get('q') || '' }
}
function Navigation({ hide }: { hide: () => void }) {
  const { data, page, go, space, open } = useApp()
  const count = data.reviews.filter((r) => r.state === 'pending').length
  return (
    <aside className="sidebar">
      <div className="logo">
        <img src="/mark.svg" alt="" />
        CatalogFlow
        <button className="iconBtn mobile" onClick={hide} aria-label="关闭菜单">
          <X />
        </button>
      </div>
      <button
        className="spaceSwitch"
        onClick={() => {
          hide()
          open({ type: 'workspace' })
        }}
      >
        <span className="storeIcon">
          <Store size={17} />
        </span>
        <b>{space === 'demo' ? '拾光日用' : '我的店铺'}</b>
        <ChevronsUpDown size={15} />
      </button>
      <nav>
        {(Object.keys(NAV) as Page[]).map((p, i) => {
          const Icon = NAV[p]
          return (
            <div key={p}>
              {i === 0 && <p>日常运营</p>}
              {i === 5 && <p>工具与记录</p>}
              <button
                className={'navItem ' + (page === p ? 'active' : '')}
                aria-current={page === p ? 'page' : undefined}
                onClick={() => go(p)}
              >
                <Icon />
                {pages[p]}
                {p === 'reviews' && count > 0 && <b>{count}</b>}
              </button>
            </div>
          )
        })}
      </nav>
      <div className="sideBottom">
        <button
          className="navItem"
          onClick={() => {
            hide()
            open({ type: 'help' })
          }}
        >
          <HelpCircle />
          使用指南
        </button>
        <button
          className="account"
          onClick={() => {
            hide()
            open({ type: 'workspace' })
          }}
        >
          <span className="userIcon">{space === 'demo' ? '拾' : '我'}</span>
          <span>
            <b>{space === 'demo' ? '演示店铺' : '个人工作区'}</b>
            <small>
              <i />
              {data.status.deepseek ? 'DeepSeek 已配置' : '本地模式'}
            </small>
          </span>
          <ChevronsUpDown size={16} />
        </button>
      </div>
    </aside>
  )
}
function SearchDialog({ errors = false }: { errors?: boolean }) {
  const [q, set] = useState('')
  const { data, go, open } = useApp()
  const products = data.products
    .filter((p) => find(q, p.sku, p.name, p.model, p.brand, p.category, p.spec))
    .slice(0, 8)
  const revs = data.reviews
    .filter(
      (r) =>
        r.state === 'pending' &&
        (errors
          ? r.kind === 'blocked'
          : find(q, r.file, label(r), r.old?.sku, r.old?.model, r.offer.model, r.offer.sku, r.vendor)),
    )
    .slice(0, 8)
  return (
    <Dialog title={errors ? '异常提醒' : '搜索店铺'}>
      {!errors && <SearchBox q={q} set={set} focus />}
      {!errors && !!products.length && (
        <section>
          <h3>商品库</h3>
          {products.map((p) => (
            <button key={p.sku} className="listRow flat" onClick={() => open({ type: 'item', id: p.sku })}>
              <Thumb art={p.art} />
              <span className="grow">
                <b>{p.name}</b>
                <small>
                  {p.sku} · {p.spec}
                </small>
              </span>
              <ChevronRight />
            </button>
          ))}
        </section>
      )}
      {!!revs.length && (
        <section>
          <h3>待审核</h3>
          {revs.map((r) => (
            <button className="listRow flat" key={r.id} onClick={() => open({ type: 'review', id: r.id })}>
              <span className="grow">
                <b>{label(r)}</b>
                <small>{r.reasons[0] || r.file}</small>
              </span>
              <Flag r={r} />
            </button>
          ))}
        </section>
      )}
      {!revs.length && (errors || !products.length) && (
        <Empty text={errors ? '当前没有异常提醒' : '未找到相关商品或报价'} />
      )}
      {errors && (
        <button className="link" onClick={() => go('reviews', 'blocked')}>
          查看需核实记录 <ArrowRight />
        </button>
      )}
    </Dialog>
  )
}
function OverlayView({ d }: { d: Overlay }) {
  const { data, go, close, busy, act, space, switchTo, notice, open } = useApp()
  switch (d.type) {
    case 'review':
    case 'draft': {
      const r = data.reviews.find((r) => r.id === d.id)
      if (r) return d.type === 'review' ? <ReviewDetail r={r} /> : <NewDraft r={r} />
      break
    }
    case 'event':
      if (data.history.some((e) => e.id === d.id)) return <EventDetail id={d.id} />
      break
    case 'run': {
      const r = data.runs.find((r) => r.id === d.id)
      if (r) return <RunDetail r={r} />
      break
    }
    case 'item': {
      const p = data.products.find((p) => p.sku === d.id)
      if (p) return <ItemDialog p={p} />
      break
    }
    case 'search':
    case 'notifications':
      return <SearchDialog errors={d.type === 'notifications'} />
    case 'import':
    case 'base':
    case 'sales':
      return <ImportDialog base={d.type !== 'import'} sales={d.type === 'sales'} />
    case 'export':
      return <ExportDialog />
    case 'workspace':
      return (
        <Dialog title="切换工作区">
          {(['demo', 'local'] as Space[]).map((s) => (
            <button
              className="listRow flat"
              key={s}
              disabled={busy}
              onClick={() => (s === space ? close() : switchTo(s))}
            >
              <span className="storeIcon">
                <Store />
              </span>
              <span className="grow">
                <b>{s === 'demo' ? '拾光日用 · 演示店铺' : '我的店铺'}</b>
                <small>
                  {s === 'demo'
                    ? '内置虚构商品、报价和近 30 天销售数据'
                    : '独立的本地数据库，从你的商品底表开始'}
                </small>
              </span>
              {s === space ? <Check /> : <ChevronRight />}
            </button>
          ))}
          <div className="note">
            两个工作区数据分开保存。仅在主动使用 DeepSeek
            时发送所选资料或问题。当前应用供单人本机使用，不连接外部电商店铺。
          </div>
          {space === 'demo' && (
            <button className="textBtn" onClick={() => open({ type: 'reset' })}>
              <RotateCcw />
              重置演示店铺…
            </button>
          )}
        </Dialog>
      )
    case 'reset':
      return (
        <Dialog
          title="重置拾光日用？"
          footer={
            <button
              className="btn danger"
              disabled={busy}
              onClick={() =>
                act('demos/resets', { confirmation: 'RESET-DEMO' }, () => {
                  go('home')
                  notice('演示店铺已重置')
                })
              }
            >
              确认清空并重建演示数据
            </button>
          }
        >
          <p>
            将清空演示店铺内你导入的资料、商品、变更记录和对话，恢复初始演示。此操作无法撤销，不影响「我的店铺」。
          </p>
        </Dialog>
      )
    case 'help':
      return (
        <Dialog drawer title="使用指南" footer={<UploadBtn />}>
          <h2>从一份报价到一次可追溯的更新</h2>
          {[
            [
              '先认识店铺',
              '演示店铺已有商品和三份模拟报价。切换到「我的店铺」后可从资料中心导入自己的底表。',
              'products',
            ],
            [
              '导入资料',
              '下载报价样表，填写供应商、型号或 SKU、箱规和进价。本地模式按表头读取；自然语言或照片请主动选择 DeepSeek。',
              'imports',
            ],
            [
              '核实销售规格',
              '打开云朵柔韧抽纸，核对每箱数量、计量单位和拆箱条件。查看引用的工作表与行号。',
              'reviews',
            ],
            [
              '保存商品',
              '确认变更或创建草稿。只有在本地启用后，新品才会加入在售商品。可在变更记录撤销最新版本。',
              'history',
            ],
            [
              '查看影响',
              '在确认前比较毛利变化。单品毛利率按售价与进价计算，不含物流和平台费用。',
              'analytics',
            ],
            [
              '查看 AI 轨迹',
              '运营助手仅做查询，数字由本地工具核算；在开发者中心查看工具选择、时间和模型用量。',
              'runs',
            ],
          ].map(([title, text, p], i) => (
            <button key={p} className="listRow flat" onClick={() => go(p as Page)}>
              <span className="avatarAI">{i + 1}</span>
              <span className="grow">
                <b>{title}</b>
                <small>{text}</small>
              </span>
              <ArrowRight />
            </button>
          ))}
          <div className="note">
            示例为虚构经营数据，商品图为 AI
            制作的示意图，实际报价以导入资料为准。需要重新演示时请点击店铺名重置演示店铺。
          </div>
        </Dialog>
      )
  }
  return (
    <Dialog title="记录不可用">
      <p>这条记录不存在或已经撤销。</p>
    </Dialog>
  )
}

function App() {
  const [space, setSpace] = useState<Space>(localStorage.getItem('cf.space') === 'local' ? 'local' : 'demo')
  const [data, replace] = useState<Data>()
  const [{ page, target }, route] = useState(locationState)
  const [busy, lock] = useState(false),
    [error, fail] = useState('')
  const [toast, notify] = useState<{ msg: string; error: boolean } | null>(null)
  const [stack, modals] = useState<Overlay[]>([])
  const [menu, showMenu] = useState(false)
  const [collapsed, collapse] = useState(false)
  const generation = useRef(0)
  const locked = useRef(false)
  const timer = useRef(0)
  function notice(msg: string, error = false) {
    window.clearTimeout(timer.current)
    notify({ msg, error })
    timer.current = window.setTimeout(() => notify(null), error ? 6000 : 3100)
  }
  function close() {
    modals([])
  }
  function back() {
    modals((a) => a.slice(0, -1))
  }
  function open(d: Overlay) {
    if (!locked.current) modals((a) => [...a, d])
  }
  function go(p: Page, t = '') {
    const hash = '#' + p + (t ? '?q=' + encodeURIComponent(t) : '')
    if (hash !== location.hash) history.pushState(null, '', hash)
    route({ page: p, target: t })
    showMenu(false)
    close()
    window.scrollTo(0, 0)
  }
  function switchTo(s: Space) {
    if (locked.current) return
    localStorage.setItem('cf.space', s)
    setSpace(s)
    replace(undefined)
    go('home')
  }
  async function refresh() {
    const id = ++generation.current
    try {
      const d = await load(space)
      if (generation.current === id) {
        replace(d)
        fail('')
      }
    } catch (err) {
      if (generation.current === id) fail((err as Error).message)
    }
  }
  useEffect(() => {
    refresh()
  }, [space])
  useEffect(() => {
    function update() {
      route(locationState())
      close()
      showMenu(false)
    }
    function keys(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (!document.querySelector('dialog[open]')) open({ type: 'search' })
      }
      if (e.key === 'Escape') showMenu(false)
    }
    window.addEventListener('popstate', update)
    window.addEventListener('keydown', keys)
    return () => {
      window.removeEventListener('popstate', update)
      window.removeEventListener('keydown', keys)
    }
  }, [])
  async function act<T>(path: string, body: unknown, then: (v: T) => void) {
    if (locked.current) return
    locked.current = true
    lock(true)
    let result: T
    try {
      result = await api<T>(space, path, body)
      await refresh()
    } catch (e) {
      notice((e as Error).message, true)
      await refresh()
      return
    } finally {
      lock(false)
      locked.current = false
    }
    then(result)
  }
  function save(kind: string, fmt?: string) {
    download(space, kind, fmt)
      .then(() => notice('导出文件已生成'))
      .catch((e) => notice(e.message, true))
  }
  if (error || !data)
    return (
      <div className="startup">
        <img src="/mark.svg" width="45" alt="CatalogFlow" />
        {error ? (
          <>
            <p>{error}</p>
            <button className="btn" onClick={refresh}>
              重新连接
            </button>
          </>
        ) : (
          <Loading />
        )}
      </div>
    )
  const View = SCREENS[page]
  const top = stack.at(-1)
  const count = data.reviews.filter((r) => r.state === 'pending' && r.kind === 'blocked').length
  const toastNode = toast && (
    <div className={'toast' + (toast.error ? ' error' : '')} role={toast.error ? 'alert' : 'status'}>
      {toast.error ? <AlertCircle size={19} /> : <CheckCircle2 size={19} />}
      {toast.msg}
      <button onClick={() => notify(null)} aria-label="关闭提示">
        <X size={16} />
      </button>
    </div>
  )
  return (
    <Ctx.Provider
      value={{ data, space, busy, page, target, go, open, close, back, switchTo, notice, refresh, act, save }}
    >
      <div className={'app' + (menu ? ' showMenu' : '') + (collapsed ? ' collapsed' : '')}>
        {menu && <button className="scrim" aria-label="收起菜单" onClick={() => showMenu(false)} />}
        <Navigation hide={() => showMenu(false)} />
        <div className="content">
          <header className="topBar">
            <div className="row crumb">
              <button className="iconBtn desktop" aria-label="切换侧栏" onClick={() => collapse(!collapsed)}>
                <PanelLeft />
              </button>
              <button className="iconBtn mobile" aria-label="打开菜单" onClick={() => showMenu(true)}>
                <Menu />
              </button>
              <i />
              <span>{pages[page]}</span>
            </div>
            <div className="spacer" />
            <button className="topSearch" onClick={() => open({ type: 'search' })} aria-label="全局搜索">
              <Search size={16} />
              <span>搜索商品、SKU…</span>
              <kbd>Ctrl K</kbd>
            </button>
            <button className="aiShortcut" aria-label="打开 AI 助手" onClick={() => go('assistant')}>
              <Sparkles size={17} />
              <span>AI 助手</span>
            </button>
            <button
              className="iconBtn bell"
              onClick={() => open({ type: 'notifications' })}
              aria-label="异常提醒"
            >
              <Bell />
              {count > 0 && <i />}
            </button>
          </header>
          <main key={page + target + space}>
            <View />
          </main>
        </div>
      </div>
      {top && <OverlayView d={top} key={stack.length + '-' + top.type} />}
      {toastNode &&
        createPortal(
          toastNode,
          document.querySelector('dialog[open]') && top
            ? document.querySelector('dialog[open]')!
            : document.body,
        )}
    </Ctx.Provider>
  )
}

createRoot(document.getElementById('root')!).render(<App />)

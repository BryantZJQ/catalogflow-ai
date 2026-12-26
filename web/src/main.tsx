import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createPortal } from 'react-dom'
import { ConfigProvider, type ThemeConfig } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { Store, ArrowRight, ChevronRight, RotateCcw, CheckCircle2, AlertCircle, Check, X } from 'lucide-react'
import '@fontsource-variable/geist'
import '@fontsource-variable/noto-sans-sc'
import './style.css'
import './controls.css'
import './queue.css'
import './responsive.css'
import { Ctx, type Data, type Overlay, type Space, type Page, load, api, download, useApp } from './core'
import { Dialog, Loading, UploadBtn } from './ui'
import { Navigation, TopBar, SearchDialog } from './Shell'
import { Dashboard, Reviews } from './Dashboard'
import { ReviewDetail, History as ChangeHistory, NewDraft, EventDetail } from './Reviews'
import { Imports, ImportDialog, Products, ItemDialog, ExportDialog } from './Merch'
import { Analytics, Assistant, Runs, RunDetail } from './Insights'

const theme: ThemeConfig = {
  token: {
    colorPrimary: '#262724',
    colorText: '#222320',
    colorTextSecondary: '#666963',
    colorBorder: '#dedfdb',
    colorBorderSecondary: '#ededea',
    colorBgContainer: '#fff',
    colorFillAlter: '#fafaf9',
    colorLink: '#394c78',
    colorError: '#b84432',
    borderRadius: 6,
    fontSize: 13,
    controlHeight: 32,
    fontFamily: '"Geist Variable","Noto Sans SC Variable","Microsoft YaHei",sans-serif',
    boxShadowSecondary: '0 3px 15px #22241b14,0 0 0 1px #22241b0f',
    motionDurationMid: '0.15s',
    motionDurationSlow: '0.2s',
  },
  components: {
    Table: {
      headerBg: '#fafaf9',
      headerColor: '#6a6c66',
      headerSplitColor: 'transparent',
      cellPaddingBlockSM: 10,
      cellPaddingInlineSM: 9,
      rowHoverBg: '#f7f7f5',
      rowSelectedBg: '#f2f4f7',
      rowSelectedHoverBg: '#eceff4',
      headerBorderRadius: 0,
    },
    Button: { defaultShadow: '0 1px 2px #11120d08', primaryShadow: '0 1px 2px #11120d12', fontWeight: 500 },
    Dropdown: { paddingBlock: 5 },
    Tooltip: { colorBgSpotlight: '#2d2e2b' },
    Checkbox: { borderRadiusSM: 4 },
  },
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
          <h2>审核供应商报价</h2>
          <p className="muted">
            按 <kbd>Ctrl K</kbd> 搜索商品或操作。打开工作台详情栏后，用 <kbd>↑</kbd> <kbd>↓</kbd> 切换报价，按{' '}
            <kbd>Enter</kbd> 单独查看。
          </p>
          {[
            [
              '准备商品底表',
              '演示店铺已备好三份报价。要整理自己的商品，请切换到「我的店铺」，在商品库导入底表。',
              'products',
            ],
            [
              '导入资料',
              '下载样表，填写型号或 SKU、箱规和进价。本地模式按表头读取，处理自然语言或图片时请选择 DeepSeek。',
              'imports',
            ],
            [
              '核实销售规格',
              '点选报价，对照来源中的箱规、计量单位和拆箱条件。可能亏损的规格需单独确认。',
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
              '查看助手查询记录',
              'AI 助手只能查询数据。开发者中心会显示每次调用的工具、耗时和模型用量。',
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
  const [collapsed, collapse] = useState(localStorage.getItem('cf.compact') === 'true')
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
      if (
        e.key === '?' &&
        !document.querySelector('dialog[open]') &&
        !(e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable]')
      ) {
        e.preventDefault()
        open({ type: 'help' })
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
          <TopBar
            toggle={() => {
              localStorage.setItem('cf.compact', String(!collapsed))
              collapse(!collapsed)
            }}
            mobile={() => showMenu(true)}
          />
          <main className={'page-' + page} key={page + target + space}>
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

createRoot(document.getElementById('root')!).render(
  <ConfigProvider locale={zhCN} theme={theme}>
    <App />
  </ConfigProvider>,
)

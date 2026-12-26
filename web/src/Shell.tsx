import { useState } from 'react'
import { Command } from 'cmdk'
import { Tooltip } from 'antd'
import {
  Inbox,
  FolderOpen,
  Package,
  ListChecks,
  ChartNoAxesCombined,
  MessagesSquare,
  History,
  SquareTerminal,
  ChevronsUpDown,
  Search,
  ArrowRight,
  PanelLeft,
  Menu,
  FileSpreadsheet,
  CircleHelp,
  CloudUpload,
  Download,
  X,
  Store,
  Bell,
  ArrowUpRight,
} from 'lucide-react'
import { useApp, find, label, pages, type Page, type Overlay } from './core'
import { Dialog, Empty, Flag, Thumb, UploadBtn, ExportBtn } from './ui'

const navigation = {
  home: Inbox,
  reviews: ListChecks,
  imports: FolderOpen,
  products: Package,
  analytics: ChartNoAxesCombined,
  assistant: MessagesSquare,
  history: History,
  runs: SquareTerminal,
}
const destinations = Object.keys(navigation) as Page[]
const actions = [
  { key: 'import', text: '导入供应商资料', Icon: CloudUpload },
  { key: 'export', text: '导出数据', Icon: Download },
  { key: 'workspace', text: '切换店铺', Icon: Store },
  { key: 'help', text: '使用指南', Icon: CircleHelp },
] as const

export function Navigation({ hide }: { hide: () => void }) {
  const { data, page, go, space, open, target } = useApp()
  const pending = data.reviews.filter((r) => r.state === 'pending').length
  const show = (d: Overlay) => {
    hide()
    open(d)
  }
  return (
    <aside className="sidebar" aria-label="店铺导航">
      <div className="logo">
        <img src="/mark.svg" alt="" />
        CatalogFlow
        <button className="iconBtn mobile" aria-label="关闭菜单" onClick={hide}>
          <X />
        </button>
      </div>
      <button className="topSearch" onClick={() => show({ type: 'search' })} aria-label="全局搜索">
        <Search />
        搜索与命令<kbd>Ctrl K</kbd>
      </button>
      <nav>
        {destinations.map((p, i) => {
          const Icon = navigation[p]
          return (
            <div key={p}>
              {i === 0 && <p>店铺运营</p>}
              {i === 5 && <p>工具</p>}
              <button
                className={'navItem ' + (page === p ? 'active' : '')}
                aria-current={page === p ? 'page' : undefined}
                onClick={() => go(p)}
              >
                <Icon />
                {pages[p]}
                {p === 'reviews' && pending > 0 && <b>{pending}</b>}
              </button>
            </div>
          )
        })}
        {!!data.imports.length && (
          <div className="recentBatches">
            <p>最近导入</p>
            {data.imports.slice(0, 3).map((b) => (
              <Tooltip key={b.id} placement="right" mouseEnterDelay={0.55} title={b.files.join('、')}>
                <button
                  className={'navItem ' + (page === 'reviews' && target === b.id ? 'active' : '')}
                  onClick={() => go('reviews', b.id)}
                >
                  <FileSpreadsheet />
                  <span className="cut">{b.vendor}</span>
                  <ArrowUpRight />
                </button>
              </Tooltip>
            ))}
          </div>
        )}
      </nav>
      <div className="sideBottom">
        <button className="navItem" onClick={() => show({ type: 'help' })}>
          <CircleHelp />
          使用指南<kbd>?</kbd>
        </button>
        <button
          className="account"
          onClick={() => show({ type: 'workspace' })}
          aria-label={space === 'demo' ? '拾光日用' : '我的店铺'}
        >
          <span className="userIcon">{space === 'demo' ? '拾' : <Store size={16} />}</span>
          <span>
            <b>{space === 'demo' ? '拾光日用' : '我的店铺'}</b>
            <small>{space === 'demo' ? '演示店铺' : '本地工作区'}</small>
          </span>
          <ChevronsUpDown size={15} />
        </button>
      </div>
    </aside>
  )
}
export function TopBar({ toggle, mobile }: { toggle: () => void; mobile: () => void }) {
  const { open, data, page } = useApp()
  const count = data.reviews.filter((r) => r.state === 'pending' && r.kind === 'blocked').length
  return (
    <header className="topBar">
      <Tooltip title="切换侧栏" placement="bottomLeft">
        <button className="iconBtn desktop" aria-label="切换侧栏" onClick={toggle}>
          <PanelLeft />
        </button>
      </Tooltip>
      <button className="iconBtn mobile" aria-label="打开菜单" onClick={mobile}>
        <Menu />
      </button>
      <span className="divider desktop" />
      <h1>{page === 'home' ? '运营工作台' : pages[page]}</h1>
      <div className="spacer" />
      <button className="iconBtn mobile" aria-label="搜索" onClick={() => open({ type: 'search' })}>
        <Search />
      </button>
      <Tooltip title={count ? count + ' 条报价需核实' : '暂无异常'}>
        <button
          className="iconBtn bell"
          onClick={() => open({ type: 'notifications' })}
          aria-label="异常提醒"
        >
          <Bell />
          {count > 0 && <i />}
        </button>
      </Tooltip>
      {(page === 'home' || page === 'reviews') && (
        <>
          <span className="divider" />
          <ExportBtn />
          <UploadBtn />
        </>
      )}
    </header>
  )
}
export function SearchDialog({ errors = false }: { errors?: boolean }) {
  const [q, set] = useState('')
  const { data, go, open } = useApp()
  const products = data.products
    .filter((p) => find(q, p.sku, p.name, p.model, p.brand, p.category, p.spec))
    .slice(0, 8)
  const rows = data.reviews
    .filter(
      (r) =>
        r.state === 'pending' &&
        (errors
          ? r.kind === 'blocked'
          : find(
              q,
              r.file,
              label(r),
              r.old?.sku,
              r.old?.spec,
              r.old?.model,
              r.offer.model,
              r.offer.sku,
              r.vendor,
            )),
    )
    .slice(0, 8)
  if (errors)
    return (
      <Dialog title="异常提醒">
        {rows.length ? (
          rows.map((r) => (
            <button key={r.id} className="listRow flat" onClick={() => open({ type: 'review', id: r.id })}>
              <Thumb art={r.old?.art} />
              <span className="grow">
                <b>{label(r)}</b>
                <small>{r.reasons[0] || r.file}</small>
              </span>
              <Flag r={r} />
            </button>
          ))
        ) : (
          <Empty text="当前没有异常提醒" />
        )}
        <button className="link" onClick={() => go('reviews', 'blocked')}>
          查看需核实记录 <ArrowRight />
        </button>
      </Dialog>
    )
  return (
    <Dialog title="搜索与命令" wide>
      <Command loop shouldFilter={false} label="搜索店铺" className="command">
        <div className="cmdbar">
          <Search size={18} />
          <Command.Input value={q} onValueChange={set} placeholder="搜索商品、SKU、报价或操作" autoFocus />
          <kbd>Esc</kbd>
        </div>
        <Command.List>
          <Command.Empty>未找到相关商品或操作</Command.Empty>
          <Command.Group heading="快捷操作">
            {actions
              .filter((a) => find(q, a.text))
              .map(({ key, text, Icon }) => (
                <Command.Item key={key} value={key} onSelect={() => open({ type: key })}>
                  <Icon />
                  {text}
                </Command.Item>
              ))}
          </Command.Group>
          {q.trim() && (
            <Command.Group heading="商品库">
              {products.map((p) => (
                <Command.Item
                  key={p.sku}
                  value={'product:' + p.sku}
                  className="listRow"
                  onSelect={() => open({ type: 'item', id: p.sku })}
                >
                  <Thumb art={p.art} />
                  <span className="grow">
                    <b>{p.name}</b>
                    <small>
                      {p.sku} · {p.spec}
                    </small>
                  </span>
                </Command.Item>
              ))}
            </Command.Group>
          )}
          {q.trim() && (
            <Command.Group heading="待审核">
              {rows.map((r) => (
                <Command.Item
                  value={r.id}
                  key={r.id}
                  className="listRow"
                  onSelect={() => open({ type: 'review', id: r.id })}
                >
                  <span className="grow">
                    <b>
                      {label(r)} {r.old?.spec}
                    </b>
                    <small>
                      {r.vendor} · {r.place}
                    </small>
                  </span>
                  <Flag r={r} />
                </Command.Item>
              ))}
            </Command.Group>
          )}
          <Command.Group heading="前往">
            {destinations
              .filter((p) => find(q, pages[p]))
              .map((p) => {
                const Icon = navigation[p]
                return (
                  <Command.Item key={p} value={'page:' + p} onSelect={() => go(p)}>
                    <Icon />
                    {pages[p]}
                  </Command.Item>
                )
              })}
          </Command.Group>
        </Command.List>
        <div className="cmdHints">
          <kbd>↑</kbd>
          <kbd>↓</kbd> 选择 <kbd>Enter</kbd> 打开
        </div>
      </Command>
    </Dialog>
  )
}

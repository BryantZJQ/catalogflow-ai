import { useState } from 'react'
import {
  ArrowRight,
  Check,
  FileSearch,
  Undo2,
  PencilLine,
  ChevronRight,
  Plus,
  AlertTriangle,
  Sparkles,
} from 'lucide-react'
import {
  useApp,
  type Review,
  type Engine,
  find,
  label,
  validRows,
  loss,
  margin,
  money,
  priceOf,
  fresh,
  when,
} from './core'
import {
  Flag,
  Empty,
  Dialog,
  Head,
  Thumb,
  Loading,
  ExportBtn,
  Select,
  Field,
  EngineToggle,
  SearchBox,
  Tabs,
  useSlice,
} from './ui'
import { ReviewTable } from './Dashboard'

export function Reviews() {
  const { data, target, go, busy, act, notice } = useApp()
  const runId = target.startsWith('run-') ? target : ''
  const run = data.runs.find((x) => x.id === runId)
  const scope = new Set(run?.records?.map((r) => r.review))
  const [tab, set] = useState(target.startsWith('in-') ? 'batch' : runId ? '' : target)
  const [query, setQ] = useState('')
  const [batch, setB] = useState(target.startsWith('in-') ? target : '')
  const [selection, update] = useState(new Set<string>())
  const [confirm, setConfirm] = useState(false)
  const source = data.reviews.filter(
    (r) =>
      (!runId || scope.has(r.id)) &&
      (!batch || r.batch === batch) &&
      find(query, label(r), r.old?.sku, r.old?.model, r.vendor, r.offer.model, r.offer.sku, r.file),
  )
  const pending = source.filter((r) => r.state === 'pending')
  const rows =
    tab === 'batch'
      ? source
      : tab === 'done'
        ? source.filter((r) => r.state !== 'pending')
        : pending.filter((r) => !tab || r.kind === tab)
  const { page, controls } = useSlice(rows, batch + tab + query)
  const good = new Set(
    validRows(data)
      .filter((r) => !loss(r))
      .map((r) => r.id),
  )
  const may = (r: Review) => good.has(r.id)
  const checked = page.some(may) && page.filter(may).every((r) => selection.has(r.id))
  const chosen = rows.filter((r) => may(r) && selection.has(r.id))
  function toggle(ids: string[], add: boolean) {
    const next = new Set(selection)
    ids.forEach((id) => (add ? next.add(id) : next.delete(id)))
    if (next.size > 100) return notice('一次最多确认 100 条，请分批提交', true)
    update(next)
  }
  function approve() {
    act('reviews/decisions', { decisions: chosen.map((r) => ({ id: r.id, action: 'approve' })) }, () => {
      setConfirm(false)
      update(new Set())
      notice('已更新 ' + chosen.length + ' 个规格，可在变更记录中撤销')
    })
  }
  return (
    <>
      <Head title="审核中心" sub="确认后只更新本地商品库。异常与非正毛利项需逐条核实。">
        <ExportBtn />
      </Head>
      {runId && (
        <div className="panel">
          <div className="toolbar">
            <span className="grow">{run ? '来自运营助手 · ' + run.question : '查询已失效'}</span>
            <button className="link" onClick={() => go('reviews')}>
              显示全部报价
            </button>
          </div>
        </div>
      )}
      <div className="panel">
        <div className="toolbar">
          <SearchBox
            q={query}
            set={(v) => {
              setQ(v)
              update(new Set())
            }}
            placeholder="搜索商品、供应商或文件…"
          />
          <Select
            label="导入批次"
            value={batch}
            set={(v) => {
              setB(v)
              set(v ? 'batch' : '')
              update(new Set())
            }}
          >
            <option value="">全部批次</option>
            {data.imports.map((b) => (
              <option key={b.id} value={b.id}>
                {b.vendor} · {when(b.created)} · {b.id.slice(-4)}
              </option>
            ))}
          </Select>
          <button
            className="btn primary push"
            disabled={busy || !chosen.length}
            onClick={() => setConfirm(true)}
          >
            <Check />
            批量确认{chosen.length ? ' (' + chosen.length + ')' : ''}
          </button>
        </div>
        <Tabs
          values={[
            ['', '待审核', pending.length],
            ['change', '变更', pending.filter((r) => r.kind === 'change').length],
            ['blocked', '需核实', pending.filter((r) => r.kind === 'blocked').length],
            ['new', '新品', pending.filter((r) => r.kind === 'new').length],
            ['done', '已处理', source.length - pending.length],
            ['batch', '全部记录', source.length],
          ]}
          value={tab}
          set={(v) => {
            set(v)
            update(new Set())
          }}
        />
        <ReviewTable
          rows={page}
          can={may}
          select={selection}
          checked={checked}
          toggle={(id) => toggle([id], !selection.has(id))}
          all={() =>
            toggle(
              page.filter(may).map((r) => r.id),
              !checked,
            )
          }
        />
        {controls}
      </div>
      {batch && (
        <button className="btn" onClick={() => go('imports')}>
          返回资料中心
        </button>
      )}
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

export function Source({ r }: { r: Review }) {
  return (
    <div className="section">
      <h3>
        <FileSearch />
        来源依据
      </h3>
      <div className="source">
        <strong>{r.file}</strong>
        <p>
          {r.vendor}　·　{r.place}　·　{r.engine === 'local' ? '本地规则' : 'DeepSeek'}
        </p>
        <blockquote>{r.raw}</blockquote>
        {r.offer.vendorStock != null && <p>供应商库存 {r.offer.vendorStock}，不会写入店铺库存。</p>}
      </div>
    </div>
  )
}
export function ReviewDetail({ r }: { r: Review }) {
  const { data, open, close, busy, act, notice, go } = useApp()
  const [edit, setEdit] = useState(false)
  const [skip, setSkip] = useState(false)
  const [sku, setSku] = useState(r.old?.sku || '')
  const [cost, setCost] = useState('')
  const [stock, setStock] = useState('')
  const [reason, setWhy] = useState('')
  const [remember, setRemember] = useState(false)
  const [acceptLoss, accept] = useState(false)
  const item = data.products.find((p) => p.sku === sku)
  const p = r.old
  const auto = validRows(data).some((x) => x.id === r.id)
  const risk = edit ? !!(cost && item && Math.round(+cost * 100) >= item.price) : loss(r)
  const pending = r.state === 'pending'
  const outdated = !fresh(r, data)
  function decide(action: string) {
    const correction = action === 'correct'
    if (correction && (!item || !reason.trim() || (!cost && !stock)))
      return notice('请选择商品，填写核实后的值和依据', true)
    if (correction && stock && !/^\d+$/.test(stock)) return notice('库存必须为非负整数', true)
    try {
      const extra = correction
        ? {
            sku,
            version: item?.revision,
            cost: cost ? priceOf(cost) : null,
            stock: stock ? Number(stock) : null,
            reason,
            remember,
          }
        : {}
      act('reviews/decisions', { decisions: [{ id: r.id, action, acceptLoss, ...extra }] }, () => {
        close()
        notice(action === 'ignore' ? '已忽略该条资料' : '已写入商品库，可在变更记录撤销')
      })
    } catch {
      notice('请核对金额，最多两位小数', true)
    }
  }
  return (
    <Dialog
      title="核对商品资料"
      drawer
      footer={
        pending ? (
          <>
            {risk && !skip && (
              <label className="riskConfirm">
                <input type="checkbox" checked={acceptLoss} onChange={(e) => accept(e.target.checked)} />
                我已核实进价达到或超过售价，仍要保留此成本
              </label>
            )}
            {skip ? (
              <>
                <button className="btn" onClick={() => setSkip(false)}>
                  取消
                </button>
                <button className="btn danger" disabled={busy} onClick={() => decide('ignore')}>
                  确认忽略这条资料
                </button>
              </>
            ) : edit ? (
              <>
                <button className="btn" onClick={() => setEdit(false)}>
                  取消
                </button>
                <button
                  className="btn primary"
                  disabled={busy || (risk && !acceptLoss) || !sku || !reason.trim() || (!cost && !stock)}
                  onClick={() => decide('correct')}
                >
                  确认人工核对
                </button>
              </>
            ) : (
              <>
                <button className="textBtn" onClick={() => setSkip(true)} disabled={busy}>
                  忽略
                </button>
                <div className="spacer" />
                {data.products.some((x) => x.status === 'active') && (
                  <button
                    className="btn"
                    disabled={busy}
                    onClick={() => {
                      setEdit(true)
                      accept(false)
                    }}
                  >
                    <PencilLine />
                    人工核对
                  </button>
                )}
                {!p ? (
                  <button
                    className="btn primary"
                    disabled={busy}
                    onClick={() => open({ type: 'draft', id: r.id })}
                  >
                    <Plus />
                    创建草稿
                  </button>
                ) : auto ? (
                  <button
                    className="btn primary"
                    disabled={busy || (risk && !acceptLoss)}
                    onClick={() => decide('approve')}
                  >
                    <Check />
                    确认更新
                  </button>
                ) : null}
              </>
            )}
          </>
        ) : (
          <button className="btn" onClick={() => go('history')}>
            查看变更记录 <ArrowRight />
          </button>
        )
      }
    >
      <div className="focusItem">
        <Thumb art={p?.art} large />
        <div>
          <h2>{label(r)}</h2>
          <p>
            {p?.spec || r.offer.spec} {p?.sku || r.offer.model}
          </p>
        </div>
        <Flag r={r} />
      </div>
      {pending && (!auto || r.reasons.length > 0) && (
        <div className={'note ' + (r.kind === 'new' ? '' : 'warning')}>
          <AlertTriangle size={17} />
          <span>
            {outdated
              ? '商品已变更，请按最新数据核实'
              : r.reasons.join('。') || '另有待审报价指向同一 SKU，请先排除冲突'}
          </span>
        </div>
      )}
      {pending && risk && (
        <div className="note warning">
          <AlertTriangle size={18} />
          按当前售价，每个销售规格
          {(edit ? Math.round(+cost * 100) : r.changes.cost!) === (edit ? item : p)!.price
            ? '毛利为零'
            : '亏损 ' + money((edit ? Math.round(+cost * 100) : r.changes.cost!) - (edit ? item : p)!.price)}
          ，不能批量确认。
        </div>
      )}
      {edit && (
        <div className="editArea">
          <h3>按核实结果覆盖</h3>
          <label className="field">
            目标商品
            <select
              className="input"
              value={sku}
              onChange={(e) => {
                setSku(e.target.value)
                setCost('')
                setStock('')
                accept(false)
              }}
            >
              <option value="">选择店铺规格</option>
              {data.products
                .filter((x) => x.status === 'active')
                .map((x) => (
                  <option key={x.sku} value={x.sku}>
                    {x.sku} · {x.name} · {x.spec}
                  </option>
                ))}
            </select>
          </label>
          <div className="formGrid">
            <Field
              title="进价（元）"
              value={cost}
              onChange={(v) => {
                setCost(v)
                accept(false)
              }}
              type="number"
              placeholder={item ? '原值 ' + money(item.cost) : '留空不改'}
            />
            <Field
              title="店铺库存"
              value={stock}
              onChange={setStock}
              type="number"
              placeholder={item ? '原值 ' + item.stock : '留空不改'}
            />
          </div>
          <Field
            title="核对依据"
            value={reason}
            onChange={setWhy}
            placeholder="例如，已向供应商确认该规格的单提含税价"
          />
          {r.alias && !r.offer.sku && !p && (
            <label className="row">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              记住相同供应商、品名和规格的映射
            </label>
          )}
        </div>
      )}
      {p && (
        <div className="section">
          <h3>
            变更明细{' '}
            <small>
              {r.match} · 版本 {p.revision}
            </small>
          </h3>
          <div className="compare">
            <div>
              <span>字段</span>
              <span>导入时</span>
              <span>建议值</span>
            </div>
            <div>
              <span>进价</span>
              <span>{money(p.cost)}</span>
              <strong>
                {r.changes.cost ? money(r.changes.cost) : r.kind === 'blocked' ? '待核实' : '保持不变'}
              </strong>
            </div>
            <div>
              <span>毛利率</span>
              <span>{margin(p.cost, p.price)}</span>
              <strong>{r.changes.cost ? margin(r.changes.cost, p.price) : '—'}</strong>
            </div>
            <div>
              <span>店铺库存</span>
              <span>{p.stock}</span>
              <strong>{r.changes.stock ?? '保持不变'}</strong>
            </div>
            <div>
              <span>售价</span>
              <span>{money(p.price)}</span>
              <span>保持不变</span>
            </div>
          </div>
        </div>
      )}
      {p && r.offer.box != null && (
        <div className="note">
          {r.offer.pack && r.changes.cost != null ? (
            <span>
              按销售规格折算
              <br />
              <b>
                {money(r.offer.box)} ÷ {r.offer.pack} {r.offer.unit} × {p.units} {p.unit} ={' '}
                {money(r.changes.cost)}
              </b>
            </span>
          ) : (
            <span>
              供货箱价 {money(r.offer.box)} ·{' '}
              {r.offer.pack ? r.offer.pack + r.offer.unit + '/箱' : '缺少箱规'} · 店铺
              {p.sealed ? '原箱' : '销售'}规格 {p.units}
              {p.unit}
            </span>
          )}
        </div>
      )}
      {!p && r.options.length > 0 && (
        <div className="section">
          <h3>相似商品 · 仅供参考</h3>
          {r.options.map((s) => {
            const x = data.products.find((a) => a.sku === s)
            return (
              x && (
                <button
                  className="listRow"
                  key={s}
                  onClick={() => {
                    setEdit(true)
                    setSku(s)
                    setCost('')
                    setStock('')
                  }}
                >
                  <Thumb art={x.art} />
                  <span>
                    {x.name} · {x.spec}
                    <small>{s}</small>
                  </span>
                  <ChevronRight />
                </button>
              )
            )
          })}
        </div>
      )}
      <Source r={r} />
      {p &&
        r.offer.box &&
        data.reviews.some(
          (x) => x.id !== r.id && x.batch === r.batch && x.place === r.place && x.file === r.file,
        ) && (
          <section>
            <h3>同一报价影响的其他规格</h3>
            {data.reviews
              .filter((x) => x.id !== r.id && x.batch === r.batch && x.file === r.file && x.place === r.place)
              .map((x) => (
                <button
                  key={x.id}
                  className="listRow flat"
                  onClick={() => open({ type: 'review', id: x.id })}
                >
                  <span className="grow">{x.old?.spec}</span>
                  <Flag r={x} />
                  <ChevronRight />
                </button>
              ))}
          </section>
        )}
      {p && data.products.some((x) => x.sku === p.sku) && (
        <button className="link" onClick={() => open({ type: 'item', id: p.sku })}>
          查看当前商品 <ArrowRight />
        </button>
      )}
    </Dialog>
  )
}

export function NewDraft({ r }: { r: Review }) {
  const { data, act, busy, notice, go } = useApp()
  const o = r.offer
  const [engine, setEngine] = useState<Engine>('local')
  const [name, setName] = useState(o.name.slice(0, 100)),
    [sku, setSku] = useState(o.sku || o.model),
    [spec, setSpec] = useState(o.spec)
  const [brand, setBrand] = useState(o.brand),
    [category, setCat] = useState(o.category || '其他'),
    [unit, setUnit] = useState(o.unit || '件'),
    [units, setUnits] = useState('1')
  const [cost, setCost] = useState(o.cost ? (o.cost / 100).toFixed(2) : ''),
    [price, setPrice] = useState(o.retail ? (o.retail / 100).toFixed(2) : '')
  const [desc, setDesc] = useState(o.note),
    [sealed, setSeal] = useState(false),
    [model, setModel] = useState(o.model)
  function submit() {
    if (
      !name.trim() ||
      !spec.trim() ||
      !sku.trim() ||
      !cost ||
      !price ||
      !unit ||
      !category.trim() ||
      !Number.isInteger(+units) ||
      +units < 1
    )
      return notice('请补齐商品资料、规格、正数进价和售价', true)
    if (data.products.some((x) => x.sku === sku.toUpperCase()))
      return notice('该 SKU 已存在，请检查是否重复建品', true)
    try {
      const item = {
        name,
        sku,
        spec,
        model,
        brand,
        category,
        unit,
        units: +units,
        description: desc,
        vendor: r.vendor,
        price: priceOf(price),
        cost: priceOf(cost),
        sealed,
      }
      act('reviews/decisions', { decisions: [{ id: r.id, action: 'create', item }] }, () => {
        notice('草稿已保存，尚未启用')
        go('products', 'draft')
      })
    } catch {
      notice('价格格式无效', true)
    }
  }
  function compose() {
    act<{ name: string; description: string; category: string }>(
      'reviews/' + r.id + '/descriptions',
      { engine },
      (x) => {
        setName(x.name)
        setDesc(x.description)
        setCat(x.category)
        notice('已整理文案，保存前请核对原文')
      },
    )
  }
  return (
    <Dialog
      drawer
      title="整理新品草稿"
      footer={
        <button className="btn primary" disabled={busy} onClick={submit}>
          保存到商品草稿
        </button>
      }
    >
      <Source r={r} />
      <div className="between wrap">
        <EngineToggle value={engine} set={setEngine} />
        <button disabled={busy} className="btn" onClick={compose}>
          {busy ? <Loading /> : <Sparkles />}整理文案
        </button>
      </div>
      {engine === 'deepseek' && (
        <div className="note">仅将上方原文发给 DeepSeek，标题、描述和分类须人工核对。</div>
      )}
      <Field title="商品名称" value={name} onChange={setName} />
      <div className="formGrid">
        <Field title="店铺 SKU" placeholder="字母、数字、点、横线、下划线" value={sku} onChange={setSku} />
        <Field title="型号" value={model} onChange={setModel} />
        <Field title="品牌" value={brand} onChange={setBrand} />
        <Field title="分类" value={category} onChange={setCat} />
        <Field title="进价（元）" type="number" value={cost} onChange={setCost} />
        <Field title="售价（元）" type="number" value={price} onChange={setPrice} />
        <Field title="基本单位" value={unit} onChange={setUnit} />
        <Field title="每个销售规格含量" type="number" value={units} onChange={setUnits} />
      </div>
      <Field title="销售规格" value={spec} onChange={setSpec} placeholder="例如，150 抽 × 3 包" />
      <label className="row">
        <input type="checkbox" checked={sealed} onChange={(e) => setSeal(e.target.checked)} />
        仅售原箱
      </label>
      <label className="field">
        商品描述
        <textarea
          className="input"
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          maxLength={800}
          rows={4}
        />
      </label>
    </Dialog>
  )
}

export function History() {
  const { data, open } = useApp()
  const [q, set] = useState('')
  const rows = data.history.filter((e) =>
    find(q, e.sku, e.action, e.reason, e.original?.name, e.updated?.name),
  )
  const { page, controls } = useSlice(rows, q)
  return (
    <>
      <Head title="变更记录" sub="只记录已写入本地商品库的操作。打开记录可查看来源或撤销最新版本。">
        <ExportBtn />
      </Head>
      <div className="panel">
        <div className="toolbar">
          <SearchBox q={q} set={set} />
        </div>
        {page.map((e) => (
          <button key={e.id} className="listRow" onClick={() => open({ type: 'event', id: e.id })}>
            <Thumb art={(e.updated || e.original)?.art} />
            <span className="grow">
              <b>{(e.updated || e.original)?.name}</b>
              <small>
                {e.sku} · {when(e.created)}
              </small>
            </span>
            <span className="hideSmall">
              {e.original && e.updated ? money(e.original.cost) + ' → ' + money(e.updated.cost) : ''}
            </span>
            <span className="badge">{e.undone ? '已撤销' : e.action}</span>
            <ChevronRight />
          </button>
        ))}
        {!rows.length ? <Empty text="确认变更后，这里会保留每次操作的记录" /> : controls}
      </div>
    </>
  )
}
export function EventDetail({ id }: { id: string }) {
  const { data, busy, act, close, notice } = useApp()
  const e = data.history.find((x) => x.id === id)!
  const r = data.reviews.find((x) => x.id === e.review)
  const can =
    !e.undone &&
    e.action !== '撤销' &&
    e.updated &&
    e.updated.revision === data.products.find((p) => p.sku === e.sku)?.revision
  const [confirm, set] = useState(false)
  function undo() {
    act('history/' + e.id + '/reversals', { version: e.updated?.revision }, () => {
      close()
      notice('变更已撤销，历史记录仍可查看')
    })
  }
  return (
    <Dialog
      drawer
      title="变更详情"
      footer={
        can ? (
          <button
            className={'btn ' + (confirm ? 'danger' : '')}
            disabled={busy}
            onClick={() => (confirm ? undo() : set(true))}
          >
            <Undo2 />
            {confirm ? '再次确认撤销' : '撤销此版本'}
          </button>
        ) : (
          <span className="muted">只允许撤销当前最新的有效变更</span>
        )
      }
    >
      <h2>{(e.updated || e.original)?.name}</h2>
      <p>
        {e.sku} · {when(e.created)} · {e.action} {e.undone ? '（已撤销）' : ''}
      </p>
      {[e.original, e.updated].map((p, i) => (
        <section className="source" key={i}>
          <h3>{i ? '操作后' : '操作前'}</h3>
          {p ? (
            <p>
              {p.spec} · {p.status === 'active' ? '在售' : '草稿'} · 版本 {p.revision}
              <br />
              进价 {money(p.cost)}　售价 {money(p.price)}　库存 {p.stock}
            </p>
          ) : (
            <p>无商品记录</p>
          )}
        </section>
      ))}
      {e.reason && <div className="note">{e.reason}</div>}
      {r && <Source r={r} />}
      {confirm && (
        <p className="note warning">
          {e.original ? '将恢复操作前的商品数据。' : '将删除此条新建草稿。'}该操作仍会保留在变更记录中。
        </p>
      )}
    </Dialog>
  )
}

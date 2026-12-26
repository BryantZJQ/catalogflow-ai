import { test, expect, Page } from '@playwright/test'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
async function fresh(page: Page) {
  const reset = await page.request.post('/api/v1/demos/resets', {
    headers: { 'Idempotency-Key': randomUUID() },
    data: { confirmation: 'RESET-DEMO' },
  })
  expect(reset.ok()).toBeTruthy()
  await page.goto('/')
  await expect(page.locator('h1')).toHaveText('运营工作台')
}

test('cost approval → version history → undo', async ({ page }) => {
  await fresh(page)
  await btn(page, '查看 云朵柔韧抽纸 150 抽 × 3 包').click()
  await expect(page.getByLabel('报价详情')).toContainText('¥108.00 ÷ 24 包 × 3 包 = ¥13.50')
  await btn(page, '单独查看').click()
  await expect(page.getByRole('dialog')).toContainText('¥108.00 ÷ 24 包 × 3 包 = ¥13.50')
  await expect(page.getByRole('dialog')).toContainText('商品明细 · 第 2 行')
  await page.getByRole('dialog').getByRole('button', { name: '确认更新' }).click()
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await btn(page, '变更记录').click()
  await page.locator('.listRow').first().click()
  await btn(page, '撤销此版本').click()
  await btn(page, '再次确认撤销').click()
  await expect(page.locator('main')).toContainText('已撤销')
  const items = await (await page.request.get('/api/v1/products')).json()
  expect(items.data.items[0].cost).toBe(900)
  expect(items.data.items[0].revision).toBe(3)
})

test('single loss warning and batch exclusions', async ({ page }) => {
  await fresh(page)
  await btn(page, '查看 云朵柔韧抽纸 150 抽 × 18 包').click()
  await expect(btn(page, '确认更新')).toBeDisabled()
  await page.locator('.riskConfirm input').check()
  await expect(btn(page, '确认更新')).toBeEnabled()
  await page.keyboard.press('Escape')
  await btn(page, '查看全部').click()
  await page.getByRole('checkbox', { name: '全选本页可确认项' }).check()
  await btn(page, '批量确认 (6)').click()
  await btn(page, '写入本地商品库').click()
  await expect(page.getByText('已更新 6 个规格，可在变更记录中撤销')).toBeVisible()
  expect((await (await page.request.get('/api/v1/history')).json()).data.total).toBe(6)
})

test('manual risk confirmation only applies to the price under review', async ({ page }) => {
  await fresh(page)
  await btn(page, '下一条').click()
  await btn(page, '人工核对').click()
  const price = page.getByRole('spinbutton', { name: '进价（元）' })
  const acknowledge = page.locator('.riskConfirm input')
  await price.fill('82')
  await acknowledge.check()
  await price.fill('83')
  await expect(acknowledge).not.toBeChecked()
  await acknowledge.check()
  await btn(page, '取消').click()
  await expect(acknowledge).not.toBeChecked()
  await expect(btn(page, '确认更新')).toBeDisabled()
  await btn(page, '人工核对').click()
  await expect(price).toHaveValue('')
  expect((await (await page.request.get('/api/v1/history')).json()).data.total).toBe(0)
})

test('new product draft → local activation → download', async ({ page }) => {
  await fresh(page)
  await page.locator('.tabs button').last().click()
  await page.locator('.itemName').first().click()
  await btn(page, '创建草稿').click()
  await btn(page, '整理文案').click()
  await expect(page.locator('textarea')).toHaveValue(/白茶/)
  await btn(page, '保存到商品草稿').click()
  await page.locator('.catalogRow .itemName').first().click()
  await btn(page, '在本地启用').click()
  await expect(page.getByText('已在本地商品库启用')).toBeVisible()
  await btn(page, '导出数据').click()
  const download = page.waitForEvent('download')
  await page.locator('dialog .listRow').first().click()
  expect((await download).suggestedFilename()).toBe('catalogflow-catalog.xlsx')
  const items = await (await page.request.get('/api/v1/products')).json()
  expect(items.data.total).toBe(19)
  expect(items.data.items.at(-1).status).toBe('active')
})

test('import spreadsheet → manual review → fresh database persistence', async ({ page }) => {
  await fresh(page)
  await btn(page, '导入资料').click()
  await page.locator('input[type=file]').setInputFiles(path.resolve('../examples/supplier.xlsx'))
  await btn(page, '解析并预览').click()
  await expect(page.locator('h1')).toHaveText('审核中心')
  await expect(page.getByText('共 7 条')).toBeVisible()
  await btn(page, '查看 双面清洁海绵 4 片 / 组').click()
  await btn(page, '人工核对').click()
  await page.getByLabel('进价（元）').fill('5.90')
  await page.getByLabel('核对依据').fill('已向供应商确认')
  await btn(page, '确认人工核对').click()
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await page.reload()
  await btn(page, '变更记录').click()
  await expect(page.locator('.listRow')).toContainText('¥5.90')
})

test('assistant followup → sources, tool trace, analysis', async ({ page }) => {
  await fresh(page)
  await btn(page, '问问 AI 助手').click()
  await btn(page, '发送问题').click()
  await expect(page.locator('.answer p')).toContainText('7 个商品规格')
  await btn(page, '运行详情').click()
  await expect(page.getByRole('dialog')).toContainText('inspect_catalog')
  await page.keyboard.press('Escape')
  await page.locator('textarea').fill('其中哪些涨幅超过10%')
  await btn(page, '发送问题').click()
  await expect(page.locator('.answer p').last()).toContainText('4 个商品规格')
  await page.locator('.evidence .listRow').first().click()
  await expect(page.getByRole('dialog')).toContainText('来源依据')
  await page.keyboard.press('Escape')
  await btn(page, '经营分析').click()
  await btn(page, '毛利').click()
  await expect(page.locator('.chart')).toBeVisible()
})

test('clean workspace → real shop catalog and sales spreadsheet import', async ({ page }) => {
  await fresh(page)
  await btn(page, '拾光日用').click()
  await page.locator('dialog .listRow').last().click()
  await expect(page.getByText('还没有导入资料')).toBeVisible()
  await btn(page, '商品库').click()
  for (const [endpoint, button] of [
    ['baseline', '导入底表'],
    ['sales', '导入销售日报'],
  ]) {
    if (endpoint === 'sales') await btn(page, '经营分析').click()
    await btn(page, button).click()
    const f = await page.request.get('/api/v1/exports/' + endpoint)
    await page.locator('input[type=file]').setInputFiles({
      name: endpoint + '.xlsx',
      mimeType: 'application/octet-stream',
      buffer: await f.body(),
    })
    await page.getByRole('dialog').locator('input[type=checkbox]').check()
    await btn(page, '确认添加').click()
    await expect(page.getByRole('dialog')).not.toBeVisible()
  }
  await expect(page.locator('.chart')).toBeVisible()
  await expect(page.locator('main')).toContainText('7 天日报')
  await page.reload()
  await expect(btn(page, '我的店铺')).toBeVisible()
  await expect(page.locator('main')).toContainText('7 天日报')
})

test('mobile navigation, keyboard search, errors and narrow layouts', async ({ page }) => {
  await fresh(page)
  await page.setViewportSize({ width: 375, height: 812 })
  await btn(page, '打开菜单').click()
  await btn(page, '商品库').click()
  await page.keyboard.press('Control+k')
  await page.locator('dialog input').fill('V2182')
  await expect(page.locator('dialog .listRow')).toHaveCount(6)
  await page.keyboard.press('Escape')
  await page.goto('/#home')
  await btn(page, '导入资料').click()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'bad.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('oops') })
  await btn(page, '解析并预览').click()
  await expect(page.getByRole('alert')).toContainText('文件无法读取')
  await page.keyboard.press('Escape')
  for (const w of [320, 390, 768, 1000, 1310, 1440]) {
    await page.setViewportSize({ width: w, height: 812 })
    for (const route of [
      'home',
      'imports',
      'products',
      'reviews',
      'analytics',
      'assistant',
      'history',
      'runs',
    ]) {
      await page.goto('/#' + route)
      await page.waitForTimeout(70)
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        route + ' @' + w,
      ).toBeLessThanOrEqual(1)
    }
  }
})

test('assistant prepares filtered reviews and the requested export without writing', async ({ page }) => {
  await fresh(page)
  await btn(page, 'AI 助手').click()
  await page.locator('textarea').fill('查 V2182 的原始报价')
  await btn(page, '发送问题').click()
  await expect(page.locator('.answer p')).toContainText('找到 1 处原始资料')
  await btn(page, '去审核这 3 条报价').click()
  await expect(page.getByText('共 3 条')).toBeVisible()
  await page.getByRole('checkbox', { name: '全选本页可确认项' }).check()
  await expect(btn(page, '批量确认 (1)')).toBeEnabled()
  await btn(page, '显示全部报价').click()
  await expect(page.getByText('共 10 条')).toBeVisible()
  await btn(page, 'AI 助手').click()
  await page.locator('textarea').fill('导出已启用商品')
  await btn(page, '发送问题').click()
  const download = page.waitForEvent('download')
  await btn(page, '下载 Excel').click()
  expect((await download).suggestedFilename()).toBe('catalogflow-catalog.xlsx')
  expect((await (await page.request.get('/api/v1/history')).json()).data.total).toBe(0)
})

test('developer center runs isolated offline regression cases', async ({ page }) => {
  await fresh(page)
  await btn(page, '开发者中心').click()
  await btn(page, '运行离线评测').click()
  await expect(page.getByRole('dialog')).toContainText('独立样例通过 20 / 20')
  await expect(page.getByRole('dialog')).toContainText('同批重复')
  await page.keyboard.press('Escape')
  await expect(page.locator('main')).toContainText('离线评测')
  expect((await (await page.request.get('/api/v1/history')).json()).data.total).toBe(0)
})

test('inline inspection keeps the list visible and advances after approval', async ({ page }) => {
  await fresh(page)
  const side = page.getByLabel('报价详情')
  await expect(side).toContainText('ZY-2182-03')
  await page.keyboard.press('ArrowDown')
  await expect(side).toContainText('ZY-2182-18')
  await expect(side).toContainText('亏损 ¥1.10')
  await expect(btn(page, '确认更新')).toBeDisabled()
  await page.keyboard.press('ArrowUp')
  await btn(page, '展开原文').click()
  await expect(side.locator('blockquote')).toContainText('箱价=108')
  await btn(page, '确认更新').click()
  await expect(side).toContainText('ZY-2182-18')
  await expect(btn(page, '确认更新')).toBeDisabled()
  await btn(page, '下一条').click()
  await expect(side).toContainText('原箱包数与销售规格不符')
  await expect(btn(page, '确认更新')).toHaveCount(0)
  expect((await (await page.request.get('/api/v1/history')).json()).data.total).toBe(1)
})

test('filter, sort and clear a selection without writing', async ({ page }) => {
  await fresh(page)
  await btn(page, '筛选供应商').click()
  await page.getByRole('menuitem', { name: '清屿家清' }).click()
  await expect(page.locator('.quoteTable .itemName')).toHaveCount(3)
  await page.getByRole('checkbox', { name: '全选本页可确认项' }).check()
  await expect(btn(page, '批量确认 (3)')).toBeVisible()
  await btn(page, '取消选择').click()
  await page.locator('.filterChips button').first().click()
  await btn(page, '排序').click()
  await page.getByRole('menuitem', { name: '降幅从高到低' }).click()
  await expect(page.locator('.quoteTable .itemName').first()).toContainText('青柠餐具洗洁精')
  await btn(page, '搜索列表').click()
  await page.getByRole('textbox', { name: '搜索报价' }).fill('V2182')
  await expect(page.locator('.quoteTable .itemName')).toHaveCount(3)
  await page.getByRole('checkbox', { name: '全选本页可确认项' }).check()
  await expect(btn(page, '批量确认 (1)')).toBeVisible()
  const search = page.getByRole('textbox', { name: '搜索报价' })
  await search.focus()
  await page.keyboard.type('xz')
  await expect(search).toHaveValue('V2182xz')
  await expect(search).toBeFocused()
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Backspace')
  await expect(search).toBeFocused()
  await expect(page.locator('.quoteTable .itemName')).toHaveCount(3)
  await search.fill('不存在的商品')
  await expect(page.getByText('没有符合条件的报价')).toBeVisible()
  await btn(page, '清空筛选').click()
  await expect(page.locator('.quoteTable .itemName')).toHaveCount(10)
  await expect(page.getByLabel('批量操作')).toHaveCount(0)
  expect((await (await page.request.get('/api/v1/history')).json()).data.total).toBe(0)
})

test('splitter, remembered preview and command palette keyboard action', async ({ page }) => {
  await fresh(page)
  const side = page.locator('.inspector')
  const width = await side.evaluate((e) => e.clientWidth)
  const box = (await page.locator('.ant-splitter-bar-dragger').first().boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + 90)
  await page.mouse.down()
  await page.mouse.move(box.x - 70, box.y + 90, { steps: 8 })
  await page.mouse.up()
  await expect.poll(() => side.evaluate((e) => e.clientWidth)).toBeGreaterThan(width + 35)
  await page.reload()
  await expect.poll(() => side.evaluate((e) => e.clientWidth)).toBeGreaterThan(width + 28)
  await btn(page, '收起详情').click()
  await page.reload()
  await expect(btn(page, '展开详情')).toBeVisible()
  await expect(side).toHaveCount(0)
  await page.keyboard.press('Control+k')
  await page.locator('dialog input').fill('商品库')
  await page.keyboard.press('Enter')
  await expect(page.locator('h1')).toHaveText('商品库')
  await page.getByRole('columnheader', { name: /库存/ }).click()
  const inventory = await page.locator('.catalogRow td:last-child').allTextContents()
  expect(inventory.length).toBeGreaterThan(2)
  expect(inventory.map(Number)).toEqual(inventory.map(Number).sort((a, b) => a - b))
})

test('mobile price comparison opens the review drawer', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 780 })
  await fresh(page)
  await expect(page.locator('.inspector')).toHaveCount(0)
  await expect(page.locator('.tinyPrice').first()).toContainText('¥9.00')
  await expect(page.locator('.tinyPrice').first()).toContainText('¥13.50')
  await page.locator('.quoteTable .itemName').first().click()
  await expect(page.getByRole('dialog')).toContainText('来源依据')
  await expect(btn(page, '确认更新')).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('two files stay local until explicit submission, repeated SKU is blocked', async ({ page }) => {
  await fresh(page)
  await btn(page, '导入资料').click()
  await page.locator('input[type=file]').setInputFiles(
    ['first.csv', 'second.csv'].map((name, index) => ({
      name,
      mimeType: 'text/csv',
      buffer: Buffer.from('商品编码,进价\nJY-0500,' + (index + 10)),
    })),
  )
  await expect(page.getByRole('button', { name: '移除文件' })).toHaveCount(2)
  expect((await (await page.request.get('/api/v1/imports')).json()).data.total).toBe(3)
  await btn(page, '解析并预览').click()
  await expect(page.locator('h1')).toHaveText('审核中心')
  await expect(page.locator('.quoteTable .badge.blocked')).toHaveCount(2)
  await expect(page.getByRole('checkbox', { name: '全选本页可确认项' })).toBeDisabled()
})

/**
 * 生成 README 展示图:在干净数据目录里真实走一遍
 * 「找博士造心 → 写信 → 立即回信 → 看回信」,沿途截图到 docs/screenshots/。
 * 真实调用 LLM。用法:
 *   KOKORO_LLM_API_KEY=sk-xxx npx tsx scripts/demo-shots.ts
 */
import { _electron as electron } from 'playwright'
import type { Page } from 'playwright'
import { mkdirSync, rmSync, writeFileSync } from 'fs'

const DATA_ROOT = '/tmp/kokoro-demo'
const SHOTS = 'docs/screenshots'

const HAKASE_REQUEST = [
  '我想要一个笔友。像一个比我大几岁的姐姐,在海边小城的图书馆工作,叫小满。',
  '她安静、温和,偶尔有点冷幽默,从不说教。细节你来定,直接创造她吧,不用再问我了。'
].join('')

const FIRST_LETTER = [
  '小满:',
  '',
  '今天是我第一次给你写信。',
  '最近一个人住,晚上总是睡不着,凌晨的时候会觉得整个世界只剩下我自己。',
  '我也说不清想要什么,就是想找个人说说话。',
  '听博士说你在海边的图书馆工作,那里现在是什么样子?'
].join('\n')

async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: `${SHOTS}/${name}.png` })
  console.log('  [shot]', name)
}

async function main(): Promise<void> {
  const apiKey = process.env.KOKORO_LLM_API_KEY
  if (!apiKey) throw new Error('KOKORO_LLM_API_KEY is required')

  rmSync(DATA_ROOT, { recursive: true, force: true })
  mkdirSync(DATA_ROOT, { recursive: true })
  mkdirSync(SHOTS, { recursive: true })
  // 预置设置:打开调试模式,让信立即送达、可手动触发回信
  writeFileSync(
    `${DATA_ROOT}/settings.json`,
    JSON.stringify(
      {
        llm: {
          endpoint: process.env.KOKORO_LLM_ENDPOINT ?? 'https://api.xiaomimimo.com/v1',
          apiKey,
          model: process.env.KOKORO_LLM_MODEL ?? 'mimo-v2.5-pro'
        },
        letterCooldownDays: 3,
        debugMode: true
      },
      null,
      2
    )
  )

  const app = await electron.launch({
    args: ['out/main/index.js'],
    env: { ...process.env, KOKORO_DATA_ROOT: DATA_ROOT }
  })
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1120, height: 780 })
  await page.waitForSelector('.home-title', { timeout: 10000 })

  // 1. 博士的房间:描述想要的心,等它创造出来
  await page.click('.new-character-card')
  await page.waitForSelector('.chat-input', { timeout: 5000 })
  await page.fill('.chat-input', HAKASE_REQUEST)
  await page.click('.chat-input-row .primary-button')
  await page.waitForSelector('.created-notice', { timeout: 300000 })
  await shot(page, 'hakase')

  // 2. 写信
  await page.click('.created-notice .primary-button')
  await page.waitForSelector('.compose-textarea', { timeout: 5000 })
  await page.fill('.compose-textarea', FIRST_LETTER)
  await shot(page, 'compose')

  // 3. 寄出仪式
  await page.click('.compose-footer .primary-button')
  await page.waitForSelector('.sent-ritual', { timeout: 5000 })
  await shot(page, 'sent-ritual')
  await page.click('.sent-ritual .primary-button')

  // 4. 触发回信,趁 agent 工作时截"正在读信"横幅
  await page.click('.debug-button')
  await page.waitForSelector('.replying-banner', { timeout: 10000 })
  await shot(page, 'replying')

  // 5. 等回信抵达(横幅消失),关调试模式再截图(角色页头部不带调试按钮)
  await page.waitForSelector('.replying-banner', { state: 'detached', timeout: 300000 })
  await page.evaluate(async () => {
    const settings = await window.kokoro.getSettings()
    await window.kokoro.saveSettings({ ...settings, debugMode: false })
  })
  await page.click('.view-header .ghost-button') // 回首页
  await page.waitForSelector('.home-title', { timeout: 5000 })
  await page.click('.character-card:not(.new-character-card)')

  // 新回信先是一只封着火漆的信封
  await page.waitForSelector('.reply-envelope', { timeout: 10000 })
  await shot(page, 'reply-sealed')

  // 拆开封蜡:信纸 + 下方对应的发信(封缄状态)
  await page.click('.reply-envelope')
  await page.waitForSelector('.reply-sheet', { timeout: 5000 })
  await page.waitForSelector('.cover-chip', { timeout: 5000 })
  await page.waitForTimeout(900) // 等信纸淡入动画结束
  await shot(page, 'reply')

  // 滚到底:信纸末尾 + 下方别着的、它回应的那封信(封缄状态)
  await page.evaluate(() => {
    const scroll = document.querySelector('.reply-scroll')
    scroll?.scrollTo({ top: scroll.scrollHeight })
  })
  await shot(page, 'reply-covers')

  // 6. 寄出的信(封缄中)
  await page.click('.tab:nth-child(3)')
  await page.waitForSelector('.letter-card', { timeout: 5000 })
  await shot(page, 'letters-sealed')

  // 7. 首页
  await page.click('.view-header .ghost-button')
  await page.waitForSelector('.character-card', { timeout: 5000 })
  await shot(page, 'home')

  await app.close()
  console.log('DEMO SHOTS OK ->', SHOTS)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

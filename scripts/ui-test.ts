/**
 * UI 冒烟:用 Playwright 启动打包后的 Electron,截图并走一遍关键交互。
 * 前置: npm run build 或 electron-vite build;先跑 seed-ui-test.ts。
 * 用法: npx tsx scripts/ui-test.ts
 */
import { _electron as electron } from 'playwright'
import { mkdirSync } from 'fs'

const DATA_ROOT = '/tmp/kokoro-ui-test'
const SHOTS = '/tmp/kokoro-shots'

async function main(): Promise<void> {
  mkdirSync(SHOTS, { recursive: true })

  const app = await electron.launch({
    args: ['out/main/index.js'],
    env: { ...process.env, KOKORO_DATA_ROOT: DATA_ROOT }
  })
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1120, height: 780 })

  // 首页
  await page.waitForSelector('.character-card', { timeout: 10000 })
  await page.screenshot({ path: `${SHOTS}/1-home.png` })

  // 角色页(有待回信,会显示回信中的横幅;先等详情加载)
  await page.click('.character-card:not(.new-character-card)')
  await page.waitForSelector('.tabs', { timeout: 10000 })
  await page.screenshot({ path: `${SHOTS}/2-character-default.png` })

  // 回信页
  await page.click('.tab:nth-child(2)')
  await page.waitForSelector('.reply-card', { timeout: 5000 })
  await page.screenshot({ path: `${SHOTS}/3-replies.png` })

  // 寄出的信(封缄状态)
  await page.click('.tab:nth-child(3)')
  await page.waitForSelector('.letter-card', { timeout: 5000 })
  await page.screenshot({ path: `${SHOTS}/4-sent-locked.png` })

  // 写信 + 寄出仪式
  await page.click('.tab:nth-child(1)')
  await page.fill('.compose-textarea', '这是 UI 测试写下的一封信。')
  await page.click('.compose-footer .primary-button')
  await page.waitForSelector('.sent-ritual', { timeout: 5000 })
  await page.screenshot({ path: `${SHOTS}/5-sent-ritual.png` })

  // 博士房间
  await page.click('.sent-ritual .primary-button')
  await page.click('.view-header .ghost-button') // 回去
  await page.waitForSelector('.home-title', { timeout: 5000 })
  await page.click('.new-character-card')
  await page.waitForSelector('.chat-input', { timeout: 5000 })
  await page.waitForSelector('.archive-divider', { timeout: 5000 })
  await page.screenshot({ path: `${SHOTS}/6-hakase.png` })

  // 设置
  await page.click('.view-header .ghost-button')
  await page.waitForSelector('.home-title', { timeout: 5000 })
  await page.click('.home-header .ghost-button')
  await page.waitForSelector('.modal', { timeout: 5000 })
  await page.screenshot({ path: `${SHOTS}/7-settings.png` })

  const errors = await page.evaluate(() => {
    return (window as unknown as { __errors?: string[] }).__errors ?? []
  })
  console.log('renderer errors:', errors)

  await app.close()
  console.log('UI TEST OK, screenshots in', SHOTS)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

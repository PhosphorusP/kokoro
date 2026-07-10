/**
 * UI 冒烟:用 Playwright 启动打包后的 Electron,截图并走一遍关键交互。
 * 前置: npm run build 或 electron-vite build;先跑 seed-ui-test.ts。
 * 用法: npx tsx scripts/ui-test.ts
 */
import { _electron as electron } from 'playwright'
import { mkdirSync, readFileSync } from 'fs'
import { writeTestPng } from './test-image'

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

  // 回信页(有新回信:先是封着的信封)
  await page.click('.tab:nth-child(2)')
  await page.waitForSelector('.reply-envelope', { timeout: 5000 })
  await page.screenshot({ path: `${SHOTS}/3-reply-sealed.png` })

  // 拆开封蜡:信纸 + 对应发信(封缄状态)
  await page.click('.reply-envelope')
  await page.waitForSelector('.reply-sheet', { timeout: 5000 })
  await page.waitForSelector('.cover-chip', { timeout: 5000 })
  await page.waitForTimeout(800) // 等信纸淡入动画结束
  await page.screenshot({ path: `${SHOTS}/3b-reply-open.png` })

  // 滚动到信纸中段:检查内容不会叠到导航行上
  await page.evaluate(() => {
    document.querySelector('.reply-scroll')?.scrollTo({ top: 300 })
  })
  await page.screenshot({ path: `${SHOTS}/3b2-reply-scrolled.png` })
  await page.evaluate(() => {
    document.querySelector('.reply-scroll')?.scrollTo({ top: 0 })
  })

  // 翻到更早的一封回信(也是未拆的,拆开)
  await page.click('.reply-nav-button:first-child')
  await page.waitForSelector('.reply-envelope', { timeout: 5000 })
  await page.click('.reply-envelope')
  await page.waitForSelector('.reply-sheet', { timeout: 5000 })
  await page.waitForTimeout(800)
  await page.screenshot({ path: `${SHOTS}/3c-reply-earlier.png` })

  // 寄出的信(封缄期为 0,可展开;第二封带照片)
  await page.click('.tab:nth-child(3)')
  await page.waitForSelector('.letter-card', { timeout: 5000 })
  await page.screenshot({ path: `${SHOTS}/4-sent-locked.png` })
  const photoCard = page.locator('.letter-card', { hasText: '照片' }).first()
  await photoCard.locator('.letter-card-header').click()
  await page.waitForSelector('.letter-photos img', { timeout: 5000 })
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${SHOTS}/4b-sent-photos.png` })

  // 写信:长信 + 粘贴照片。滚动应发生在 .compose-scroll,横线随内容滚动不错位
  await page.click('.tab:nth-child(1)')
  const longLetter = Array.from(
    { length: 30 },
    (_, i) => `这是第 ${i + 1} 行,用来把信写得比一屏还长,检查横线与文字是否始终对齐。`
  ).join('\n')
  await page.fill('.compose-textarea', longLetter)
  const pastePng = '/tmp/kokoro-ui-test-paste.png'
  writeTestPng(pastePng, 800, 600)
  const pngBase64 = readFileSync(pastePng).toString('base64')
  await page.evaluate((base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
    const file = new File([bytes], 'paste.png', { type: 'image/png' })
    const transfer = new DataTransfer()
    transfer.items.add(file)
    const textarea = document.querySelector('.compose-textarea')!
    textarea.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true })
    )
  }, pngBase64)
  await page.waitForSelector('.compose-photo img', { timeout: 10000 })
  const scrollState = await page.evaluate(() => {
    const scroll = document.querySelector('.compose-scroll')!
    const textarea = document.querySelector('.compose-textarea')!
    scroll.scrollTo({ top: 200 })
    return {
      scrollable: scroll.scrollHeight > scroll.clientHeight,
      textareaScrolls: textarea.scrollHeight > textarea.clientHeight
    }
  })
  if (!scrollState.scrollable || scrollState.textareaScrolls) {
    throw new Error(`compose scroll broken: ${JSON.stringify(scrollState)}`)
  }
  await page.waitForTimeout(200)
  await page.screenshot({ path: `${SHOTS}/5a-compose-scrolled.png` })
  await page.evaluate(() => {
    document.querySelector('.compose-scroll')?.scrollTo({ top: 999999 })
  })
  await page.waitForTimeout(200)
  await page.screenshot({ path: `${SHOTS}/5b-compose-photo.png` })

  // 寄出仪式(信 + 一张照片)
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

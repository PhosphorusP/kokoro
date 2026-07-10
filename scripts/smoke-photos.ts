/**
 * 冒烟测试:照片链路 —— sips 转码(含 HEIC)→ 暂存 → 随信寄出 → 送达 → 多模态模型看图笔记。
 * 用法: npm run smoke:photos                     (不调 LLM,只测本地链路)
 *       KOKORO_LLM_API_KEY=sk-xxx npm run smoke:photos   (追加真实调用多模态模型)
 */
import { execFileSync } from 'child_process'
import { existsSync, readFileSync, readdirSync, rmSync } from 'fs'
import { join } from 'path'
import { writeTestPng } from './test-image'

process.env.KOKORO_DATA_ROOT = process.env.KOKORO_DATA_ROOT ?? '/tmp/kokoro-photo-smoke'
rmSync(process.env.KOKORO_DATA_ROOT, { recursive: true, force: true })

async function main(): Promise<void> {
  const {
    ensureBaseDirs,
    createCharacter,
    stagePhoto,
    stagePhotoBuffer,
    discardStagedPhoto,
    sendLetter,
    deliverDueLetters,
    resolvePhotoPath,
    cleanPhotoStaging
  } = await import('../src/main/store')
  const { attachmentsDir, attachmentsStagingDir, visionNotesDir } =
    await import('../src/main/paths')

  ensureBaseDirs()
  const meta = createCharacter({
    name: '小满',
    color: '#c2607a',
    essence: '测试',
    persona: '# 测试人设',
    initialMemory: '(空)'
  })

  // 造一张 PNG,再用 sips 造一张 HEIC(模拟 AirDrop 落盘的照片)
  const pngPath = '/tmp/kokoro-photo-smoke-src.png'
  const heicPath = '/tmp/kokoro-photo-smoke-src.heic'
  writeTestPng(pngPath, 2400, 1800)
  execFileSync('sips', ['-s', 'format', 'heic', pngPath, '--out', heicPath], { stdio: 'ignore' })

  const fromPng = await stagePhoto(meta.id, pngPath)
  const fromHeic = await stagePhoto(meta.id, heicPath)
  const fromBuffer = await stagePhotoBuffer(meta.id, readFileSync(heicPath))
  console.log('[1] staged:', fromPng, fromHeic, fromBuffer)

  // HEIC 应被 sips 转成缩过的 JPEG
  const stagedHeic = join(attachmentsStagingDir(meta.id), fromHeic)
  const size = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', stagedHeic], {
    encoding: 'utf8'
  })
  if (!/pixelWidth: 1600/.test(size)) throw new Error(`SMOKE FAILED: expected 1600px, got ${size}`)
  console.log('[2] heic -> jpeg, resized to 1600px max')

  // 非图片文件应被拒绝
  let rejected = false
  try {
    await stagePhoto(meta.id, __filename)
  } catch {
    rejected = true
  }
  if (!rejected) throw new Error('SMOKE FAILED: non-image should be rejected')
  console.log('[3] non-image rejected')

  // 抽出一张,寄出其余两张
  discardStagedPhoto(meta.id, fromBuffer)
  const letter = sendLetter(meta.id, '随信寄去两张照片。', [fromPng, fromHeic, fromBuffer])
  if (letter.imageCount !== 2) throw new Error(`SMOKE FAILED: imageCount = ${letter.imageCount}`)
  if (!existsSync(join(attachmentsDir(meta.id), fromPng)))
    throw new Error('SMOKE FAILED: photo not moved to attachments')
  if (readdirSync(attachmentsStagingDir(meta.id)).length !== 0)
    throw new Error('SMOKE FAILED: staging not empty after send')
  console.log('[4] letter sent with 2 photos, staging drained')

  if (!resolvePhotoPath(meta.id, fromPng) || resolvePhotoPath(meta.id, '../escape.jpg'))
    throw new Error('SMOKE FAILED: resolvePhotoPath')
  console.log('[5] photo protocol resolution ok (and path traversal rejected)')

  cleanPhotoStaging()
  console.log('[6] staging cleanup ok')

  const pending = deliverDueLetters(meta.id, true)
  if (pending[0].images.length !== 2) throw new Error('SMOKE FAILED: images lost in delivery')
  console.log('[7] delivered, images survive state move:', pending[0].images.join(', '))

  if (process.env.KOKORO_LLM_API_KEY) {
    const { ensureVisionNotes } = await import('../src/main/vision')
    await ensureVisionNotes(meta.id, pending)
    for (const image of pending[0].images) {
      const note = readFileSync(join(visionNotesDir(meta.id), `${image}.md`), 'utf8')
      console.log(`[8] vision note for ${image}:\n---\n${note}---`)
    }

    // 全链路:角色读信 + 照片笔记,写出回信
    const { runReplyIfDue } = await import('../src/main/replyService')
    const { listReplies } = await import('../src/main/store')
    const events: string[] = []
    await runReplyIfDue(meta.id, true, (event) => {
      events.push(event.kind)
      if (event.kind === 'tool' && 'detail' in event) console.log('  [bash]', event.detail)
      if (event.kind === 'error') console.error('  [agent error]', event.message)
    })
    for (let i = 0; i < 600 && !events.includes('done'); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
    const replies = listReplies(meta.id)
    if (replies.length === 0) throw new Error('SMOKE FAILED: no reply generated')
    console.log('[9] reply:\n---\n' + replies[0].content + '\n---')
  } else {
    console.log('[8] (skipped vision + reply: no KOKORO_LLM_API_KEY)')
  }

  console.log('SMOKE OK')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

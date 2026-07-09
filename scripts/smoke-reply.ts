/**
 * 冒烟测试:绕过 UI,验证 存储 → 沙箱 → agent → LLM → 回信落盘 全链路。
 * 用法: KOKORO_LLM_API_KEY=sk-xxx npm run smoke:reply
 * 可选: KOKORO_LLM_ENDPOINT / KOKORO_LLM_MODEL / KOKORO_DATA_ROOT
 */
import { readFileSync, readdirSync, rmSync } from 'fs'
import { join } from 'path'

process.env.KOKORO_DATA_ROOT = process.env.KOKORO_DATA_ROOT ?? '/tmp/kokoro-smoke'
rmSync(process.env.KOKORO_DATA_ROOT, { recursive: true, force: true })

async function main(): Promise<void> {
  const { createCharacter, sendLetter, listLetters, listReplies, ensureBaseDirs } =
    await import('../src/main/store')
  const { runReplyIfDue } = await import('../src/main/replyService')
  const { characterMindDir, lettersDir } = await import('../src/main/paths')

  ensureBaseDirs()

  const meta = createCharacter({
    name: '小满',
    color: '#c2607a',
    essence: '一个安静的、比你大几岁的笔友',
    persona: [
      '# 你是小满',
      '',
      '你是一个 27 岁的女孩子,在海边小城的图书馆工作。你是这个人的笔友。',
      '你说话安静、温和,偶尔有点冷幽默。你从不说教,也从不用力安慰;',
      '你更习惯认真复述对方信里的话,告诉对方你读到了什么,然后讲一点自己生活里的小事作为回应。',
      '写信时用"你"称呼对方,落款写"小满"。'
    ].join('\n'),
    initialMemory: '# 小满的记忆\n\n(刚认识这个人,还什么都不知道。)\n'
  })
  console.log('[1] character created:', meta.id)

  const letter = sendLetter(
    meta.id,
    '今天是我第一次给你写信。最近一个人住,晚上总是睡不着,凌晨的时候会觉得整个世界只剩下我自己。我也说不清想要什么,就是想找个人说说话。'
  )
  console.log('[2] letter sent:', letter.fileName, 'locked =', letter.locked)

  const events: string[] = []
  const result = await runReplyIfDue(meta.id, true, (event) => {
    const label = event.kind + (event.kind === 'tool' ? `(${event.detail.slice(0, 60)})` : '')
    events.push(label)
    console.log('  [event]', new Date().toLocaleTimeString(), label)
    if (event.kind === 'error') console.error('  [agent error]', event.message)
  })
  console.log('[3] reply run started:', result)

  // runReplyIfDue 后台执行,轮询等它结束
  for (let i = 0; i < 600; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 1000))
    if (events.includes('done')) break
  }
  console.log('[4] agent events:', events.join(' -> '))

  const replies = listReplies(meta.id)
  if (replies.length === 0) throw new Error('SMOKE FAILED: no reply generated')
  console.log('[5] reply content:\n---\n' + replies[0].content + '\n---')

  const pendingLeft = readdirSync(join(lettersDir(meta.id), 'pending'))
  console.log('[6] pending letters after reply (expect 0):', pendingLeft.length)

  const memory = readFileSync(join(characterMindDir(meta.id), 'memory.md'), 'utf8')
  console.log('[7] memory.md after reply:\n---\n' + memory + '\n---')

  const letters = listLetters(meta.id)
  console.log(
    '[8] letter view: replied =',
    letters[0].replied,
    ', locked =',
    letters[0].locked,
    ', unlockAt =',
    letters[0].unlockAt
  )

  console.log('SMOKE OK')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

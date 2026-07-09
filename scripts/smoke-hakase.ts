/**
 * 冒烟测试:博士对话 → create_character 落盘。
 * 用法: KOKORO_LLM_API_KEY=sk-xxx npm run smoke:hakase
 * 可选: KOKORO_LLM_ENDPOINT / KOKORO_LLM_MODEL / KOKORO_DATA_ROOT
 */
import { readFileSync, rmSync } from 'fs'

process.env.KOKORO_DATA_ROOT = process.env.KOKORO_DATA_ROOT ?? '/tmp/kokoro-smoke-hakase'
rmSync(process.env.KOKORO_DATA_ROOT, { recursive: true, force: true })

async function main(): Promise<void> {
  const { ensureBaseDirs, listCharacters, loadHakaseChat, saveHakaseChat, archiveHakaseSession } =
    await import('../src/main/store')
  const { chatWithHakase } = await import('../src/main/hakaseService')
  const { characterPersonaFile } = await import('../src/main/paths')

  ensureBaseDirs()

  const toolTrace: string[] = []
  const log = (round: string) => (event: { kind: string } & Record<string, unknown>) => {
    if (event.kind === 'tool') toolTrace.push(String(event.detail ?? ''))
    console.log(`  [${round}]`, event.kind, JSON.stringify(event).slice(0, 140))
  }

  // 预置一段归档对话,验证博士会翻 /chat 而不是凭空回答
  const earlier = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  saveHakaseChat([
    { role: 'user', text: '和你随便聊聊:我特别怕黑,晚上不敢关灯睡觉。', at: earlier },
    { role: 'assistant', text: '嗯,我记下了。怕黑不是什么丢人的事。', at: earlier }
  ])
  archiveHakaseSession()

  console.log('[0] ask about the archived conversation')
  await chatWithHakase('还记得我上次和你聊过我的一个小秘密吗?是什么来着?', log('r0'))
  const usedArchive = toolTrace.some((command) => command.includes('/chat'))
  console.log('[0] hakase consulted /chat:', usedArchive)
  if (!usedArchive) console.warn('WARN: hakase answered without checking /chat')

  console.log('[1] round 1: describe what I want')
  await chatWithHakase(
    '我想要一个笔友。像一个比我大几岁的哥哥,叫阿澈,平时在山里做植物研究。他话不多但很稳,回信总能让人踏实下来。就这样吧,直接帮我创造他,细节你来定。',
    log('r1')
  )

  let characters = listCharacters()
  for (let round = 2; characters.length === 0 && round <= 4; round += 1) {
    console.log(`[${round}] confirm creation (round ${round})`)
    await chatWithHakase('就按你说的来,不用再问我了,直接创造他吧。', log(`r${round}`))
    characters = listCharacters()
  }

  if (characters.length === 0) throw new Error('SMOKE FAILED: no character created')
  const meta = characters[0]
  console.log('[3] character:', JSON.stringify(meta, null, 2))

  const persona = readFileSync(characterPersonaFile(meta.id), 'utf8')
  console.log('[4] persona.md:\n---\n' + persona.slice(0, 800) + '\n---')

  const chat = loadHakaseChat()
  console.log('[5] chat history entries:', chat.length)

  console.log('SMOKE OK')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

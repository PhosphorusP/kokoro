/**
 * 冒烟测试:博士对话 → create_character 落盘。
 * 用法: KOKORO_LLM_API_KEY=sk-xxx npm run smoke:hakase
 * 可选: KOKORO_LLM_ENDPOINT / KOKORO_LLM_MODEL / KOKORO_DATA_ROOT
 */
import { readFileSync, rmSync } from 'fs'

process.env.KOKORO_DATA_ROOT = process.env.KOKORO_DATA_ROOT ?? '/tmp/kokoro-smoke-hakase'
rmSync(process.env.KOKORO_DATA_ROOT, { recursive: true, force: true })

async function main(): Promise<void> {
  const { ensureBaseDirs, listCharacters, loadHakaseChat } = await import('../src/main/store')
  const { chatWithHakase } = await import('../src/main/hakaseService')
  const { characterPersonaFile } = await import('../src/main/paths')

  ensureBaseDirs()

  const log = (round: string) => (event: { kind: string } & Record<string, unknown>) => {
    console.log(`  [${round}]`, event.kind, JSON.stringify(event).slice(0, 140))
  }

  console.log('[1] round 1: describe what I want')
  await chatWithHakase(
    '我想要一个笔友。像一个比我大几岁的哥哥,叫阿澈,平时在山里做植物研究。他话不多但很稳,回信总能让人踏实下来。就这样吧,直接帮我创造他,细节你来定。',
    log('r1')
  )

  let characters = listCharacters()
  if (characters.length === 0) {
    console.log('[2] round 2: confirm creation')
    await chatWithHakase('就按你说的来,创造他吧。', log('r2'))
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

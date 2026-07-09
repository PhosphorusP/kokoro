/** 为 UI 测试预置数据:一个角色、一封已回的信、一封回信、一封待回的信 */
import { rmSync } from 'fs'

process.env.KOKORO_DATA_ROOT = process.env.KOKORO_DATA_ROOT ?? '/tmp/kokoro-ui-test'
rmSync(process.env.KOKORO_DATA_ROOT, { recursive: true, force: true })

async function main(): Promise<void> {
  const { ensureBaseDirs, createCharacter, sendLetter, deliverDueLetters, saveReply } =
    await import('../src/main/store')

  ensureBaseDirs()
  const meta = createCharacter({
    name: '小满',
    color: '#c2607a',
    essence: '一个安静的、比你大几岁的笔友',
    persona: '# 你是小满\n\n(测试人设)',
    initialMemory: '# 小满的记忆\n\n(空)\n'
  })

  const letter = sendLetter(meta.id, '第一封信的内容。今晚有点睡不着。')
  const pending = deliverDueLetters(meta.id, true)
  saveReply(meta.id, '收到你的信了。\n\n睡不着的夜里,有人愿意写字给我,是很珍贵的事。\n\n小满', {
    letterIds: [letter.id],
    fileNames: pending.map((l) => l.fileName)
  })

  sendLetter(meta.id, '第二封信,还没被回复的。')
  console.log('seeded:', meta.id)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

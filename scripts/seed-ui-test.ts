/** 为 UI 测试预置数据:一个角色、两封已回的信(各有一封回信,第二封带照片)、一封待回的信 */
import { mkdirSync, rmSync, writeFileSync } from 'fs'
import { writeTestPng } from './test-image'

process.env.KOKORO_DATA_ROOT = process.env.KOKORO_DATA_ROOT ?? '/tmp/kokoro-ui-test'
rmSync(process.env.KOKORO_DATA_ROOT, { recursive: true, force: true })

async function main(): Promise<void> {
  const {
    ensureBaseDirs,
    createCharacter,
    sendLetter,
    stagePhoto,
    deliverDueLetters,
    saveReply,
    saveHakaseChat,
    archiveHakaseSession
  } = await import('../src/main/store')

  // 封缄期设为 0:寄出的信立即可重读,方便测试信里照片的展示
  mkdirSync(process.env.KOKORO_DATA_ROOT!, { recursive: true })
  writeFileSync(
    `${process.env.KOKORO_DATA_ROOT}/settings.json`,
    JSON.stringify({ letterCooldownDays: 0 }, null, 2)
  )

  ensureBaseDirs()

  // 一段已归档的博士对话 + 一段当前会话
  const earlier = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  saveHakaseChat([
    { role: 'user', text: '我想要一个能陪我说话的笔友。', at: earlier },
    { role: 'assistant', text: '好。说说看,你希望那是一个什么样的人?', at: earlier }
  ])
  archiveHakaseSession()
  saveHakaseChat([
    { role: 'user', text: '我又来了。', at: new Date().toISOString() },
    { role: 'assistant', text: '欢迎回来。上次说到哪了,我翻翻记录。', at: new Date().toISOString() }
  ])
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

  // 第二封信随信寄两张照片
  const photoSource = '/tmp/kokoro-ui-test-photo.png'
  writeTestPng(photoSource, 960, 720)
  const photo1 = await stagePhoto(meta.id, photoSource)
  const photo2 = await stagePhoto(meta.id, photoSource)
  const letter2 = sendLetter(meta.id, '第二封信。今天走了很远的路,看到了海。', [photo1, photo2])
  const pending2 = deliverDueLetters(meta.id, true)
  // 长回信:让回信页出现滚动,测试滚动时的布局
  const longReply = [
    '看到海了啊。',
    '你说走了很远的路,我读到这句的时候,停了一会儿。走很远的路去看一样东西,这件事本身就已经说明了很多。',
    '我小时候住的地方离海不远,骑车二十分钟就到。那时候不觉得稀奇,涨潮退潮,渔船进出,都是日常。后来搬走了,才发现原来不是所有人推开门都能闻到咸味。',
    '海的颜色,其实每天都不一样。阴天是铁灰色,晴天近岸是浑的黄绿色,远处才蓝。最好看的是傍晚,太阳斜下去,水面碎成一片金红。你看到的是哪一种?',
    '下次把海的颜色也写给我。还有风,风里有没有盐味,浪声是闷的还是脆的,沙子烫不烫脚。这些我都想知道。',
    '路走远了,记得歇脚。',
    '小满'
  ].join('\n\n')
  saveReply(meta.id, longReply, {
    letterIds: [letter2.id],
    fileNames: pending2.map((l) => l.fileName)
  })

  sendLetter(meta.id, '第三封信,还没被回复的。')
  console.log('seeded:', meta.id)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

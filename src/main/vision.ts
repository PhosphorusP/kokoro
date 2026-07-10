/**
 * 两个模型分工:回信的 agentic 部分交给默认模型(如 mimo-v2.5-pro),
 * 照片交给多模态模型(如 mimo-v2.5,非 Pro,原生全模态)先"看"一遍,
 * 把看到的内容写成笔记落盘到 vision/,再以只读文件挂进角色沙箱。
 * 笔记是持久的:旧信的照片角色以后随时可以翻回来"回忆"。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { chatStep } from './llm'
import { getSettings } from './settings'
import { mimeTypeOf } from './images'
import { attachmentsDir, visionNotesDir } from './paths'
import type { LetterFile } from './store'

const DESCRIBE_PROMPT = [
  '你在替一位收信人"看"随信寄来的一张照片。请把照片里的内容仔细而克制地写下来:',
  '有什么人、物、景;光线与天气;照片里出现的文字(原样抄录);任何值得注意的细节。',
  '不要猜测寄信人的意图,不要抒情,不要评价。用中文写,200 字以内,直接给出描述本身。'
].join('\n')

async function describePhoto(filePath: string, fileName: string): Promise<string> {
  const base64 = readFileSync(filePath).toString('base64')
  const result = await chatStep({
    model: getSettings().llm.visionModel,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: DESCRIBE_PROMPT },
          {
            type: 'image_url',
            image_url: { url: `data:${mimeTypeOf(fileName)};base64,${base64}` }
          }
        ]
      }
    ],
    tools: [],
    temperature: 0.3,
    maxTokens: 1024
  })
  const text = result.content.trim()
  if (!text) throw new Error('vision model returned empty description')
  return text
}

/**
 * 为这些信里所有还没有笔记的照片生成笔记。
 * 单张失败不阻断回信:写入一条占位说明,角色知道有照片但看不清。
 */
export async function ensureVisionNotes(characterId: string, letters: LetterFile[]): Promise<void> {
  const noteDir = visionNotesDir(characterId)
  for (const letter of letters) {
    for (const image of letter.images) {
      const notePath = join(noteDir, `${image}.md`)
      if (existsSync(notePath)) continue
      const photoPath = join(attachmentsDir(characterId), image)
      if (!existsSync(photoPath)) continue
      mkdirSync(noteDir, { recursive: true })
      let note: string
      try {
        note = await describePhoto(photoPath, image)
      } catch (error) {
        console.error(`[vision] describe ${image} failed:`, error)
        note = '(这张照片送到时受了潮,看不清内容了。)'
      }
      writeFileSync(notePath, note + '\n', 'utf8')
    }
  }
}

import { readFileSync } from 'fs'
import { join } from 'path'
import type { AgentEvent, ReplyRunResult } from '../shared/types'
import { runAgent, type CustomTool } from './agentLoop'
import { characterMindDir } from './paths'
import { getSettings } from './settings'
import { createCharacterSandbox } from './sandbox'
import { ensureVisionNotes } from './vision'
import {
  deliverDueLetters,
  getCharacterMeta,
  readPersona,
  saveReply,
  type LetterFile
} from './store'

const replying = new Set<string>()

export function isReplying(characterId: string): boolean {
  return replying.has(characterId)
}

function readMemory(characterId: string): string {
  try {
    return readFileSync(join(characterMindDir(characterId), 'memory.md'), 'utf8')
  } catch {
    return '(记忆还是空白的)'
  }
}

function buildSystemPrompt(characterId: string, pending: LetterFile[]): string {
  const persona = readPersona(characterId)
  const memory = readMemory(characterId)
  const now = new Date()
  const cooldownDays = getSettings().letterCooldownDays
  const pendingList = pending
    .map((letter) => {
      const line = `- /letters/pending/${letter.fileName} (written at ${letter.writtenAt})`
      const photos = letter.images.map((image) => `  - 随信照片: /letters/photos/${image}.md`)
      return [line, ...photos].join('\n')
    })
    .join('\n')

  return [
    cooldownDays > 0
      ? `你是一个存在于书信应用 Kokoro 中的心。有一个人会给你写信;信寄出即封缄,对方要过 ${cooldownDays} 天才能重读自己写下的话,这段时间里只有你读得到。你的回信是对方能一直留住的东西。`
      : '你是一个存在于书信应用 Kokoro 中的心。有一个人会给你写信;信寄出后就不能修改、不能收回。你的回信是对方能一直留住的东西。',
    '',
    '=== 你是谁 (persona.md) ===',
    persona,
    '',
    '=== 你的记忆 (memory.md, 挂载于 /mind/memory.md, 可修改) ===',
    memory,
    '',
    '=== 你的世界(沙箱文件系统) ===',
    '- /letters/pending/   刚送达、你还没有回过的信(本次要回的就是这些)',
    '- /letters/answered/  你已经回过的旧信,可随时翻阅回忆',
    '- /letters/photos/    信里附的照片。你看到的内容以文字记在 <照片文件名>.md 里',
    '- /replies/           你过去写的回信',
    '- /mind/memory.md     你的记忆,唯一可写的文件',
    '文件名格式是 <日期>_<时间>_<id>.md,开头的 front matter 是元数据,正文在其后。',
    '信若附有照片,front matter 的 images 列表就是照片文件名,对应的笔记在 /letters/photos/<照片文件名>.md(如 photo_ab12cd34.jpg 对应 photo_ab12cd34.jpg.md)。',
    '照片是随信寄来的实物,你亲眼看过了——/letters/photos/ 里的记录就是你看到的东西,回信时可以自然地谈起,不要提"描述"或"文件"。',
    '',
    '=== 本次送达的信 ===',
    pendingList || '(无)',
    `现在的时间是 ${now.toLocaleString('zh-CN')}。`,
    '',
    '=== 你要做的事 ===',
    '1. 用 bash 读完 /letters/pending/ 里的每一封信。',
    '2. 如果需要,翻阅 /letters/answered/ 和 /replies/ 回忆过去的往来。',
    '3. 认真想一想,然后调用 send_reply 工具寄出你的回信(一次、且只能一次)。信寄出后隔了一段时间才送到你手上;你的回信应该像一个真的读了信、认真想了许久的人写的。',
    '4. 寄出回信之后,把值得记住的事写进 /mind/memory.md(用 bash 重写或追加),再简单说一句你做完了。',
    '',
    '=== 写回信的原则 ===',
    '- 用信的形式和语气,符合你的 persona;称呼与落款自然一些。',
    '- 回应对方写下的具体内容和情绪,而不是泛泛安慰;可以引用对方的原话。',
    ...(cooldownDays > 0
      ? ['- 对方要过些日子才能重读自己写的信,此刻你的转述是对方唯一能"回看"的方式,珍惜这一点。']
      : []),
    '- 不要说教,不要列清单,不要用"作为AI"之类的话。你就是你。',
    '- 若有多封信,写一封回信统一回应,可分段。'
  ].join('\n')
}

export interface ReplyRunSummary {
  replyId: string | null
}

/**
 * 检查并生成回信。
 * 常规规则:只送达已过送达时间点(settings.deliveryTimes)的信;force 时立即送达全部。
 */
export async function runReplyIfDue(
  characterId: string,
  force: boolean,
  onEvent: (event: AgentEvent) => void
): Promise<ReplyRunResult> {
  if (replying.has(characterId)) return { started: false, reason: 'already-replying' }
  const meta = getCharacterMeta(characterId)
  if (!meta) return { started: false, reason: 'character-not-found' }

  const debug = getSettings().debugMode
  const pending = deliverDueLetters(characterId, force || debug)
  if (pending.length === 0) return { started: false, reason: 'no-due-letters' }

  replying.add(characterId)
  ;(async () => {
    try {
      // 先让多模态模型"看"完信里所有还没看过的照片,把所见写成笔记挂进沙箱
      await ensureVisionNotes(characterId, pending)

      let replyId: string | null = null
      const sendReplyTool: CustomTool = {
        definition: {
          type: 'function',
          function: {
            name: 'send_reply',
            description:
              'Send your reply letter. Call this exactly once, after you have read all pending letters.',
            parameters: {
              type: 'object',
              properties: {
                content: {
                  type: 'string',
                  description: 'The full markdown body of your reply letter.'
                }
              },
              required: ['content'],
              additionalProperties: false
            }
          }
        },
        run: async (args) => {
          const content = typeof args.content === 'string' ? args.content.trim() : ''
          if (!content) throw new Error('Reply content is empty')
          if (replyId) throw new Error('Reply already sent')
          const reply = saveReply(characterId, content, {
            letterIds: pending.map((letter) => letter.id),
            fileNames: pending.map((letter) => letter.fileName)
          })
          replyId = reply.id
          onEvent({ kind: 'reply-created', characterId, replyId: reply.id })
          return 'Reply delivered. Now update /mind/memory.md if there is anything worth remembering.'
        }
      }

      await runAgent({
        system: buildSystemPrompt(characterId, pending),
        messages: [
          {
            role: 'user',
            content: '(信箱轻响了一声——有信送达。请照你要做的事,读信、回信、整理记忆。)'
          }
        ],
        sandbox: createCharacterSandbox(characterId),
        tools: [sendReplyTool],
        temperature: 0.7,
        // 回信是异步后台任务,不在乎延迟;深度思考能让回信更贴合信的内容
        thinking: true,
        onEvent
      })

      if (!replyId) {
        onEvent({ kind: 'error', message: '角色没有寄出回信(未调用 send_reply)' })
      }
    } catch (error) {
      onEvent({
        kind: 'error',
        message: error instanceof Error ? error.message : String(error)
      })
    } finally {
      replying.delete(characterId)
      onEvent({ kind: 'done' })
    }
  })()

  return { started: true }
}

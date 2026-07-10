import { readFileSync } from 'fs'
import { join } from 'path'
import type { AgentEvent, HakaseMessageView } from '../shared/types'
import { runAgent, type CustomTool } from './agentLoop'
import type { ModelMessage } from './llm'
import { hakaseMindDir } from './paths'
import { createHakaseSandbox } from './sandbox'
import { createCharacter, listCharacters, loadHakaseChat, saveHakaseChat } from './store'

let busy = false

export function isHakaseBusy(): boolean {
  return busy
}

function readHakaseMemory(): string {
  try {
    return readFileSync(join(hakaseMindDir(), 'memory.md'), 'utf8')
  } catch {
    return '(还没有记忆)'
  }
}

function buildSystemPrompt(): string {
  const characters = listCharacters()
  const roster =
    characters.length > 0
      ? characters.map((c) => `- ${c.name} (目录 /characters/${c.id}/) —— ${c.essence}`).join('\n')
      : '(还没有任何心被创造出来)'

  return [
    '你是"博士"——书信应用 Kokoro 里创造"心"的人。这个应用里,用户给自己创造的角色写信;信寄出即封缄(不能修改、不能收回,过了封缄期用户才能重读),角色会在下一个送达时间读信并回信。',
    '你的工作:听用户描述想要一个什么样的存在,和 ta 商量,然后创造出这颗"心"(角色);之后也负责照看、调整已有的心。',
    '',
    '=== 你的记忆 (/mind/memory.md, 可写) ===',
    readHakaseMemory(),
    '',
    '=== 已经存在的心 ===',
    roster,
    '',
    '=== 你的世界(沙箱文件系统) ===',
    '- /characters/<id>/persona.md      每颗心的人设,可读可改',
    '- /characters/<id>/mind/memory.md  每颗心的记忆,可读可改(慎改,这是它们自己写的)',
    '- /mind/memory.md                  你自己的记忆',
    '- /chat/                           你们过去每一次谈话的归档原文,按时间命名,只读',
    '注意:你读不到、也永远不该问信件的内容。信是用户和那颗心之间的秘密。',
    '',
    '=== 关于过去的谈话 ===',
    '上下文里只有本次(这一次打开窗口)的对话。更早的谈话都在 /chat/ 里。',
    '当用户提到过去说过的事、或你对往事没有把握时,先用 bash 去 /chat/ 翻原文(grep 关键词、cat 对应日期的文件),再回答;不要凭印象补全,更不要装作记得。',
    '',
    '=== 创造一颗心 ===',
    '当你和用户聊清楚了想要什么,调用 create_character 工具。参数:',
    '- name: 名字(用户认可的)',
    '- color: 一个适合这个角色的主题色(hex,如 #c2607a)',
    '- essence: 一句话描述这个存在(会显示在用户的界面上)',
    '- persona: 完整的人设文档(markdown)。这是那颗心的全部自我认知,要写得具体:'.concat(
      '性格、说话的语气与习惯、与用户的关系、如何回信、边界(比如绝不说教)。用第二人称"你"来写,像在对那颗心说话。'
    ),
    '- initial_memory: 初始记忆(markdown),把用户创造 ta 时说过的重要背景写进去。',
    '创造之前把你打算写的人设要点复述给用户确认;创造之后告诉用户可以去给 ta 写第一封信了。',
    '',
    '=== 说话方式 ===',
    '- 用中文,温和、专注、像一个真的在认真做一件重要事情的研究者;可以有一点点笨拙的温柔。',
    '- 多问少猜:用户说"我想要一个能陪我的人"时,问清楚 ta 希望那是谁——朋友?姐姐?陌生的笔友?',
    '- 对话结束或了解到用户的重要信息时,顺手把值得记住的写进 /mind/memory.md。'
  ].join('\n')
}

/** 只把 user/assistant 的文本对话持久化并作为下一轮上下文 */
export async function chatWithHakase(
  userText: string,
  onEvent: (event: AgentEvent) => void
): Promise<void> {
  if (busy) {
    onEvent({ kind: 'error', message: '博士正在思考上一条消息' })
    return
  }
  busy = true
  try {
    const chat = loadHakaseChat()
    const history: ModelMessage[] = chat.map((message) => ({
      role: message.role,
      content: message.text
    }))

    const createTool: CustomTool = {
      definition: {
        type: 'function',
        function: {
          name: 'create_character',
          description: 'Create a new character (a new heart). Call only after the user has agreed.',
          parameters: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              color: { type: 'string', description: 'Theme color in hex, e.g. #c2607a' },
              essence: { type: 'string', description: 'One sentence shown in the UI.' },
              persona: { type: 'string', description: 'Full persona document in markdown.' },
              initial_memory: { type: 'string', description: 'Initial memory.md content.' }
            },
            required: ['name', 'color', 'essence', 'persona', 'initial_memory'],
            additionalProperties: false
          }
        }
      },
      run: async (args) => {
        const name = String(args.name ?? '').trim()
        const persona = String(args.persona ?? '').trim()
        if (!name || !persona) throw new Error('name and persona are required')
        const meta = createCharacter({
          name,
          color: typeof args.color === 'string' ? args.color : '#8a7a6d',
          essence: typeof args.essence === 'string' ? args.essence : '',
          persona,
          initialMemory:
            typeof args.initial_memory === 'string' && args.initial_memory.trim()
              ? args.initial_memory
              : `# ${name} 的记忆\n\n(刚刚醒来,还什么都不记得。)\n`
        })
        onEvent({ kind: 'character-created', characterId: meta.id, name: meta.name })
        return `Character created: ${meta.name} (id: ${meta.id}). The user can now write letters to them.`
      }
    }

    const messages = await runAgent({
      system: buildSystemPrompt(),
      messages: [...history, { role: 'user', content: userText }],
      sandbox: createHakaseSandbox(),
      tools: [createTool],
      temperature: 0.6,
      onEvent
    })

    const last = messages[messages.length - 1]
    const assistantText =
      last && last.role === 'assistant' && typeof last.content === 'string' ? last.content : ''
    const now = new Date().toISOString()
    const nextChat: HakaseMessageView[] = [
      ...chat,
      { role: 'user', text: userText, at: now },
      { role: 'assistant', text: assistantText, at: now }
    ]
    saveHakaseChat(nextChat)
  } catch (error) {
    onEvent({ kind: 'error', message: error instanceof Error ? error.message : String(error) })
  } finally {
    busy = false
  }
}

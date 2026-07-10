import type { AgentEvent } from '../shared/types'
import { chatStep, type ModelMessage, type ToolCall, type ToolDefinition } from './llm'
import type { Sandbox } from './sandbox'

const MAX_STEPS = 24

export const BASH_TOOL: ToolDefinition = {
  type: 'function',
  function: {
    name: 'bash',
    description:
      'Execute a bash command inside your private sandbox. Use ls, cat, grep, head, tail, wc, sed to inspect files, and echo/redirection to write where allowed.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'The bash command to run.' }
      },
      required: ['command'],
      additionalProperties: false
    }
  }
}

export interface CustomTool {
  definition: ToolDefinition
  /** 返回工具输出;抛错则把错误信息作为输出返回给模型 */
  run: (args: Record<string, unknown>) => Promise<string>
}

export interface AgentRunOptions {
  system: string
  messages: ModelMessage[]
  sandbox: Sandbox
  tools: CustomTool[]
  temperature?: number
  /** 开启深度思考(MiMo thinking 模式) */
  thinking?: boolean
  onEvent: (event: AgentEvent) => void
  signal?: AbortSignal
}

function describeBashCommand(args: Record<string, unknown>): string {
  return typeof args.command === 'string' ? args.command : ''
}

async function runToolCall(
  toolCall: ToolCall,
  options: AgentRunOptions
): Promise<{ output: string; ok: boolean }> {
  let args: Record<string, unknown> = {}
  try {
    args = toolCall.function.arguments ? JSON.parse(toolCall.function.arguments) : {}
  } catch {
    return { output: 'Tool call failed: invalid JSON arguments', ok: false }
  }

  if (toolCall.function.name === 'bash') {
    const command = describeBashCommand(args)
    if (!command.trim()) return { output: 'Tool call failed: missing command', ok: false }
    options.onEvent({ kind: 'tool', name: 'bash', detail: command })
    const result = await options.sandbox.exec(command)
    const parts = [`exitCode=${result.exitCode}`]
    if (result.stdout) parts.push(`stdout:\n${truncate(result.stdout, 16000)}`)
    if (result.stderr) parts.push(`stderr:\n${truncate(result.stderr, 4000)}`)
    return { output: parts.join('\n'), ok: result.exitCode === 0 }
  }

  const custom = options.tools.find(
    (tool) => tool.definition.function.name === toolCall.function.name
  )
  if (!custom) return { output: `Unsupported tool: ${toolCall.function.name}`, ok: false }

  options.onEvent({
    kind: 'tool',
    name: toolCall.function.name,
    detail: truncate(toolCall.function.arguments, 200)
  })
  try {
    return { output: await custom.run(args), ok: true }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { output: `Tool execution failed: ${message}`, ok: false }
  }
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text
  return `${text.slice(0, max)}\n...[truncated ${text.length - max} chars]`
}

/** 跑一轮 agent,返回完整消息记录;最终 assistant 文本即"对用户说的话" */
export async function runAgent(options: AgentRunOptions): Promise<ModelMessage[]> {
  const messages: ModelMessage[] = [...options.messages]
  const toolDefinitions = [BASH_TOOL, ...options.tools.map((tool) => tool.definition)]

  options.onEvent({ kind: 'start' })

  for (let step = 0; step < MAX_STEPS; step += 1) {
    if (options.signal?.aborted) throw new Error('aborted')

    const remaining = MAX_STEPS - step
    const budgetNote =
      remaining <= 4
        ? `\n\n(You have only ${remaining} steps left. Wrap up and give your final answer.)`
        : ''

    const result = await chatStep({
      messages: [{ role: 'system', content: options.system + budgetNote }, ...messages],
      tools: toolDefinitions,
      temperature: options.temperature,
      thinking: options.thinking,
      signal: options.signal
    })

    const content = result.content?.trim() ?? ''

    if (result.toolCalls.length === 0) {
      messages.push({ role: 'assistant', content })
      if (content) options.onEvent({ kind: 'text', text: content })
      options.onEvent({ kind: 'done' })
      return messages
    }

    // thinking 模式下,带 tool_calls 的 assistant 消息必须回传 reasoning_content
    messages.push({
      role: 'assistant',
      content,
      tool_calls: result.toolCalls,
      ...(result.reasoning ? { reasoning_content: result.reasoning } : {})
    })

    for (const toolCall of result.toolCalls) {
      const { output, ok } = await runToolCall(toolCall, options)
      options.onEvent({ kind: 'tool-result', name: toolCall.function.name, ok })
      messages.push({ role: 'tool', tool_call_id: toolCall.id, content: output })
    }
  }

  throw new Error('Agent reached max steps without a final answer')
}

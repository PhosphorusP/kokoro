import { getSettings } from './settings'

export interface ToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

/** OpenAI 兼容的多模态消息分片(图片用 base64 data URL) */
export type ContentPart =
  { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }

export type ModelMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string | ContentPart[] }
  // reasoning_content: MiMo thinking 模式的思考轨迹。含 tool_calls 的历史 assistant
  // 消息必须完整回传该字段,否则 API 可能报 400 / 输出质量下降(官方文档要求)
  | { role: 'assistant'; content: string; tool_calls?: ToolCall[]; reasoning_content?: string }
  | { role: 'tool'; content: string; tool_call_id: string }

export interface ToolDefinition {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, unknown>
  }
}

export interface LlmStep {
  content: string
  reasoning: string
  toolCalls: ToolCall[]
  finishReason: string
}

export async function chatStep(options: {
  messages: ModelMessage[]
  tools: ToolDefinition[]
  temperature?: number
  maxTokens?: number
  thinking?: boolean
  /** 覆盖设置里的模型(如用多模态模型看图);默认仍是 llm.model */
  model?: string
  signal?: AbortSignal
}): Promise<LlmStep> {
  const { llm } = getSettings()
  const url = `${llm.endpoint.replace(/\/+$/, '')}/chat/completions`

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${llm.apiKey}`
    },
    body: JSON.stringify({
      model: options.model ?? llm.model,
      messages: options.messages,
      tools: options.tools.length > 0 ? options.tools : undefined,
      tool_choice: options.tools.length > 0 ? 'auto' : undefined,
      temperature: options.temperature ?? 0.6,
      // thinking 时思考与回答共用这个额度,需要留得更宽
      max_tokens: options.maxTokens ?? (options.thinking ? 8192 : 4096),
      // MiMo 扩展参数,OpenAI 兼容端点会忽略未知字段
      thinking: { type: options.thinking ? 'enabled' : 'disabled' }
    }),
    signal: options.signal
  })

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw new Error(`LLM HTTP ${response.status}: ${text.slice(0, 500)}`)
  }

  const payload = (await response.json()) as {
    choices?: Array<{
      message?: {
        content?: string | null
        reasoning_content?: string | null
        tool_calls?: ToolCall[]
      }
      finish_reason?: string
    }>
  }
  const choice = payload.choices?.[0]
  return {
    content: choice?.message?.content ?? '',
    reasoning: choice?.message?.reasoning_content ?? '',
    toolCalls: choice?.message?.tool_calls ?? [],
    finishReason: choice?.finish_reason ?? 'stop'
  }
}

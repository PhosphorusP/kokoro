import { getSettings } from './settings'

export interface ToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

export type ModelMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string; tool_calls?: ToolCall[] }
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
  toolCalls: ToolCall[]
  finishReason: string
}

export async function chatStep(options: {
  messages: ModelMessage[]
  tools: ToolDefinition[]
  temperature?: number
  maxTokens?: number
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
      model: llm.model,
      messages: options.messages,
      tools: options.tools.length > 0 ? options.tools : undefined,
      tool_choice: options.tools.length > 0 ? 'auto' : undefined,
      temperature: options.temperature ?? 0.6,
      max_tokens: options.maxTokens ?? 4096
    }),
    signal: options.signal
  })

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw new Error(`LLM HTTP ${response.status}: ${text.slice(0, 500)}`)
  }

  const payload = (await response.json()) as {
    choices?: Array<{
      message?: { content?: string | null; tool_calls?: ToolCall[] }
      finish_reason?: string
    }>
  }
  const choice = payload.choices?.[0]
  return {
    content: choice?.message?.content ?? '',
    toolCalls: choice?.message?.tool_calls ?? [],
    finishReason: choice?.finish_reason ?? 'stop'
  }
}

export interface LlmSettings {
  endpoint: string
  apiKey: string
  model: string
  /** 多模态模型:负责"看"信里附的照片(agentic 回信仍用 model) */
  visionModel: string
}

export interface AppSettings {
  llm: LlmSettings
  /** 信寄出后多少天可以重新查看 */
  letterCooldownDays: number
  /** 每天的回信送达时间点,"HH:mm" 格式,至少一个 */
  deliveryTimes: string[]
  /** 调试:允许立即回信(忽略送达时间规则) */
  debugMode: boolean
}

export interface CharacterMeta {
  id: string
  name: string
  /** 主题色,如 #c2607a */
  color: string
  /** 一句话的存在描述,由博士写 */
  essence: string
  createdAt: string
  lastSeenRepliesAt: string
}

export interface LetterView {
  id: string
  fileName: string
  writtenAt: string
  replied: boolean
  /** 冷却期内不可查看 */
  locked: boolean
  /** 何时解锁 */
  unlockAt: string
  /** 解锁后才有 */
  content?: string
  excerptChars: number
  /** 随信寄出的照片数(封缄中也可见) */
  imageCount: number
  /** 照片文件名,解锁后才有 */
  images?: string[]
}

/** 已处理完、暂存在信封里等待寄出的照片 */
export interface StagedPhoto {
  fileName: string
}

export interface StagePhotosResult {
  staged: StagedPhoto[]
  /** 没能放进信里的文件数(不是图片/处理失败) */
  failed: number
}

export interface ReplyView {
  id: string
  fileName: string
  createdAt: string
  /** 回应了哪些信 */
  covers: string[]
  content: string
  isNew: boolean
}

export interface CharacterDetail {
  meta: CharacterMeta
  letters: LetterView[]
  replies: ReplyView[]
  /** 现在存在几封等待回复的信 */
  pendingCount: number
  /** 是否正在生成回信 */
  replying: boolean
}

export type AgentScope = 'hakase' | `reply:${string}`

export type AgentEvent =
  | { kind: 'start' }
  | { kind: 'text'; text: string }
  | { kind: 'tool'; name: string; detail: string }
  | { kind: 'tool-result'; name: string; ok: boolean }
  | { kind: 'character-created'; characterId: string; name: string }
  | { kind: 'reply-created'; characterId: string; replyId: string }
  | { kind: 'done' }
  | { kind: 'error'; message: string }

export interface AgentEventEnvelope {
  scope: AgentScope
  event: AgentEvent
}

export interface HakaseMessageView {
  role: 'user' | 'assistant'
  text: string
  at: string
}

/** 一段已归档的博士对话(窗口关闭为界) */
export interface HakaseSessionView {
  id: string
  startedAt: string
  endedAt: string
  messages: HakaseMessageView[]
}

export interface ReplyRunResult {
  started: boolean
  reason?: string
}

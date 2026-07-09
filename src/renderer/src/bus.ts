import type { AgentEventEnvelope } from '@shared/types'

type Listener = (envelope: AgentEventEnvelope) => void

const listeners = new Set<Listener>()
let unsubscribeIpc: (() => void) | null = null

export function ensureAgentEventBridge(): void {
  if (unsubscribeIpc) return
  unsubscribeIpc = window.kokoro.onAgentEvent((envelope) => {
    for (const listener of listeners) listener(envelope)
  })
}

export function onAgentEvent(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

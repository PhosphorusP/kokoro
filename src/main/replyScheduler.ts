/**
 * 回信调度:只要应用还开着(包括整夜挂着),到了设置里的送达时间点就自动检查回信。
 * - 启动时先补一次检查(把错过的时间点补上)
 * - 之后定时在下一个送达时间点触发
 * - 系统睡眠唤醒后再补一次(睡眠期间定时器不走)
 */
import { powerMonitor } from 'electron'
import type { AgentEvent, AgentScope } from '../shared/types'
import { nextDeliveryInstant } from '../shared/deliveryTime'
import { getSettings } from './settings'
import { runReplyIfDue } from './replyService'
import { listCharacters } from './store'

type EmitFactory = (scope: AgentScope) => (event: AgentEvent) => void

let timer: NodeJS.Timeout | null = null
let emitFactory: EmitFactory | null = null

function checkAll(): void {
  if (!emitFactory) return
  for (const character of listCharacters()) {
    void runReplyIfDue(character.id, false, emitFactory(`reply:${character.id}`))
  }
}

function armTimer(): void {
  if (timer) clearTimeout(timer)
  const next = nextDeliveryInstant(getSettings().deliveryTimes)
  // 加一点缓冲,确保触发时送达时刻确实已过
  const delay = Math.max(next.getTime() - Date.now(), 0) + 5000
  timer = setTimeout(() => {
    checkAll()
    armTimer()
  }, delay)
}

export function startReplyScheduler(factory: EmitFactory): void {
  emitFactory = factory
  checkAll()
  armTimer()

  // 睡眠期间 setTimeout 不计时,唤醒后补检查并重新对表
  powerMonitor.on('resume', () => {
    checkAll()
    armTimer()
  })
}

/** 设置里的送达时间变了之后调用:立即补一次检查,并按新时间点重新排定时器 */
export function rescheduleReplies(): void {
  checkAll()
  armTimer()
}

import { readFileSync, writeFileSync, existsSync } from 'fs'
import type { AppSettings } from '../shared/types'
import { DEFAULT_DELIVERY_TIMES, normalizeDeliveryTimes } from '../shared/deliveryTime'
import { settingsFile } from './paths'

// key 不进源码:首次启动后在设置页填,或用环境变量注入(冒烟脚本用)
const DEFAULT_SETTINGS: AppSettings = {
  llm: {
    endpoint: process.env.KOKORO_LLM_ENDPOINT ?? 'https://api.xiaomimimo.com/v1',
    apiKey: process.env.KOKORO_LLM_API_KEY ?? '',
    model: process.env.KOKORO_LLM_MODEL ?? 'mimo-v2.5-pro',
    // 看照片用的多模态模型;非 Pro 的 mimo-v2.5 原生全模态,agentic 回信仍走上面的 model
    visionModel: process.env.KOKORO_LLM_VISION_MODEL ?? 'mimo-v2.5'
  },
  letterCooldownDays: 3,
  deliveryTimes: [...DEFAULT_DELIVERY_TIMES],
  debugMode: false
}

let cached: AppSettings | null = null

export function getSettings(): AppSettings {
  if (cached) return cached
  if (existsSync(settingsFile())) {
    try {
      const raw = JSON.parse(readFileSync(settingsFile(), 'utf8'))
      cached = {
        ...DEFAULT_SETTINGS,
        ...raw,
        llm: { ...DEFAULT_SETTINGS.llm, ...(raw.llm ?? {}) },
        deliveryTimes: normalizeDeliveryTimes(raw.deliveryTimes)
      }
      return cached!
    } catch {
      // 配置损坏时回退默认值
    }
  }
  cached = { ...DEFAULT_SETTINGS }
  saveSettings(cached)
  return cached
}

export function saveSettings(next: AppSettings): AppSettings {
  cached = { ...next, deliveryTimes: normalizeDeliveryTimes(next.deliveryTimes) }
  writeFileSync(settingsFile(), JSON.stringify(cached, null, 2), 'utf8')
  return cached
}

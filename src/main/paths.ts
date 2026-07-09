import { join } from 'path'
import { mkdirSync } from 'fs'

let cachedRoot: string | null = null

/**
 * 数据根目录: ~/Library/Application Support/kokoro/data
 * 设置 KOKORO_DATA_ROOT 可以覆盖(测试用,同时让本模块脱离 electron 可用)
 */
export function dataRoot(): string {
  if (!cachedRoot) {
    if (process.env.KOKORO_DATA_ROOT) {
      cachedRoot = process.env.KOKORO_DATA_ROOT
    } else {
      // 延迟 require,避免非 electron 环境下加载失败
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { app } = require('electron') as typeof import('electron')
      cachedRoot = join(app.getPath('userData'), 'data')
    }
    mkdirSync(cachedRoot, { recursive: true })
  }
  return cachedRoot
}

export function indexFile(): string {
  return join(dataRoot(), 'index.json')
}

export function settingsFile(): string {
  return join(dataRoot(), 'settings.json')
}

export function hakaseDir(): string {
  return join(dataRoot(), 'hakase')
}

export function hakaseMindDir(): string {
  return join(hakaseDir(), 'mind')
}

/** 当前会话(窗口关闭后归档并清空) */
export function hakaseChatFile(): string {
  return join(hakaseDir(), 'chat.json')
}

/** 归档会话的 markdown,挂进博士沙箱的 /chat */
export function hakaseChatArchiveDir(): string {
  return join(hakaseDir(), 'chat')
}

/** 归档会话的 json,给 UI 回显 */
export function hakaseSessionsDir(): string {
  return join(hakaseDir(), 'sessions')
}

/** 角色的"人格"目录: persona.md + mind/memory.md,博士可整体挂载 */
export function charactersDir(): string {
  return join(dataRoot(), 'characters')
}

export function characterDir(id: string): string {
  return join(charactersDir(), id)
}

export function characterMindDir(id: string): string {
  return join(characterDir(id), 'mind')
}

export function characterPersonaFile(id: string): string {
  return join(characterDir(id), 'persona.md')
}

/** 信件与回信和人格目录物理分离,博士挂载 /characters 时不可能碰到信 */
export function mailDir(): string {
  return join(dataRoot(), 'mail')
}

export function lettersDir(id: string): string {
  return join(mailDir(), id, 'letters')
}

export function repliesDir(id: string): string {
  return join(mailDir(), id, 'replies')
}

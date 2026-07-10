import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { randomBytes } from 'crypto'
import type {
  CharacterDetail,
  CharacterMeta,
  HakaseMessageView,
  HakaseSessionView,
  LetterView,
  ReplyView
} from '../shared/types'
import {
  attachmentsDir,
  attachmentsStagingDir,
  characterMindDir,
  characterPersonaFile,
  hakaseChatArchiveDir,
  hakaseChatFile,
  hakaseMindDir,
  hakaseSessionsDir,
  indexFile,
  lettersDir,
  mailDir,
  repliesDir
} from './paths'
import { importPhoto } from './images'
import { parseDocument, renderFrontMatter } from './frontmatter'
import { latestDeliveryInstant } from '../shared/deliveryTime'
import { getSettings } from './settings'

interface IndexData {
  characters: CharacterMeta[]
}

function shortId(): string {
  return randomBytes(3).toString('hex')
}

function readIndex(): IndexData {
  if (!existsSync(indexFile())) return { characters: [] }
  try {
    return JSON.parse(readFileSync(indexFile(), 'utf8'))
  } catch {
    return { characters: [] }
  }
}

function writeIndex(data: IndexData): void {
  writeFileSync(indexFile(), JSON.stringify(data, null, 2), 'utf8')
}

export function ensureBaseDirs(): void {
  mkdirSync(hakaseMindDir(), { recursive: true })
  const memoryPath = join(hakaseMindDir(), 'memory.md')
  if (!existsSync(memoryPath)) {
    writeFileSync(
      memoryPath,
      '# 博士的记忆\n\n(这里还什么都没有。随着和这个人的交谈,把重要的事情记在这里。)\n',
      'utf8'
    )
  }
}

// ---------- 角色 ----------

export function listCharacters(): CharacterMeta[] {
  return readIndex().characters
}

export function getCharacterMeta(id: string): CharacterMeta | undefined {
  return readIndex().characters.find((c) => c.id === id)
}

export interface CreateCharacterInput {
  name: string
  color: string
  essence: string
  persona: string
  initialMemory: string
}

export function createCharacter(input: CreateCharacterInput): CharacterMeta {
  const id = `${sanitizeName(input.name)}-${shortId()}`
  const now = new Date().toISOString()

  mkdirSync(characterMindDir(id), { recursive: true })
  for (const state of LETTER_STATES) {
    mkdirSync(join(lettersDir(id), state), { recursive: true })
  }
  mkdirSync(repliesDir(id), { recursive: true })

  writeFileSync(characterPersonaFile(id), input.persona, 'utf8')
  writeFileSync(join(characterMindDir(id), 'memory.md'), input.initialMemory, 'utf8')

  const meta: CharacterMeta = {
    id,
    name: input.name,
    color: input.color,
    essence: input.essence,
    createdAt: now,
    lastSeenRepliesAt: now
  }
  const index = readIndex()
  index.characters.push(meta)
  writeIndex(index)
  return meta
}

function sanitizeName(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff\u3040-\u30ff]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
  return cleaned || 'kokoro'
}

export function readPersona(id: string): string {
  return readFileSync(characterPersonaFile(id), 'utf8')
}

// ---------- 信 ----------
//
// 信有三种物理状态,分别是 letters/ 下的三个目录:
//   outbox/   已寄出、未送达 —— 角色的沙箱不挂载这个目录,它看不到
//   pending/  已送达、还没回 —— 角色眼里的"新信"
//   answered/ 已经回过的信
// 状态迁移只靠移动文件,目录本身就是索引。

export const LETTER_STATES = ['outbox', 'pending', 'answered'] as const
export type LetterState = (typeof LETTER_STATES)[number]

/** 文件名: 2026-07-08_23-14_a1b2c3.md (写信时间 + 短id) */
function letterFileName(writtenAt: Date, id: string): string {
  const pad = (n: number): string => String(n).padStart(2, '0')
  const date = `${writtenAt.getFullYear()}-${pad(writtenAt.getMonth() + 1)}-${pad(writtenAt.getDate())}`
  const time = `${pad(writtenAt.getHours())}-${pad(writtenAt.getMinutes())}`
  return `${date}_${time}_${id}.md`
}

export function sendLetter(
  characterId: string,
  content: string,
  images: string[] = []
): LetterView {
  const now = new Date()
  const id = shortId()
  const fileName = letterFileName(now, id)
  // 只收下确实躺在暂存区里的照片,寄出时移入正式目录
  const kept: string[] = []
  for (const image of images) {
    if (!isSafePhotoName(image)) continue
    const staged = join(attachmentsStagingDir(characterId), image)
    if (!existsSync(staged)) continue
    mkdirSync(attachmentsDir(characterId), { recursive: true })
    renameSync(staged, join(attachmentsDir(characterId), image))
    kept.push(image)
  }

  const fields: Record<string, string | string[]> = { id, writtenAt: now.toISOString() }
  if (kept.length > 0) fields.images = kept
  const document = renderFrontMatter(fields) + content.trimEnd() + '\n'

  const outboxDir = join(lettersDir(characterId), 'outbox')
  mkdirSync(outboxDir, { recursive: true })
  writeFileSync(join(outboxDir, fileName), document, 'utf8')

  return letterToView(characterId, 'outbox', fileName)
}

// ---------- 信里的照片 ----------

function isSafePhotoName(name: string): boolean {
  return /^photo_[0-9a-f]{8}\.(jpg|png|gif|webp)$/.test(name)
}

/** 把一张本地图片处理后放进暂存区(写信途中),返回文件名 */
export async function stagePhoto(characterId: string, sourcePath: string): Promise<string> {
  return importPhoto(sourcePath, attachmentsStagingDir(characterId))
}

/** 粘贴进来的图片没有磁盘路径:先落到临时文件再走同一条处理链 */
export async function stagePhotoBuffer(characterId: string, data: Uint8Array): Promise<string> {
  const tempPath = join(tmpdir(), `kokoro-paste-${shortId()}`)
  writeFileSync(tempPath, data)
  try {
    return await importPhoto(tempPath, attachmentsStagingDir(characterId))
  } finally {
    rmSync(tempPath, { force: true })
  }
}

/** 从信封里抽掉一张还没寄出的照片 */
export function discardStagedPhoto(characterId: string, fileName: string): void {
  if (!isSafePhotoName(fileName)) return
  rmSync(join(attachmentsStagingDir(characterId), fileName), { force: true })
}

/** 供 kokoro-img 协议解析:优先正式目录,其次暂存区(写信预览) */
export function resolvePhotoPath(characterId: string, fileName: string): string | null {
  if (!isSafePhotoName(fileName)) return null
  const settled = join(attachmentsDir(characterId), fileName)
  if (existsSync(settled)) return settled
  const staged = join(attachmentsStagingDir(characterId), fileName)
  if (existsSync(staged)) return staged
  return null
}

/** 启动时清空所有暂存区:上次写到一半没寄出的照片不留 */
export function cleanPhotoStaging(): void {
  if (!existsSync(mailDir())) return
  for (const entry of readdirSync(mailDir(), { withFileTypes: true })) {
    // 跳过 .DS_Store 之类的杂项文件,只有目录才是角色
    if (!entry.isDirectory()) continue
    rmSync(attachmentsStagingDir(entry.name), { recursive: true, force: true })
  }
}

export interface LetterFile {
  id: string
  fileName: string
  state: LetterState
  writtenAt: string
  content: string
  /** 随信寄出的照片文件名(attachments/ 下) */
  images: string[]
}

function imagesOf(fields: Record<string, string | string[]>): string[] {
  return Array.isArray(fields.images) ? fields.images.filter(isSafePhotoName) : []
}

export function listLetterFiles(characterId: string, states: LetterState[]): LetterFile[] {
  const result: LetterFile[] = []
  for (const state of states) {
    const dir = join(lettersDir(characterId), state)
    if (!existsSync(dir)) continue
    for (const fileName of readdirSync(dir)) {
      if (!fileName.endsWith('.md')) continue
      const { fields, body } = parseDocument(readFileSync(join(dir, fileName), 'utf8'))
      result.push({
        id: typeof fields.id === 'string' ? fields.id : fileName,
        fileName,
        state,
        writtenAt:
          typeof fields.writtenAt === 'string' ? fields.writtenAt : new Date(0).toISOString(),
        content: body,
        images: imagesOf(fields)
      })
    }
  }
  result.sort((a, b) => a.writtenAt.localeCompare(b.writtenAt))
  return result
}

function moveLetters(
  characterId: string,
  fileNames: string[],
  from: LetterState,
  to: LetterState
): void {
  const fromDir = join(lettersDir(characterId), from)
  const toDir = join(lettersDir(characterId), to)
  mkdirSync(toDir, { recursive: true })
  for (const fileName of fileNames) {
    const src = join(fromDir, fileName)
    if (existsSync(src)) renameSync(src, join(toDir, fileName))
  }
}

/**
 * 送达:把"该送达"的信从 outbox 移到 pending。
 * 常规规则:信会在写完后的下一个「送达时间点」(设置里的 deliveryTimes)送达,
 * 即凡写于最近一个已到达时间点之前的信都算到期;forceAll 用于调试立即送达。
 * 返回送达后 pending 中的全部信件。
 */
export function deliverDueLetters(characterId: string, forceAll: boolean): LetterFile[] {
  const deliveredBefore = latestDeliveryInstant(getSettings().deliveryTimes)

  const outbox = listLetterFiles(characterId, ['outbox'])
  const due = forceAll
    ? outbox
    : outbox.filter((letter) => new Date(letter.writtenAt).getTime() < deliveredBefore.getTime())
  moveLetters(
    characterId,
    due.map((letter) => letter.fileName),
    'outbox',
    'pending'
  )
  return listLetterFiles(characterId, ['pending'])
}

/** 回信生成后,把被回应的信从 pending 移到 answered */
export function markLettersAnswered(characterId: string, fileNames: string[]): void {
  moveLetters(characterId, fileNames, 'pending', 'answered')
}

function unlockAt(writtenAt: string): string {
  const days = getSettings().letterCooldownDays
  const date = new Date(writtenAt)
  date.setDate(date.getDate() + days)
  return date.toISOString()
}

function letterToView(characterId: string, state: LetterState, fileName: string): LetterView {
  const raw = readFileSync(join(lettersDir(characterId), state, fileName), 'utf8')
  const { fields, body } = parseDocument(raw)
  const writtenAt =
    typeof fields.writtenAt === 'string' ? fields.writtenAt : new Date(0).toISOString()
  const unlock = unlockAt(writtenAt)
  const locked = new Date(unlock).getTime() > Date.now()
  const images = imagesOf(fields)
  return {
    id: typeof fields.id === 'string' ? fields.id : fileName,
    fileName,
    writtenAt,
    replied: state === 'answered',
    locked,
    unlockAt: unlock,
    content: locked ? undefined : body,
    excerptChars: body.length,
    imageCount: images.length,
    images: locked ? undefined : images
  }
}

export function listLetters(characterId: string): LetterView[] {
  const views: LetterView[] = []
  for (const state of LETTER_STATES) {
    const dir = join(lettersDir(characterId), state)
    if (!existsSync(dir)) continue
    for (const fileName of readdirSync(dir)) {
      if (fileName.endsWith('.md')) views.push(letterToView(characterId, state, fileName))
    }
  }
  views.sort((a, b) => b.writtenAt.localeCompare(a.writtenAt))
  return views
}

// ---------- 回信 ----------

export function saveReply(
  characterId: string,
  content: string,
  covers: { letterIds: string[]; fileNames: string[] }
): ReplyView {
  const now = new Date()
  const id = shortId()
  const fileName = letterFileName(now, id)
  const document =
    renderFrontMatter({
      id,
      createdAt: now.toISOString(),
      covers: covers.letterIds
    }) +
    content.trimEnd() +
    '\n'
  mkdirSync(repliesDir(characterId), { recursive: true })
  writeFileSync(join(repliesDir(characterId), fileName), document, 'utf8')
  markLettersAnswered(characterId, covers.fileNames)
  return {
    id,
    fileName,
    createdAt: now.toISOString(),
    covers: covers.letterIds,
    content: content.trimEnd(),
    isNew: true
  }
}

export function listReplies(characterId: string): ReplyView[] {
  const dir = repliesDir(characterId)
  if (!existsSync(dir)) return []
  const meta = getCharacterMeta(characterId)
  const lastSeen = meta?.lastSeenRepliesAt ?? new Date(0).toISOString()
  const replies: ReplyView[] = []
  for (const fileName of readdirSync(dir)) {
    if (!fileName.endsWith('.md')) continue
    const { fields, body } = parseDocument(readFileSync(join(dir, fileName), 'utf8'))
    const createdAt =
      typeof fields.createdAt === 'string' ? fields.createdAt : new Date(0).toISOString()
    replies.push({
      id: typeof fields.id === 'string' ? fields.id : fileName,
      fileName,
      createdAt,
      covers: Array.isArray(fields.covers) ? fields.covers : [],
      content: body,
      isNew: createdAt > lastSeen
    })
  }
  replies.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return replies
}

export function markRepliesSeen(characterId: string): void {
  const index = readIndex()
  const meta = index.characters.find((c) => c.id === characterId)
  if (meta) {
    meta.lastSeenRepliesAt = new Date().toISOString()
    writeIndex(index)
  }
}

// ---------- 聚合视图 ----------

export function getCharacterDetail(characterId: string, replying: boolean): CharacterDetail {
  const meta = getCharacterMeta(characterId)
  if (!meta) throw new Error(`Character not found: ${characterId}`)
  const letters = listLetters(characterId)
  return {
    meta,
    letters,
    replies: listReplies(characterId),
    pendingCount: letters.filter((l) => !l.replied).length,
    replying
  }
}

// ---------- 博士的对话记录 ----------
//
// 当前会话在 chat.json,直接进博士的上下文;
// 窗口关闭(或下次启动发现残留)即归档为两份:
//   sessions/<name>.json  给 UI 回显
//   chat/<name>.md        挂进博士沙箱的 /chat,供它自己翻阅
// 归档后的对话不再进上下文。

export function loadHakaseChat(): HakaseMessageView[] {
  if (!existsSync(hakaseChatFile())) return []
  try {
    return JSON.parse(readFileSync(hakaseChatFile(), 'utf8'))
  } catch {
    return []
  }
}

export function saveHakaseChat(messages: HakaseMessageView[]): void {
  writeFileSync(hakaseChatFile(), JSON.stringify(messages, null, 2), 'utf8')
}

function renderSessionMarkdown(session: HakaseSessionView): string {
  const lines = [
    renderFrontMatter({
      id: session.id,
      startedAt: session.startedAt,
      endedAt: session.endedAt
    })
  ]
  for (const message of session.messages) {
    const who = message.role === 'user' ? '来客' : '博士'
    const at = new Date(message.at).toLocaleString('zh-CN')
    lines.push(`[${who} · ${at}]`, message.text, '')
  }
  return lines.join('\n')
}

/** 把当前会话归档并清空;空会话不产生档案 */
export function archiveHakaseSession(): void {
  const chat = loadHakaseChat()
  if (chat.length === 0) return

  const id = shortId()
  const startedAt = chat[0].at
  const endedAt = chat[chat.length - 1].at
  const fileStem = letterFileName(new Date(startedAt), id).replace(/\.md$/, '')
  const session: HakaseSessionView = { id, startedAt, endedAt, messages: chat }

  mkdirSync(hakaseSessionsDir(), { recursive: true })
  mkdirSync(hakaseChatArchiveDir(), { recursive: true })
  writeFileSync(
    join(hakaseSessionsDir(), `${fileStem}.json`),
    JSON.stringify(session, null, 2),
    'utf8'
  )
  writeFileSync(
    join(hakaseChatArchiveDir(), `${fileStem}.md`),
    renderSessionMarkdown(session),
    'utf8'
  )
  saveHakaseChat([])
}

export function listHakaseSessions(): HakaseSessionView[] {
  const dir = hakaseSessionsDir()
  if (!existsSync(dir)) return []
  const sessions: HakaseSessionView[] = []
  for (const fileName of readdirSync(dir)) {
    if (!fileName.endsWith('.json')) continue
    try {
      sessions.push(JSON.parse(readFileSync(join(dir, fileName), 'utf8')))
    } catch {
      // 损坏的档案跳过
    }
  }
  sessions.sort((a, b) => a.startedAt.localeCompare(b.startedAt))
  return sessions
}

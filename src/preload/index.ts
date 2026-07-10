import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type {
  AgentEventEnvelope,
  AppSettings,
  CharacterDetail,
  CharacterMeta,
  HakaseMessageView,
  HakaseSessionView,
  LetterView,
  ReplyRunResult,
  StagePhotosResult
} from '../shared/types'

const api = {
  listCharacters: (): Promise<CharacterMeta[]> => ipcRenderer.invoke('characters:list'),
  getCharacterDetail: (characterId: string): Promise<CharacterDetail> =>
    ipcRenderer.invoke('characters:detail', characterId),
  sendLetter: (characterId: string, content: string, images: string[]): Promise<LetterView> =>
    ipcRenderer.invoke('letters:send', characterId, content, images),
  pickPhotos: (characterId: string): Promise<StagePhotosResult> =>
    ipcRenderer.invoke('photos:pick', characterId),
  /** 拖拽进来的文件:在 preload 里取真实路径,再交主进程处理 */
  stagePhotoFiles: (characterId: string, files: File[]): Promise<StagePhotosResult> => {
    const paths = files.map((file) => webUtils.getPathForFile(file)).filter(Boolean)
    return ipcRenderer.invoke('photos:stagePaths', characterId, paths)
  },
  /** 粘贴的图片数据(截图等,没有磁盘路径) */
  stagePhotoBuffer: (characterId: string, data: ArrayBuffer): Promise<StagePhotosResult> =>
    ipcRenderer.invoke('photos:stageBuffer', characterId, new Uint8Array(data)),
  discardPhoto: (characterId: string, fileName: string): Promise<void> =>
    ipcRenderer.invoke('photos:discard', characterId, fileName),
  markRepliesSeen: (characterId: string): Promise<void> =>
    ipcRenderer.invoke('replies:markSeen', characterId),
  runReply: (characterId: string, force: boolean): Promise<ReplyRunResult> =>
    ipcRenderer.invoke('reply:run', characterId, force),
  hakaseChat: (text: string): Promise<void> => ipcRenderer.invoke('hakase:chat', text),
  hakaseHistory: (): Promise<HakaseMessageView[]> => ipcRenderer.invoke('hakase:history'),
  hakaseArchives: (): Promise<HakaseSessionView[]> => ipcRenderer.invoke('hakase:archives'),
  hakaseBusy: (): Promise<boolean> => ipcRenderer.invoke('hakase:busy'),
  getSettings: (): Promise<AppSettings> => ipcRenderer.invoke('settings:get'),
  saveSettings: (next: AppSettings): Promise<AppSettings> =>
    ipcRenderer.invoke('settings:save', next),
  onAgentEvent: (listener: (envelope: AgentEventEnvelope) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, envelope: AgentEventEnvelope): void =>
      listener(envelope)
    ipcRenderer.on('agent-event', handler)
    return () => ipcRenderer.removeListener('agent-event', handler)
  }
}

export type KokoroApi = typeof api

contextBridge.exposeInMainWorld('kokoro', api)

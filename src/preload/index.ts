import { contextBridge, ipcRenderer } from 'electron'
import type {
  AgentEventEnvelope,
  AppSettings,
  CharacterDetail,
  CharacterMeta,
  HakaseMessageView,
  HakaseSessionView,
  LetterView,
  ReplyRunResult
} from '../shared/types'

const api = {
  listCharacters: (): Promise<CharacterMeta[]> => ipcRenderer.invoke('characters:list'),
  getCharacterDetail: (characterId: string): Promise<CharacterDetail> =>
    ipcRenderer.invoke('characters:detail', characterId),
  sendLetter: (characterId: string, content: string): Promise<LetterView> =>
    ipcRenderer.invoke('letters:send', characterId, content),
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

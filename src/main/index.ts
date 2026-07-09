import { app, shell, BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import type { AgentEvent, AgentScope, AppSettings } from '../shared/types'
import { chatWithHakase, isHakaseBusy } from './hakaseService'
import { rescheduleReplies, startReplyScheduler } from './replyScheduler'
import { isReplying, runReplyIfDue } from './replyService'
import { getSettings, saveSettings } from './settings'
import {
  archiveHakaseSession,
  ensureBaseDirs,
  getCharacterDetail,
  listCharacters,
  listHakaseSessions,
  loadHakaseChat,
  markRepliesSeen,
  sendLetter
} from './store'

let mainWindow: BrowserWindow | null = null

function emitAgentEvent(scope: AgentScope): (event: AgentEvent) => void {
  return (event) => {
    mainWindow?.webContents.send('agent-event', { scope, event })
  }
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1120,
    height: 780,
    minWidth: 900,
    minHeight: 620,
    show: false,
    autoHideMenuBar: true,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 16 },
    backgroundColor: '#f5f1ea',
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function registerIpc(): void {
  ipcMain.handle('characters:list', () => listCharacters())

  ipcMain.handle('characters:detail', (_event, characterId: string) =>
    getCharacterDetail(characterId, isReplying(characterId))
  )

  ipcMain.handle('letters:send', (_event, characterId: string, content: string) =>
    sendLetter(characterId, content)
  )

  ipcMain.handle('replies:markSeen', (_event, characterId: string) => {
    markRepliesSeen(characterId)
  })

  ipcMain.handle('reply:run', (_event, characterId: string, force: boolean) =>
    runReplyIfDue(characterId, force, emitAgentEvent(`reply:${characterId}`))
  )

  ipcMain.handle('hakase:chat', (_event, text: string) => {
    // 不等 agent 跑完,进度通过事件流回
    void chatWithHakase(text, emitAgentEvent('hakase'))
  })

  ipcMain.handle('hakase:history', () => loadHakaseChat())
  ipcMain.handle('hakase:archives', () => listHakaseSessions())
  ipcMain.handle('hakase:busy', () => isHakaseBusy())

  ipcMain.handle('settings:get', () => getSettings())
  ipcMain.handle('settings:save', (_event, next: AppSettings) => {
    const before = getSettings().deliveryTimes.join(',')
    const saved = saveSettings(next)
    if (saved.deliveryTimes.join(',') !== before) rescheduleReplies()
    return saved
  })
}

app.whenReady().then(() => {
  electronApp.setAppUserModelId('com.zbc.kokoro')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  ensureBaseDirs()
  // 上次窗口关闭即会话结束;若上次退出没来得及归档(崩溃/强退),这里补上
  archiveHakaseSession()
  registerIpc()
  createWindow()
  // 启动补一次回信检查,之后每到送达时间点自动触发(整夜开着也能收到)
  startReplyScheduler(emitAgentEvent)

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => {
  archiveHakaseSession()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

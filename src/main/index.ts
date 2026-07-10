import { app, shell, BrowserWindow, dialog, ipcMain, net, protocol } from 'electron'
import { join } from 'path'
import { pathToFileURL } from 'url'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import type { AgentEvent, AgentScope, AppSettings, StagePhotosResult } from '../shared/types'
import { chatWithHakase, isHakaseBusy } from './hakaseService'
import { rescheduleReplies, startReplyScheduler } from './replyScheduler'
import { isReplying, runReplyIfDue } from './replyService'
import { getSettings, saveSettings } from './settings'
import {
  archiveHakaseSession,
  cleanPhotoStaging,
  discardStagedPhoto,
  ensureBaseDirs,
  getCharacterDetail,
  listCharacters,
  listHakaseSessions,
  loadHakaseChat,
  markRepliesSeen,
  resolvePhotoPath,
  sendLetter,
  stagePhoto,
  stagePhotoBuffer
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

/** kokoro-img://photo/<characterId>/<fileName> → 信件照片文件 */
function registerPhotoProtocol(): void {
  protocol.handle('kokoro-img', (request) => {
    const url = new URL(request.url)
    const segments = url.pathname.split('/').filter(Boolean).map(decodeURIComponent)
    const characterId = decodeURIComponent(url.hostname) === 'photo' ? segments[0] : null
    const fileName = segments[1]
    if (!characterId || !fileName || characterId.includes('..') || characterId.includes('/')) {
      return new Response('bad request', { status: 400 })
    }
    const filePath = resolvePhotoPath(characterId, fileName)
    if (!filePath) return new Response('not found', { status: 404 })
    return net.fetch(pathToFileURL(filePath).toString())
  })
}

async function stagePhotoPaths(characterId: string, paths: string[]): Promise<StagePhotosResult> {
  const staged: StagePhotosResult['staged'] = []
  let failed = 0
  for (const path of paths) {
    try {
      staged.push({ fileName: await stagePhoto(characterId, path) })
    } catch (error) {
      console.error('[photos] stage failed:', path, error)
      failed += 1
    }
  }
  return { staged, failed }
}

function registerIpc(): void {
  ipcMain.handle('characters:list', () => listCharacters())

  ipcMain.handle('characters:detail', (_event, characterId: string) =>
    getCharacterDetail(characterId, isReplying(characterId))
  )

  ipcMain.handle('letters:send', (_event, characterId: string, content: string, images: string[]) =>
    sendLetter(characterId, content, Array.isArray(images) ? images : [])
  )

  ipcMain.handle('photos:pick', async (_event, characterId: string) => {
    const options: Electron.OpenDialogOptions = {
      title: '选几张照片,随信寄出',
      buttonLabel: '放进信封',
      filters: [
        {
          name: '照片',
          extensions: ['jpg', 'jpeg', 'png', 'heic', 'heif', 'gif', 'webp', 'tiff', 'bmp']
        }
      ],
      properties: ['openFile', 'multiSelections']
    }
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled) return { staged: [], failed: 0 }
    return stagePhotoPaths(characterId, result.filePaths)
  })

  ipcMain.handle('photos:stagePaths', (_event, characterId: string, paths: string[]) =>
    stagePhotoPaths(characterId, Array.isArray(paths) ? paths : [])
  )

  ipcMain.handle(
    'photos:stageBuffer',
    async (_event, characterId: string, data: Uint8Array): Promise<StagePhotosResult> => {
      try {
        return { staged: [{ fileName: await stagePhotoBuffer(characterId, data) }], failed: 0 }
      } catch (error) {
        console.error('[photos] stage buffer failed:', error)
        return { staged: [], failed: 1 }
      }
    }
  )

  ipcMain.handle('photos:discard', (_event, characterId: string, fileName: string) => {
    discardStagedPhoto(characterId, fileName)
  })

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
  // 上次写到一半没寄出的照片,不留
  cleanPhotoStaging()
  registerPhotoProtocol()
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

import { app, shell, BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { existsSync } from 'fs'
import { pathToFileURL } from 'url'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import log from 'electron-log'
import { registerAllIpcHandlers } from './ipc/router'
import { initDatabase, closeDatabase } from './db/connection'
import { seedBuiltinPresets } from './db/seedPresets'
import { SettingsRepository } from './db/repositories'
import { updaterService } from './services/updater.service'

// Configure logging
log.initialize()
log.transports.file.level = 'info'
log.transports.console.level = is.dev ? 'debug' : 'warn'
log.info('FormEase main process starting', { version: app.getVersion(), platform: process.platform })

let mainWindow: BrowserWindow | null = null

function createWindow(): void {
  const iconPath = join(__dirname, '../../resources/icons/icon.png')
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    backgroundColor: '#0f172a',
    ...(existsSync(iconPath) ? { icon: iconPath } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
    if (is.dev && !process.env['PLAYWRIGHT_TEST']) {
      mainWindow?.webContents.openDevTools({ mode: 'detach' })
    }
  })

  // Block external navigation
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const rendererDirUrl = pathToFileURL(join(__dirname, '../renderer')).href
    const isAllowed =
      (is.dev && url.startsWith('http://localhost:')) || url.startsWith(rendererDirUrl)
    if (!isAllowed) {
      log.warn(`Blocked navigation to external URL: ${url}`)
      event.preventDefault()
    }
  })

  // Block new windows / popups; only allow explicit http(s) links externally
  mainWindow.webContents.setWindowOpenHandler((details) => {
    try {
      const parsed = new URL(details.url)
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        void shell.openExternal(details.url)
      } else {
        log.warn(`Blocked external open for disallowed protocol: ${details.url}`)
      }
    } catch {
      log.warn(`Blocked external open for invalid URL: ${details.url}`)
    }
    return { action: 'deny' }
  })

  // Set CSP (dev allows Vite HMR & React Refresh preamble; production is strictly locked down)
  const cspPolicy = is.dev
    ? "default-src 'self';" +
      " script-src 'self' 'unsafe-inline';" +
      " style-src 'self' 'unsafe-inline';" +
      " img-src 'self' data: blob:;" +
      " font-src 'self' data:;" +
      " connect-src 'self' http://localhost:* ws://localhost:*;" +
      " object-src 'none';" +
      " frame-src 'none';"
    : "default-src 'self';" +
      " script-src 'self';" +
      " style-src 'self' 'unsafe-inline';" +
      " img-src 'self' data: blob:;" +
      " font-src 'self' data:;" +
      " connect-src 'none';" +
      " object-src 'none';" +
      " frame-src 'none';"

  mainWindow.webContents.session.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [cspPolicy],
      },
    })
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
    log.info('Main window closed')
  })
}

app.whenReady().then(async () => {
  electronApp.setAppUserModelId('com.formease.app')

  // Initialize database & seed built-in example presets
  try {
    await initDatabase()
    seedBuiltinPresets()
    log.info('Database initialized successfully')
  } catch (err) {
    log.error('Database initialization failed', err)
  }

  // Register all IPC handlers
  registerAllIpcHandlers(ipcMain)

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  createWindow()
  updaterService.init(() => mainWindow)

  try {
    const settingsRepo = new SettingsRepository()
    if (settingsRepo.get('autoCheckUpdates') === true) {
      void updaterService.checkForAppUpdates()
    }
  } catch {
    // Non-fatal if settings not yet initialized
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  log.info('All windows closed, quitting')
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  closeDatabase()
  log.info('FormEase quitting')
})

export { mainWindow }

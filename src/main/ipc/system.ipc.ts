import type { IpcMain } from 'electron'
import { app } from 'electron'
import { platform, arch, release } from 'os'
import { readFileSync } from 'fs'
import { join } from 'path'
import log from 'electron-log'
import { ipcSuccess, validateSender } from '../utils/ipc'
import { ProjectService } from '../services/project.service'

function getAppVersion(): string {
  if (app.isPackaged) return app.getVersion()
  for (const candidate of [
    join(__dirname, '../../package.json'),
    join(app.getAppPath(), 'package.json'),
  ]) {
    try {
      const pkg = JSON.parse(readFileSync(candidate, 'utf-8')) as { version?: string }
      if (pkg.version) return pkg.version
    } catch {
      // try next candidate
    }
  }
  return app.getVersion()
}

export function registerSystemHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('system:getVersion', async (event) => {
    if (!validateSender(event)) return { ok: false, error: 'Forbidden' }
    return ipcSuccess({
      appVersion: getAppVersion(),
      electronVersion: process.versions.electron,
      nodeVersion: process.versions.node,
      chromeVersion: process.versions.chrome,
      platform: platform(),
      arch: arch(),
      osRelease: release(),
    })
  })

  ipcMain.handle('system:getInfo', async (event) => {
    if (!validateSender(event)) return { ok: false, error: 'Forbidden' }
    return ipcSuccess({
      userData: app.getPath('userData'),
      appPath: app.getAppPath(),
      isPackaged: app.isPackaged,
      locale: app.getLocale(),
      logPath: log.transports.file.getFile()?.path ?? '',
    })
  })

  ipcMain.handle('system:clearCache', async (event) => {
    if (!validateSender(event)) return { ok: false, error: 'Forbidden' }
    return ipcSuccess(ProjectService.clearTempCache())
  })
}

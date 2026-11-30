import type { IpcMain } from 'electron'
import type { RemotePresetEntry } from '@shared/types/updater.types'
import { updaterService } from '../services/updater.service'
import { validateSender } from '../utils/ipc'

export function registerUpdaterHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('updater:getState', async (event) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    return { ok: true, data: { state: updaterService.getState() } }
  })

  ipcMain.handle('updater:checkApp', async (event) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    try {
      const state = await updaterService.checkForAppUpdates()
      return { ok: true, data: { state } }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('updater:downloadApp', async (event) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    try {
      const state = await updaterService.downloadAppUpdate()
      return { ok: true, data: { state } }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('updater:installApp', async (event) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    updaterService.installAppUpdate()
    return { ok: true }
  })

  ipcMain.handle('updater:checkPresets', async (event, payload?: { feedUrl?: string }) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    try {
      const result = await updaterService.checkPresetPackUpdates(payload?.feedUrl)
      return { ok: true, data: { result } }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('updater:applyPresets', async (event, payload: { presets: RemotePresetEntry[] }) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    try {
      const res = updaterService.applyPresetPackUpdates(payload.presets)
      return { ok: true, data: res }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })
}

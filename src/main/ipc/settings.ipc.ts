import type { IpcMain } from 'electron'
import log from 'electron-log'
import { SettingsGetRequestSchema, SettingsSetRequestSchema } from '@shared/ipc.contracts'
import { SettingsRepository } from '../db/repositories'
import { ipcSuccess, ipcError, validateSender } from '../utils/ipc'

export function registerSettingsHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('settings:get', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = SettingsGetRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      const repo = new SettingsRepository()
      return ipcSuccess({ value: repo.get(parsed.data.key) })
    } catch (err) {
      log.error('settings:get error', err)
      return ipcError('DB_ERROR', String(err))
    }
  })

  ipcMain.handle('settings:set', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = SettingsSetRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      const repo = new SettingsRepository()
      repo.set(parsed.data.key, parsed.data.value)
      return ipcSuccess({ ok: true })
    } catch (err) {
      log.error('settings:set error', err)
      return ipcError('DB_ERROR', String(err))
    }
  })

  ipcMain.handle('settings:getAll', async (event) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const repo = new SettingsRepository()
      return ipcSuccess(repo.getAll())
    } catch (err) {
      log.error('settings:getAll error', err)
      return ipcError('DB_ERROR', String(err))
    }
  })
}

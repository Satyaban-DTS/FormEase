import type { IpcMain } from 'electron'
import log from 'electron-log'
import { z } from 'zod'
import { backupDatabase, restoreDatabase } from '../db/connection'
import { PrivacyCleanupRepository, RecentFilesRepository } from '../db/repositories'
import { ipcSuccess, ipcError, validateSender } from '../utils/ipc'

const DbBackupSchema = z.object({
  destPath: z.string().min(1).optional(),
})

const DbRestoreSchema = z.object({
  backupPath: z.string().min(1),
})

const HistoryCleanupSchema = z.object({
  recentFiles: z.boolean().optional(),
  printHistory: z.boolean().optional(),
  ocrResults: z.boolean().optional(),
  processingJobs: z.boolean().optional(),
  olderThanDays: z.number().int().min(0).optional(),
})

export function registerDatabaseHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('db:backup', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = DbBackupSchema.safeParse(payload ?? {})
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      const result = await backupDatabase(parsed.data.destPath)
      return ipcSuccess(result)
    } catch (err) {
      log.error('db:backup error', err)
      return ipcError('DB_BACKUP_ERROR', String(err))
    }
  })

  ipcMain.handle('db:restore', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = DbRestoreSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      await restoreDatabase(parsed.data.backupPath)
      return ipcSuccess({ restored: true })
    } catch (err) {
      log.error('db:restore error', err)
      return ipcError('DB_RESTORE_ERROR', String(err))
    }
  })

  ipcMain.handle('db:cleanupHistory', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = HistoryCleanupSchema.safeParse(payload ?? {})
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      const repo = new PrivacyCleanupRepository()
      const result = repo.cleanupLocalHistory(parsed.data)
      return ipcSuccess(result)
    } catch (err) {
      log.error('db:cleanupHistory error', err)
      return ipcError('DB_ERROR', String(err))
    }
  })

  ipcMain.handle('recentFiles:list', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const limit = typeof (payload as { limit?: number })?.limit === 'number' ? (payload as { limit: number }).limit : 20
      const repo = new RecentFilesRepository()
      return ipcSuccess({ files: repo.list(limit) })
    } catch (err) {
      log.error('recentFiles:list error', err)
      return ipcError('DB_ERROR', String(err))
    }
  })
}

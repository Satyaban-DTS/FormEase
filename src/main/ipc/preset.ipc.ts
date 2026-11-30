import type { IpcMain } from 'electron'
import log from 'electron-log'
import { z } from 'zod'
import {
  PresetCategorySchema,
  PresetCreateRequestSchema,
  PresetUpdateRequestSchema,
  PresetIdRequestSchema,
} from '@shared/ipc.contracts'
import { PresetService } from '../services/preset.service'
import { ipcSuccess, ipcError, validateSender } from '../utils/ipc'

const PresetListSchema = z.object({
  category: PresetCategorySchema.optional(),
  search: z.string().optional(),
  favoritesOnly: z.boolean().optional(),
  verificationStatus: z.enum(['example', 'verified', 'user-defined']).optional(),
})

const PresetExportFileSchema = z.object({
  id: z.string().min(1),
  outputPath: z.string().min(1),
})

const PresetImportFileSchema = z.object({
  filePath: z.string().min(1),
})

export function registerPresetHandlers(ipcMain: IpcMain): void {
  const getService = () => new PresetService()

  ipcMain.handle('preset:list', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = PresetListSchema.safeParse(payload ?? {})
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      return ipcSuccess({ presets: getService().list(parsed.data) })
    } catch (err) {
      log.error('preset:list error', err)
      return ipcError('DB_ERROR', String(err))
    }
  })

  ipcMain.handle('preset:get', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = PresetIdRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      const preset = getService().get(parsed.data.id)
      if (!preset) return ipcError('NOT_FOUND', 'Preset not found')
      return ipcSuccess({ preset })
    } catch (err) {
      log.error('preset:get error', err)
      return ipcError('DB_ERROR', String(err))
    }
  })

  ipcMain.handle('preset:create', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = PresetCreateRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      return ipcSuccess({ preset: getService().create(parsed.data) })
    } catch (err) {
      log.error('preset:create error', err)
      return ipcError('DB_ERROR', String(err))
    }
  })

  ipcMain.handle('preset:update', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = PresetUpdateRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      return ipcSuccess({ preset: getService().update(parsed.data) })
    } catch (err) {
      log.error('preset:update error', err)
      return ipcError('DB_ERROR', String(err))
    }
  })

  ipcMain.handle('preset:duplicate', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = PresetIdRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      return ipcSuccess({ preset: getService().duplicate(parsed.data.id) })
    } catch (err) {
      log.error('preset:duplicate error', err)
      return ipcError('DB_ERROR', String(err))
    }
  })

  ipcMain.handle('preset:delete', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = PresetIdRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      return ipcSuccess({ deleted: getService().delete(parsed.data.id) })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      const code = msg.includes(':') ? msg.split(':')[0] : 'DB_ERROR'
      return ipcError(code, msg)
    }
  })

  ipcMain.handle('preset:toggleFavorite', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = PresetIdRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      return ipcSuccess({ preset: getService().toggleFavorite(parsed.data.id) })
    } catch (err) {
      log.error('preset:toggleFavorite error', err)
      return ipcError('DB_ERROR', String(err))
    }
  })

  ipcMain.handle('preset:exportJson', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = PresetExportFileSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      return ipcSuccess(getService().exportToFile(parsed.data.id, parsed.data.outputPath))
    } catch (err) {
      log.error('preset:exportJson error', err)
      return ipcError('PRESET_EXPORT_ERROR', String(err))
    }
  })

  ipcMain.handle('preset:importJson', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = PresetImportFileSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      return ipcSuccess({ preset: getService().importFromFile(parsed.data.filePath) })
    } catch (err) {
      log.error('preset:importJson error', err)
      return ipcError('PRESET_IMPORT_ERROR', String(err))
    }
  })
}

import type { IpcMain } from 'electron'
import { basename } from 'path'
import log from 'electron-log'
import {
  ImageInspectRequestSchema,
  ImageProcessRequestSchema,
  ImageCompressRequestSchema,
  PhotoStudioRenderRequestSchema,
  SignatureProcessRequestSchema,
  ImageCancelRequestSchema,
} from '@shared/ipc.contracts'
import { imageService } from '../services/image.service'
import { RecentFilesRepository } from '../db/repositories'
import { ipcSuccess, ipcError, validateSender } from '../utils/ipc'

export function registerImageHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('image:inspect', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = ImageInspectRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      const info = await imageService.inspect(parsed.data.sourcePath)
      try {
        new RecentFilesRepository().upsert({
          filePath: info.path,
          fileName: basename(info.path),
          mimeType: `image/${info.format}`,
          module: 'resize',
        })
      } catch {
        // Non-fatal if recent_files update fails
      }
      return ipcSuccess(info)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      const code = msg.includes(':') ? msg.split(':')[0] : 'IMAGE_INSPECT_ERROR'
      log.error('image:inspect error', err)
      return ipcError(code, msg)
    }
  })

  ipcMain.handle('image:previewDataUrl', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = ImageInspectRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      const dataUrl = await imageService.previewDataUrl(parsed.data.sourcePath)
      return ipcSuccess({ dataUrl })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      log.error('image:previewDataUrl error', err)
      return ipcError('IMAGE_PREVIEW_ERROR', msg)
    }
  })

  ipcMain.handle('image:process', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = ImageProcessRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      const result = await imageService.process(parsed.data)
      return ipcSuccess(result)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      const code = msg.includes(':') ? msg.split(':')[0] : 'IMAGE_PROCESS_ERROR'
      log.error('image:process error', err)
      return ipcError(code, msg)
    }
  })

  ipcMain.handle('image:compress', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = ImageCompressRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      const result = await imageService.compress(parsed.data)
      return ipcSuccess(result)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      const code = msg.includes(':') ? msg.split(':')[0] : 'IMAGE_COMPRESS_ERROR'
      log.error('image:compress error', err)
      return ipcError(code, msg)
    }
  })

  ipcMain.handle('photoStudio:render', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = PhotoStudioRenderRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      const result = await imageService.renderPhotoStudio(parsed.data)
      return ipcSuccess(result)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      const code = msg.includes(':') ? msg.split(':')[0] : 'PHOTO_STUDIO_ERROR'
      log.error('photoStudio:render error', err)
      return ipcError(code, msg)
    }
  })

  ipcMain.handle('signature:process', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = SignatureProcessRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      const result = await imageService.processSignature(parsed.data)
      return ipcSuccess(result)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      const code = msg.includes(':') ? msg.split(':')[0] : 'SIGNATURE_PROCESS_ERROR'
      log.error('signature:process error', err)
      return ipcError(code, msg)
    }
  })

  ipcMain.handle('image:cancel', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = ImageCancelRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      const cancelled = await imageService.cancel(parsed.data.jobId)
      return ipcSuccess({ cancelled })
    } catch (err) {
      log.error('image:cancel error', err)
      return ipcError('IMAGE_CANCEL_ERROR', String(err))
    }
  })
}

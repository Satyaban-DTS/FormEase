import type { IpcMain } from 'electron'
import log from 'electron-log'
import {
  OcrRecognizeRequestSchema,
  OcrBatchRequestSchema,
  OcrSaveTextRequestSchema,
  OcrCancelRequestSchema,
} from '@shared/ipc.contracts'
import { ocrService } from '../services/ocr.service'
import { ipcSuccess, ipcError, validateSender } from '../utils/ipc'

export function registerOcrHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('ocr:recognize', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = OcrRecognizeRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)

      const result = await ocrService.recognize(parsed.data, (progress) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('ocr:progress', progress)
        }
      })
      return ipcSuccess(result)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      const code = msg.includes(':') ? msg.split(':')[0] : 'OCR_ERROR'
      log.error('ocr:recognize error', err)
      return ipcError(code, msg)
    }
  })

  ipcMain.handle('ocr:batch', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = OcrBatchRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)

      const result = await ocrService.recognizeBatch(parsed.data, (progress) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('ocr:progress', progress)
        }
      })
      return ipcSuccess(result)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      const code = msg.includes(':') ? msg.split(':')[0] : 'OCR_BATCH_ERROR'
      log.error('ocr:batch error', err)
      return ipcError(code, msg)
    }
  })

  ipcMain.handle('ocr:saveText', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = OcrSaveTextRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      return ipcSuccess(ocrService.saveText(parsed.data.outputPath, parsed.data.text))
    } catch (err) {
      log.error('ocr:saveText error', err)
      return ipcError('OCR_SAVE_ERROR', String(err))
    }
  })

  ipcMain.handle('ocr:cancel', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = OcrCancelRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      return ipcSuccess({ cancelled: await ocrService.cancel(parsed.data.jobId) })
    } catch (err) {
      log.error('ocr:cancel error', err)
      return ipcError('OCR_CANCEL_ERROR', String(err))
    }
  })
}

import type { IpcMain } from 'electron'
import log from 'electron-log'
import {
  BatchExportReportSchema,
  BatchJobIdSchema,
  BatchStartRequestSchema,
} from '@shared/ipc.contracts'
import { batchService } from '../services/batch.service'
import { validateSender } from '../utils/ipc'

export function registerBatchHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('batch:start', async (event, rawReq) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    try {
      const parsed = BatchStartRequestSchema.safeParse(rawReq)
      if (!parsed.success) {
        return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid batch request' }
      }

      const summary = batchService.start(parsed.data, (progress) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('batch:progress', progress)
        }
      })

      return { ok: true, data: { summary } }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      log.error('batch:start failed', { error: message })
      return { ok: false, error: message }
    }
  })

  ipcMain.handle('batch:pause', async (event, rawReq) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    try {
      const parsed = BatchJobIdSchema.safeParse(rawReq)
      if (!parsed.success) {
        return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid jobId' }
      }
      const summary = batchService.pause(parsed.data.jobId)
      return { ok: true, data: { summary } }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('batch:resume', async (event, rawReq) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    try {
      const parsed = BatchJobIdSchema.safeParse(rawReq)
      if (!parsed.success) {
        return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid jobId' }
      }
      const summary = batchService.resume(parsed.data.jobId)
      return { ok: true, data: { summary } }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('batch:cancel', async (event, rawReq) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    try {
      const parsed = BatchJobIdSchema.safeParse(rawReq)
      if (!parsed.success) {
        return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid jobId' }
      }
      const summary = batchService.cancel(parsed.data.jobId)
      return { ok: true, data: { summary } }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('batch:retryFailed', async (event, rawReq) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    try {
      const parsed = BatchJobIdSchema.safeParse(rawReq)
      if (!parsed.success) {
        return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid jobId' }
      }
      const summary = batchService.retryFailed(parsed.data.jobId)
      return { ok: true, data: { summary } }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('batch:getStatus', async (event, rawReq) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    try {
      const parsed = BatchJobIdSchema.safeParse(rawReq)
      if (!parsed.success) {
        return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid jobId' }
      }
      const summary = batchService.getStatus(parsed.data.jobId)
      return { ok: true, data: { summary } }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('batch:exportReport', async (event, rawReq) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    try {
      const parsed = BatchExportReportSchema.safeParse(rawReq)
      if (!parsed.success) {
        return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid export request' }
      }
      const result = batchService.exportReport(
        parsed.data.jobId,
        parsed.data.outputPath,
        parsed.data.format,
      )
      return { ok: true, data: result }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })
}

import type { IpcMain } from 'electron'
import log from 'electron-log'
import {
  PdfInspectRequestSchema,
  PdfMergeRequestSchema,
  PdfSplitRequestSchema,
  PdfExtractPagesRequestSchema,
  PdfDeletePagesRequestSchema,
  PdfReorderPagesRequestSchema,
  PdfRotateRequestSchema,
  PdfImagesToPdfRequestSchema,
  PdfConvertPageSizeRequestSchema,
  PdfCompressRequestSchema,
  PdfSaveRenderedPageRequestSchema,
} from '@shared/ipc.contracts'
import { pdfService } from '../services/pdf.service'
import { ipcSuccess, ipcError, validateSender } from '../utils/ipc'

function handlePdfError(channel: string, err: unknown) {
  const msg = err instanceof Error ? err.message : String(err)
  const code = msg.includes(':') ? msg.split(':')[0] : 'PDF_ERROR'
  log.error(`${channel} error`, err)
  return ipcError(code, msg)
}

export function registerPdfHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('pdf:inspect', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = PdfInspectRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      return ipcSuccess(await pdfService.inspect(parsed.data.sourcePath))
    } catch (err) {
      return handlePdfError('pdf:inspect', err)
    }
  })

  ipcMain.handle('pdf:readBytes', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = PdfInspectRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      return ipcSuccess({ base64: pdfService.readBytesBase64(parsed.data.sourcePath) })
    } catch (err) {
      return handlePdfError('pdf:readBytes', err)
    }
  })

  ipcMain.handle('pdf:checkTools', async (event) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      return ipcSuccess(await pdfService.checkTools())
    } catch (err) {
      return handlePdfError('pdf:checkTools', err)
    }
  })

  ipcMain.handle('pdf:merge', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = PdfMergeRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      return ipcSuccess(await pdfService.merge(parsed.data.sourcePaths, parsed.data.outputPath))
    } catch (err) {
      return handlePdfError('pdf:merge', err)
    }
  })

  ipcMain.handle('pdf:split', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = PdfSplitRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      return ipcSuccess(
        await pdfService.split(parsed.data.sourcePath, parsed.data.outputDir, parsed.data.ranges),
      )
    } catch (err) {
      return handlePdfError('pdf:split', err)
    }
  })

  ipcMain.handle('pdf:extractPages', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = PdfExtractPagesRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      return ipcSuccess(
        await pdfService.extractPages(parsed.data.sourcePath, parsed.data.outputPath, parsed.data.pages),
      )
    } catch (err) {
      return handlePdfError('pdf:extractPages', err)
    }
  })

  ipcMain.handle('pdf:deletePages', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = PdfDeletePagesRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      return ipcSuccess(
        await pdfService.deletePages(parsed.data.sourcePath, parsed.data.outputPath, parsed.data.pages),
      )
    } catch (err) {
      return handlePdfError('pdf:deletePages', err)
    }
  })

  ipcMain.handle('pdf:reorderPages', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = PdfReorderPagesRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      return ipcSuccess(
        await pdfService.reorderPages(
          parsed.data.sourcePath,
          parsed.data.outputPath,
          parsed.data.pageOrder,
        ),
      )
    } catch (err) {
      return handlePdfError('pdf:reorderPages', err)
    }
  })

  ipcMain.handle('pdf:rotate', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = PdfRotateRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      return ipcSuccess(
        await pdfService.rotate(
          parsed.data.sourcePath,
          parsed.data.outputPath,
          parsed.data.angleDeg,
          parsed.data.pages,
        ),
      )
    } catch (err) {
      return handlePdfError('pdf:rotate', err)
    }
  })

  ipcMain.handle('pdf:imagesToPdf', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = PdfImagesToPdfRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      return ipcSuccess(await pdfService.imagesToPdf(parsed.data))
    } catch (err) {
      return handlePdfError('pdf:imagesToPdf', err)
    }
  })

  ipcMain.handle('pdf:convertPageSize', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = PdfConvertPageSizeRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      return ipcSuccess(await pdfService.convertPageSize(parsed.data))
    } catch (err) {
      return handlePdfError('pdf:convertPageSize', err)
    }
  })

  ipcMain.handle('pdf:compress', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = PdfCompressRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      return ipcSuccess(await pdfService.compress(parsed.data))
    } catch (err) {
      return handlePdfError('pdf:compress', err)
    }
  })

  ipcMain.handle('pdf:saveRenderedPage', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = PdfSaveRenderedPageRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      return ipcSuccess(await pdfService.saveRenderedPage(parsed.data))
    } catch (err) {
      return handlePdfError('pdf:saveRenderedPage', err)
    }
  })
}

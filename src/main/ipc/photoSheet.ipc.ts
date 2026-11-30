import type { IpcMain } from 'electron'
import log from 'electron-log'
import type { PhotoSheetLayoutConfig, PrintSheetRequest } from '@shared/types/photoSheet.types'
import { photoSheetService } from '../services/photoSheet.service'
import { validateSender } from '../utils/ipc'

export function registerPhotoSheetHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('photoSheet:preview', async (event, rawConfig) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    try {
      const result = await photoSheetService.preview(rawConfig as PhotoSheetLayoutConfig)
      return { ok: true, data: result }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle(
    'photoSheet:exportPdf',
    async (event, rawReq: { config: PhotoSheetLayoutConfig; outputPath: string }) => {
      if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
      try {
        const result = await photoSheetService.exportPdf(rawReq.config, rawReq.outputPath)
        return { ok: true, data: result }
      } catch (err) {
        log.error('photoSheet:exportPdf failed', err)
        return { ok: false, error: err instanceof Error ? err.message : String(err) }
      }
    },
  )

  ipcMain.handle(
    'photoSheet:exportRaster',
    async (event, rawReq: { config: PhotoSheetLayoutConfig; outputPath: string }) => {
      if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
      try {
        const result = await photoSheetService.exportRaster(rawReq.config, rawReq.outputPath)
        return { ok: true, data: result }
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) }
      }
    },
  )

  ipcMain.handle('photoSheet:getPrinters', async (event) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    try {
      const printers = await photoSheetService.listPrinters(event.sender)
      return { ok: true, data: { printers } }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('photoSheet:print', async (event, rawReq) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    try {
      const result = await photoSheetService.printSheet(rawReq as PrintSheetRequest)
      return { ok: true, data: result }
    } catch (err) {
      log.error('photoSheet:print failed', err)
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('photoSheet:history', async (event) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    try {
      const history = photoSheetService.listHistory()
      return { ok: true, data: { history } }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('photoSheet:clearHistory', async (event) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    try {
      const cleared = photoSheetService.clearHistory()
      return { ok: true, data: { cleared } }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })
}

import { BrowserWindow, type WebContents } from 'electron'
import { mkdirSync, readFileSync, rmSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { randomUUID } from 'crypto'
import type {
  PhotoSheetExportResult,
  PhotoSheetLayoutConfig,
  PhotoSheetPreviewResult,
  PrintHistoryItem,
  PrintSheetRequest,
  PrintSheetResult,
  PrinterInfo,
} from '@shared/types/photoSheet.types'
import { PrintHistoryRepository } from '../db/repositories/printHistory.repository'
import {
  computeSheetLayout,
  generatePhotoSheetPdf,
  previewPhotoSheet,
  renderPhotoSheetRaster,
} from '../workers/photoSheet.processor'

export class PhotoSheetService {
  computeLayout(config: PhotoSheetLayoutConfig) {
    return computeSheetLayout(config)
  }

  async preview(config: PhotoSheetLayoutConfig): Promise<PhotoSheetPreviewResult> {
    return previewPhotoSheet(config)
  }

  async exportPdf(
    config: PhotoSheetLayoutConfig,
    outputPath: string,
  ): Promise<PhotoSheetExportResult> {
    return generatePhotoSheetPdf(config, outputPath)
  }

  async exportRaster(
    config: PhotoSheetLayoutConfig,
    outputPath: string,
  ): Promise<{ outputPath: string; fileSizeBytes: number }> {
    const res = await renderPhotoSheetRaster(config, outputPath, false)
    return {
      outputPath: res.outputPath!,
      fileSizeBytes: res.fileSizeBytes ?? 0,
    }
  }

  async listPrinters(sender: WebContents): Promise<PrinterInfo[]> {
    const printers = await sender.getPrintersAsync()
    return printers.map((p) => {
      const raw = p as unknown as {
        name: string
        displayName?: string
        description?: string
        status?: number
        isDefault?: boolean
        options?: Record<string, string>
      }
      return {
        name: raw.name,
        displayName: raw.displayName || raw.name,
        description: raw.description || '',
        status: Number(raw.status ?? 0),
        isDefault: Boolean(raw.isDefault),
        options: raw.options,
      }
    })
  }

  listHistory(limit = 50): PrintHistoryItem[] {
    const repo = new PrintHistoryRepository()
    return repo.list(limit).map((r) => ({
      id: r.id,
      filePath: r.filePath,
      paperSize: r.paperSize,
      orientation: r.orientation,
      copies: r.copies,
      status: r.status,
      printedAt: r.printedAt,
    }))
  }

  clearHistory(): number {
    const repo = new PrintHistoryRepository()
    return repo.clearAll()
  }

  async printSheet(req: PrintSheetRequest): Promise<PrintSheetResult> {
    const effectiveConfig: PhotoSheetLayoutConfig = {
      ...req.config,
      paperSize: req.paperSize,
      orientation: req.orientation,
    }
    const layout = computeSheetLayout(effectiveConfig)
    const stageDir = join(tmpdir(), `formease-print-${randomUUID()}`)
    mkdirSync(stageDir, { recursive: true })
    const rasterPath = join(stageDir, 'sheet-print.png')

    let printWin: BrowserWindow | null = null
    try {
      await renderPhotoSheetRaster(effectiveConfig, rasterPath, false)
      const imgBase64 = readFileSync(rasterPath).toString('base64')

      const imgStyle =
        req.scaleMode === 'actual-size'
          ? `width: ${layout.pageWidthMm}mm; height: ${layout.pageHeightMm}mm; display: block;`
          : `max-width: 100%; max-height: 100%; object-fit: contain; display: block; margin: auto;`

      const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  @page {
    size: ${layout.pageWidthMm}mm ${layout.pageHeightMm}mm;
    margin: 0;
  }
  html, body {
    margin: 0;
    padding: 0;
    width: ${layout.pageWidthMm}mm;
    height: ${layout.pageHeightMm}mm;
    background: #ffffff;
  }
</style>
</head>
<body>
  <img src="data:image/png;base64,${imgBase64}" style="${imgStyle}" />
</body>
</html>`

      printWin = new BrowserWindow({
        show: false,
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
        },
      })

      await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)

      const nativeResult = await new Promise<{ success: boolean; failureReason?: string }>(
        (resolve) => {
          printWin!.webContents.print(
            {
              silent: Boolean(req.silent && req.printerName),
              deviceName: req.printerName || undefined,
              printBackground: true,
              copies: Math.max(1, req.copies),
              margins: { marginType: 'none' },
              scaleFactor: req.scaleMode === 'actual-size' ? 100 : undefined,
              landscape: req.orientation === 'landscape',
              pageSize: {
                width: Math.round(layout.pageWidthMm * 1000),
                height: Math.round(layout.pageHeightMm * 1000),
              },
            },
            (success, failureReason) => {
              resolve({ success, failureReason })
            },
          )
        },
      )

      const status: PrintSheetResult['status'] = nativeResult.success
        ? 'sent'
        : nativeResult.failureReason?.toLowerCase().includes('cancel')
          ? 'cancelled'
          : 'failed'

      let historyId: string | undefined
      try {
        const repo = new PrintHistoryRepository()
        const row = repo.record({
          filePath: req.config.sourcePath,
          paperSize: req.paperSize,
          orientation: req.orientation,
          copies: Math.max(1, req.copies),
          status,
        })
        historyId = row.id
      } catch {
        // Non-fatal
      }

      return {
        success: nativeResult.success,
        status,
        message: nativeResult.success
          ? `Sent ${req.copies} copy/copies to printer.`
          : `Print ${status}: ${nativeResult.failureReason || 'Unknown printer error'}`,
        historyId,
      }
    } finally {
      if (printWin && !printWin.isDestroyed()) {
        printWin.destroy()
      }
      rmSync(stageDir, { recursive: true, force: true })
    }
  }
}

export const photoSheetService = new PhotoSheetService()

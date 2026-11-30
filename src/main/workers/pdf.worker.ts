import { parentPort, workerData } from 'worker_threads'
import {
  inspectPdf,
  mergePdfs,
  splitPdf,
  extractPdfPages,
  deletePdfPages,
  reorderPdfPages,
  rotatePdfPages,
  imagesToPdf,
  convertPdfPageSize,
  compressPdf,
  checkPdfTools,
} from './pdf.processor'

export type PdfWorkerTask =
  | { type: 'inspect'; sourcePath: string }
  | { type: 'checkTools' }
  | { type: 'merge'; sourcePaths: string[]; outputPath: string }
  | { type: 'split'; sourcePath: string; outputDir: string; ranges?: Array<{ from: number; to: number }> }
  | { type: 'extractPages'; sourcePath: string; outputPath: string; pages: number[] }
  | { type: 'deletePages'; sourcePath: string; outputPath: string; pages: number[] }
  | { type: 'reorderPages'; sourcePath: string; outputPath: string; pageOrder: number[] }
  | { type: 'rotate'; sourcePath: string; outputPath: string; angleDeg: 90 | 180 | 270 | -90; pages?: number[] }
  | {
      type: 'imagesToPdf'
      params: {
        imagePaths: string[]
        outputPath: string
        pageSize: 'A4' | 'Letter' | 'fit' | 'custom'
        customWidthMm?: number
        customHeightMm?: number
        marginMm: number
      }
    }
  | {
      type: 'convertPageSize'
      params: {
        sourcePath: string
        outputPath: string
        pageSize: 'A4' | 'Letter' | 'custom'
        customWidthMm?: number
        customHeightMm?: number
        preserveOrientation: boolean
      }
    }
  | {
      type: 'compress'
      params: { sourcePath: string; outputPath: string; preset: 'ebook' | 'screen' | 'printer' }
    }

if (parentPort) {
  const task = workerData as PdfWorkerTask

  ;(async () => {
    try {
      let data: unknown
      switch (task.type) {
        case 'inspect':
          data = await inspectPdf(task.sourcePath)
          break
        case 'checkTools':
          data = await checkPdfTools()
          break
        case 'merge':
          data = await mergePdfs(task.sourcePaths, task.outputPath)
          break
        case 'split':
          data = await splitPdf(task.sourcePath, task.outputDir, task.ranges)
          break
        case 'extractPages':
          data = await extractPdfPages(task.sourcePath, task.outputPath, task.pages)
          break
        case 'deletePages':
          data = await deletePdfPages(task.sourcePath, task.outputPath, task.pages)
          break
        case 'reorderPages':
          data = await reorderPdfPages(task.sourcePath, task.outputPath, task.pageOrder)
          break
        case 'rotate':
          data = await rotatePdfPages(task.sourcePath, task.outputPath, task.angleDeg, task.pages)
          break
        case 'imagesToPdf':
          data = await imagesToPdf(task.params)
          break
        case 'convertPageSize':
          data = await convertPdfPageSize(task.params)
          break
        case 'compress':
          data = await compressPdf(task.params)
          break
      }
      parentPort?.postMessage({ ok: true, data })
    } catch (err) {
      parentPort?.postMessage({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  })()
}

import { Worker } from 'worker_threads'
import { existsSync } from 'fs'
import { join } from 'path'
import type { PdfWorkerTask } from '../workers/pdf.worker'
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
  readPdfBytesBase64,
  saveRenderedPdfPage,
} from '../workers/pdf.processor'

function resolvePdfWorkerScript(): string | null {
  const candidates = [
    join(__dirname, 'pdf.worker.js'),
    join(__dirname, '../workers/pdf.worker.js'),
  ]
  for (const c of candidates) {
    if (existsSync(c)) return c
  }
  return null
}

function runPdfWorker<T>(task: PdfWorkerTask): Promise<T> {
  const workerScript = resolvePdfWorkerScript()
  if (!workerScript) {
    switch (task.type) {
      case 'inspect':
        return inspectPdf(task.sourcePath) as Promise<T>
      case 'checkTools':
        return checkPdfTools() as Promise<T>
      case 'merge':
        return mergePdfs(task.sourcePaths, task.outputPath) as Promise<T>
      case 'split':
        return splitPdf(task.sourcePath, task.outputDir, task.ranges) as Promise<T>
      case 'extractPages':
        return extractPdfPages(task.sourcePath, task.outputPath, task.pages) as Promise<T>
      case 'deletePages':
        return deletePdfPages(task.sourcePath, task.outputPath, task.pages) as Promise<T>
      case 'reorderPages':
        return reorderPdfPages(task.sourcePath, task.outputPath, task.pageOrder) as Promise<T>
      case 'rotate':
        return rotatePdfPages(task.sourcePath, task.outputPath, task.angleDeg, task.pages) as Promise<T>
      case 'imagesToPdf':
        return imagesToPdf(task.params) as Promise<T>
      case 'convertPageSize':
        return convertPdfPageSize(task.params) as Promise<T>
      case 'compress':
        return compressPdf(task.params) as Promise<T>
    }
  }

  return new Promise<T>((resolve, reject) => {
    const worker = new Worker(workerScript, { workerData: task })
    let settled = false
    worker.on('message', (msg: { ok: boolean; data?: T; error?: string }) => {
      if (settled) return
      settled = true
      if (msg.ok) resolve(msg.data as T)
      else reject(new Error(msg.error ?? 'PDF worker failed'))
    })
    worker.on('error', (err) => {
      if (settled) return
      settled = true
      reject(err)
    })
    worker.on('exit', (code) => {
      if (settled) return
      settled = true
      if (code !== 0) reject(new Error(`PDF worker exited with code ${code}`))
    })
  })
}

export const pdfService = {
  inspect: (sourcePath: string) => runPdfWorker({ type: 'inspect', sourcePath }),
  checkTools: () => runPdfWorker({ type: 'checkTools' }),
  readBytesBase64: (sourcePath: string) => readPdfBytesBase64(sourcePath),
  merge: (sourcePaths: string[], outputPath: string) =>
    runPdfWorker({ type: 'merge', sourcePaths, outputPath }),
  split: (sourcePath: string, outputDir: string, ranges?: Array<{ from: number; to: number }>) =>
    runPdfWorker({ type: 'split', sourcePath, outputDir, ranges }),
  extractPages: (sourcePath: string, outputPath: string, pages: number[]) =>
    runPdfWorker({ type: 'extractPages', sourcePath, outputPath, pages }),
  deletePages: (sourcePath: string, outputPath: string, pages: number[]) =>
    runPdfWorker({ type: 'deletePages', sourcePath, outputPath, pages }),
  reorderPages: (sourcePath: string, outputPath: string, pageOrder: number[]) =>
    runPdfWorker({ type: 'reorderPages', sourcePath, outputPath, pageOrder }),
  rotate: (sourcePath: string, outputPath: string, angleDeg: 90 | 180 | 270 | -90, pages?: number[]) =>
    runPdfWorker({ type: 'rotate', sourcePath, outputPath, angleDeg, pages }),
  imagesToPdf: (params: {
    imagePaths: string[]
    outputPath: string
    pageSize: 'A4' | 'Letter' | 'fit' | 'custom'
    customWidthMm?: number
    customHeightMm?: number
    marginMm: number
  }) => runPdfWorker({ type: 'imagesToPdf', params }),
  convertPageSize: (params: {
    sourcePath: string
    outputPath: string
    pageSize: 'A4' | 'Letter' | 'custom'
    customWidthMm?: number
    customHeightMm?: number
    preserveOrientation: boolean
  }) => runPdfWorker({ type: 'convertPageSize', params }),
  compress: (params: { sourcePath: string; outputPath: string; preset: 'ebook' | 'screen' | 'printer' }) =>
    runPdfWorker({ type: 'compress', params }),
  saveRenderedPage: (params: {
    dataUrl: string
    outputPath: string
    format: 'png' | 'jpeg'
    quality: number
    dpi: number
  }) => saveRenderedPdfPage(params),
}

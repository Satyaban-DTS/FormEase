import type { Worker as TesseractWorker } from 'tesseract.js'
import { randomUUID } from 'crypto'
import type { OcrRecognizeRequest, OcrBatchRequest } from '@shared/ipc.contracts'
import type {
  OcrBatchItemResult,
  OcrBatchResult,
  OcrProgressEvent,
  OcrRecognizeResult,
} from '@shared/types/ocr.types'
import { runOfflineOcr, saveOcrTextAtomically } from '../workers/ocr.processor'
import { OcrResultRepository } from '../db/repositories'

const activeWorkers = new Map<string, TesseractWorker>()
const cancelledJobs = new Set<string>()

export const ocrService = {
  async recognize(
    request: OcrRecognizeRequest,
    onProgress?: (event: OcrProgressEvent) => void,
  ): Promise<OcrRecognizeResult> {
    const jobId = request.jobId ?? randomUUID()
    cancelledJobs.delete(jobId)

    try {
      const result = await runOfflineOcr(
        { ...request, jobId },
        {
          onWorkerCreated: (w) => activeWorkers.set(jobId, w),
          onProgress,
          isCancelled: () => cancelledJobs.has(jobId),
        },
      )

      // Privacy-preserving metadata log (extractedText is NOT persisted)
      if (request.sourcePath) {
        try {
          new OcrResultRepository().create({
            sourcePath: request.sourcePath,
            languages: request.languages.join('+'),
            characterCount: result.text.length,
            confidence: result.confidence,
            extractedText: null,
          })
        } catch {
          // Non-fatal if DB not initialized
        }
      }

      return result
    } finally {
      activeWorkers.delete(jobId)
      cancelledJobs.delete(jobId)
    }
  },

  async recognizeBatch(
    request: OcrBatchRequest,
    onProgress?: (event: OcrProgressEvent) => void,
  ): Promise<OcrBatchResult> {
    const jobId = request.jobId ?? randomUUID()
    cancelledJobs.delete(jobId)

    const results: OcrBatchItemResult[] = []
    let succeeded = 0
    let failed = 0

    try {
      for (let i = 0; i < request.sourcePaths.length; i++) {
        if (cancelledJobs.has(jobId)) {
          throw new Error('CANCELLED: Batch OCR was cancelled')
        }
        const sourcePath = request.sourcePaths[i]
        try {
          const single = await runOfflineOcr(
            {
              jobId,
              sourcePath,
              languages: request.languages,
              enhanceLowRes: request.enhanceLowRes,
            },
            {
              onWorkerCreated: (w) => activeWorkers.set(jobId, w),
              onProgress: (ev) =>
                onProgress?.({
                  ...ev,
                  fileIndex: i + 1,
                  totalFiles: request.sourcePaths.length,
                }),
              isCancelled: () => cancelledJobs.has(jobId),
            },
          )
          results.push({
            sourcePath,
            ok: true,
            text: single.text,
            confidence: single.confidence,
          })
          succeeded++
        } catch (err) {
          if (cancelledJobs.has(jobId)) throw err
          results.push({
            sourcePath,
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          })
          failed++
        } finally {
          activeWorkers.delete(jobId)
        }
      }

      return { jobId, results, succeeded, failed }
    } finally {
      activeWorkers.delete(jobId)
      cancelledJobs.delete(jobId)
    }
  },

  saveText(outputPath: string, text: string): { outputPath: string; sizeBytes: number } {
    const sizeBytes = saveOcrTextAtomically(outputPath, text)
    return { outputPath, sizeBytes }
  },

  async cancel(jobId: string): Promise<boolean> {
    cancelledJobs.add(jobId)
    const worker = activeWorkers.get(jobId)
    if (worker) {
      try {
        await worker.terminate()
      } catch {
        // Ignore terminate error
      }
      activeWorkers.delete(jobId)
      return true
    }
    return false
  },
}

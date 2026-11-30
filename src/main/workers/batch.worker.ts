import { parentPort, workerData } from 'worker_threads'
import { processBatchItem } from './batch.processor'
import type { BatchPerFileOverride, BatchPipelineConfig } from '@shared/types/batch.types'

export interface BatchWorkerTask {
  sourcePath: string
  outputPath: string
  pipeline: BatchPipelineConfig
  overrides?: BatchPerFileOverride
}

let cancelled = false

if (parentPort) {
  parentPort.on('message', (msg: { type?: string }) => {
    if (msg?.type === 'cancel') cancelled = true
  })

  const task = workerData as BatchWorkerTask

  ;(async () => {
    try {
      const data = await processBatchItem({
        ...task,
        checkCancelled: () => cancelled,
      })
      parentPort?.postMessage({ ok: true, data })
    } catch (err) {
      parentPort?.postMessage({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  })()
}

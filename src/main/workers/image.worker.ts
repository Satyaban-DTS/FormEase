import { parentPort, workerData } from 'worker_threads'
import { inspectImage, generatePreviewDataUrl, processImage } from './image.processor'
import { compressImage } from './compress.processor'
import { renderPhotoStudio } from './photoStudio.processor'
import { processSignature } from './signature.processor'
import type {
  ImageProcessRequest,
  ImageCompressRequest,
  PhotoStudioRenderRequest,
  SignatureProcessRequest,
} from '@shared/ipc.contracts'

export type ImageWorkerTask =
  | { type: 'inspect'; sourcePath: string }
  | { type: 'preview'; sourcePath: string; maxDim?: number }
  | { type: 'process'; request: ImageProcessRequest }
  | { type: 'compress'; request: ImageCompressRequest }
  | { type: 'photoStudio'; request: PhotoStudioRenderRequest }
  | { type: 'signature'; request: SignatureProcessRequest }

let cancelled = false

if (parentPort) {
  parentPort.on('message', (msg: { type?: string }) => {
    if (msg?.type === 'cancel') {
      cancelled = true
    }
  })

  const task = workerData as ImageWorkerTask

  ;(async () => {
    try {
      let data: unknown
      if (task.type === 'inspect') {
        data = await inspectImage(task.sourcePath)
      } else if (task.type === 'preview') {
        data = await generatePreviewDataUrl(task.sourcePath, task.maxDim)
      } else if (task.type === 'process') {
        data = await processImage(task.request, () => cancelled)
      } else if (task.type === 'compress') {
        data = await compressImage(task.request, () => cancelled)
      } else if (task.type === 'photoStudio') {
        data = await renderPhotoStudio(task.request, () => cancelled)
      } else if (task.type === 'signature') {
        data = await processSignature(task.request, () => cancelled)
      } else {
        throw new Error('Unknown image worker task')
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

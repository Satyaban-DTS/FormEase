import { Worker } from 'worker_threads'
import { existsSync } from 'fs'
import { join } from 'path'
import { randomUUID } from 'crypto'
import type {
  ImageProcessRequest,
  ImageCompressRequest,
  PhotoStudioRenderRequest,
  SignatureProcessRequest,
} from '@shared/ipc.contracts'
import type {
  ImageInspectResult,
  ImageProcessResult,
  ImageCompressResult,
} from '@shared/types/image.types'
import type { PhotoStudioResult } from '@shared/types/photoStudio.types'
import type { SignatureProcessResult } from '@shared/types/signature.types'
import { inspectImage, generatePreviewDataUrl, processImage } from '../workers/image.processor'
import { compressImage } from '../workers/compress.processor'
import { renderPhotoStudio } from '../workers/photoStudio.processor'
import { processSignature } from '../workers/signature.processor'
import type { ImageWorkerTask } from '../workers/image.worker'

const activeWorkers = new Map<string, Worker>()

function resolveWorkerScript(): string | null {
  const candidates = [
    join(__dirname, 'image.worker.js'),
    join(__dirname, '../workers/image.worker.js'),
  ]
  for (const c of candidates) {
    if (existsSync(c)) return c
  }
  return null
}

function runInWorker<T>(jobId: string, task: ImageWorkerTask): Promise<T> {
  const workerScript = resolveWorkerScript()
  if (!workerScript) {
    // Fallback when running under Vitest TypeScript source without compiled worker JS
    if (task.type === 'inspect') return inspectImage(task.sourcePath) as Promise<T>
    if (task.type === 'preview') return generatePreviewDataUrl(task.sourcePath, task.maxDim) as Promise<T>
    if (task.type === 'compress') return compressImage(task.request) as Promise<T>
    if (task.type === 'photoStudio') return renderPhotoStudio(task.request) as Promise<T>
    if (task.type === 'signature') return processSignature(task.request) as Promise<T>
    return processImage(task.request) as Promise<T>
  }

  return new Promise<T>((resolve, reject) => {
    const worker = new Worker(workerScript, { workerData: task })
    activeWorkers.set(jobId, worker)

    let settled = false
    const cleanup = () => {
      activeWorkers.delete(jobId)
    }

    worker.on('message', (msg: { ok: boolean; data?: T; error?: string }) => {
      if (settled) return
      settled = true
      cleanup()
      if (msg.ok) {
        resolve(msg.data as T)
      } else {
        reject(new Error(msg.error ?? 'Worker processing failed'))
      }
    })

    worker.on('error', (err) => {
      if (settled) return
      settled = true
      cleanup()
      reject(err)
    })

    worker.on('exit', (code) => {
      if (settled) return
      settled = true
      cleanup()
      if (code !== 0) {
        reject(new Error(`CANCELLED: Worker exited with code ${code}`))
      }
    })
  })
}

export class ImageService {
  async inspect(sourcePath: string): Promise<ImageInspectResult> {
    return runInWorker<ImageInspectResult>(randomUUID(), { type: 'inspect', sourcePath })
  }

  async previewDataUrl(sourcePath: string, maxDim = 900): Promise<string> {
    return runInWorker<string>(randomUUID(), { type: 'preview', sourcePath, maxDim })
  }

  async process(request: ImageProcessRequest): Promise<ImageProcessResult> {
    const jobId = request.jobId ?? randomUUID()
    return runInWorker<ImageProcessResult>(jobId, {
      type: 'process',
      request: { ...request, jobId },
    })
  }

  async compress(request: ImageCompressRequest): Promise<ImageCompressResult> {
    const jobId = request.jobId ?? randomUUID()
    return runInWorker<ImageCompressResult>(jobId, {
      type: 'compress',
      request: { ...request, jobId },
    })
  }

  async renderPhotoStudio(request: PhotoStudioRenderRequest): Promise<PhotoStudioResult> {
    const jobId = request.jobId ?? randomUUID()
    return runInWorker<PhotoStudioResult>(jobId, {
      type: 'photoStudio',
      request: { ...request, jobId },
    })
  }

  async processSignature(request: SignatureProcessRequest): Promise<SignatureProcessResult> {
    const jobId = request.jobId ?? randomUUID()
    return runInWorker<SignatureProcessResult>(jobId, {
      type: 'signature',
      request: { ...request, jobId },
    })
  }

  async cancel(jobId: string): Promise<boolean> {
    const worker = activeWorkers.get(jobId)
    if (!worker) return false
    worker.postMessage({ type: 'cancel' })
    await worker.terminate()
    activeWorkers.delete(jobId)
    return true
  }
}

export const imageService = new ImageService()

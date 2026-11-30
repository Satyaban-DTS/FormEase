import { existsSync, mkdirSync, renameSync, statSync, writeFileSync } from 'fs'
import { basename, dirname, join } from 'path'
import { cpus, freemem } from 'os'
import { randomUUID } from 'crypto'
import { Worker } from 'worker_threads'
import type { BatchStartRequest } from '@shared/ipc.contracts'
import type {
  BatchJobStatus,
  BatchJobSummary,
  BatchPipelineConfig,
  BatchProgressEvent,
  BatchQueueItem,
} from '@shared/types/batch.types'
import { processBatchItem, resolveCollisionFreeOutputPath } from '../workers/batch.processor'
import { ProcessingJobRepository } from '../db/repositories/job.repository'
import log from 'electron-log'

const LOW_MEMORY_THRESHOLD_BYTES = 300 * 1024 * 1024

interface BatchJobState {
  jobId: string
  dbJobId?: string
  status: BatchJobStatus
  outputDir: string
  requestedConcurrency: number
  pipeline: BatchPipelineConfig
  items: BatchQueueItem[]
  reservedPaths: Set<string>
  activeWorkers: Map<string, Worker>
  activeInProcess: Set<string>
  startedAt: string
  completedAt?: string
  onProgress?: (event: BatchProgressEvent) => void
}

function escapeCsv(val: string | number | undefined): string {
  const s = val === undefined ? '' : String(val)
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`
  }
  return s
}

export class BatchService {
  private jobs = new Map<string, BatchJobState>()

  private tryCreateDbJob(totalItems: number, params: Record<string, unknown>): string | undefined {
    try {
      const repo = new ProcessingJobRepository()
      const row = repo.create({
        jobType: 'batch',
        totalItems,
        params,
      })
      repo.updateProgress(row.id, { status: 'running' })
      return row.id
    } catch {
      return undefined
    }
  }

  private tryUpdateDbJob(job: BatchJobState): void {
    if (!job.dbJobId) return
    try {
      const repo = new ProcessingJobRepository()
      const { completed, failed } = this.countStatuses(job.items)
      const dbStatus =
        job.status === 'completed'
          ? 'completed'
          : job.status === 'cancelled'
            ? 'cancelled'
            : 'running'
      repo.updateProgress(job.dbJobId, {
        status: dbStatus,
        completedItems: completed,
        failedItems: failed,
      })
    } catch {
      // Non-fatal in environments without initialized SQLite
    }
  }

  private countStatuses(items: BatchQueueItem[]): {
    completed: number
    failed: number
    cancelled: number
  } {
    let completed = 0
    let failed = 0
    let cancelled = 0
    for (const item of items) {
      if (item.status === 'completed') completed++
      else if (item.status === 'error') failed++
      else if (item.status === 'cancelled') cancelled++
    }
    return { completed, failed, cancelled }
  }

  private toSummary(job: BatchJobState): BatchJobSummary {
    const { completed, failed, cancelled } = this.countStatuses(job.items)
    return {
      jobId: job.jobId,
      status: job.status,
      outputDir: job.outputDir,
      total: job.items.length,
      completed,
      failed,
      cancelled,
      startedAt: job.startedAt,
      completedAt: job.completedAt,
      items: job.items.map((i) => ({ ...i })),
    }
  }

  private emitProgress(job: BatchJobState, item: BatchQueueItem): void {
    if (!job.onProgress) return
    const { completed, failed, cancelled } = this.countStatuses(job.items)
    job.onProgress({
      jobId: job.jobId,
      jobStatus: job.status,
      total: job.items.length,
      completed,
      failed,
      cancelled,
      item: { ...item },
    })
  }

  private getEffectiveConcurrency(requested: number): number {
    const cpuCap = Math.max(1, cpus().length - 1)
    const maxAllowed = Math.min(requested, cpuCap, 4)
    if (freemem() < LOW_MEMORY_THRESHOLD_BYTES) {
      return 1
    }
    return Math.max(1, maxAllowed)
  }

  start(
    req: BatchStartRequest,
    onProgress?: (event: BatchProgressEvent) => void,
  ): BatchJobSummary {
    mkdirSync(req.outputDir, { recursive: true })

    const jobId = req.jobId ?? randomUUID()
    const reservedPaths = new Set<string>()

    const items: BatchQueueItem[] = req.items.map((entry, idx) => {
      let originalSizeBytes = 0
      try {
        originalSizeBytes = statSync(entry.sourcePath).size
      } catch {
        originalSizeBytes = 0
      }

      const targetOutputPath = resolveCollisionFreeOutputPath(
        req.outputDir,
        entry.sourcePath,
        idx,
        req.pipeline,
        entry.overrides,
        reservedPaths,
      )

      return {
        id: entry.id,
        sourcePath: entry.sourcePath,
        fileName: basename(entry.sourcePath),
        originalSizeBytes,
        status: 'pending',
        progress: 0,
        outputPath: targetOutputPath,
        targetKb: entry.overrides?.targetKb ?? req.pipeline.compress.targetKb,
        overrides: entry.overrides,
      }
    })

    const dbJobId = this.tryCreateDbJob(items.length, {
      outputDir: req.outputDir,
      concurrency: req.concurrency,
      format: req.pipeline.format,
    })

    const job: BatchJobState = {
      jobId,
      dbJobId,
      status: 'running',
      outputDir: req.outputDir,
      requestedConcurrency: req.concurrency,
      pipeline: req.pipeline,
      items,
      reservedPaths,
      activeWorkers: new Map(),
      activeInProcess: new Set(),
      startedAt: new Date().toISOString(),
      onProgress,
    }

    this.jobs.set(jobId, job)
    this.scheduleNext(job)
    return this.toSummary(job)
  }

  private scheduleNext(job: BatchJobState): void {
    if (job.status === 'paused') return

    if (job.status === 'cancelled') {
      this.finalizeIfDone(job)
      return
    }

    const limit = this.getEffectiveConcurrency(job.requestedConcurrency)

    while (
      job.status === 'running' &&
      job.activeWorkers.size + job.activeInProcess.size < limit
    ) {
      const nextItem = job.items.find((item) => item.status === 'pending')
      if (!nextItem) break
      this.dispatchItem(job, nextItem)
    }

    this.finalizeIfDone(job)
  }

  private finalizeIfDone(job: BatchJobState): void {
    if (job.activeWorkers.size > 0 || job.activeInProcess.size > 0) return
    if (job.status === 'paused') return

    const hasPending = job.items.some((i) => i.status === 'pending')
    if (hasPending && job.status === 'running') return

    if (job.status !== 'cancelled') {
      job.status = 'completed'
    }
    job.completedAt = new Date().toISOString()
    this.tryUpdateDbJob(job)

    const lastItem = job.items[job.items.length - 1]
    if (lastItem) {
      this.emitProgress(job, lastItem)
    }
  }

  private dispatchItem(job: BatchJobState, item: BatchQueueItem): void {
    item.status = 'processing'
    item.progress = 15
    item.error = undefined
    this.emitProgress(job, item)

    const outputPath = item.outputPath!
    const workerPath = join(__dirname, 'batch.worker.js')

    if (existsSync(workerPath)) {
      const worker = new Worker(workerPath, {
        workerData: {
          sourcePath: item.sourcePath,
          outputPath,
          pipeline: job.pipeline,
          overrides: item.overrides,
        },
      })

      job.activeWorkers.set(item.id, worker)

      let settled = false
      const settle = (ok: boolean, data?: { outputPath: string; outputSizeBytes: number }, error?: string) => {
        if (settled) return
        settled = true
        job.activeWorkers.delete(item.id)

        if (ok && data) {
          item.status = 'completed'
          item.progress = 100
          item.outputPath = data.outputPath
          item.outputSizeBytes = data.outputSizeBytes
          item.error = undefined
        } else if (job.status === 'cancelled' || error?.toLowerCase().includes('cancelled')) {
          item.status = 'cancelled'
          item.progress = 0
          item.error = 'Cancelled'
        } else {
          item.status = 'error'
          item.progress = 0
          item.error = error || 'Unknown batch processing error'
          log.warn('Batch item failed', { jobId: job.jobId, file: item.fileName, error: item.error })
        }

        this.tryUpdateDbJob(job)
        this.emitProgress(job, item)
        this.scheduleNext(job)
      }

      worker.on('message', (msg: { ok: boolean; data?: { outputPath: string; outputSizeBytes: number }; error?: string }) => {
        settle(msg.ok, msg.data, msg.error)
        void worker.terminate()
      })

      worker.on('error', (err) => {
        settle(false, undefined, err instanceof Error ? err.message : String(err))
      })

      worker.on('exit', (code) => {
        if (!settled && code !== 0) {
          settle(false, undefined, `Worker exited with code ${code}`)
        }
      })
    } else {
      // Fallback for Vitest / ts-node where compiled batch.worker.js is absent
      job.activeInProcess.add(item.id)
      processBatchItem({
        sourcePath: item.sourcePath,
        outputPath,
        pipeline: job.pipeline,
        overrides: item.overrides,
        checkCancelled: () => job.status === 'cancelled',
      })
        .then((data) => {
          job.activeInProcess.delete(item.id)
          item.status = 'completed'
          item.progress = 100
          item.outputPath = data.outputPath
          item.outputSizeBytes = data.outputSizeBytes
          item.error = undefined
          this.tryUpdateDbJob(job)
          this.emitProgress(job, item)
          this.scheduleNext(job)
        })
        .catch((err) => {
          job.activeInProcess.delete(item.id)
          const errMsg = err instanceof Error ? err.message : String(err)
          if (job.status === 'cancelled' || errMsg.toLowerCase().includes('cancelled')) {
            item.status = 'cancelled'
            item.progress = 0
            item.error = 'Cancelled'
          } else {
            item.status = 'error'
            item.progress = 0
            item.error = errMsg
            log.warn('Batch item failed', { jobId: job.jobId, file: item.fileName, error: errMsg })
          }
          this.tryUpdateDbJob(job)
          this.emitProgress(job, item)
          this.scheduleNext(job)
        })
    }
  }

  pause(jobId: string): BatchJobSummary {
    const job = this.jobs.get(jobId)
    if (!job) throw new Error(`Batch job not found: ${jobId}`)
    if (job.status === 'running') {
      job.status = 'paused'
      const lastItem = job.items.find((i) => i.status === 'processing') ?? job.items[0]
      if (lastItem) this.emitProgress(job, lastItem)
    }
    return this.toSummary(job)
  }

  resume(jobId: string): BatchJobSummary {
    const job = this.jobs.get(jobId)
    if (!job) throw new Error(`Batch job not found: ${jobId}`)
    if (job.status === 'paused') {
      job.status = 'running'
      this.scheduleNext(job)
    }
    return this.toSummary(job)
  }

  cancel(jobId: string): BatchJobSummary {
    const job = this.jobs.get(jobId)
    if (!job) throw new Error(`Batch job not found: ${jobId}`)

    job.status = 'cancelled'
    for (const worker of job.activeWorkers.values()) {
      worker.postMessage({ type: 'cancel' })
    }

    for (const item of job.items) {
      if (item.status === 'pending') {
        item.status = 'cancelled'
        item.progress = 0
        item.error = 'Cancelled'
        this.emitProgress(job, item)
      }
    }

    this.finalizeIfDone(job)
    return this.toSummary(job)
  }

  retryFailed(jobId: string): BatchJobSummary {
    const job = this.jobs.get(jobId)
    if (!job) throw new Error(`Batch job not found: ${jobId}`)

    let retriedCount = 0
    for (const item of job.items) {
      if (item.status === 'error') {
        item.status = 'pending'
        item.progress = 0
        item.error = undefined
        retriedCount++
      }
    }

    if (retriedCount > 0) {
      job.status = 'running'
      job.completedAt = undefined
      this.scheduleNext(job)
    }

    return this.toSummary(job)
  }

  getStatus(jobId: string): BatchJobSummary {
    const job = this.jobs.get(jobId)
    if (!job) throw new Error(`Batch job not found: ${jobId}`)
    return this.toSummary(job)
  }

  exportReport(
    jobId: string,
    outputPath: string,
    format: 'json' | 'csv',
  ): { outputPath: string; format: 'json' | 'csv' } {
    const summary = this.getStatus(jobId)
    mkdirSync(dirname(outputPath), { recursive: true })

    let content: string
    if (format === 'csv') {
      const headers = [
        'id',
        'fileName',
        'sourcePath',
        'status',
        'originalSizeBytes',
        'outputSizeBytes',
        'targetKb',
        'outputPath',
        'error',
      ]
      const rows = summary.items.map((item) =>
        [
          escapeCsv(item.id),
          escapeCsv(item.fileName),
          escapeCsv(item.sourcePath),
          escapeCsv(item.status),
          escapeCsv(item.originalSizeBytes),
          escapeCsv(item.outputSizeBytes),
          escapeCsv(item.targetKb),
          escapeCsv(item.outputPath),
          escapeCsv(item.error),
        ].join(','),
      )
      content = [headers.join(','), ...rows].join('\n')
    } else {
      content = JSON.stringify(summary, null, 2)
    }

    const tmpPath = `${outputPath}.tmp-${randomUUID()}`
    writeFileSync(tmpPath, content, 'utf-8')
    renameSync(tmpPath, outputPath)
    return { outputPath, format }
  }
}

export const batchService = new BatchService()

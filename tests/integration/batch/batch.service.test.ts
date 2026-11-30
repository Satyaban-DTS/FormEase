import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { randomUUID } from 'crypto'
import sharp from 'sharp'
import { BatchService } from '../../../src/main/services/batch.service'
import type { BatchJobSummary, BatchPipelineConfig } from '../../../src/shared/types/batch.types'

async function waitForJob(
  service: BatchService,
  jobId: string,
  targetStatuses: Array<BatchJobSummary['status']>,
  timeoutMs = 30000,
): Promise<BatchJobSummary> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const summary = service.getStatus(jobId)
    if (targetStatuses.includes(summary.status)) {
      return summary
    }
    await new Promise((r) => setTimeout(r, 40))
  }
  throw new Error(`Timed out waiting for job ${jobId}`)
}

const BASE_PIPELINE: BatchPipelineConfig = {
  resize: {
    enabled: true,
    mode: 'px',
    width: 120,
    height: 150,
    dpi: 300,
    maintainAspect: false,
  },
  compress: {
    enabled: true,
    mode: 'maxSize',
    quality: 85,
    minQuality: 50,
    targetKb: 40,
    allowDimensionReduction: false,
  },
  border: {
    enabled: true,
    thicknessPx: 2,
    colour: '#000000',
  },
  format: 'jpeg',
  rename: {
    mode: 'sequence',
    prefix: '',
    suffix: '',
    baseName: 'candidate',
    startIndex: 1,
  },
}

describe('BatchService integration', () => {
  const testRoot = join(tmpdir(), `formease-batch-test-${randomUUID()}`)
  const sourceDir = join(testRoot, 'sources')
  let sampleImagePath = ''

  beforeAll(async () => {
    mkdirSync(sourceDir, { recursive: true })
    sampleImagePath = join(sourceDir, 'base.png')
    await sharp({
      create: {
        width: 240,
        height: 300,
        channels: 3,
        background: { r: 210, g: 225, b: 245 },
      },
    })
      .png()
      .toFile(sampleImagePath)
  })

  afterAll(() => {
    rmSync(testRoot, { recursive: true, force: true })
  })

  it('processes 50 images with resize, border, compression, sequence renaming, and collision-free paths', async () => {
    const service = new BatchService()
    const batchInDir = join(testRoot, 'in-50')
    const outDir = join(testRoot, 'out-50')
    mkdirSync(batchInDir, { recursive: true })

    const baseBuf = readFileSync(sampleImagePath)
    const items = Array.from({ length: 50 }, (_, idx) => {
      const src = join(batchInDir, `photo_${idx + 1}.png`)
      writeFileSync(src, baseBuf)
      return { id: `item-${idx}`, sourcePath: src }
    })

    const startSummary = service.start({
      outputDir: outDir,
      concurrency: 3,
      pipeline: BASE_PIPELINE,
      items,
    })

    const finalSummary = await waitForJob(service, startSummary.jobId, ['completed'], 45000)

    expect(finalSummary.total).toBe(50)
    expect(finalSummary.completed).toBe(50)
    expect(finalSummary.failed).toBe(0)

    const outputPaths = new Set(finalSummary.items.map((i) => i.outputPath))
    expect(outputPaths.size).toBe(50)
    for (const item of finalSummary.items) {
      expect(item.status).toBe('completed')
      expect(item.outputPath && existsSync(item.outputPath)).toBe(true)
      expect((item.outputSizeBytes ?? 0) <= 40 * 1024).toBe(true)
    }

    // Export JSON and CSV reports
    const jsonReport = join(testRoot, 'report.json')
    const csvReport = join(testRoot, 'report.csv')
    service.exportReport(startSummary.jobId, jsonReport, 'json')
    service.exportReport(startSummary.jobId, csvReport, 'csv')

    expect(existsSync(jsonReport)).toBe(true)
    expect(existsSync(csvReport)).toBe(true)
    const parsedJson = JSON.parse(readFileSync(jsonReport, 'utf-8')) as BatchJobSummary
    expect(parsedJson.completed).toBe(50)
    const csvLines = readFileSync(csvReport, 'utf-8').trim().split('\n')
    expect(csvLines.length).toBe(51)
  }, 45000)

  it('continues queue when individual files fail and supports retryFailed', async () => {
    const service = new BatchService()
    const outDir = join(testRoot, 'out-recovery')
    const badFile = join(testRoot, 'corrupt-or-missing.png')
    writeFileSync(badFile, 'not-an-image')

    const startSummary = service.start({
      outputDir: outDir,
      concurrency: 2,
      pipeline: {
        ...BASE_PIPELINE,
        rename: { mode: 'keep', prefix: '', suffix: '', baseName: 'img', startIndex: 1 },
      },
      items: [
        { id: 'good-1', sourcePath: sampleImagePath },
        { id: 'bad-1', sourcePath: badFile },
        { id: 'good-2', sourcePath: sampleImagePath, overrides: { customName: 'good-copy' } },
      ],
    })

    const finished = await waitForJob(service, startSummary.jobId, ['completed'])
    expect(finished.completed).toBe(2)
    expect(finished.failed).toBe(1)

    const failedItem = finished.items.find((i) => i.id === 'bad-1')
    expect(failedItem?.status).toBe('error')
    expect(failedItem?.error).toBeTruthy()

    // Fix the corrupt file and retry failed
    writeFileSync(badFile, readFileSync(sampleImagePath))
    service.retryFailed(startSummary.jobId)
    const retried = await waitForJob(service, startSummary.jobId, ['completed'])
    expect(retried.completed).toBe(3)
    expect(retried.failed).toBe(0)
  })

  it('supports pause, resume, and cancel', async () => {
    const service = new BatchService()
    const outDir = join(testRoot, 'out-controls')
    const items = Array.from({ length: 8 }, (_, idx) => ({
      id: `ctrl-${idx}`,
      sourcePath: sampleImagePath,
      overrides: { customName: `ctrl-${idx}` },
    }))

    const started = service.start({
      outputDir: outDir,
      concurrency: 1,
      pipeline: BASE_PIPELINE,
      items,
    })

    const paused = service.pause(started.jobId)
    expect(paused.status).toBe('paused')

    const resumed = service.resume(started.jobId)
    expect(resumed.status === 'running' || resumed.status === 'completed').toBe(true)

    const cancelled = service.cancel(started.jobId)
    expect(cancelled.status).toBe('cancelled')
  })
})

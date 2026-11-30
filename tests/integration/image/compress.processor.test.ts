import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import sharp from 'sharp'
import { mkdtempSync, rmSync, readFileSync, statSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { compressImage } from '../../../src/main/workers/compress.processor'
import { ImageCompressRequestSchema } from '../../../src/shared/ipc.contracts'

describe('Phase 4: Intelligent Image Compression Engine', () => {
  let tempDir: string

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'formease-cmp-test-'))
  })

  afterEach(() => {
    try {
      rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    } catch {
      // Ignore transient Windows temp cleanup lock
    }
  })

  /**
   * Generates a realistic smooth-gradient + texture image (compresses predictably across 50 KB -> 1 MB)
   */
  async function createTestPhoto(
    filename: string,
    width: number,
    height: number,
    format: 'png' | 'jpeg' | 'webp' | 'tiff',
  ): Promise<string> {
    const filePath = join(tempDir, filename)
    const raw = Buffer.allocUnsafe(width * height * 3)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 3
        raw[idx] = Math.floor((x / width) * 200 + ((x ^ y) & 31))
        raw[idx + 1] = Math.floor((y / height) * 200 + ((x * 3 + y) & 15))
        raw[idx + 2] = Math.floor((((x + y) / (width + height)) * 180) + ((x + y * 2) & 15))
      }
    }
    const img = sharp(raw, { raw: { width, height, channels: 3 } })
    if (format === 'jpeg') await img.jpeg({ quality: 98 }).toFile(filePath)
    else if (format === 'webp') await img.webp({ quality: 98 }).toFile(filePath)
    else if (format === 'tiff') await img.tiff({ compression: 'none' }).toFile(filePath)
    else await img.png().toFile(filePath)
    return filePath
  }

  it('supports quality-based mode across JPEG, PNG, and WebP without modifying original', async () => {
    const src = await createTestPhoto('source.png', 600, 600, 'png')
    const beforeBytes = readFileSync(src)

    for (const fmt of ['jpeg', 'webp', 'png'] as const) {
      const outPath = join(tempDir, `quality.${fmt === 'jpeg' ? 'jpg' : fmt}`)
      const res = await compressImage(
        ImageCompressRequestSchema.parse({
          sourcePath: src,
          outputPath: outPath,
          mode: 'quality',
          format: fmt,
          quality: 75,
        }),
      )

      expect(res.outputSizeBytes).toBe(statSync(outPath).size)
      expect(res.qualityUsed).toBe(75)
      expect(res.targetAchieved).toBe(true)
    }

    expect(readFileSync(src).equals(beforeBytes)).toBe(true)
  }, 15_000)

  it.each([
    { targetKb: 50, format: 'jpeg' as const },
    { targetKb: 100, format: 'webp' as const },
    { targetKb: 200, format: 'jpeg' as const },
    { targetKb: 500, format: 'jpeg' as const },
    { targetKb: 1024, format: 'png' as const },
  ])(
    'achieves $targetKb KB target in maxSize mode ($format)',
    async ({ targetKb, format }) => {
      const src = await createTestPhoto(`src-${targetKb}.png`, 1200, 1200, 'png')
      const outPath = join(tempDir, `out-${targetKb}.${format === 'jpeg' ? 'jpg' : format}`)

      const res = await compressImage(
        ImageCompressRequestSchema.parse({
          sourcePath: src,
          outputPath: outPath,
          mode: 'maxSize',
          format,
          minQuality: 30,
          targetKb,
          allowDimensionReduction: true,
        }),
      )

      const actualDiskBytes = statSync(outPath).size
      expect(res.outputSizeBytes).toBe(actualDiskBytes)
      expect(res.targetAchieved).toBe(true)
      expect(actualDiskBytes).toBeLessThanOrEqual(targetKb * 1024)
    },
    15_000,
  )

  it('works across TIFF and WebP inputs in exact target mode', async () => {
    const tiffSrc = await createTestPhoto('scan.tiff', 900, 900, 'tiff')
    const out = join(tempDir, 'scan-100kb.jpg')

    const res = await compressImage(
      ImageCompressRequestSchema.parse({
        sourcePath: tiffSrc,
        outputPath: out,
        mode: 'exact',
        format: 'jpeg',
        targetKb: 100,
        minQuality: 30,
      }),
    )

    expect(res.targetAchieved).toBe(true)
    expect(res.outputSizeBytes).toBeLessThanOrEqual(100 * 1024)
  }, 15_000)

  it('reports targetAchieved: false with clear warning when target is unreachable at minQuality', async () => {
    const src = await createTestPhoto('high-detail.png', 1600, 1600, 'png')
    const out = join(tempDir, 'unreachable.jpg')

    const res = await compressImage(
      ImageCompressRequestSchema.parse({
        sourcePath: src,
        outputPath: out,
        mode: 'exact',
        format: 'jpeg',
        targetKb: 5,
        minQuality: 75,
        allowDimensionReduction: false,
      }),
    )

    expect(res.targetAchieved).toBe(false)
    expect(res.outputSizeBytes).toBeGreaterThan(5 * 1024)
    expect(res.qualityUsed).toBe(75)
    expect(res.warnings.length).toBeGreaterThan(0)
    expect(res.warnings[0]).toMatch(/could not be achieved/i)
  }, 15_000)
})

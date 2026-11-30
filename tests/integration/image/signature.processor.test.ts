import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import sharp from 'sharp'
import { mkdtempSync, rmSync, readFileSync, statSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { processSignature } from '../../../src/main/workers/signature.processor'
import { SignatureProcessRequestSchema } from '../../../src/shared/ipc.contracts'

describe('Phase 6: Signature & Background Processing', () => {
  let tempDir: string

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'formease-sig-test-'))
  })

  afterEach(() => {
    try {
      rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    } catch {
      // Ignore transient Windows temp cleanup lock
    }
  })

  async function createSignatureScan(
    filename: string,
    width: number,
    height: number,
    opts: { bgValue: number; inkValue: number; noise?: boolean },
  ): Promise<string> {
    const filePath = join(tempDir, filename)
    const raw = Buffer.alloc(width * height * 3)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 3
        // Draw a diagonal + horizontal signature stroke in the middle
        const inStroke =
          x >= 60 &&
          x <= width - 60 &&
          (Math.abs(y - Math.floor(height / 2 + Math.sin(x / 18) * 18)) <= 3)
        let val = inStroke ? opts.inkValue : opts.bgValue
        if (opts.noise && !inStroke && (x * 17 + y * 31) % 97 === 0) {
          val = Math.max(0, opts.bgValue - 60) // salt-and-pepper scan specks
        }
        raw[idx] = val
        raw[idx + 1] = val
        raw[idx + 2] = val
      }
    }
    await sharp(raw, { raw: { width, height, channels: 3 } }).png().toFile(filePath)
    return filePath
  }

  it('processes light and dark signatures, auto-trims blank margins, and preserves strokes', async () => {
    const lightScan = await createSignatureScan('light-sig.png', 400, 200, {
      bgValue: 245,
      inkValue: 130,
    })
    const darkScan = await createSignatureScan('dark-sig.png', 400, 200, {
      bgValue: 210,
      inkValue: 20,
    })

    const lightBefore = readFileSync(lightScan)
    const lightOut = join(tempDir, 'light-clean.png')
    const darkOut = join(tempDir, 'dark-clean.png')

    const lightRes = await processSignature(
      SignatureProcessRequestSchema.parse({
        sourcePath: lightScan,
        outputPath: lightOut,
        autoTrim: true,
        trimMarginPx: 6,
        backgroundMode: 'white',
        format: 'png',
      }),
    )

    expect(lightRes.trimmed).toBe(true)
    expect(lightRes.widthPx).toBeLessThan(400)
    expect(lightRes.heightPx).toBeLessThan(200)
    expect(readFileSync(lightScan).equals(lightBefore)).toBe(true)

    const darkRes = await processSignature(
      SignatureProcessRequestSchema.parse({
        sourcePath: darkScan,
        outputPath: darkOut,
        autoTrim: true,
        inkThickness: 1,
        backgroundMode: 'white',
        format: 'jpeg',
      }),
    )

    expect(darkRes.fileSizeBytes).toBe(statSync(darkOut).size)
    expect(darkRes.hasAlpha).toBe(false)
  })

  it('reduces noise on noisy scans and supports transparent PNG output', async () => {
    const noisyScan = await createSignatureScan('noisy.png', 360, 160, {
      bgValue: 240,
      inkValue: 35,
      noise: true,
    })
    const out = join(tempDir, 'transparent-sig.png')

    const res = await processSignature(
      SignatureProcessRequestSchema.parse({
        sourcePath: noisyScan,
        outputPath: out,
        noiseReduction: true,
        backgroundMode: 'transparent',
        format: 'png',
      }),
    )

    expect(res.hasAlpha).toBe(true)
    const meta = await sharp(out).metadata()
    expect(meta.hasAlpha).toBe(true)
  })

  it('handles low-resolution signatures, resizing, targetKb compression, and light-blue background', async () => {
    const lowRes = await createSignatureScan('lowres.png', 160, 60, {
      bgValue: 235,
      inkValue: 40,
    })
    const out = join(tempDir, 'portal-sig.jpg')

    const res = await processSignature(
      SignatureProcessRequestSchema.parse({
        sourcePath: lowRes,
        outputPath: out,
        backgroundMode: 'light-blue',
        widthPx: 300,
        heightPx: 100,
        format: 'jpeg',
        targetKb: 20,
      }),
    )

    expect(res.widthPx).toBe(300)
    expect(res.heightPx).toBe(100)
    expect(res.targetKbAchieved).toBe(true)
    expect(res.fileSizeBytes).toBeLessThanOrEqual(20 * 1024)
  })

  it('supports offline background segmentation with custom background colour', async () => {
    const studioImg = await createSignatureScan('studio.png', 300, 150, {
      bgValue: 220,
      inkValue: 30,
    })
    const out = join(tempDir, 'custom-bg.png')

    const res = await processSignature(
      SignatureProcessRequestSchema.parse({
        sourcePath: studioImg,
        outputPath: out,
        offlineSegmentation: true,
        backgroundMode: 'custom',
        customBackgroundColour: '#EEF2FF',
        format: 'png',
      }),
    )

    expect(res.fileSizeBytes).toBeGreaterThan(0)
  })
})

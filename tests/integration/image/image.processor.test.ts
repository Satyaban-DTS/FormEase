import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import sharp from 'sharp'
import { mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { inspectImage, processImage } from '../../../src/main/workers/image.processor'
import { ImageProcessRequestSchema } from '../../../src/shared/ipc.contracts'

describe('Phase 3: Sharp Image Processing Engine', () => {
  let tempDir: string

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'formease-img-test-'))
  })

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  })

  async function createSampleImage(
    filename: string,
    width: number,
    height: number,
    options: { alpha?: boolean; orientation?: number; format?: 'png' | 'jpeg' } = {},
  ): Promise<string> {
    const filePath = join(tempDir, filename)
    const channels = options.alpha ? 4 : 3
    const raw = Buffer.alloc(width * height * channels, 128)
    if (options.alpha) {
      // Make top-left pixel semi-transparent
      raw[3] = 0
    }
    let img = sharp(raw, { raw: { width, height, channels } })
    if (options.orientation) {
      img = img.withMetadata({ orientation: options.orientation })
    }
    if (options.format === 'jpeg') {
      await img.jpeg({ quality: 90 }).toFile(filePath)
    } else {
      await img.png().toFile(filePath)
    }
    return filePath
  }

  it('inspects image metadata including EXIF orientation correction', async () => {
    const src = await createSampleImage('oriented.jpg', 400, 200, {
      format: 'jpeg',
      orientation: 6, // 90 deg CW -> effective 200x400
    })

    const info = await inspectImage(src)
    expect(info.widthPx).toBe(400)
    expect(info.heightPx).toBe(200)
    expect(info.effectiveWidthPx).toBe(200)
    expect(info.effectiveHeightPx).toBe(400)
    expect(info.orientation).toBe(6)
    expect(info.fileSizeBytes).toBeGreaterThan(0)
  })

  it('resizes by pixels, millimetres, inches, and percentage with exact dimensions', async () => {
    const src = await createSampleImage('base.png', 1000, 1000)

    // 1. Pixels (unlocked aspect)
    const pxOut = join(tempDir, 'out-px.jpg')
    const pxRes = await processImage(
      ImageProcessRequestSchema.parse({
        sourcePath: src,
        outputPath: pxOut,
        format: 'jpeg',
        resize: { mode: 'px', width: 320, height: 240, dpi: 300, maintainAspect: false },
      }),
    )
    expect(pxRes.widthPx).toBe(320)
    expect(pxRes.heightPx).toBe(240)
    expect(pxRes.fileSizeBytes).toBeGreaterThan(0)

    // 2. Millimetres: 35x45 mm at 300 DPI = 413x531 px
    const mmOut = join(tempDir, 'out-mm.jpg')
    const mmRes = await processImage(
      ImageProcessRequestSchema.parse({
        sourcePath: src,
        outputPath: mmOut,
        format: 'jpeg',
        dpi: 300,
        resize: { mode: 'mm', width: 35, height: 45, dpi: 300, maintainAspect: false },
      }),
    )
    expect(mmRes.widthPx).toBe(413)
    expect(mmRes.heightPx).toBe(531)
    expect(mmRes.dpi).toBe(300)

    const mmMeta = await sharp(mmOut).metadata()
    expect(mmMeta.density).toBe(300)

    // 3. Inches: 2x2 inch at 300 DPI = 600x600 px
    const inOut = join(tempDir, 'out-in.png')
    const inRes = await processImage(
      ImageProcessRequestSchema.parse({
        sourcePath: src,
        outputPath: inOut,
        format: 'png',
        resize: { mode: 'inch', width: 2, height: 2, dpi: 300, maintainAspect: true },
      }),
    )
    expect(inRes.widthPx).toBe(600)
    expect(inRes.heightPx).toBe(600)

    // 4. Percentage: 50% of 1000x1000 = 500x500
    const pctOut = join(tempDir, 'out-pct.webp')
    const pctRes = await processImage(
      ImageProcessRequestSchema.parse({
        sourcePath: src,
        outputPath: pctOut,
        format: 'webp',
        resize: { mode: 'percent', percent: 50, dpi: 150, maintainAspect: true },
      }),
    )
    expect(pctRes.widthPx).toBe(500)
    expect(pctRes.heightPx).toBe(500)
  })

  it('maintains aspect ratio when locked', async () => {
    const src = await createSampleImage('rect.png', 800, 400) // 2:1
    const out = join(tempDir, 'aspect.png')
    const res = await processImage(
      ImageProcessRequestSchema.parse({
        sourcePath: src,
        outputPath: out,
        format: 'png',
        resize: { mode: 'px', width: 400, height: 400, dpi: 300, maintainAspect: true },
      }),
    )
    expect(res.widthPx).toBe(400)
    expect(res.heightPx).toBe(200)
  })

  it('preserves transparency in PNG, WebP, and 32-bit BMP', async () => {
    const src = await createSampleImage('alpha.png', 120, 80, { alpha: true })

    const pngOut = join(tempDir, 'alpha-out.png')
    await processImage(
      ImageProcessRequestSchema.parse({ sourcePath: src, outputPath: pngOut, format: 'png' }),
    )
    const pngInfo = await inspectImage(pngOut)
    expect(pngInfo.hasAlpha).toBe(true)

    const webpOut = join(tempDir, 'alpha-out.webp')
    await processImage(
      ImageProcessRequestSchema.parse({ sourcePath: src, outputPath: webpOut, format: 'webp' }),
    )
    const webpInfo = await inspectImage(webpOut)
    expect(webpInfo.hasAlpha).toBe(true)

    const bmpOut = join(tempDir, 'alpha-out.bmp')
    const bmpRes = await processImage(
      ImageProcessRequestSchema.parse({ sourcePath: src, outputPath: bmpOut, format: 'bmp' }),
    )
    expect(bmpRes.format).toBe('bmp')
    expect(bmpRes.widthPx).toBe(120)
    expect(bmpRes.heightPx).toBe(80)

    // Re-inspect the exported BMP
    const bmpInfo = await inspectImage(bmpOut)
    expect(bmpInfo.format).toBe('bmp')
    expect(bmpInfo.widthPx).toBe(120)
    expect(bmpInfo.heightPx).toBe(80)
  })

  it('supports TIFF conversion, crop, rotation, flip, and grayscale', async () => {
    const src = await createSampleImage('transform.png', 300, 200)
    const out = join(tempDir, 'transformed.tiff')

    const res = await processImage(
      ImageProcessRequestSchema.parse({
        sourcePath: src,
        outputPath: out,
        format: 'tiff',
        crop: { left: 50, top: 20, width: 200, height: 100 },
        rotateDeg: 90,
        flipH: true,
        flipV: true,
        grayscale: true,
      }),
    )

    expect(res.format).toBe('tiff')
    expect(res.widthPx).toBe(100)
    expect(res.heightPx).toBe(200)
  })

  it('handles Unicode filenames and never modifies original source file', async () => {
    const src = await createSampleImage('फोटो-হস্তাক্ষর-测试.png', 200, 200)
    const beforeBytes = readFileSync(src)
    const out = join(tempDir, 'निर्यात-আউটপুট.jpg')

    const res = await processImage(
      ImageProcessRequestSchema.parse({
        sourcePath: src,
        outputPath: out,
        format: 'jpeg',
        resize: { mode: 'px', width: 100, height: 100, dpi: 300, maintainAspect: false },
      }),
    )

    expect(existsSync(out)).toBe(true)
    expect(res.widthPx).toBe(100)
    expect(readFileSync(src).equals(beforeBytes)).toBe(true)

    // Reject overwriting source
    await expect(
      processImage(
        ImageProcessRequestSchema.parse({
          sourcePath: src,
          outputPath: src,
          format: 'png',
        }),
      ),
    ).rejects.toThrow(/INVALID_OUTPUT_PATH/)
  })

  it('handles large images (6000x4000) cleanly', async () => {
    const largePath = await createSampleImage('large.png', 6000, 4000)
    const outPath = join(tempDir, 'large-resized.jpg')

    const res = await processImage(
      ImageProcessRequestSchema.parse({
        sourcePath: largePath,
        outputPath: outPath,
        format: 'jpeg',
        resize: { mode: 'px', width: 1200, height: 800, dpi: 300, maintainAspect: true },
      }),
    )

    expect(res.widthPx).toBe(1200)
    expect(res.heightPx).toBe(800)
    expect(res.fileSizeBytes).toBeGreaterThan(0)
  })

  it('rejects invalid inputs, out-of-bounds crops, and supports cancellation', async () => {
    // Non-existent file
    await expect(inspectImage(join(tempDir, 'missing.jpg'))).rejects.toThrow(/FILE_NOT_FOUND/)

    // Corrupt image
    const corrupt = join(tempDir, 'corrupt.jpg')
    writeFileSync(corrupt, 'NOT AN IMAGE')
    await expect(inspectImage(corrupt)).rejects.toThrow()

    // Out-of-bounds crop
    const src = await createSampleImage('small.png', 100, 100)
    await expect(
      processImage(
        ImageProcessRequestSchema.parse({
          sourcePath: src,
          outputPath: join(tempDir, 'bad-crop.png'),
          format: 'png',
          crop: { left: 80, top: 80, width: 50, height: 50 },
        }),
      ),
    ).rejects.toThrow(/INVALID_CROP/)

    // Cancellation
    await expect(
      processImage(
        ImageProcessRequestSchema.parse({
          sourcePath: src,
          outputPath: join(tempDir, 'cancelled.png'),
          format: 'png',
        }),
        () => true,
      ),
    ).rejects.toThrow(/CANCELLED/)
  })
})

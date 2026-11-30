import sharp, { type Sharp } from 'sharp'
import { statSync, existsSync, readFileSync, writeFileSync, mkdirSync, renameSync, unlinkSync } from 'fs'
import { basename, dirname, extname, join, resolve } from 'path'
import { randomUUID } from 'crypto'
import type { ImageProcessRequest } from '@shared/ipc.contracts'
import type { ImageInspectResult, ImageProcessResult } from '@shared/types/image.types'
import { decodeBmp, encodeBmp, isBmpBuffer } from './bmp'

// Disable libvips file descriptor cache so Windows never holds EBUSY locks on processed files
sharp.cache(false)

function unitToPx(value: number, unit: 'px' | 'mm' | 'inch', dpi: number): number {
  if (unit === 'px') return Math.max(1, Math.round(value))
  if (unit === 'mm') return Math.max(1, Math.round((value / 25.4) * dpi))
  return Math.max(1, Math.round(value * dpi))
}

function getEffectiveDimensions(
  width: number,
  height: number,
  orientation?: number,
): { effectiveWidthPx: number; effectiveHeightPx: number } {
  // EXIF orientations 5, 6, 7, 8 swap width and height
  if (orientation && orientation >= 5 && orientation <= 8) {
    return { effectiveWidthPx: height, effectiveHeightPx: width }
  }
  return { effectiveWidthPx: width, effectiveHeightPx: height }
}

async function createSharpInput(sourcePath: string): Promise<{
  instance: Sharp
  isBmp: boolean
  bmpWidth?: number
  bmpHeight?: number
}> {
  const ext = extname(sourcePath).toLowerCase()
  if (ext === '.bmp') {
    const rawFile = readFileSync(sourcePath)
    if (isBmpBuffer(rawFile)) {
      const decoded = decodeBmp(rawFile)
      return {
        instance: sharp(decoded.data, {
          raw: { width: decoded.width, height: decoded.height, channels: 4 },
          limitInputPixels: false,
        }),
        isBmp: true,
        bmpWidth: decoded.width,
        bmpHeight: decoded.height,
      }
    }
  }
  return {
    instance: sharp(sourcePath, { limitInputPixels: false, sequentialRead: true }),
    isBmp: false,
  }
}

export async function inspectImage(sourcePath: string): Promise<ImageInspectResult> {
  if (!existsSync(sourcePath)) {
    throw new Error(`FILE_NOT_FOUND: Source file does not exist: ${sourcePath}`)
  }

  const stats = statSync(sourcePath)
  if (!stats.isFile()) {
    throw new Error(`INVALID_INPUT: Path is not a file: ${sourcePath}`)
  }

  const { instance, isBmp, bmpWidth, bmpHeight } = await createSharpInput(sourcePath)
  const meta = await instance.metadata()

  const widthPx = isBmp ? (bmpWidth ?? meta.width ?? 0) : (meta.width ?? 0)
  const heightPx = isBmp ? (bmpHeight ?? meta.height ?? 0) : (meta.height ?? 0)

  if (widthPx <= 0 || heightPx <= 0) {
    throw new Error('UNSUPPORTED_FORMAT: Could not read valid image dimensions')
  }

  const { effectiveWidthPx, effectiveHeightPx } = getEffectiveDimensions(
    widthPx,
    heightPx,
    meta.orientation,
  )

  return {
    path: sourcePath,
    name: basename(sourcePath),
    format: isBmp ? 'bmp' : (meta.format ?? extname(sourcePath).replace('.', '').toLowerCase()),
    widthPx,
    heightPx,
    effectiveWidthPx,
    effectiveHeightPx,
    orientation: meta.orientation ?? null,
    dpi: meta.density ?? 72,
    colorSpace: meta.space ?? 'srgb',
    channels: meta.channels ?? 3,
    hasAlpha: Boolean(meta.hasAlpha),
    fileSizeBytes: stats.size,
  }
}

export async function generatePreviewDataUrl(sourcePath: string, maxDim = 900): Promise<string> {
  const { instance } = await createSharpInput(sourcePath)
  const buffer = await instance
    .rotate() // auto-orient EXIF
    .resize({ width: maxDim, height: maxDim, fit: 'inside', withoutEnlargement: true })
    .png()
    .toBuffer()

  return `data:image/png;base64,${buffer.toString('base64')}`
}

export async function processImage(
  request: ImageProcessRequest,
  checkCancelled?: () => boolean,
): Promise<ImageProcessResult> {
  const jobId = request.jobId ?? randomUUID()
  const assertNotCancelled = () => {
    if (checkCancelled?.()) {
      throw new Error('CANCELLED: Image processing was cancelled')
    }
  }

  assertNotCancelled()

  if (!existsSync(request.sourcePath)) {
    throw new Error(`FILE_NOT_FOUND: Source file does not exist: ${request.sourcePath}`)
  }

  if (!request.previewOnly && request.outputPath) {
    if (resolve(request.outputPath) === resolve(request.sourcePath)) {
      throw new Error('INVALID_OUTPUT_PATH: Cannot overwrite original source file')
    }
  }

  const inspected = await inspectImage(request.sourcePath)
  assertNotCancelled()

  const { instance } = await createSharpInput(request.sourcePath)
  let pipeline = instance

  // 1. EXIF orientation correction
  if (request.autoOrient) {
    pipeline = pipeline.rotate()
  }

  // Track running dimensions for percentage resize & crop bounds
  let currentWidth = request.autoOrient ? inspected.effectiveWidthPx : inspected.widthPx
  let currentHeight = request.autoOrient ? inspected.effectiveHeightPx : inspected.heightPx

  // 2. Crop (before resize/rotate)
  if (request.crop) {
    const { left, top, width, height } = request.crop
    if (left + width > currentWidth || top + height > currentHeight) {
      throw new Error(
        `INVALID_CROP: Crop region (${left},${top} ${width}x${height}) exceeds image bounds (${currentWidth}x${currentHeight})`,
      )
    }
    pipeline = pipeline.extract({ left, top, width, height })
    currentWidth = width
    currentHeight = height
  }

  // 3. Rotation
  if (request.rotateDeg && request.rotateDeg !== 0) {
    const supportsAlpha = request.format === 'png' || request.format === 'webp' || request.format === 'tiff' || request.format === 'bmp'
    pipeline = pipeline.rotate(request.rotateDeg, {
      background: supportsAlpha
        ? { r: 255, g: 255, b: 255, alpha: 0 }
        : { r: 255, g: 255, b: 255, alpha: 1 },
    })
    const norm = ((request.rotateDeg % 360) + 360) % 360
    if (norm === 90 || norm === 270) {
      ;[currentWidth, currentHeight] = [currentHeight, currentWidth]
    }
  }

  // 4. Flip / Flop
  if (request.flipV) {
    pipeline = pipeline.flip()
  }
  if (request.flipH) {
    pipeline = pipeline.flop()
  }

  // 5. Grayscale
  if (request.grayscale) {
    pipeline = pipeline.grayscale()
  }

  // 6. Resize
  const targetDpi = request.dpi ?? request.resize?.dpi ?? inspected.dpi ?? 300
  if (request.resize) {
    const r = request.resize
    let targetW: number | undefined
    let targetH: number | undefined

    if (r.mode === 'percent') {
      const pct = r.percent ?? 100
      targetW = Math.max(1, Math.round((currentWidth * pct) / 100))
      targetH = Math.max(1, Math.round((currentHeight * pct) / 100))
    } else {
      if (r.width !== undefined) targetW = unitToPx(r.width, r.mode, r.dpi)
      if (r.height !== undefined) targetH = unitToPx(r.height, r.mode, r.dpi)

      if (r.maintainAspect && targetW && targetH) {
        const aspect = currentWidth / currentHeight
        targetH = Math.max(1, Math.round(targetW / aspect))
      }
    }

    if (targetW || targetH) {
      pipeline = pipeline.resize({
        width: targetW,
        height: targetH,
        fit: r.maintainAspect ? 'inside' : r.fit,
        kernel: r.kernel,
      })
    }
  }

  // 7. DPI metadata
  pipeline = pipeline.withMetadata({ density: targetDpi })

  assertNotCancelled()

  // 8. Format encoding
  const normalizedFormat = request.format === 'jpg' ? 'jpeg' : request.format
  const quality = request.quality ?? 90

  if (normalizedFormat === 'jpeg') {
    pipeline = pipeline.flatten({ background: { r: 255, g: 255, b: 255 } }).jpeg({ quality, mozjpeg: true })
  } else if (normalizedFormat === 'png') {
    pipeline = pipeline.png({ compressionLevel: 6 })
  } else if (normalizedFormat === 'webp') {
    pipeline = pipeline.webp({ quality })
  } else if (normalizedFormat === 'tiff') {
    pipeline = pipeline.tiff({ quality, compression: 'lzw' })
  }

  // Encode to buffer (for BMP, render raw RGBA then encodeBmp)
  let outputBuffer: Buffer
  let finalWidth = 0
  let finalHeight = 0

  if (normalizedFormat === 'bmp') {
    const { data, info } = await pipeline.ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    outputBuffer = encodeBmp(data, info.width, info.height, inspected.hasAlpha)
    finalWidth = info.width
    finalHeight = info.height
  } else {
    const { data, info } = await pipeline.toBuffer({ resolveWithObject: true })
    outputBuffer = data
    finalWidth = info.width
    finalHeight = info.height
  }

  assertNotCancelled()

  if (request.previewOnly) {
    // Convert BMP preview to PNG data URL so Chromium can render it
    let previewDataUrl: string
    if (normalizedFormat === 'bmp') {
      const decoded = decodeBmp(outputBuffer)
      const pngBuf = await sharp(decoded.data, {
        raw: { width: decoded.width, height: decoded.height, channels: 4 },
      })
        .resize({ width: 900, height: 900, fit: 'inside', withoutEnlargement: true })
        .png()
        .toBuffer()
      previewDataUrl = `data:image/png;base64,${pngBuf.toString('base64')}`
    } else if (normalizedFormat === 'tiff') {
      const pngBuf = await sharp(outputBuffer)
        .resize({ width: 900, height: 900, fit: 'inside', withoutEnlargement: true })
        .png()
        .toBuffer()
      previewDataUrl = `data:image/png;base64,${pngBuf.toString('base64')}`
    } else {
      const mime = normalizedFormat === 'jpeg' ? 'image/jpeg' : normalizedFormat === 'webp' ? 'image/webp' : 'image/png'
      previewDataUrl = `data:${mime};base64,${outputBuffer.toString('base64')}`
    }

    return {
      jobId,
      outputPath: '',
      widthPx: finalWidth,
      heightPx: finalHeight,
      dpi: targetDpi,
      format: normalizedFormat,
      fileSizeBytes: outputBuffer.length,
      previewDataUrl,
    }
  }

  // Safe atomic export via temporary file
  const outputPath = request.outputPath!
  const outDir = dirname(outputPath)
  if (!existsSync(outDir)) {
    mkdirSync(outDir, { recursive: true })
  }

  const tempPath = join(outDir, `.formease-tmp-${randomUUID()}${extname(outputPath) || `.${normalizedFormat}`}`)
  try {
    writeFileSync(tempPath, outputBuffer)
    assertNotCancelled()
    renameSync(tempPath, outputPath)
  } catch (err) {
    if (existsSync(tempPath)) {
      try {
        unlinkSync(tempPath)
      } catch {
        // Ignore cleanup failure
      }
    }
    throw err
  }

  const finalSize = statSync(outputPath).size

  return {
    jobId,
    outputPath,
    widthPx: finalWidth,
    heightPx: finalHeight,
    dpi: targetDpi,
    format: normalizedFormat,
    fileSizeBytes: finalSize,
  }
}

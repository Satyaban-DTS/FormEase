import sharp, { type Sharp } from 'sharp'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'fs'
import { dirname, extname, join, resolve } from 'path'
import { randomUUID } from 'crypto'
import type { SignatureProcessRequest } from '@shared/ipc.contracts'
import type { SignatureProcessResult } from '@shared/types/signature.types'
import { inspectImage } from './image.processor'
import { decodeBmp, isBmpBuffer } from './bmp'

sharp.cache(false)

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '')
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  }
}

function resolveBackgroundColor(
  mode: SignatureProcessRequest['backgroundMode'],
  customHex: string,
): { r: number; g: number; b: number } | null {
  if (mode === 'transparent') return null
  if (mode === 'white') return { r: 255, g: 255, b: 255 }
  if (mode === 'light-blue') return { r: 214, g: 234, b: 248 } // #D6EAF8
  return hexToRgb(customHex)
}

/**
 * Computes Otsu's optimal luminance threshold for separating foreground ink from paper background.
 */
function computeOtsuThreshold(gray: Buffer): number {
  const hist = new Uint32Array(256)
  for (let i = 0; i < gray.length; i++) {
    hist[gray[i]]++
  }

  const total = gray.length
  let sum = 0
  for (let t = 0; t < 256; t++) sum += t * hist[t]

  let sumB = 0
  let wB = 0
  let maxVar = 0
  let threshold = 180

  for (let t = 0; t < 256; t++) {
    wB += hist[t]
    if (wB === 0) continue
    const wF = total - wB
    if (wF === 0) break

    sumB += t * hist[t]
    const mB = sumB / wB
    const mF = (sum - sumB) / wF
    const betweenVar = wB * wF * (mB - mF) * (mB - mF)

    if (betweenVar > maxVar) {
      maxVar = betweenVar
      threshold = t
    }
  }

  // Clamp into a safe range for light/dark scans
  return Math.max(40, Math.min(235, threshold))
}

/**
 * Morphological dilate/erode on a binary ink mask (255 = ink, 0 = background).
 * Positive steps thicken ink; negative steps thin ink.
 */
function adjustInkThickness(mask: Uint8Array, width: number, height: number, steps: number): Uint8Array {
  if (steps === 0) return mask
  let current = new Uint8Array(mask)
  const dilate = steps > 0
  const count = Math.abs(steps)

  for (let s = 0; s < count; s++) {
    const next = new Uint8Array(current.length)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x
        if (dilate) {
          let hit = current[idx] === 255
          if (!hit) {
            if (x > 0 && current[idx - 1] === 255) hit = true
            else if (x < width - 1 && current[idx + 1] === 255) hit = true
            else if (y > 0 && current[idx - width] === 255) hit = true
            else if (y < height - 1 && current[idx + width] === 255) hit = true
          }
          next[idx] = hit ? 255 : 0
        } else {
          let keep = current[idx] === 255
          if (keep) {
            if (
              (x > 0 && current[idx - 1] === 0) ||
              (x < width - 1 && current[idx + 1] === 0) ||
              (y > 0 && current[idx - width] === 0) ||
              (y < height - 1 && current[idx + width] === 0)
            ) {
              keep = false
            }
          }
          next[idx] = keep ? 255 : 0
        }
      }
    }
    current = next
  }

  return current
}

/**
 * Offline border-flood-fill background segmentation for uniform/studio backgrounds.
 */
function segmentBackgroundOffline(
  rgba: Buffer,
  width: number,
  height: number,
  tolerance = 42,
): Uint8Array {
  // Sample corner pixels as background reference
  const corners = [
    0,
    (width - 1) * 4,
    (height - 1) * width * 4,
    ((height - 1) * width + (width - 1)) * 4,
  ]
  let bgR = 0
  let bgG = 0
  let bgB = 0
  for (const c of corners) {
    bgR += rgba[c]
    bgG += rgba[c + 1]
    bgB += rgba[c + 2]
  }
  bgR = Math.round(bgR / 4)
  bgG = Math.round(bgG / 4)
  bgB = Math.round(bgB / 4)

  const fgMask = new Uint8Array(width * height).fill(255)
  const visited = new Uint8Array(width * height)
  const queue = new Int32Array(width * height)
  let head = 0
  let tail = 0

  const isBgColor = (idx: number) => {
    const p = idx * 4
    const dr = rgba[p] - bgR
    const dg = rgba[p + 1] - bgG
    const db = rgba[p + 2] - bgB
    return Math.sqrt(dr * dr + dg * dg + db * db) <= tolerance
  }

  // Seed border pixels
  for (let x = 0; x < width; x++) {
    for (const y of [0, height - 1]) {
      const idx = y * width + x
      if (!visited[idx] && isBgColor(idx)) {
        visited[idx] = 1
        queue[tail++] = idx
      }
    }
  }
  for (let y = 0; y < height; y++) {
    for (const x of [0, width - 1]) {
      const idx = y * width + x
      if (!visited[idx] && isBgColor(idx)) {
        visited[idx] = 1
        queue[tail++] = idx
      }
    }
  }

  while (head < tail) {
    const idx = queue[head++]
    fgMask[idx] = 0
    const x = idx % width
    const y = (idx - x) / width

    const neighbors = [
      x > 0 ? idx - 1 : -1,
      x < width - 1 ? idx + 1 : -1,
      y > 0 ? idx - width : -1,
      y < height - 1 ? idx + width : -1,
    ]
    for (const n of neighbors) {
      if (n >= 0 && !visited[n] && isBgColor(n)) {
        visited[n] = 1
        queue[tail++] = n
      }
    }
  }

  return fgMask
}

async function loadSignatureInput(sourcePath: string, autoOrient: boolean): Promise<Sharp> {
  const ext = extname(sourcePath).toLowerCase()
  let instance: Sharp
  if (ext === '.bmp') {
    const raw = readFileSync(sourcePath)
    if (isBmpBuffer(raw)) {
      const decoded = decodeBmp(raw)
      instance = sharp(decoded.data, {
        raw: { width: decoded.width, height: decoded.height, channels: 4 },
        limitInputPixels: false,
      })
    } else {
      instance = sharp(sourcePath, { limitInputPixels: false, sequentialRead: true })
    }
  } else {
    instance = sharp(sourcePath, { limitInputPixels: false, sequentialRead: true })
  }
  return autoOrient ? instance.rotate() : instance
}

export async function processSignature(
  request: SignatureProcessRequest,
  checkCancelled?: () => boolean,
): Promise<SignatureProcessResult> {
  const jobId = request.jobId ?? randomUUID()
  const assertNotCancelled = () => {
    if (checkCancelled?.()) throw new Error('CANCELLED: Signature processing was cancelled')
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
  let pipeline = await loadSignatureInput(request.sourcePath, request.autoOrient)

  const curW = request.autoOrient ? inspected.effectiveWidthPx : inspected.widthPx
  const curH = request.autoOrient ? inspected.effectiveHeightPx : inspected.heightPx

  // 1. Crop
  if (request.crop) {
    const { left, top, width, height } = request.crop
    if (left + width > curW || top + height > curH) {
      throw new Error(`INVALID_CROP: Crop region exceeds image bounds (${curW}x${curH})`)
    }
    pipeline = pipeline.extract({ left, top, width, height })
  }

  // 2. Noise reduction (median filter before thresholding)
  if (request.noiseReduction) {
    pipeline = pipeline.median(3)
  }

  // 3. Brightness & Contrast
  if (request.brightness !== 1) {
    pipeline = pipeline.modulate({ brightness: request.brightness })
  }
  if (request.contrast !== 1) {
    pipeline = pipeline.linear(request.contrast, -(128 * (request.contrast - 1)))
  }

  const normalizedBuf = await pipeline.ensureAlpha().png().toBuffer()
  const normMeta = await sharp(normalizedBuf).metadata()
  const w = normMeta.width ?? curW
  const h = normMeta.height ?? curH

  // 4. Build foreground ink mask
  let fgMask: Uint8Array
  if (request.offlineSegmentation) {
    const rgbaRaw = await sharp(normalizedBuf).ensureAlpha().raw().toBuffer()
    fgMask = segmentBackgroundOffline(rgbaRaw, w, h)
  } else {
    // Grayscale luminance thresholding (Otsu auto or manual)
    const grayBuf = await sharp(normalizedBuf)
      .flatten({ background: { r: 255, g: 255, b: 255 } })
      .grayscale()
      .raw()
      .toBuffer()

    const thresh = request.threshold ?? computeOtsuThreshold(grayBuf)
    fgMask = new Uint8Array(w * h)
    for (let i = 0; i < grayBuf.length; i++) {
      fgMask[i] = grayBuf[i] <= thresh ? 255 : 0
    }
  }

  // Optional manual refinement mask override (white pixels in mask = keep foreground)
  if (request.manualMaskDataUrl) {
    const base64 = request.manualMaskDataUrl.split(',')[1]
    if (base64) {
      const maskBuf = Buffer.from(base64, 'base64')
      const resizedMask = await sharp(maskBuf)
        .resize(w, h, { fit: 'fill' })
        .grayscale()
        .raw()
        .toBuffer()
      for (let i = 0; i < fgMask.length; i++) {
        if (resizedMask[i] < 128) fgMask[i] = 0
      }
    }
  }

  // 5. Ink thickness adjustment
  fgMask = adjustInkThickness(fgMask, w, h, request.inkThickness)

  // 6. Compose foreground ink + target background
  const origRgba = await sharp(normalizedBuf).ensureAlpha().raw().toBuffer()
  const inkRgb = hexToRgb(request.inkColour)
  const bgRgb = resolveBackgroundColor(request.backgroundMode, request.customBackgroundColour)
  const outRgba = Buffer.allocUnsafe(w * h * 4)

  for (let i = 0; i < w * h; i++) {
    const p = i * 4
    const isInk = fgMask[i] === 255
    if (isInk) {
      if (request.grayscale) {
        outRgba[p] = inkRgb.r
        outRgba[p + 1] = inkRgb.g
        outRgba[p + 2] = inkRgb.b
      } else {
        outRgba[p] = origRgba[p]
        outRgba[p + 1] = origRgba[p + 1]
        outRgba[p + 2] = origRgba[p + 2]
      }
      outRgba[p + 3] = 255
    } else if (bgRgb) {
      outRgba[p] = bgRgb.r
      outRgba[p + 1] = bgRgb.g
      outRgba[p + 2] = bgRgb.b
      outRgba[p + 3] = 255
    } else {
      // Transparent background
      outRgba[p] = 0
      outRgba[p + 1] = 0
      outRgba[p + 2] = 0
      outRgba[p + 3] = 0
    }
  }

  let composed = sharp(outRgba, { raw: { width: w, height: h, channels: 4 } })

  // 7. Auto-trim blank margins
  let trimmed = false
  if (request.autoTrim) {
    try {
      const trimmedBuf = await composed.trim({ threshold: 10 }).png().toBuffer({ resolveWithObject: true })
      if (trimmedBuf.info.width > 0 && trimmedBuf.info.height > 0) {
        trimmed = trimmedBuf.info.width < w || trimmedBuf.info.height < h
        composed = sharp(trimmedBuf.data)
        if (request.trimMarginPx > 0) {
          composed = composed.extend({
            top: request.trimMarginPx,
            right: request.trimMarginPx,
            bottom: request.trimMarginPx,
            left: request.trimMarginPx,
            background: bgRgb ? { ...bgRgb, alpha: 1 } : { r: 0, g: 0, b: 0, alpha: 0 },
          })
        }
      }
    } catch {
      // If image is completely uniform, trim may throw; keep untrimmed safely
    }
  }

  // 8. Resize
  if (request.widthPx || request.heightPx) {
    const materialized = await composed.png().toBuffer()
    composed = sharp(materialized).resize({
      width: request.widthPx,
      height: request.heightPx,
      fit: request.maintainAspect ? 'contain' : 'fill',
      background: bgRgb ? { ...bgRgb, alpha: 1 } : { r: 0, g: 0, b: 0, alpha: 0 },
      kernel: 'lanczos3',
    })
  }

  // 9. Format + optional targetKb compression
  const effectiveFormat = request.format
  const encodeAtQuality = async (q: number) => {
    const base = sharp(await composed.png().toBuffer()).withMetadata({ density: request.dpi })
    if (effectiveFormat === 'jpeg') {
      const flatBg = bgRgb ?? { r: 255, g: 255, b: 255 }
      return base.flatten({ background: flatBg }).jpeg({ quality: q, mozjpeg: true }).toBuffer({ resolveWithObject: true })
    }
    return base
      .png({ compressionLevel: 9, palette: q < 100, quality: q })
      .toBuffer({ resolveWithObject: true })
  }

  let qualityUsed = request.quality
  let encoded = await encodeAtQuality(qualityUsed)
  let targetKbAchieved = true

  if (request.targetKb !== undefined) {
    const targetBytes = Math.round(request.targetKb * 1024)
    if (encoded.data.length > targetBytes) {
      let low = 20
      let high = qualityUsed - 1
      let found = false
      while (low <= high) {
        assertNotCancelled()
        const mid = Math.floor((low + high) / 2)
        const cand = await encodeAtQuality(mid)
        if (cand.data.length <= targetBytes) {
          found = true
          encoded = cand
          qualityUsed = mid
          low = mid + 1
        } else {
          high = mid - 1
        }
      }
      targetKbAchieved = found && encoded.data.length <= targetBytes
    }
  }

  assertNotCancelled()
  const hasAlpha = effectiveFormat === 'png' && bgRgb === null

  if (request.previewOnly) {
    const mime = effectiveFormat === 'jpeg' ? 'image/jpeg' : 'image/png'
    return {
      jobId,
      outputPath: '',
      widthPx: encoded.info.width,
      heightPx: encoded.info.height,
      format: effectiveFormat,
      fileSizeBytes: encoded.data.length,
      hasAlpha,
      trimmed,
      targetKbAchieved,
      previewDataUrl: `data:${mime};base64,${encoded.data.toString('base64')}`,
    }
  }

  const outputPath = request.outputPath!
  const outDir = dirname(outputPath)
  if (!existsSync(outDir)) {
    mkdirSync(outDir, { recursive: true })
  }
  const tempPath = join(outDir, `.formease-sig-${randomUUID()}.${effectiveFormat}`)
  try {
    writeFileSync(tempPath, encoded.data)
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

  return {
    jobId,
    outputPath,
    widthPx: encoded.info.width,
    heightPx: encoded.info.height,
    format: effectiveFormat,
    fileSizeBytes: statSync(outputPath).size,
    hasAlpha,
    trimmed,
    targetKbAchieved,
  }
}

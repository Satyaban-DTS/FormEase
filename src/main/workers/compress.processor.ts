import sharp, { type Sharp } from 'sharp'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'fs'
import { dirname, extname, join, resolve } from 'path'
import { tmpdir } from 'os'
import { randomUUID } from 'crypto'
import type { ImageCompressRequest } from '@shared/ipc.contracts'
import type { CompressionFormat, ImageCompressResult } from '@shared/types/image.types'
import { inspectImage } from './image.processor'
import { decodeBmp, isBmpBuffer } from './bmp'

sharp.cache(false)

async function loadBaseSharp(sourcePath: string, autoOrient: boolean): Promise<Sharp> {
  const ext = extname(sourcePath).toLowerCase()
  let instance: Sharp
  if (ext === '.bmp') {
    const rawFile = readFileSync(sourcePath)
    if (isBmpBuffer(rawFile)) {
      const decoded = decodeBmp(rawFile)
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

async function encodeCandidateToTemp(
  baseBuffer: Buffer,
  width: number,
  height: number,
  channels: 1 | 2 | 3 | 4,
  scale: number,
  format: CompressionFormat,
  quality: number,
  tempFilePath: string,
): Promise<{ sizeBytes: number; outWidth: number; outHeight: number }> {
  let pipeline = sharp(baseBuffer, {
    raw: { width, height, channels },
    limitInputPixels: false,
  })

  if (scale < 1) {
    const targetW = Math.max(1, Math.round(width * scale))
    const targetH = Math.max(1, Math.round(height * scale))
    pipeline = pipeline.resize(targetW, targetH, { fit: 'inside', kernel: 'lanczos3' })
  }

  if (format === 'jpeg') {
    pipeline = pipeline
      .flatten({ background: { r: 255, g: 255, b: 255 } })
      .jpeg({ quality, mozjpeg: true })
  } else if (format === 'webp') {
    pipeline = pipeline.webp({ quality })
  } else {
    // PNG: compressionLevel 9 + palette quantization when quality < 100
    pipeline = pipeline.png({
      compressionLevel: 9,
      palette: quality < 100,
      quality: quality < 100 ? quality : 100,
    })
  }

  const { data, info } = await pipeline.toBuffer({ resolveWithObject: true })
  writeFileSync(tempFilePath, data)
  const measuredBytes = statSync(tempFilePath).size
  return {
    sizeBytes: measuredBytes,
    outWidth: info.width,
    outHeight: info.height,
  }
}

export async function compressImage(
  request: ImageCompressRequest,
  checkCancelled?: () => boolean,
): Promise<ImageCompressResult> {
  const jobId = request.jobId ?? randomUUID()
  const assertNotCancelled = () => {
    if (checkCancelled?.()) {
      throw new Error('CANCELLED: Image compression was cancelled')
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

  // Prepare normalized base buffer (with optional initial resize) so iterative encoding is fast
  let basePipeline = await loadBaseSharp(request.sourcePath, request.autoOrient)
  if (request.maxWidthPx || request.maxHeightPx) {
    basePipeline = basePipeline.resize({
      width: request.maxWidthPx,
      height: request.maxHeightPx,
      fit: 'inside',
      withoutEnlargement: true,
      kernel: 'lanczos3',
    })
  }
  const { data: baseBuffer, info: baseInfo } = await basePipeline
    .raw()
    .toBuffer({ resolveWithObject: true })

  const baseWidth = baseInfo.width
  const baseHeight = baseInfo.height
  const baseChannels = baseInfo.channels as 1 | 2 | 3 | 4
  const targetBytes =
    request.mode !== 'quality' && request.targetKb !== undefined
      ? Math.round(request.targetKb * 1024)
      : undefined
  const minQuality = Math.min(request.minQuality, 95)

  const tempDir = join(tmpdir(), `formease-compress-${jobId}`)
  mkdirSync(tempDir, { recursive: true })
  const tempFilePath = join(tempDir, `candidate.${request.format}`)

  const warnings: string[] = []
  let iterations = 0
  let bestQuality = request.quality
  let bestScale = 1
  let bestSizeBytes = 0
  let bestWidth = baseWidth
  let bestHeight = baseHeight
  let targetAchieved = true
  let dimensionsReduced = false

  try {
    if (request.mode === 'quality' || targetBytes === undefined) {
      iterations = 1
      const res = await encodeCandidateToTemp(
        baseBuffer,
        baseWidth,
        baseHeight,
        baseChannels,
        1,
        request.format,
        request.quality,
        tempFilePath,
      )
      bestQuality = request.quality
      bestSizeBytes = res.sizeBytes
      bestWidth = res.outWidth
      bestHeight = res.outHeight
      targetAchieved = true
    } else {
      // Iterative target-size / max-size compression
      const highStart = request.mode === 'maxSize' ? Math.min(95, Math.max(request.quality, 90)) : 95

      // First try high quality
      iterations++
      const highRes = await encodeCandidateToTemp(
        baseBuffer,
        baseWidth,
        baseHeight,
        baseChannels,
        1,
        request.format,
        highStart,
        tempFilePath,
      )

      if (highRes.sizeBytes <= targetBytes) {
        bestQuality = highStart
        bestSizeBytes = highRes.sizeBytes
        bestWidth = highRes.outWidth
        bestHeight = highRes.outHeight
        targetAchieved = true
      } else {
        // Binary search between [minQuality, highStart - 1]
        let low = minQuality
        let high = highStart - 1
        let foundFitting = false

        while (low <= high && iterations < 10) {
          assertNotCancelled()
          const mid = Math.floor((low + high) / 2)
          iterations++
          const res = await encodeCandidateToTemp(
            baseBuffer,
            baseWidth,
            baseHeight,
            baseChannels,
            1,
            request.format,
            mid,
            tempFilePath,
          )

          if (res.sizeBytes <= targetBytes) {
            foundFitting = true
            bestQuality = mid
            bestSizeBytes = res.sizeBytes
            bestWidth = res.outWidth
            bestHeight = res.outHeight
            low = mid + 1 // try higher quality that still fits
          } else {
            high = mid - 1
          }
        }

        if (foundFitting) {
          // Re-encode the winning bestQuality into tempFilePath so tempFilePath matches bestQuality
          await encodeCandidateToTemp(
            baseBuffer,
            baseWidth,
            baseHeight,
            baseChannels,
            1,
            request.format,
            bestQuality,
            tempFilePath,
          )
          targetAchieved = true
        } else {
          // Quality floor reached and still > targetBytes
          const floorRes = await encodeCandidateToTemp(
            baseBuffer,
            baseWidth,
            baseHeight,
            baseChannels,
            1,
            request.format,
            minQuality,
            tempFilePath,
          )
          bestQuality = minQuality
          bestSizeBytes = floorRes.sizeBytes
          bestWidth = floorRes.outWidth
          bestHeight = floorRes.outHeight
          targetAchieved = floorRes.sizeBytes <= targetBytes

          if (!targetAchieved && request.allowDimensionReduction) {
            for (const scale of [0.85, 0.7, 0.55, 0.4, 0.25]) {
              assertNotCancelled()
              iterations++
              const scaledRes = await encodeCandidateToTemp(
                baseBuffer,
                baseWidth,
                baseHeight,
                baseChannels,
                scale,
                request.format,
                minQuality,
                tempFilePath,
              )
              bestScale = scale
              bestSizeBytes = scaledRes.sizeBytes
              bestWidth = scaledRes.outWidth
              bestHeight = scaledRes.outHeight
              dimensionsReduced = true

              if (scaledRes.sizeBytes <= targetBytes) {
                targetAchieved = true
                warnings.push(
                  `Dimensions were reduced to ${bestWidth}×${bestHeight}px to meet the ${request.targetKb} KB target without dropping below ${minQuality}% quality.`,
                )
                break
              }
            }
          }

          if (!targetAchieved) {
            const actualKb = (bestSizeBytes / 1024).toFixed(1)
            warnings.push(
              `Target of ${request.targetKb} KB could not be achieved at minimum quality (${minQuality}%). Actual size is ${actualKb} KB.`,
            )
          }
        }
      }
    }

    if (bestQuality < 70 && targetAchieved) {
      warnings.push(
        `Quality was reduced to ${bestQuality}% to meet the target size. Inspect the preview for compression artefacts.`,
      )
    }

    assertNotCancelled()

    const compressionRatio =
      bestSizeBytes > 0 ? Number((inspected.fileSizeBytes / bestSizeBytes).toFixed(2)) : 1
    const savingsPercent =
      inspected.fileSizeBytes > 0
        ? Number((((inspected.fileSizeBytes - bestSizeBytes) / inspected.fileSizeBytes) * 100).toFixed(1))
        : 0

    let previewDataUrl: string | undefined
    if (request.previewOnly) {
      const buf = readFileSync(tempFilePath)
      const mime =
        request.format === 'jpeg'
          ? 'image/jpeg'
          : request.format === 'webp'
            ? 'image/webp'
            : 'image/png'
      previewDataUrl = `data:${mime};base64,${buf.toString('base64')}`

      return {
        jobId,
        outputPath: '',
        originalSizeBytes: inspected.fileSizeBytes,
        outputSizeBytes: bestSizeBytes,
        originalWidthPx: inspected.effectiveWidthPx,
        originalHeightPx: inspected.effectiveHeightPx,
        widthPx: bestWidth,
        heightPx: bestHeight,
        format: request.format,
        mode: request.mode,
        qualityUsed: bestQuality,
        compressionRatio,
        savingsPercent,
        iterations,
        targetBytes,
        targetAchieved,
        dimensionsReduced,
        warnings,
        previewDataUrl,
      }
    }

    // Export safely via atomic rename into output directory
    const outputPath = request.outputPath!
    const outDir = dirname(outputPath)
    if (!existsSync(outDir)) {
      mkdirSync(outDir, { recursive: true })
    }
    const stagedPath = join(outDir, `.formease-cmp-${randomUUID()}.${request.format}`)
    try {
      writeFileSync(stagedPath, readFileSync(tempFilePath))
      assertNotCancelled()
      renameSync(stagedPath, outputPath)
    } catch (err) {
      if (existsSync(stagedPath)) {
        try {
          unlinkSync(stagedPath)
        } catch {
          // Ignore cleanup failure
        }
      }
      throw err
    }

    const finalBytes = statSync(outputPath).size
    const finalRatio = finalBytes > 0 ? Number((inspected.fileSizeBytes / finalBytes).toFixed(2)) : 1
    const finalSavings =
      inspected.fileSizeBytes > 0
        ? Number((((inspected.fileSizeBytes - finalBytes) / inspected.fileSizeBytes) * 100).toFixed(1))
        : 0

    return {
      jobId,
      outputPath,
      originalSizeBytes: inspected.fileSizeBytes,
      outputSizeBytes: finalBytes,
      originalWidthPx: inspected.effectiveWidthPx,
      originalHeightPx: inspected.effectiveHeightPx,
      widthPx: bestWidth,
      heightPx: bestHeight,
      format: request.format,
      mode: request.mode,
      qualityUsed: bestQuality,
      compressionRatio: finalRatio,
      savingsPercent: finalSavings,
      iterations,
      targetBytes,
      targetAchieved: targetBytes !== undefined ? finalBytes <= targetBytes : true,
      dimensionsReduced: dimensionsReduced && bestScale < 1,
      warnings,
    }
  } finally {
    // Always clean temporary directory & files
    try {
      if (existsSync(tempDir)) rmSync(tempDir, { recursive: true, force: true })
    } catch {
      // Ignore cleanup failure
    }
  }
}

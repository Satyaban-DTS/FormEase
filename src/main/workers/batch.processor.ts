import { existsSync, mkdirSync, rmSync } from 'fs'
import { basename, extname, join, resolve } from 'path'
import { tmpdir } from 'os'
import { randomUUID } from 'crypto'
import type { BatchPerFileOverride, BatchPipelineConfig } from '@shared/types/batch.types'
import { processImage } from './image.processor'
import { compressImage } from './compress.processor'
import { renderPhotoStudio } from './photoStudio.processor'

export function resolveCollisionFreeOutputPath(
  outputDir: string,
  sourcePath: string,
  index: number,
  pipeline: BatchPipelineConfig,
  overrides: BatchPerFileOverride | undefined,
  reservedPaths: Set<string>,
): string {
  const targetFormat = overrides?.format ?? pipeline.format
  const ext = targetFormat === 'jpeg' ? '.jpg' : `.${targetFormat}`
  const origBase = basename(sourcePath, extname(sourcePath))

  let desiredBase: string
  if (overrides?.customName?.trim()) {
    desiredBase = overrides.customName.trim().replace(/\.[^.]+$/, '')
  } else if (pipeline.rename.mode === 'prefix') {
    desiredBase = `${pipeline.rename.prefix}${origBase}`
  } else if (pipeline.rename.mode === 'suffix') {
    desiredBase = `${origBase}${pipeline.rename.suffix}`
  } else if (pipeline.rename.mode === 'sequence') {
    const num = String(pipeline.rename.startIndex + index).padStart(3, '0')
    desiredBase = `${pipeline.rename.baseName || 'image'}-${num}`
  } else {
    desiredBase = origBase
  }

  let candidate = join(outputDir, `${desiredBase}${ext}`)
  let counter = 1
  const resolvedSource = resolve(sourcePath)

  while (
    reservedPaths.has(resolve(candidate)) ||
    existsSync(candidate) ||
    resolve(candidate) === resolvedSource
  ) {
    candidate = join(outputDir, `${desiredBase}-${counter}${ext}`)
    counter++
  }

  reservedPaths.add(resolve(candidate))
  return candidate
}

export async function processBatchItem(params: {
  sourcePath: string
  outputPath: string
  pipeline: BatchPipelineConfig
  overrides?: BatchPerFileOverride
  checkCancelled?: () => boolean
}): Promise<{ outputPath: string; outputSizeBytes: number }> {
  const { sourcePath, outputPath, pipeline, overrides, checkCancelled } = params
  const tempStageDir = join(tmpdir(), `formease-batch-stage-${randomUUID()}`)
  mkdirSync(tempStageDir, { recursive: true })

  let currentInput = sourcePath
  const targetFormat = overrides?.format ?? pipeline.format
  const targetKb = overrides?.targetKb ?? pipeline.compress.targetKb
  const width = overrides?.width ?? pipeline.resize.width
  const height = overrides?.height ?? pipeline.resize.height

  try {
    const needsResize = pipeline.resize.enabled || overrides?.width !== undefined || overrides?.height !== undefined
    const needsBorder = pipeline.border.enabled && pipeline.border.thicknessPx > 0
    const needsCompress =
      pipeline.compress.enabled &&
      (targetFormat === 'jpeg' || targetFormat === 'png' || targetFormat === 'webp')

    // Stage 1: Resize (if enabled and not handled solely by border/compress)
    if (needsResize) {
      const nextStepIsFinal = !needsBorder && !needsCompress
      const dest = nextStepIsFinal ? outputPath : join(tempStageDir, 'stage1.png')
      const res = await processImage(
        {
          sourcePath: currentInput,
          outputPath: dest,
          autoOrient: true,
          rotateDeg: 0,
          flipH: false,
          flipV: false,
          grayscale: false,
          dpi: pipeline.resize.dpi,
          format: nextStepIsFinal ? targetFormat : 'png',
          quality: 95,
          previewOnly: false,
          resize: {
            mode: pipeline.resize.mode,
            width,
            height,
            percent: pipeline.resize.percent,
            dpi: pipeline.resize.dpi,
            maintainAspect: pipeline.resize.maintainAspect,
            kernel: 'lanczos3',
            fit: pipeline.resize.maintainAspect ? 'inside' : 'fill',
          },
        },
        checkCancelled,
      )
      if (nextStepIsFinal) {
        return { outputPath: res.outputPath, outputSizeBytes: res.fileSizeBytes }
      }
      currentInput = dest
    }

    // Stage 2: Border (if enabled)
    if (needsBorder) {
      const nextStepIsFinal = !needsCompress && (targetFormat === 'jpeg' || targetFormat === 'png')
      const dest = nextStepIsFinal ? outputPath : join(tempStageDir, 'stage2.png')
      const res = await renderPhotoStudio(
        {
          sourcePath: currentInput,
          outputPath: dest,
          autoOrient: true,
          rotateDeg: 0,
          exactFinalDimensions: false,
          backgroundColour: '#FFFFFF',
          border: {
            outerThicknessPx: pipeline.border.thicknessPx,
            outerColour: pipeline.border.colour,
            innerThicknessPx: 0,
            innerColour: '#FFFFFF',
            paddingTopPx: 0,
            paddingRightPx: 0,
            paddingBottomPx: 0,
            paddingLeftPx: 0,
            backgroundColour: '#FFFFFF',
          },
          nameDob: {
            enabled: false,
            candidateName: '',
            dob: '',
            fontFamily: 'auto',
            fontSizePt: 12,
            fontWeight: 'bold',
            textColour: '#000000',
            align: 'center',
            position: 'below-image',
            stripEnabled: true,
            stripColour: '#FFFFFF',
            stripOpacity: 1,
            lineSpacing: 1.2,
            paddingPx: 8,
            autoFit: true,
          },
          format: nextStepIsFinal && targetFormat === 'jpeg' ? 'jpeg' : 'png',
          quality: 95,
          dpi: pipeline.resize.dpi,
          previewOnly: false,
        },
        checkCancelled,
      )
      if (nextStepIsFinal) {
        return { outputPath: res.outputPath, outputSizeBytes: res.fileSizeBytes }
      }
      currentInput = dest
    }

    // Stage 3: Compress (if enabled for jpeg/png/webp)
    if (needsCompress) {
      const compFmt = targetFormat as 'jpeg' | 'png' | 'webp'
      const res = await compressImage(
        {
          sourcePath: currentInput,
          outputPath,
          mode: pipeline.compress.mode,
          format: compFmt,
          quality: pipeline.compress.quality,
          minQuality: pipeline.compress.minQuality,
          targetKb: pipeline.compress.mode === 'quality' ? undefined : targetKb,
          allowDimensionReduction: pipeline.compress.allowDimensionReduction,
          autoOrient: true,
          previewOnly: false,
        },
        checkCancelled,
      )
      return { outputPath: res.outputPath, outputSizeBytes: res.outputSizeBytes }
    }

    // Fallback: Format conversion / copy
    const res = await processImage(
      {
        sourcePath: currentInput,
        outputPath,
        autoOrient: true,
        rotateDeg: 0,
        flipH: false,
        flipV: false,
        grayscale: false,
        dpi: pipeline.resize.dpi,
        format: targetFormat,
        quality: pipeline.compress.quality,
        previewOnly: false,
      },
      checkCancelled,
    )
    return { outputPath: res.outputPath, outputSizeBytes: res.fileSizeBytes }
  } finally {
    try {
      rmSync(tempStageDir, { recursive: true, force: true })
    } catch {
      // Ignore temp cleanup errors
    }
  }
}

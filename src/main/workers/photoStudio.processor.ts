import sharp, { type Sharp, type OverlayOptions } from 'sharp'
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
import type { PhotoStudioRenderRequest } from '@shared/ipc.contracts'
import type { PhotoFontFamily, PhotoFontWeight, PhotoStudioResult } from '@shared/types/photoStudio.types'
import { inspectImage } from './image.processor'
import { decodeBmp, isBmpBuffer } from './bmp'

sharp.cache(false)

function escapePangoMarkup(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function hexToRgba(hex: string, alpha = 1): { r: number; g: number; b: number; alpha: number } {
  const clean = hex.replace('#', '')
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return { r, g, b, alpha }
}

export function resolveFontsDir(): string {
  const candidates = [
    join(process.cwd(), 'resources', 'fonts'),
    join(__dirname, '../../resources/fonts'),
  ]
  const resourcesPath = (process as unknown as { resourcesPath?: string }).resourcesPath
  if (resourcesPath) {
    candidates.unshift(join(resourcesPath, 'fonts'))
  }
  for (const dir of candidates) {
    if (existsSync(join(dir, 'NotoSans-Regular.ttf'))) {
      return dir
    }
  }
  throw new Error(`Bundled fonts directory not found. Checked: ${candidates.join(', ')}`)
}

export function detectScriptFont(
  text: string,
  requested: PhotoFontFamily,
): Exclude<PhotoFontFamily, 'auto'> {
  if (requested !== 'auto') return requested
  if (/[\u0980-\u09FF]/.test(text)) return 'Noto Sans Bengali'
  if (/[\u0900-\u097F]/.test(text)) return 'Noto Sans Devanagari'
  return 'Noto Sans'
}

export function resolveFontFile(
  family: Exclude<PhotoFontFamily, 'auto'>,
  weight: PhotoFontWeight,
): string {
  const dir = resolveFontsDir()
  const isBold = weight === 'bold'
  const fileMap: Record<Exclude<PhotoFontFamily, 'auto'>, string> = {
    'Noto Sans': isBold ? 'NotoSans-Bold.ttf' : 'NotoSans-Regular.ttf',
    'Noto Sans Bengali': isBold ? 'NotoSansBengali-Bold.ttf' : 'NotoSansBengali-Regular.ttf',
    'Noto Sans Devanagari': isBold
      ? 'NotoSansDevanagari-Bold.ttf'
      : 'NotoSansDevanagari-Regular.ttf',
  }
  const fontPath = join(dir, fileMap[family])
  if (!existsSync(fontPath)) {
    throw new Error(`FONT_MISSING: Bundled font not found: ${fontPath}`)
  }
  return fontPath
}

async function renderTextBlock(params: {
  lines: string[]
  fontFamily: Exclude<PhotoFontFamily, 'auto'>
  fontWeight: PhotoFontWeight
  fontSizePt: number
  textColour: string
  align: 'left' | 'center' | 'right'
  maxWidthPx: number
  maxHeightPx?: number
  lineSpacing: number
  dpi: number
  autoFit: boolean
}): Promise<{ buffer: Buffer; width: number; height: number; fontSizeUsedPt: number }> {
  const fontfile = resolveFontFile(params.fontFamily, params.fontWeight)
  const pangoWeight = params.fontWeight === 'bold' ? 'Bold' : 'Regular'
  let currentPt = params.fontSizePt

  const renderAtPt = async (pt: number) => {
    const markupLines = params.lines.map(
      (line) => `<span foreground="${params.textColour}">${escapePangoMarkup(line)}</span>`,
    )
    const markup = markupLines.join('\n')
    return sharp({
      text: {
        text: markup,
        font: `${params.fontFamily} ${pangoWeight} ${pt}`,
        fontfile,
        dpi: Math.min(params.dpi, 300),
        rgba: true,
        align: params.align,
        width: Math.max(20, params.maxWidthPx),
        spacing: Math.round((params.lineSpacing - 1) * pt * 1.5),
      },
    })
      .png()
      .toBuffer({ resolveWithObject: true })
  }

  let rendered = await renderAtPt(currentPt)

  if (params.autoFit) {
    while (
      currentPt > 5 &&
      (rendered.info.width > params.maxWidthPx ||
        (params.maxHeightPx !== undefined && rendered.info.height > params.maxHeightPx))
    ) {
      currentPt = Math.max(5, Number((currentPt - 1).toFixed(1)))
      rendered = await renderAtPt(currentPt)
      if (currentPt <= 5) break
    }
  }

  return {
    buffer: rendered.data,
    width: rendered.info.width,
    height: rendered.info.height,
    fontSizeUsedPt: currentPt,
  }
}

async function loadSourceBuffer(sourcePath: string): Promise<Sharp> {
  const ext = extname(sourcePath).toLowerCase()
  if (ext === '.bmp') {
    const raw = readFileSync(sourcePath)
    if (isBmpBuffer(raw)) {
      const decoded = decodeBmp(raw)
      return sharp(decoded.data, {
        raw: { width: decoded.width, height: decoded.height, channels: 4 },
        limitInputPixels: false,
      })
    }
  }
  return sharp(sourcePath, { limitInputPixels: false, sequentialRead: true })
}

export async function renderPhotoStudio(
  request: PhotoStudioRenderRequest,
  checkCancelled?: () => boolean,
): Promise<PhotoStudioResult> {
  const jobId = request.jobId ?? randomUUID()
  const assertNotCancelled = () => {
    if (checkCancelled?.()) throw new Error('CANCELLED: Photo Studio render cancelled')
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
  let pipeline = await loadSourceBuffer(request.sourcePath)

  // 1. EXIF auto-orient
  if (request.autoOrient) {
    pipeline = pipeline.rotate()
  }

  let curW = request.autoOrient ? inspected.effectiveWidthPx : inspected.widthPx
  let curH = request.autoOrient ? inspected.effectiveHeightPx : inspected.heightPx

  // 2. Crop
  if (request.crop) {
    const { left, top, width, height } = request.crop
    if (left + width > curW || top + height > curH) {
      throw new Error(`INVALID_CROP: Crop region exceeds image bounds (${curW}x${curH})`)
    }
    pipeline = pipeline.extract({ left, top, width, height })
    curW = width
    curH = height
  }

  // 3. Rotate
  if (request.rotateDeg && request.rotateDeg !== 0) {
    pipeline = pipeline.rotate(request.rotateDeg, {
      background: hexToRgba(request.backgroundColour, 1),
    })
  }

  // Flatten onto background colour before borders/overlays
  pipeline = pipeline.flatten({ background: hexToRgba(request.backgroundColour, 1) })

  const b = request.border
  const nd = request.nameDob
  const hasNameDob =
    nd.enabled && (nd.candidateName.trim().length > 0 || nd.dob.trim().length > 0)

  const lines: string[] = []
  if (nd.candidateName.trim()) lines.push(nd.candidateName.trim())
  if (nd.dob.trim()) lines.push(nd.dob.trim())

  const combinedText = lines.join(' ')
  const fontUsed = hasNameDob
    ? detectScriptFont(combinedText, nd.fontFamily)
    : 'Noto Sans'

  // Determine inner photo dimensions
  const totalHorizFrame =
    b.outerThicknessPx * 2 + b.innerThicknessPx * 2 + b.paddingLeftPx + b.paddingRightPx
  const totalVertBorderPad =
    b.outerThicknessPx * 2 + b.innerThicknessPx * 2 + b.paddingTopPx + b.paddingBottomPx

  // Preliminary width for text rendering
  const basePhotoW = request.targetWidthPx
    ? request.exactFinalDimensions
      ? Math.max(20, request.targetWidthPx - totalHorizFrame)
      : request.targetWidthPx
    : curW

  let renderedText: {
    buffer: Buffer
    width: number
    height: number
    fontSizeUsedPt: number
  } | null = null
  let stripHeight = 0

  if (hasNameDob) {
    const textAvailWidth = Math.max(20, basePhotoW - nd.paddingPx * 2)
    const maxOverlayHeight =
      nd.position !== 'below-image'
        ? Math.max(24, Math.round((request.targetHeightPx ?? curH) * 0.3))
        : undefined

    renderedText = await renderTextBlock({
      lines,
      fontFamily: fontUsed,
      fontWeight: nd.fontWeight,
      fontSizePt: nd.fontSizePt,
      textColour: nd.textColour,
      align: nd.align,
      maxWidthPx: textAvailWidth,
      maxHeightPx: maxOverlayHeight,
      lineSpacing: nd.lineSpacing,
      dpi: request.dpi,
      autoFit: nd.autoFit,
    })
    stripHeight = renderedText.height + nd.paddingPx * 2
  }

  // Resize photo
  let targetPhotoW = basePhotoW
  let targetPhotoH = request.targetHeightPx
    ? request.exactFinalDimensions
      ? Math.max(
          20,
          request.targetHeightPx -
            totalVertBorderPad -
            (hasNameDob && nd.position === 'below-image' ? stripHeight : 0),
        )
      : request.targetHeightPx
    : undefined

  if (request.targetWidthPx || request.targetHeightPx) {
    pipeline = pipeline.resize({
      width: targetPhotoW,
      height: targetPhotoH,
      fit: targetPhotoW && targetPhotoH ? 'cover' : 'inside',
      kernel: 'lanczos3',
    })
  }

  const photoObj = await pipeline.png().toBuffer({ resolveWithObject: true })
  let canvasBuf = photoObj.data
  let canvasW = photoObj.info.width
  let canvasH = photoObj.info.height

  // 4. Name & DOB overlay or below-image strip
  if (hasNameDob && renderedText) {
    const maxTextW = Math.max(10, canvasW - nd.paddingPx * 2)
    const maxTextH = Math.max(10, stripHeight - nd.paddingPx * 2)
    let textBuf = renderedText.buffer
    let textW = renderedText.width
    if (textW > maxTextW || renderedText.height > maxTextH) {
      const fitted = await sharp(textBuf)
        .resize({ width: maxTextW, height: maxTextH, fit: 'inside', withoutEnlargement: true })
        .png()
        .toBuffer({ resolveWithObject: true })
      textBuf = fitted.data
      textW = fitted.info.width
    }

    const stripBg = hexToRgba(nd.stripColour, nd.stripEnabled ? nd.stripOpacity : 0)
    const textLeft =
      nd.align === 'left'
        ? nd.paddingPx
        : nd.align === 'right'
          ? Math.max(nd.paddingPx, canvasW - nd.paddingPx - textW)
          : Math.max(0, Math.round((canvasW - textW) / 2))

    if (nd.position === 'below-image') {
      // Extend canvas below photo
      const stripCanvas = await sharp({
        create: {
          width: canvasW,
          height: stripHeight,
          channels: 4,
          background: nd.stripEnabled ? hexToRgba(nd.stripColour, 1) : hexToRgba(request.backgroundColour, 1),
        },
      })
        .composite([{ input: textBuf, top: nd.paddingPx, left: textLeft }])
        .png()
        .toBuffer()

      canvasBuf = await sharp({
        create: {
          width: canvasW,
          height: canvasH + stripHeight,
          channels: 4,
          background: hexToRgba(request.backgroundColour, 1),
        },
      })
        .composite([
          { input: canvasBuf, top: 0, left: 0 },
          { input: stripCanvas, top: canvasH, left: 0 },
        ])
        .png()
        .toBuffer()
      canvasH += stripHeight
    } else {
      // Overlay top or bottom
      const stripTop = nd.position === 'overlay-top' ? 0 : Math.max(0, canvasH - stripHeight)
      const composites: OverlayOptions[] = []
      if (nd.stripEnabled) {
        const stripRect = await sharp({
          create: {
            width: canvasW,
            height: Math.min(stripHeight, canvasH),
            channels: 4,
            background: stripBg,
          },
        })
          .png()
          .toBuffer()
        composites.push({ input: stripRect, top: stripTop, left: 0 })
      }
      composites.push({
        input: textBuf,
        top: Math.min(stripTop + nd.paddingPx, Math.max(0, canvasH - 10)),
        left: textLeft,
      })
      canvasBuf = await sharp(canvasBuf).composite(composites).png().toBuffer()
    }
  }

  // 5. Inner border -> Padding -> Outer border
  let composed = sharp(canvasBuf)
  if (b.innerThicknessPx > 0) {
    composed = composed.extend({
      top: b.innerThicknessPx,
      right: b.innerThicknessPx,
      bottom: b.innerThicknessPx,
      left: b.innerThicknessPx,
      background: hexToRgba(b.innerColour, 1),
    })
  }
  if (
    b.paddingTopPx > 0 ||
    b.paddingRightPx > 0 ||
    b.paddingBottomPx > 0 ||
    b.paddingLeftPx > 0
  ) {
    composed = composed.extend({
      top: b.paddingTopPx,
      right: b.paddingRightPx,
      bottom: b.paddingBottomPx,
      left: b.paddingLeftPx,
      background: hexToRgba(b.backgroundColour, 1),
    })
  }
  if (b.outerThicknessPx > 0) {
    composed = composed.extend({
      top: b.outerThicknessPx,
      right: b.outerThicknessPx,
      bottom: b.outerThicknessPx,
      left: b.outerThicknessPx,
      background: hexToRgba(b.outerColour, 1),
    })
  }

  // Materialize borders/padding before exact-dimension resize so Sharp applies extend -> resize in order
  if (request.exactFinalDimensions && request.targetWidthPx && request.targetHeightPx) {
    const extendedBuf = await composed.png().toBuffer()
    composed = sharp(extendedBuf).resize(request.targetWidthPx, request.targetHeightPx, {
      fit: 'fill',
      kernel: 'lanczos3',
    })
  }

  composed = composed.withMetadata({ density: request.dpi })

  if (request.format === 'jpeg') {
    composed = composed
      .flatten({ background: hexToRgba(request.backgroundColour, 1) })
      .jpeg({ quality: request.quality, mozjpeg: true })
  } else {
    composed = composed.png({ compressionLevel: 6 })
  }

  const { data: finalBuffer, info: finalInfo } = await composed.toBuffer({
    resolveWithObject: true,
  })
  assertNotCancelled()

  const fontSizeUsedPt = renderedText?.fontSizeUsedPt ?? nd.fontSizePt

  if (request.previewOnly) {
    const mime = request.format === 'jpeg' ? 'image/jpeg' : 'image/png'
    return {
      jobId,
      outputPath: '',
      widthPx: finalInfo.width,
      heightPx: finalInfo.height,
      dpi: request.dpi,
      format: request.format,
      fileSizeBytes: finalBuffer.length,
      fontUsed,
      fontSizeUsedPt,
      previewDataUrl: `data:${mime};base64,${finalBuffer.toString('base64')}`,
    }
  }

  const outputPath = request.outputPath!
  const outDir = dirname(outputPath)
  if (!existsSync(outDir)) {
    mkdirSync(outDir, { recursive: true })
  }
  const tempPath = join(outDir, `.formease-studio-${randomUUID()}.${request.format}`)
  try {
    writeFileSync(tempPath, finalBuffer)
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
    widthPx: finalInfo.width,
    heightPx: finalInfo.height,
    dpi: request.dpi,
    format: request.format,
    fileSizeBytes: statSync(outputPath).size,
    fontUsed,
    fontSizeUsedPt,
  }
}

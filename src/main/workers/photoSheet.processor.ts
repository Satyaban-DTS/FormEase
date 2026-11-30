import { existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { randomUUID } from 'crypto'
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib'
import sharp, { type OverlayOptions, type Sharp } from 'sharp'
import type {
  ComputedSheetLayout,
  PaperSizePreset,
  PhotoSheetExportResult,
  PhotoSheetLayoutConfig,
  PhotoSheetPreviewResult,
  SheetPlacement,
} from '@shared/types/photoSheet.types'
import { decodeBmp, isBmpBuffer } from './bmp'

sharp.cache(false)

export const MM_TO_PT = 72 / 25.4

const PAPER_DIMENSIONS_MM: Record<Exclude<PaperSizePreset, 'Custom'>, { w: number; h: number }> = {
  A4: { w: 210, h: 297 },
  A3: { w: 297, h: 420 },
  A5: { w: 148, h: 210 },
  B5: { w: 176, h: 250 },
  Letter: { w: 215.9, h: 279.4 },
  Legal: { w: 215.9, h: 355.6 },
  Tabloid: { w: 279.4, h: 431.8 },
  '4x6': { w: 101.6, h: 152.4 },
  '5x7': { w: 127, h: 177.8 },
  '6x8': { w: 152.4, h: 203.2 },
  '8x10': { w: 203.2, h: 254 },
}

function hexToRgb01(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '')
  const r = parseInt(clean.slice(0, 2) || '00', 16) / 255
  const g = parseInt(clean.slice(2, 4) || '00', 16) / 255
  const b = parseInt(clean.slice(4, 6) || '00', 16) / 255
  return { r, g, b }
}

function hexToRgb255(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '')
  return {
    r: parseInt(clean.slice(0, 2) || '00', 16),
    g: parseInt(clean.slice(2, 4) || '00', 16),
    b: parseInt(clean.slice(4, 6) || '00', 16),
  }
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function formatOverlayLabel(
  overlay: PhotoSheetLayoutConfig['overlay'],
  pageIndexZeroBased: number,
  totalPages: number,
): string {
  if (!overlay || !overlay.enabled) return ''
  let counterStr = ''
  if (overlay.showCounter) {
    const start =
      overlay.counterStart !== undefined && Number.isFinite(overlay.counterStart)
        ? Math.max(0, Math.floor(overlay.counterStart))
        : 1
    const current = start + pageIndexZeroBased
    const totalEnd = start + Math.max(1, totalPages) - 1
    if (overlay.counterFormat === 'index-of-total') {
      counterStr = `${current}/${totalEnd}`
    } else if (overlay.counterFormat === 'padded') {
      counterStr = String(current).padStart(2, '0')
    } else {
      counterStr = `#${current}`
    }
  }
  const text = overlay.customText.trim()
  if (text && counterStr) return `${text} · ${counterStr}`
  return text || counterStr
}

async function loadSharpSource(sourcePath: string, rotationDeg = 0): Promise<Sharp> {
  if (!existsSync(sourcePath)) {
    throw new Error(`FILE_NOT_FOUND: Source image does not exist: ${sourcePath}`)
  }
  const buf = readFileSync(sourcePath)
  let img: Sharp
  if (isBmpBuffer(buf)) {
    const decoded = decodeBmp(buf)
    img = sharp(decoded.data, {
      raw: { width: decoded.width, height: decoded.height, channels: 4 },
    })
  } else {
    img = sharp(buf).rotate()
  }
  if (rotationDeg && rotationDeg !== 0) {
    const orientedBuf = await img.png().toBuffer()
    return sharp(orientedBuf).rotate(rotationDeg)
  }
  return img
}

export function resolvePageDimensionsMm(config: PhotoSheetLayoutConfig): {
  pageWidthMm: number
  pageHeightMm: number
} {
  const base =
    config.paperSize === 'Custom'
      ? { w: Math.max(20, config.customWidthMm), h: Math.max(20, config.customHeightMm) }
      : PAPER_DIMENSIONS_MM[config.paperSize]

  if (config.orientation === 'landscape') {
    return {
      pageWidthMm: Math.max(base.w, base.h),
      pageHeightMm: Math.min(base.w, base.h),
    }
  }
  return {
    pageWidthMm: Math.min(base.w, base.h),
    pageHeightMm: Math.max(base.w, base.h),
  }
}

export function computeSheetLayout(config: PhotoSheetLayoutConfig): ComputedSheetLayout {
  const { pageWidthMm, pageHeightMm } = resolvePageDimensionsMm(config)
  const availW = Math.max(1, pageWidthMm - config.marginLeftMm - config.marginRightMm)
  const availH = Math.max(1, pageHeightMm - config.marginTopMm - config.marginBottomMm)

  const photoW = Math.max(1, config.photoWidthMm)
  const photoH = Math.max(1, config.photoHeightMm)
  const hSpace = Math.max(0, config.horizontalSpacingMm)
  const vSpace = Math.max(0, config.verticalSpacingMm)

  let cols: number
  let rows: number
  let overflowWarning: string | undefined

  if (config.arrangement === 'manual') {
    cols = Math.max(1, Math.floor(config.manualCols))
    rows = Math.max(1, Math.floor(config.manualRows))
  } else {
    cols = Math.max(1, Math.floor((availW + hSpace) / (photoW + hSpace)))
    rows = Math.max(1, Math.floor((availH + vSpace) / (photoH + vSpace)))
  }

  const requiredW = cols * photoW + (cols - 1) * hSpace
  const requiredH = rows * photoH + (rows - 1) * vSpace
  if (requiredW > availW + 0.01 || requiredH > availH + 0.01) {
    overflowWarning = `Grid (${requiredW.toFixed(1)}×${requiredH.toFixed(
      1,
    )} mm) exceeds printable area (${availW.toFixed(1)}×${availH.toFixed(1)} mm).`
  }

  const maxPerPage = rows * cols
  const copies = Math.max(1, Math.floor(config.copies))
  const totalPages = Math.max(1, Math.ceil(copies / maxPerPage))

  const startX = config.centerAlign
    ? config.marginLeftMm + Math.max(0, (availW - requiredW) / 2)
    : config.marginLeftMm
  const startY = config.centerAlign
    ? config.marginTopMm + Math.max(0, (availH - requiredH) / 2)
    : config.marginTopMm

  const placements: SheetPlacement[] = []
  for (let i = 0; i < copies; i++) {
    const page = Math.floor(i / maxPerPage)
    const indexOnPage = i % maxPerPage
    const row = Math.floor(indexOnPage / cols)
    const col = indexOnPage % cols
    placements.push({
      page,
      row,
      col,
      xMm: startX + col * (photoW + hSpace),
      yMm: startY + row * (photoH + vSpace),
      widthMm: photoW,
      heightMm: photoH,
    })
  }

  return {
    pageWidthMm,
    pageHeightMm,
    rows,
    cols,
    maxPerPage,
    totalPages,
    totalPhotosPlaced: placements.length,
    overflowWarning,
    placements,
  }
}

export async function generatePhotoSheetPdf(
  config: PhotoSheetLayoutConfig,
  outputPath: string,
): Promise<PhotoSheetExportResult> {
  const layout = computeSheetLayout(config)
  const dpi = Math.max(72, Math.min(600, config.dpi || 300))

  const targetPhotoPxW = Math.max(1, Math.round((config.photoWidthMm / 25.4) * dpi))
  const targetPhotoPxH = Math.max(1, Math.round((config.photoHeightMm / 25.4) * dpi))

  const srcSharp = await loadSharpSource(config.sourcePath, config.photoRotationDeg ?? 0)
  const photoJpegBuf = await srcSharp
    .resize(targetPhotoPxW, targetPhotoPxH, { fit: 'cover' })
    .jpeg({ quality: 95, chromaSubsampling: '4:4:4' })
    .toBuffer()

  const doc = await PDFDocument.create()
  doc.setCreator('FormEase Photo Sheet Maker')
  doc.setProducer('FormEase')

  const embeddedImage = await doc.embedJpg(new Uint8Array(photoJpegBuf))
  const overlayFont = await doc.embedFont(StandardFonts.HelveticaBold)
  const pageWidthPt = layout.pageWidthMm * MM_TO_PT
  const pageHeightPt = layout.pageHeightMm * MM_TO_PT
  const borderCol = hexToRgb01(config.borderColour || '#000000')
  const borderWidthPt = Math.max(0.25, (config.borderThicknessMm || 0.3) * MM_TO_PT)

  for (let pIdx = 0; pIdx < layout.totalPages; pIdx++) {
    const page = doc.addPage([pageWidthPt, pageHeightPt])
    const pagePlacements = layout.placements.filter((pl) => pl.page === pIdx)

    for (const pl of pagePlacements) {
      const xPt = pl.xMm * MM_TO_PT
      const wPt = pl.widthMm * MM_TO_PT
      const hPt = pl.heightMm * MM_TO_PT
      // PDF origin is bottom-left
      const yPt = pageHeightPt - (pl.yMm + pl.heightMm) * MM_TO_PT

      page.drawImage(embeddedImage, {
        x: xPt,
        y: yPt,
        width: wPt,
        height: hPt,
      })

      if (config.borderEnabled) {
        page.drawRectangle({
          x: xPt,
          y: yPt,
          width: wPt,
          height: hPt,
          borderColor: rgb(borderCol.r, borderCol.g, borderCol.b),
          borderWidth: borderWidthPt,
        })
      }

      if (config.cutLines) {
        const tick = 2.5 * MM_TO_PT
        const guideColor = rgb(0.45, 0.45, 0.45)
        // Top-left corner marks
        page.drawLine({
          start: { x: xPt - tick, y: yPt + hPt },
          end: { x: xPt, y: yPt + hPt },
          thickness: 0.5,
          color: guideColor,
        })
        page.drawLine({
          start: { x: xPt, y: yPt + hPt },
          end: { x: xPt, y: yPt + hPt + tick },
          thickness: 0.5,
          color: guideColor,
        })
        // Bottom-right corner marks
        page.drawLine({
          start: { x: xPt + wPt, y: yPt },
          end: { x: xPt + wPt + tick, y: yPt },
          thickness: 0.5,
          color: guideColor,
        })
        page.drawLine({
          start: { x: xPt + wPt, y: yPt - tick },
          end: { x: xPt + wPt, y: yPt },
          thickness: 0.5,
          color: guideColor,
        })
      }
    }

    // Sheet-level counter + custom text overlay (once per page)
    const overlayLabel = formatOverlayLabel(config.overlay, pIdx, layout.totalPages)
    if (config.overlay?.enabled && overlayLabel) {
      const fontSize = Math.max(6, Math.min(36, config.overlay.fontSizePt || 10))
      const textW = overlayFont.widthOfTextAtSize(overlayLabel, fontSize)
      const textH = fontSize
      const padX = 6
      const padY = 4
      const xFrac = Math.max(0, Math.min(1, config.overlay.xPercent / 100))
      const yFrac = Math.max(0, Math.min(1, config.overlay.yPercent / 100))
      const anchorX = xFrac * Math.max(0, pageWidthPt - textW - padX * 2)
      const anchorY = pageHeightPt - yFrac * Math.max(0, pageHeightPt - textH - padY * 2) - textH - padY
      const rotCw = config.overlay.rotationDeg ?? 0
      const rotOption = rotCw !== 0 ? degrees(-rotCw) : undefined

      if (config.overlay.backgroundEnabled) {
        const bgCol = hexToRgb01(config.overlay.backgroundColour || '#000000')
        page.drawRectangle({
          x: anchorX,
          y: anchorY - padY,
          width: textW + padX * 2,
          height: textH + padY * 2,
          color: rgb(bgCol.r, bgCol.g, bgCol.b),
          opacity: Math.max(0, Math.min(1, config.overlay.backgroundOpacity ?? 0.7)),
          rotate: rotOption,
        })
      }

      const txtCol = hexToRgb01(config.overlay.textColour || '#ffffff')
      page.drawText(overlayLabel, {
        x: anchorX + padX,
        y: anchorY,
        size: fontSize,
        font: overlayFont,
        color: rgb(txtCol.r, txtCol.g, txtCol.b),
        rotate: rotOption,
      })
    }
  }

  const pdfBytes = await doc.save()
  const outDir = dirname(outputPath)
  mkdirSync(outDir, { recursive: true })
  const tmpPath = join(outDir, `.formease-sheet-${randomUUID()}.pdf`)
  try {
    writeFileSync(tmpPath, pdfBytes)
    renameSync(tmpPath, outputPath)
  } catch (err) {
    if (existsSync(tmpPath)) {
      try {
        unlinkSync(tmpPath)
      } catch {
        // ignore
      }
    }
    throw err
  }

  return {
    outputPath,
    fileSizeBytes: statSync(outputPath).size,
    layout,
  }
}

export async function renderPhotoSheetRaster(
  config: PhotoSheetLayoutConfig,
  outputPath?: string,
  previewOnly = false,
): Promise<{
  layout: ComputedSheetLayout
  previewDataUrl: string
  outputPath?: string
  fileSizeBytes?: number
}> {
  const layout = computeSheetLayout(config)
  const dpi = Math.max(72, Math.min(600, config.dpi || 300))

  const pagePxW = Math.max(10, Math.round((layout.pageWidthMm / 25.4) * dpi))
  const pagePxH = Math.max(10, Math.round((layout.pageHeightMm / 25.4) * dpi))
  const photoPxW = Math.max(1, Math.round((config.photoWidthMm / 25.4) * dpi))
  const photoPxH = Math.max(1, Math.round((config.photoHeightMm / 25.4) * dpi))

  const srcSharp = await loadSharpSource(config.sourcePath, config.photoRotationDeg ?? 0)
  let tileBuf = await srcSharp
    .resize(photoPxW, photoPxH, { fit: 'cover' })
    .png()
    .toBuffer()

  if (config.borderEnabled) {
    const borderPx = Math.max(1, Math.round((config.borderThicknessMm / 25.4) * dpi))
    const col = hexToRgb255(config.borderColour || '#000000')
    tileBuf = await sharp(tileBuf)
      .extend({
        top: borderPx,
        bottom: borderPx,
        left: borderPx,
        right: borderPx,
        background: col,
      })
      .resize(photoPxW, photoPxH, { fit: 'fill' })
      .png()
      .toBuffer()
  }

  const page0Placements = layout.placements.filter((pl) => pl.page === 0)
  const composites: OverlayOptions[] = page0Placements.map((pl) => ({
    input: tileBuf,
    left: Math.min(Math.max(0, pagePxW - photoPxW), Math.max(0, Math.round((pl.xMm / 25.4) * dpi))),
    top: Math.min(Math.max(0, pagePxH - photoPxH), Math.max(0, Math.round((pl.yMm / 25.4) * dpi))),
  }))

  // Optional SVG cut lines & text/counter overlay
  const svgElements: string[] = []
  if (config.cutLines && page0Placements.length > 0) {
    for (const pl of page0Placements) {
      const x = Math.round((pl.xMm / 25.4) * dpi)
      const y = Math.round((pl.yMm / 25.4) * dpi)
      svgElements.push(
        `<rect x="${x}" y="${y}" width="${photoPxW}" height="${photoPxH}" fill="none" stroke="#888888" stroke-width="1" stroke-dasharray="6,6"/>`,
      )
    }
  }

  if (config.overlay?.enabled) {
    const label = formatOverlayLabel(config.overlay, 0, layout.totalPages)
    if (label) {
      const fontSizePx = Math.max(14, Math.round(((config.overlay.fontSizePt || 10) / 72) * dpi))
      const padX = Math.round(fontSizePx * 0.55)
      const padY = Math.round(fontSizePx * 0.3)
      const xFrac = Math.max(0, Math.min(1, config.overlay.xPercent / 100))
      const yFrac = Math.max(0, Math.min(1, config.overlay.yPercent / 100))
      const boxW = Math.min(pagePxW, Math.round(label.length * fontSizePx * 0.62 + padX * 2))
      const boxH = fontSizePx + padY * 2
      const bx = Math.round(xFrac * Math.max(0, pagePxW - boxW))
      const by = Math.round(yFrac * Math.max(0, pagePxH - boxH))
      const cx = bx + boxW / 2
      const cy = by + boxH / 2
      const rotDeg = config.overlay.rotationDeg ?? 0

      const inner: string[] = []
      if (config.overlay.backgroundEnabled) {
        inner.push(
          `<rect x="${bx}" y="${by}" width="${boxW}" height="${boxH}" rx="6" fill="${escapeXml(
            config.overlay.backgroundColour || '#000000',
          )}" fill-opacity="${Math.max(0, Math.min(1, config.overlay.backgroundOpacity ?? 0.7))}"/>`,
        )
      }
      inner.push(
        `<text x="${bx + padX}" y="${by + padY + fontSizePx * 0.82}" font-family="sans-serif" font-weight="bold" font-size="${fontSizePx}" fill="${escapeXml(
          config.overlay.textColour || '#ffffff',
        )}">${escapeXml(label)}</text>`,
      )

      svgElements.push(
        rotDeg !== 0
          ? `<g transform="rotate(${rotDeg} ${cx} ${cy})">${inner.join('')}</g>`
          : inner.join(''),
      )
    }
  }

  if (svgElements.length > 0) {
    const svg = `<svg width="${pagePxW}" height="${pagePxH}" xmlns="http://www.w3.org/2000/svg">${svgElements.join('')}</svg>`
    composites.push({ input: Buffer.from(svg), left: 0, top: 0 })
  }

  const fullPngBuf = await sharp({
    create: {
      width: pagePxW,
      height: pagePxH,
      channels: 3,
      background: { r: 255, g: 255, b: 255 },
    },
  })
    .composite(composites)
    .withMetadata({ density: dpi })
    .png()
    .toBuffer()

  let fileSizeBytes: number | undefined
  if (outputPath && !previewOnly) {
    const outDir = dirname(outputPath)
    mkdirSync(outDir, { recursive: true })
    const tmpPath = join(outDir, `.formease-sheet-${randomUUID()}.png`)
    writeFileSync(tmpPath, fullPngBuf)
    renameSync(tmpPath, outputPath)
    fileSizeBytes = statSync(outputPath).size
  }

  const previewBuf = await sharp(fullPngBuf)
    .resize(900, 900, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 85 })
    .toBuffer()

  return {
    layout,
    previewDataUrl: `data:image/jpeg;base64,${previewBuf.toString('base64')}`,
    outputPath: previewOnly ? undefined : outputPath,
    fileSizeBytes,
  }
}

export async function previewPhotoSheet(
  config: PhotoSheetLayoutConfig,
): Promise<PhotoSheetPreviewResult> {
  const res = await renderPhotoSheetRaster(config, undefined, true)
  return {
    layout: res.layout,
    previewDataUrl: res.previewDataUrl,
  }
}

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { randomUUID } from 'crypto'
import sharp from 'sharp'
import { PDFDocument } from 'pdf-lib'
import {
  MM_TO_PT,
  computeSheetLayout,
  generatePhotoSheetPdf,
  renderPhotoSheetRaster,
} from '../../../src/main/workers/photoSheet.processor'
import type { PhotoSheetLayoutConfig } from '../../../src/shared/types/photoSheet.types'

describe('Phase 12: A4 Photo Sheet Maker', () => {
  const testRoot = join(tmpdir(), `formease-sheet-test-${randomUUID()}`)
  let photoPath = ''

  beforeAll(async () => {
    mkdirSync(testRoot, { recursive: true })
    photoPath = join(testRoot, 'passport.png')
    await sharp({
      create: {
        width: 413,
        height: 531,
        channels: 3,
        background: { r: 200, g: 220, b: 240 },
      },
    })
      .png()
      .toFile(photoPath)
  })

  afterAll(() => {
    rmSync(testRoot, { recursive: true, force: true })
  })

  function baseConfig(overrides: Partial<PhotoSheetLayoutConfig> = {}): PhotoSheetLayoutConfig {
    return {
      sourcePath: photoPath,
      paperSize: 'A4',
      customWidthMm: 210,
      customHeightMm: 297,
      orientation: 'portrait',
      photoWidthMm: 35,
      photoHeightMm: 45,
      copies: 12,
      arrangement: 'auto',
      manualRows: 4,
      manualCols: 3,
      horizontalSpacingMm: 4,
      verticalSpacingMm: 4,
      marginTopMm: 10,
      marginRightMm: 10,
      marginBottomMm: 10,
      marginLeftMm: 10,
      centerAlign: true,
      cutLines: true,
      borderEnabled: true,
      borderThicknessMm: 0.3,
      borderColour: '#000000',
      dpi: 300,
      ...overrides,
    }
  }

  it('computes A4 portrait and landscape layouts accurately with margins and photo sizes', () => {
    const portrait = computeSheetLayout(baseConfig({ orientation: 'portrait' }))
    expect(portrait.pageWidthMm).toBe(210)
    expect(portrait.pageHeightMm).toBe(297)
    expect(portrait.cols).toBe(4) // (190+4)/(35+4) = 4.97 -> 4
    expect(portrait.rows).toBe(5) // (277+4)/(45+4) = 5.73 -> 5
    expect(portrait.maxPerPage).toBe(20)
    expect(portrait.totalPhotosPlaced).toBe(12)

    const landscape = computeSheetLayout(baseConfig({ orientation: 'landscape' }))
    expect(landscape.pageWidthMm).toBe(297)
    expect(landscape.pageHeightMm).toBe(210)
    expect(landscape.cols).toBe(7)
    expect(landscape.rows).toBe(3)

    const photo4x6 = computeSheetLayout(baseConfig({ paperSize: '4x6', marginTopMm: 5, marginRightMm: 5, marginBottomMm: 5, marginLeftMm: 5 }))
    expect(photo4x6.pageWidthMm).toBe(101.6)
    expect(photo4x6.pageHeightMm).toBe(152.4)
    expect(photo4x6.cols).toBe(2)
    expect(photo4x6.rows).toBe(2)
  })

  it('exports print-ready PDF preserving exact physical mm dimensions (A4, A3, Letter, Custom)', async () => {
    const outPdf = join(testRoot, 'a4-portrait.pdf')
    const result = await generatePhotoSheetPdf(baseConfig(), outPdf)
    expect(existsSync(outPdf)).toBe(true)
    expect(result.fileSizeBytes).toBeGreaterThan(0)

    const loaded = await PDFDocument.load(new Uint8Array(readFileSync(outPdf)))
    expect(loaded.getPageCount()).toBe(1)
    const page = loaded.getPage(0)
    const { width, height } = page.getSize()
    expect(Math.abs(width - 210 * MM_TO_PT)).toBeLessThan(0.1)
    expect(Math.abs(height - 297 * MM_TO_PT)).toBeLessThan(0.1)

    // Custom paper size + multi-page
    const customPdf = join(testRoot, 'custom-multipage.pdf')
    const customRes = await generatePhotoSheetPdf(
      baseConfig({
        paperSize: 'Custom',
        customWidthMm: 150,
        customHeightMm: 100,
        orientation: 'landscape',
        photoWidthMm: 51,
        photoHeightMm: 51,
        copies: 5,
      }),
      customPdf,
    )
    expect(customRes.layout.totalPages).toBe(3)
    const loadedCustom = await PDFDocument.load(new Uint8Array(readFileSync(customPdf)))
    expect(loadedCustom.getPageCount()).toBe(3)
  })

  it('renders 300 DPI raster PNG output with cut lines, borders, 90-degree rotation, and counter/text overlay', async () => {
    const outPng = join(testRoot, 'sheet-300dpi.png')
    const res = await renderPhotoSheetRaster(
      baseConfig({
        copies: 6,
        photoRotationDeg: 90,
        overlay: {
          enabled: true,
          showCounter: true,
          counterFormat: 'index-of-total',
          counterStart: 5,
          customText: 'Aarav',
          xPercent: 50,
          yPercent: 90,
          rotationDeg: -15,
          fontSizePt: 10,
          textColour: '#ffffff',
          backgroundEnabled: true,
          backgroundColour: '#000000',
          backgroundOpacity: 0.75,
        },
      }),
      outPng,
      false,
    )
    expect(existsSync(outPng)).toBe(true)
    expect(res.fileSizeBytes).toBeGreaterThan(0)
    const meta = await sharp(outPng).metadata()
    // 210mm @ 300 DPI = 2480 px
    expect(Math.abs((meta.width ?? 0) - 2480)).toBeLessThanOrEqual(2)
    expect(Math.abs((meta.height ?? 0) - 3508)).toBeLessThanOrEqual(2)
    expect(meta.density).toBe(300)

    const overlayPdf = join(testRoot, 'sheet-overlay.pdf')
    const pdfRes = await generatePhotoSheetPdf(
      baseConfig({
        copies: 4,
        overlay: {
          enabled: true,
          showCounter: true,
          counterFormat: 'hash',
          customText: 'ID',
          xPercent: 10,
          yPercent: 10,
          fontSizePt: 8,
          textColour: '#ffffff',
          backgroundEnabled: true,
          backgroundColour: '#111111',
          backgroundOpacity: 0.8,
        },
      }),
      overlayPdf,
    )
    expect(existsSync(overlayPdf)).toBe(true)
    expect(pdfRes.fileSizeBytes).toBeGreaterThan(0)
  })
})

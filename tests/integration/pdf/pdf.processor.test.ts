import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { PDFDocument, PageSizes, degrees } from 'pdf-lib'
import sharp from 'sharp'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, statSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import {
  inspectPdf,
  mergePdfs,
  splitPdf,
  extractPdfPages,
  deletePdfPages,
  reorderPdfPages,
  rotatePdfPages,
  imagesToPdf,
  convertPdfPageSize,
  compressPdf,
} from '../../../src/main/workers/pdf.processor'

describe('Phase 7: PDF Toolkit Processor', () => {
  let tempDir: string

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'formease-pdf-test-'))
  })

  afterEach(() => {
    try {
      rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    } catch {
      // Ignore transient Windows temp cleanup lock
    }
  })

  async function createPdf(
    filename: string,
    pageSpecs: Array<{ width: number; height: number; rotation?: number }>,
    title?: string,
  ): Promise<string> {
    const doc = await PDFDocument.create()
    if (title) doc.setTitle(title)
    doc.setCreator('FormEase Test')
    for (const spec of pageSpecs) {
      const p = doc.addPage([spec.width, spec.height])
      if (spec.rotation) p.setRotation(degrees(spec.rotation))
    }
    const outPath = join(tempDir, filename)
    writeFileSync(outPath, await doc.save())
    return outPath
  }

  it('inspects one-page PDF and extracts metadata & page dimensions', async () => {
    const onePage = await createPdf(
      'one.pdf',
      [{ width: PageSizes.A4[0], height: PageSizes.A4[1] }],
      'Passport Form',
    )

    const info = await inspectPdf(onePage)
    expect(info.pageCount).toBe(1)
    expect(info.isEncrypted).toBe(false)
    expect(info.title).toBe('Passport Form')
    expect(info.creator).toBe('FormEase Test')
    expect(info.pages[0].widthMm).toBeCloseTo(210, 0)
    expect(info.pages[0].heightMm).toBeCloseTo(297, 0)
  })

  it('merges, splits, extracts, deletes, reorders, and rotates a large 50-page PDF', async () => {
    const pages50 = Array.from({ length: 50 }, (_, i) => ({
      width: i % 2 === 0 ? PageSizes.A4[0] : PageSizes.Letter[0],
      height: i % 2 === 0 ? PageSizes.A4[1] : PageSizes.Letter[1],
    }))
    const largePdf = await createPdf('large-50.pdf', pages50)
    const extraPdf = await createPdf('extra.pdf', [{ width: 400, height: 600 }])

    // Merge 50 + 1 = 51 pages
    const mergedPath = join(tempDir, 'merged.pdf')
    const merged = await mergePdfs([largePdf, extraPdf], mergedPath)
    expect(merged.pageCount).toBe(51)

    // Split by ranges
    const splitDir = join(tempDir, 'split')
    const splitRes = await splitPdf(mergedPath, splitDir, [
      { from: 1, to: 10 },
      { from: 11, to: 51 },
    ])
    expect(splitRes.fileCount).toBe(2)
    expect((await inspectPdf(splitRes.outputPaths[0])).pageCount).toBe(10)
    expect((await inspectPdf(splitRes.outputPaths[1])).pageCount).toBe(41)

    // Extract pages [5, 1, 51]
    const extractedPath = join(tempDir, 'extracted.pdf')
    const extracted = await extractPdfPages(mergedPath, extractedPath, [5, 1, 51])
    expect(extracted.pageCount).toBe(3)

    // Delete page 2
    const deletedPath = join(tempDir, 'deleted.pdf')
    const deleted = await deletePdfPages(extractedPath, deletedPath, [2])
    expect(deleted.pageCount).toBe(2)

    // Reorder [2, 1]
    const reorderedPath = join(tempDir, 'reordered.pdf')
    const reordered = await reorderPdfPages(deletedPath, reorderedPath, [2, 1])
    expect(reordered.pageCount).toBe(2)

    // Rotate page 1 by 90 deg
    const rotatedPath = join(tempDir, 'rotated.pdf')
    await rotatePdfPages(reorderedPath, rotatedPath, 90, [1])
    const rotInfo = await inspectPdf(rotatedPath)
    expect(rotInfo.pages[0].rotation).toBe(90)
    expect(rotInfo.pages[1].rotation).toBe(0)
  })

  it('converts mixed page sizes to A4 and custom dimensions while preserving orientation', async () => {
    const mixed = await createPdf('mixed.pdf', [
      { width: PageSizes.Letter[0], height: PageSizes.Letter[1] }, // portrait
      { width: 800, height: 500 }, // landscape
    ])

    const a4Out = join(tempDir, 'a4.pdf')
    await convertPdfPageSize({
      sourcePath: mixed,
      outputPath: a4Out,
      pageSize: 'A4',
      preserveOrientation: true,
    })

    const a4Info = await inspectPdf(a4Out)
    expect(a4Info.pageCount).toBe(2)
    // Page 1 portrait A4
    expect(a4Info.pages[0].widthMm).toBeCloseTo(210, 0)
    expect(a4Info.pages[0].heightMm).toBeCloseTo(297, 0)
    // Page 2 landscape A4
    expect(a4Info.pages[1].widthMm).toBeCloseTo(297, 0)
    expect(a4Info.pages[1].heightMm).toBeCloseTo(210, 0)

    // Custom dimensions (150 x 100 mm)
    const customOut = join(tempDir, 'custom.pdf')
    await convertPdfPageSize({
      sourcePath: mixed,
      outputPath: customOut,
      pageSize: 'custom',
      customWidthMm: 150,
      customHeightMm: 100,
      preserveOrientation: false,
    })
    const customInfo = await inspectPdf(customOut)
    expect(customInfo.pages[0].widthMm).toBeCloseTo(150, 0)
    expect(customInfo.pages[0].heightMm).toBeCloseTo(100, 0)
  })

  it('creates scanned PDFs from JPEG, PNG, and WebP images', async () => {
    const jpgPath = join(tempDir, 'scan1.jpg')
    const pngPath = join(tempDir, 'scan2.png')
    const webpPath = join(tempDir, 'scan3.webp')

    const raw = Buffer.alloc(300 * 400 * 3, 180)
    await sharp(raw, { raw: { width: 300, height: 400, channels: 3 } }).jpeg().toFile(jpgPath)
    await sharp(raw, { raw: { width: 300, height: 400, channels: 3 } }).png().toFile(pngPath)
    await sharp(raw, { raw: { width: 300, height: 400, channels: 3 } }).webp().toFile(webpPath)

    const outPdf = join(tempDir, 'scanned.pdf')
    const res = await imagesToPdf({
      imagePaths: [jpgPath, pngPath, webpPath],
      outputPath: outPdf,
      pageSize: 'A4',
      marginMm: 10,
    })

    expect(res.pageCount).toBe(3)
    expect(res.fileSizeBytes).toBe(statSync(outPdf).size)
  })

  it('handles encrypted and corrupted PDFs gracefully without crashing', async () => {
    // Corrupted PDF
    const corruptPath = join(tempDir, 'corrupt.pdf')
    writeFileSync(corruptPath, '%PDF-1.4\nCORRUPT GARBAGE DATA')
    await expect(inspectPdf(corruptPath)).rejects.toThrow(/PDF_CORRUPT/)

    // Simulated encrypted PDF with real /Encrypt dictionary in trailer
    const encryptedPath = join(tempDir, 'encrypted.pdf')
    const baseDoc = await PDFDocument.create()
    baseDoc.addPage([300, 300])
    baseDoc.context.trailerInfo.Encrypt = baseDoc.context.register(
      baseDoc.context.obj({ Filter: 'Standard', V: 2, R: 3, O: '0000', U: '0000', P: -4 }),
    )
    const baseBytes = await baseDoc.save({ useObjectStreams: false })
    writeFileSync(encryptedPath, baseBytes)

    const encInfo = await inspectPdf(encryptedPath)
    expect(encInfo.isEncrypted).toBe(true)

    await expect(
      rotatePdfPages(encryptedPath, join(tempDir, 'enc-rot.pdf'), 90),
    ).rejects.toThrow(/PDF_ENCRYPTED|PDF_CORRUPT/)
  })

  it('compresses PDFs and reports compression honestly', async () => {
    const src = await createPdf('to-compress.pdf', [
      { width: PageSizes.A4[0], height: PageSizes.A4[1] },
      { width: PageSizes.A4[0], height: PageSizes.A4[1] },
    ])
    const out = join(tempDir, 'compressed.pdf')
    const res = await compressPdf({ sourcePath: src, outputPath: out, preset: 'ebook' })

    expect(res.outputSizeBytes).toBe(statSync(out).size)
    expect(res.compressed).toBe(res.outputSizeBytes < res.originalSizeBytes)
  })
})

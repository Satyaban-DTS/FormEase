import { PDFDocument, PageSizes, degrees } from 'pdf-lib'
import sharp from 'sharp'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'fs'
import { basename, dirname, extname, join, resolve } from 'path'
import { randomUUID } from 'crypto'
import { execFile } from 'child_process'
import { promisify } from 'util'
import type {
  PdfCompressResult,
  PdfInspectResult,
  PdfOutputResult,
  PdfSplitResult,
  PdfToolsAvailability,
} from '@shared/types/pdf.types'
import { decodeBmp, isBmpBuffer } from './bmp'

const execFileAsync = promisify(execFile)
sharp.cache(false)

const PT_TO_MM = 25.4 / 72
const MM_TO_PT = 72 / 25.4

/**
 * Converts a Node Buffer to a clean ArrayBuffer (avoids cross-realm Uint8Array instanceof issues in Vitest/jsdom).
 */
function toArrayBuffer(buf: Buffer | Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(buf.byteLength)
  copy.set(buf)
  return copy.buffer
}

function assertNotOverwrite(sourcePath: string, outputPath: string): void {
  if (resolve(sourcePath) === resolve(outputPath)) {
    throw new Error('INVALID_OUTPUT_PATH: Cannot overwrite original source PDF')
  }
}

function writePdfAtomically(outputPath: string, bytes: Uint8Array): number {
  const outDir = dirname(outputPath)
  if (!existsSync(outDir)) {
    mkdirSync(outDir, { recursive: true })
  }
  const tempPath = join(outDir, `.formease-pdf-${randomUUID()}.pdf`)
  try {
    writeFileSync(tempPath, bytes)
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
  return statSync(outputPath).size
}

async function loadPdfStrict(sourcePath: string): Promise<PDFDocument> {
  if (!existsSync(sourcePath)) {
    throw new Error(`FILE_NOT_FOUND: PDF file does not exist: ${sourcePath}`)
  }
  const bytes = toArrayBuffer(readFileSync(sourcePath))
  try {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: false })
    return doc
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    if (/encrypted/i.test(msg)) {
      throw new Error(`PDF_ENCRYPTED: PDF is password-protected or encrypted: ${basename(sourcePath)}`)
    }
    throw new Error(`PDF_CORRUPT: Failed to parse PDF (${basename(sourcePath)}): ${msg}`)
  }
}

async function commandExists(cmd: string): Promise<boolean> {
  try {
    await execFileAsync(cmd, ['--version'], { timeout: 3000 })
    return true
  } catch {
    return false
  }
}

export async function checkPdfTools(): Promise<PdfToolsAvailability> {
  const [qpdfAvailable, gs64, gsUnix] = await Promise.all([
    commandExists('qpdf'),
    commandExists('gswin64c'),
    commandExists('gs'),
  ])
  return {
    qpdfAvailable,
    ghostscriptAvailable: gs64 || gsUnix,
  }
}

export async function inspectPdf(sourcePath: string): Promise<PdfInspectResult> {
  if (!existsSync(sourcePath)) {
    throw new Error(`FILE_NOT_FOUND: PDF file does not exist: ${sourcePath}`)
  }
  const fileSizeBytes = statSync(sourcePath).size
  const bytes = toArrayBuffer(readFileSync(sourcePath))

  let doc: PDFDocument
  let isEncrypted = false
  try {
    doc = await PDFDocument.load(bytes, { ignoreEncryption: false })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    if (/encrypted/i.test(msg)) {
      isEncrypted = true
      try {
        doc = await PDFDocument.load(bytes, { ignoreEncryption: true })
      } catch {
        return {
          path: sourcePath,
          name: basename(sourcePath),
          fileSizeBytes,
          pageCount: 0,
          isEncrypted: true,
          title: null,
          author: null,
          subject: null,
          creator: null,
          producer: null,
          creationDate: null,
          modificationDate: null,
          pages: [],
        }
      }
    } else {
      throw new Error(`PDF_CORRUPT: Failed to parse PDF (${basename(sourcePath)}): ${msg}`)
    }
  }

  try {
    const pages = doc.getPages().map((page, i) => {
      const { width, height } = page.getSize()
      const rotation = page.getRotation().angle
      return {
        pageNumber: i + 1,
        widthPt: Number(width.toFixed(2)),
        heightPt: Number(height.toFixed(2)),
        widthMm: Number((width * PT_TO_MM).toFixed(1)),
        heightMm: Number((height * PT_TO_MM).toFixed(1)),
        rotation,
      }
    })

    return {
      path: sourcePath,
      name: basename(sourcePath),
      fileSizeBytes,
      pageCount: doc.getPageCount(),
      isEncrypted,
      title: doc.getTitle() ?? null,
      author: doc.getAuthor() ?? null,
      subject: doc.getSubject() ?? null,
      creator: doc.getCreator() ?? null,
      producer: doc.getProducer() ?? null,
      creationDate: doc.getCreationDate()?.toISOString() ?? null,
      modificationDate: doc.getModificationDate()?.toISOString() ?? null,
      pages,
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    throw new Error(`PDF_CORRUPT: Failed to parse PDF (${basename(sourcePath)}): ${msg}`)
  }
}

export function readPdfBytesBase64(sourcePath: string): string {
  if (!existsSync(sourcePath)) {
    throw new Error(`FILE_NOT_FOUND: PDF file does not exist: ${sourcePath}`)
  }
  return readFileSync(sourcePath).toString('base64')
}

export async function mergePdfs(
  sourcePaths: string[],
  outputPath: string,
): Promise<PdfOutputResult> {
  for (const src of sourcePaths) {
    assertNotOverwrite(src, outputPath)
  }

  const merged = await PDFDocument.create()
  for (const src of sourcePaths) {
    const doc = await loadPdfStrict(src)
    const copiedPages = await merged.copyPages(doc, doc.getPageIndices())
    for (const p of copiedPages) {
      merged.addPage(p)
    }
  }

  const bytes = await merged.save()
  const fileSizeBytes = writePdfAtomically(outputPath, bytes)
  return {
    outputPath,
    pageCount: merged.getPageCount(),
    fileSizeBytes,
  }
}

export async function splitPdf(
  sourcePath: string,
  outputDir: string,
  ranges?: Array<{ from: number; to: number }>,
): Promise<PdfSplitResult> {
  const srcDoc = await loadPdfStrict(sourcePath)
  const totalPages = srcDoc.getPageCount()
  const base = basename(sourcePath, extname(sourcePath))

  if (!existsSync(outputDir)) {
    mkdirSync(outputDir, { recursive: true })
  }

  const effectiveRanges =
    ranges && ranges.length > 0
      ? ranges
      : Array.from({ length: totalPages }, (_, i) => ({ from: i + 1, to: i + 1 }))

  const outputPaths: string[] = []
  for (let idx = 0; idx < effectiveRanges.length; idx++) {
    const { from, to } = effectiveRanges[idx]
    if (from < 1 || to > totalPages || from > to) {
      throw new Error(`INVALID_PAGE_RANGE: Range ${from}-${to} is invalid for ${totalPages}-page PDF`)
    }
    const outDoc = await PDFDocument.create()
    const indices = Array.from({ length: to - from + 1 }, (_, k) => from - 1 + k)
    const copied = await outDoc.copyPages(srcDoc, indices)
    for (const p of copied) outDoc.addPage(p)

    const suffix = from === to ? `page-${from}` : `pages-${from}-${to}`
    const outPath = join(outputDir, `${base}-${suffix}.pdf`)
    assertNotOverwrite(sourcePath, outPath)
    writePdfAtomically(outPath, await outDoc.save())
    outputPaths.push(outPath)
  }

  return { outputPaths, fileCount: outputPaths.length }
}

export async function extractPdfPages(
  sourcePath: string,
  outputPath: string,
  pages: number[],
): Promise<PdfOutputResult> {
  assertNotOverwrite(sourcePath, outputPath)
  const srcDoc = await loadPdfStrict(sourcePath)
  const total = srcDoc.getPageCount()

  const indices = pages.map((p) => {
    if (p < 1 || p > total) {
      throw new Error(`INVALID_PAGE_NUMBER: Page ${p} is out of bounds (1..${total})`)
    }
    return p - 1
  })

  const outDoc = await PDFDocument.create()
  const copied = await outDoc.copyPages(srcDoc, indices)
  for (const p of copied) outDoc.addPage(p)

  const fileSizeBytes = writePdfAtomically(outputPath, await outDoc.save())
  return { outputPath, pageCount: outDoc.getPageCount(), fileSizeBytes }
}

export async function deletePdfPages(
  sourcePath: string,
  outputPath: string,
  pagesToDelete: number[],
): Promise<PdfOutputResult> {
  assertNotOverwrite(sourcePath, outputPath)
  const srcDoc = await loadPdfStrict(sourcePath)
  const total = srcDoc.getPageCount()
  const deleteSet = new Set(pagesToDelete)

  for (const p of deleteSet) {
    if (p < 1 || p > total) {
      throw new Error(`INVALID_PAGE_NUMBER: Page ${p} is out of bounds (1..${total})`)
    }
  }

  const keepIndices = srcDoc
    .getPageIndices()
    .filter((idx) => !deleteSet.has(idx + 1))

  if (keepIndices.length === 0) {
    throw new Error('INVALID_OPERATION: Cannot delete all pages from a PDF')
  }

  const outDoc = await PDFDocument.create()
  const copied = await outDoc.copyPages(srcDoc, keepIndices)
  for (const p of copied) outDoc.addPage(p)

  const fileSizeBytes = writePdfAtomically(outputPath, await outDoc.save())
  return { outputPath, pageCount: outDoc.getPageCount(), fileSizeBytes }
}

export async function reorderPdfPages(
  sourcePath: string,
  outputPath: string,
  pageOrder: number[],
): Promise<PdfOutputResult> {
  return extractPdfPages(sourcePath, outputPath, pageOrder)
}

export async function rotatePdfPages(
  sourcePath: string,
  outputPath: string,
  angleDeg: 90 | 180 | 270 | -90,
  pages?: number[],
): Promise<PdfOutputResult> {
  assertNotOverwrite(sourcePath, outputPath)
  const doc = await loadPdfStrict(sourcePath)
  const total = doc.getPageCount()
  const targetSet = pages ? new Set(pages) : null

  if (targetSet) {
    for (const p of targetSet) {
      if (p < 1 || p > total) {
        throw new Error(`INVALID_PAGE_NUMBER: Page ${p} is out of bounds (1..${total})`)
      }
    }
  }

  doc.getPages().forEach((page, idx) => {
    if (!targetSet || targetSet.has(idx + 1)) {
      const current = page.getRotation().angle
      page.setRotation(degrees((current + angleDeg + 360) % 360))
    }
  })

  const fileSizeBytes = writePdfAtomically(outputPath, await doc.save())
  return { outputPath, pageCount: doc.getPageCount(), fileSizeBytes }
}

export async function imagesToPdf(params: {
  imagePaths: string[]
  outputPath: string
  pageSize: 'A4' | 'Letter' | 'fit' | 'custom'
  customWidthMm?: number
  customHeightMm?: number
  marginMm: number
}): Promise<PdfOutputResult> {
  const doc = await PDFDocument.create()
  const marginPt = params.marginMm * MM_TO_PT

  for (const imgPath of params.imagePaths) {
    if (!existsSync(imgPath)) {
      throw new Error(`FILE_NOT_FOUND: Image does not exist: ${imgPath}`)
    }
    const ext = extname(imgPath).toLowerCase()
    let embedded
    if (ext === '.jpg' || ext === '.jpeg') {
      const raw = toArrayBuffer(readFileSync(imgPath))
      embedded = await doc.embedJpg(raw)
    } else if (ext === '.png') {
      const raw = toArrayBuffer(readFileSync(imgPath))
      embedded = await doc.embedPng(raw)
    } else if (ext === '.bmp') {
      const raw = readFileSync(imgPath)
      const decoded = isBmpBuffer(raw) ? decodeBmp(raw) : null
      if (!decoded) throw new Error(`UNSUPPORTED_FORMAT: Invalid BMP: ${imgPath}`)
      const pngBuf = await sharp(decoded.data, {
        raw: { width: decoded.width, height: decoded.height, channels: 4 },
      })
        .png()
        .toBuffer()
      embedded = await doc.embedPng(toArrayBuffer(pngBuf))
    } else {
      // Normalize WebP / TIFF via Sharp -> PNG
      const pngBuf = await sharp(imgPath).rotate().png().toBuffer()
      embedded = await doc.embedPng(toArrayBuffer(pngBuf))
    }

    const imgW = embedded.width
    const imgH = embedded.height

    let pageW: number
    let pageH: number
    if (params.pageSize === 'fit') {
      pageW = imgW + marginPt * 2
      pageH = imgH + marginPt * 2
    } else if (params.pageSize === 'Letter') {
      ;[pageW, pageH] = PageSizes.Letter
    } else if (params.pageSize === 'custom' && params.customWidthMm && params.customHeightMm) {
      pageW = params.customWidthMm * MM_TO_PT
      pageH = params.customHeightMm * MM_TO_PT
    } else {
      ;[pageW, pageH] = PageSizes.A4
    }

    const page = doc.addPage([pageW, pageH])
    const availW = Math.max(10, pageW - marginPt * 2)
    const availH = Math.max(10, pageH - marginPt * 2)
    const scale = Math.min(availW / imgW, availH / imgH)
    const drawW = imgW * scale
    const drawH = imgH * scale

    page.drawImage(embedded, {
      x: (pageW - drawW) / 2,
      y: (pageH - drawH) / 2,
      width: drawW,
      height: drawH,
    })
  }

  const fileSizeBytes = writePdfAtomically(params.outputPath, await doc.save())
  return { outputPath: params.outputPath, pageCount: doc.getPageCount(), fileSizeBytes }
}

export async function convertPdfPageSize(params: {
  sourcePath: string
  outputPath: string
  pageSize: 'A4' | 'Letter' | 'custom'
  customWidthMm?: number
  customHeightMm?: number
  preserveOrientation: boolean
}): Promise<PdfOutputResult> {
  assertNotOverwrite(params.sourcePath, params.outputPath)
  const srcDoc = await loadPdfStrict(params.sourcePath)
  const outDoc = await PDFDocument.create()

  let baseW: number
  let baseH: number
  if (params.pageSize === 'Letter') {
    ;[baseW, baseH] = PageSizes.Letter
  } else if (params.pageSize === 'custom' && params.customWidthMm && params.customHeightMm) {
    baseW = params.customWidthMm * MM_TO_PT
    baseH = params.customHeightMm * MM_TO_PT
  } else {
    ;[baseW, baseH] = PageSizes.A4
  }

  const srcPages = srcDoc.getPages()
  for (let i = 0; i < srcPages.length; i++) {
    const srcPage = srcPages[i]
    const { width: srcW, height: srcH } = srcPage.getSize()
    const isLandscape = srcW > srcH

    const targetW = params.preserveOrientation
      ? isLandscape
        ? Math.max(baseW, baseH)
        : Math.min(baseW, baseH)
      : baseW
    const targetH = params.preserveOrientation
      ? isLandscape
        ? Math.min(baseW, baseH)
        : Math.max(baseW, baseH)
      : baseH

    const newPage = outDoc.addPage([targetW, targetH])
    if (srcPage.node.Contents()) {
      const [embedded] = await outDoc.embedPages([srcPage])
      const scale = Math.min(targetW / srcW, targetH / srcH)
      const drawW = srcW * scale
      const drawH = srcH * scale

      newPage.drawPage(embedded, {
        x: (targetW - drawW) / 2,
        y: (targetH - drawH) / 2,
        width: drawW,
        height: drawH,
      })
    }
  }

  const fileSizeBytes = writePdfAtomically(params.outputPath, await outDoc.save())
  return { outputPath: params.outputPath, pageCount: outDoc.getPageCount(), fileSizeBytes }
}

export async function compressPdf(params: {
  sourcePath: string
  outputPath: string
  preset: 'ebook' | 'screen' | 'printer'
}): Promise<PdfCompressResult> {
  assertNotOverwrite(params.sourcePath, params.outputPath)
  const doc = await loadPdfStrict(params.sourcePath)
  const originalSizeBytes = statSync(params.sourcePath).size
  const warnings: string[] = []
  const tools = await checkPdfTools()

  let methodUsed: PdfCompressResult['methodUsed'] = 'pdf-lib'

  if (tools.ghostscriptAvailable) {
    const gsCmd = (await commandExists('gswin64c')) ? 'gswin64c' : 'gs'
    const tempOut = join(dirname(params.outputPath), `.formease-gs-${randomUUID()}.pdf`)
    try {
      await execFileAsync(gsCmd, [
        '-sDEVICE=pdfwrite',
        '-dCompatibilityLevel=1.4',
        `-dPDFSETTINGS=/${params.preset}`,
        '-dNOPAUSE',
        '-dQUIET',
        '-dBATCH',
        `-sOutputFile=${tempOut}`,
        params.sourcePath,
      ])
      renameSync(tempOut, params.outputPath)
      methodUsed = 'ghostscript'
    } catch {
      if (existsSync(tempOut)) unlinkSync(tempOut)
      // Fall through to pdf-lib
    }
  }

  if (methodUsed === 'pdf-lib' && tools.qpdfAvailable) {
    const tempOut = join(dirname(params.outputPath), `.formease-qpdf-${randomUUID()}.pdf`)
    try {
      await execFileAsync('qpdf', [
        '--object-streams=generate',
        '--recompress-flate',
        params.sourcePath,
        tempOut,
      ])
      renameSync(tempOut, params.outputPath)
      methodUsed = 'qpdf'
    } catch {
      if (existsSync(tempOut)) unlinkSync(tempOut)
    }
  }

  if (methodUsed === 'pdf-lib') {
    const saved = await doc.save({ useObjectStreams: true, addDefaultPage: false })
    writePdfAtomically(params.outputPath, saved)
  }

  const outputSizeBytes = statSync(params.outputPath).size
  const compressed = outputSizeBytes < originalSizeBytes
  const savingsPercent = compressed
    ? Number((((originalSizeBytes - outputSizeBytes) / originalSizeBytes) * 100).toFixed(1))
    : 0

  if (!compressed) {
    warnings.push(
      'This PDF is already compact or contains pre-compressed streams; structural optimization did not reduce its file size.',
    )
    if (!tools.ghostscriptAvailable) {
      warnings.push(
        'Optional Ghostscript was not detected on PATH. Installing Ghostscript enables image downsampling inside PDFs.',
      )
    }
  }

  return {
    outputPath: params.outputPath,
    originalSizeBytes,
    outputSizeBytes,
    savingsPercent,
    compressed,
    methodUsed,
    warnings,
  }
}

export async function saveRenderedPdfPage(params: {
  dataUrl: string
  outputPath: string
  format: 'png' | 'jpeg'
  quality: number
  dpi: number
}): Promise<{ outputPath: string; fileSizeBytes: number }> {
  const base64 = params.dataUrl.split(',')[1]
  if (!base64) {
    throw new Error('INVALID_IMAGE_DATA: Expected base64 data URL')
  }
  const inputBuf = Buffer.from(base64, 'base64')
  let pipeline = sharp(inputBuf).withMetadata({ density: params.dpi })
  if (params.format === 'jpeg') {
    pipeline = pipeline.flatten({ background: { r: 255, g: 255, b: 255 } }).jpeg({ quality: params.quality })
  } else {
    pipeline = pipeline.png({ compressionLevel: 6 })
  }
  const outBuf = await pipeline.toBuffer()

  const outDir = dirname(params.outputPath)
  if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true })
  const tempPath = join(outDir, `.formease-pdfimg-${randomUUID()}.${params.format}`)
  writeFileSync(tempPath, outBuf)
  renameSync(tempPath, params.outputPath)
  return { outputPath: params.outputPath, fileSizeBytes: statSync(params.outputPath).size }
}

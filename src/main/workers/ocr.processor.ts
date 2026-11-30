import { createWorker, type Worker as TesseractWorker } from 'tesseract.js'
import sharp, { type Sharp } from 'sharp'
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'fs'
import { dirname, extname, join } from 'path'
import { randomUUID } from 'crypto'
import type { OcrRecognizeRequest } from '@shared/ipc.contracts'
import type { OcrLanguage, OcrProgressEvent, OcrRecognizeResult, OcrWordBox } from '@shared/types/ocr.types'
import { decodeBmp, isBmpBuffer } from './bmp'

sharp.cache(false)

const MAX_OCR_FILE_BYTES = 50 * 1024 * 1024 // 50 MB

export function resolveTessdataDir(): string {
  const candidates = [
    join(process.cwd(), 'resources', 'tesseract'),
    join(__dirname, '../../resources/tesseract'),
  ]
  const resourcesPath = (process as unknown as { resourcesPath?: string }).resourcesPath
  if (resourcesPath) {
    candidates.unshift(join(resourcesPath, 'tesseract'))
  }
  for (const dir of candidates) {
    if (existsSync(join(dir, 'eng.traineddata'))) {
      return dir
    }
  }
  throw new Error(`OCR_LANG_NOT_LOADED: Bundled Tesseract traineddata directory not found`)
}

export function verifyOfflineLanguageData(languages: OcrLanguage[]): string {
  const langDir = resolveTessdataDir()
  for (const lang of languages) {
    const file = join(langDir, `${lang}.traineddata`)
    if (!existsSync(file)) {
      throw new Error(`OCR_LANG_NOT_LOADED: Missing bundled language pack: ${lang}.traineddata`)
    }
  }
  return langDir
}

async function prepareImageForOcr(request: OcrRecognizeRequest): Promise<Buffer> {
  let pipeline: Sharp

  if (request.imageDataUrl) {
    const base64 = request.imageDataUrl.split(',')[1]
    if (!base64) {
      throw new Error('INVALID_INPUT: Invalid imageDataUrl')
    }
    pipeline = sharp(Buffer.from(base64, 'base64'), { limitInputPixels: false })
  } else {
    const sourcePath = request.sourcePath!
    if (!existsSync(sourcePath)) {
      throw new Error(`FILE_NOT_FOUND: Image file does not exist: ${sourcePath}`)
    }
    const stats = statSync(sourcePath)
    if (stats.size > MAX_OCR_FILE_BYTES) {
      throw new Error(`FILE_TOO_LARGE: Image exceeds 50 MB OCR limit`)
    }
    const ext = extname(sourcePath).toLowerCase()
    if (ext === '.bmp') {
      const raw = readFileSync(sourcePath)
      if (isBmpBuffer(raw)) {
        const decoded = decodeBmp(raw)
        pipeline = sharp(decoded.data, {
          raw: { width: decoded.width, height: decoded.height, channels: 4 },
          limitInputPixels: false,
        })
      } else {
        pipeline = sharp(sourcePath, { limitInputPixels: false })
      }
    } else {
      pipeline = sharp(sourcePath, { limitInputPixels: false })
    }
  }

  pipeline = pipeline.rotate()
  const preMeta = await pipeline.metadata()
  let curW = preMeta.width ?? 0
  let curH = preMeta.height ?? 0
  if (preMeta.orientation && preMeta.orientation >= 5 && preMeta.orientation <= 8) {
    ;[curW, curH] = [curH, curW]
  }

  if (request.region) {
    const { left, top, width, height } = request.region
    if (left + width > curW || top + height > curH) {
      throw new Error(`INVALID_REGION: Region exceeds image bounds (${curW}x${curH})`)
    }
    pipeline = pipeline.extract({ left, top, width, height })
    curW = width
    curH = height
  }

  // Enhance low-resolution images for better Tesseract accuracy
  if (request.enhanceLowRes && curW > 0 && curW < 700) {
    const scale = curW < 350 ? 3 : 2
    pipeline = pipeline.resize(curW * scale, curH * scale, { kernel: 'lanczos3' })
  }

  return pipeline
    .flatten({ background: { r: 255, g: 255, b: 255 } })
    .grayscale()
    .normalize()
    .png()
    .toBuffer()
}

export async function runOfflineOcr(
  request: OcrRecognizeRequest,
  options?: {
    onWorkerCreated?: (worker: TesseractWorker) => void
    onProgress?: (event: OcrProgressEvent) => void
    isCancelled?: () => boolean
  },
): Promise<OcrRecognizeResult> {
  const jobId = request.jobId ?? randomUUID()
  const startedAt = Date.now()

  if (options?.isCancelled?.()) {
    throw new Error('CANCELLED: OCR job was cancelled')
  }

  const langDir = verifyOfflineLanguageData(request.languages)
  const preparedPng = await prepareImageForOcr(request)

  if (options?.isCancelled?.()) {
    throw new Error('CANCELLED: OCR job was cancelled')
  }

  const langString = request.languages.join('+')
  let worker: TesseractWorker | null = null

  try {
    worker = await createWorker(langString, 1, {
      langPath: langDir,
      gzip: false,
      cacheMethod: 'none',
      logger: (m) => {
        if (options?.onProgress && typeof m.progress === 'number') {
          options.onProgress({
            jobId,
            status: m.status ?? 'recognizing',
            progress: m.progress,
          })
        }
      },
    })

    options?.onWorkerCreated?.(worker)

    if (options?.isCancelled?.()) {
      throw new Error('CANCELLED: OCR job was cancelled')
    }

    const result = await worker.recognize(preparedPng)
    if (options?.isCancelled?.()) {
      throw new Error('CANCELLED: OCR job was cancelled')
    }

    // Extract word-level bounding boxes if available in v7 result
    const words: OcrWordBox[] = []
    const blocks = (result.data as unknown as { blocks?: Array<{ paragraphs?: Array<{ lines?: Array<{ words?: Array<{ text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }> }> }> }> }).blocks
    if (Array.isArray(blocks)) {
      for (const block of blocks) {
        for (const para of block.paragraphs ?? []) {
          for (const line of para.lines ?? []) {
            for (const w of line.words ?? []) {
              words.push({
                text: w.text,
                confidence: w.confidence,
                bbox: w.bbox,
              })
            }
          }
        }
      }
    }

    return {
      jobId,
      text: result.data.text.trim(),
      confidence: Number((result.data.confidence ?? 0).toFixed(1)),
      languages: request.languages,
      words,
      durationMs: Date.now() - startedAt,
    }
  } finally {
    if (worker) {
      try {
        await worker.terminate()
      } catch {
        // Ignore termination errors
      }
    }
  }
}

export function saveOcrTextAtomically(outputPath: string, text: string): number {
  const outDir = dirname(outputPath)
  if (!existsSync(outDir)) {
    mkdirSync(outDir, { recursive: true })
  }
  const tempPath = join(outDir, `.formease-ocr-${randomUUID()}.txt`)
  writeFileSync(tempPath, text, 'utf-8')
  renameSync(tempPath, outputPath)
  return statSync(outputPath).size
}

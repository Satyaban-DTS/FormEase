import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import sharp from 'sharp'
import { mkdtempSync, rmSync, readFileSync } from 'fs'
import { join, resolve } from 'path'
import { tmpdir } from 'os'
import {
  runOfflineOcr,
  verifyOfflineLanguageData,
  saveOcrTextAtomically,
} from '../../../src/main/workers/ocr.processor'
import { ocrService } from '../../../src/main/services/ocr.service'
import { OcrRecognizeRequestSchema, OcrBatchRequestSchema } from '../../../src/shared/ipc.contracts'

describe('Phase 8: Completely Offline Tesseract OCR Engine', () => {
  let tempDir: string

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'formease-ocr-test-'))
  })

  afterEach(() => {
    try {
      rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    } catch {
      // Ignore transient Windows temp cleanup lock
    }
  })

  async function renderPrintedTextImage(
    filename: string,
    text: string,
    fontFile: string,
    fontDesc: string,
    options: { smallScale?: number } = {},
  ): Promise<string> {
    const outPath = join(tempDir, filename)
    let img = sharp({
      text: {
        text: `<span foreground="#000000">${text}</span>`,
        font: fontDesc,
        fontfile: resolve(fontFile),
        dpi: 300,
        rgba: true,
        width: 900,
      },
    })
      .flatten({ background: '#FFFFFF' })
      .extend({ top: 40, bottom: 40, left: 40, right: 40, background: '#FFFFFF' })

    if (options.smallScale) {
      const meta = await img.png().toBuffer({ resolveWithObject: true })
      img = sharp(meta.data).resize(
        Math.round(meta.info.width * options.smallScale),
        Math.round(meta.info.height * options.smallScale),
      )
    }

    await img.png().toFile(outPath)
    return outPath
  }

  it('verifies bundled eng, hin, ben traineddata exist locally offline', () => {
    const dir = verifyOfflineLanguageData(['eng', 'hin', 'ben'])
    expect(dir).toContain('tesseract')
  })

  it('recognizes printed English document offline and reports confidence & words', async () => {
    const img = await renderPrintedTextImage(
      'english.png',
      'FormEase Passport Application 2027',
      'resources/fonts/NotoSans-Bold.ttf',
      'Noto Sans Bold 20',
    )

    let progressSeen = false
    const res = await runOfflineOcr(
      OcrRecognizeRequestSchema.parse({ sourcePath: img, languages: ['eng'] }),
      { onProgress: () => { progressSeen = true } },
    )

    expect(res.text).toContain('FormEase')
    expect(res.text).toContain('Passport')
    expect(res.confidence).toBeGreaterThan(60)
    expect(progressSeen).toBe(true)
  }, 20_000)

  it('recognizes printed Hindi (Devanagari) and Bengali documents offline', async () => {
    const hiImg = await renderPrintedTextImage(
      'hindi.png',
      'भारत सरकार आवेदन पत्र',
      'resources/fonts/NotoSansDevanagari-Bold.ttf',
      'Noto Sans Devanagari Bold 20',
    )
    const hiRes = await runOfflineOcr(
      OcrRecognizeRequestSchema.parse({ sourcePath: hiImg, languages: ['hin'] }),
    )
    expect(hiRes.text.length).toBeGreaterThan(3)
    expect(/[\u0900-\u097F]/.test(hiRes.text)).toBe(true)

    const bnImg = await renderPrintedTextImage(
      'bengali.png',
      'বাংলাদেশ ও পশ্চিমবঙ্গ আবেদন',
      'resources/fonts/NotoSansBengali-Bold.ttf',
      'Noto Sans Bengali Bold 20',
    )
    const bnRes = await runOfflineOcr(
      OcrRecognizeRequestSchema.parse({ sourcePath: bnImg, languages: ['ben'] }),
    )
    expect(bnRes.text.length).toBeGreaterThan(3)
    expect(/[\u0980-\u09FF]/.test(bnRes.text)).toBe(true)
  }, 30_000)

  it('supports mixed-language OCR (eng + hin) and region selection', async () => {
    const mixedImg = await renderPrintedTextImage(
      'mixed.png',
      'Name: राजेश कुमार',
      'resources/fonts/NotoSansDevanagari-Bold.ttf',
      'Noto Sans Devanagari Bold 20',
    )
    const meta = await sharp(mixedImg).metadata()

    const res = await runOfflineOcr(
      OcrRecognizeRequestSchema.parse({
        sourcePath: mixedImg,
        languages: ['eng', 'hin'],
        region: { left: 0, top: 0, width: meta.width!, height: meta.height! },
      }),
    )

    expect(res.text.length).toBeGreaterThan(2)
    expect(res.languages).toEqual(['eng', 'hin'])
  }, 25_000)

  it('handles low-resolution images via enhanceLowRes and supports imageDataUrl (PDF page OCR)', async () => {
    const lowResImg = await renderPrintedTextImage(
      'lowres.png',
      'APPLICATION 2027',
      'resources/fonts/NotoSans-Bold.ttf',
      'Noto Sans Bold 16',
      { smallScale: 0.45 },
    )

    const buf = readFileSync(lowResImg)
    const dataUrl = `data:image/png;base64,${buf.toString('base64')}`

    const res = await runOfflineOcr(
      OcrRecognizeRequestSchema.parse({
        imageDataUrl: dataUrl,
        languages: ['eng'],
        enhanceLowRes: true,
      }),
    )

    expect(res.text).toMatch(/APPLICATION|2027/i)
  }, 25_000)

  it('supports batch OCR, saving Unicode TXT atomically, and cancellation', async () => {
    const img1 = await renderPrintedTextImage(
      'b1.png',
      'Document One',
      'resources/fonts/NotoSans-Bold.ttf',
      'Noto Sans Bold 18',
    )
    const img2 = await renderPrintedTextImage(
      'b2.png',
      'Document Two',
      'resources/fonts/NotoSans-Bold.ttf',
      'Noto Sans Bold 18',
    )

    const batchRes = await ocrService.recognizeBatch(
      OcrBatchRequestSchema.parse({
        sourcePaths: [img1, img2],
        languages: ['eng'],
      }),
    )

    expect(batchRes.succeeded).toBe(2)
    expect(batchRes.failed).toBe(0)

    const txtPath = join(tempDir, 'ocr-output.txt')
    const bytes = saveOcrTextAtomically(txtPath, 'বাংলা हिन्दी English')
    expect(bytes).toBeGreaterThan(0)
    expect(readFileSync(txtPath, 'utf-8')).toBe('বাংলা हिन्दी English')

    // Cancellation
    await expect(
      runOfflineOcr(
        OcrRecognizeRequestSchema.parse({ sourcePath: img1, languages: ['eng'] }),
        { isCancelled: () => true },
      ),
    ).rejects.toThrow(/CANCELLED/)
  }, 30_000)
})

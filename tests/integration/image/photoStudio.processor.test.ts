import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import sharp from 'sharp'
import { mkdtempSync, rmSync, statSync, readFileSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import {
  renderPhotoStudio,
  detectScriptFont,
  resolveFontFile,
} from '../../../src/main/workers/photoStudio.processor'
import { PhotoStudioRenderRequestSchema } from '../../../src/shared/ipc.contracts'

describe('Phase 5: Photo Editing Studio (Borders, Name/DOB, Indic Shaping)', () => {
  let tempDir: string

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'formease-studio-test-'))
  })

  afterEach(() => {
    try {
      rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    } catch {
      // Ignore transient Windows temp cleanup lock
    }
  })

  async function createPortrait(name = 'portrait.png', w = 413, h = 531): Promise<string> {
    const p = join(tempDir, name)
    const raw = Buffer.alloc(w * h * 3, 210)
    await sharp(raw, { raw: { width: w, height: h, channels: 3 } }).png().toFile(p)
    return p
  }

  it('resolves bundled OFL Noto fonts for English, Bengali, and Hindi without host fonts', () => {
    expect(detectScriptFont('Satyaban Mandal', 'auto')).toBe('Noto Sans')
    expect(detectScriptFont('সত্যবান মণ্ডল (ক্ষত্রিয়)', 'auto')).toBe('Noto Sans Bengali')
    expect(detectScriptFont('राजेश कुमार शर्मा', 'auto')).toBe('Noto Sans Devanagari')

    expect(resolveFontFile('Noto Sans', 'bold')).toContain('NotoSans-Bold.ttf')
    expect(resolveFontFile('Noto Sans Bengali', 'regular' as never)).toContain(
      'NotoSansBengali-Regular.ttf',
    )
    expect(resolveFontFile('Noto Sans Devanagari', 'bold')).toContain('NotoSansDevanagari-Bold.ttf')
  })

  it('renders Bengali conjuncts and Hindi Devanagari names & dates cleanly', async () => {
    const src = await createPortrait()
    const bnOut = join(tempDir, 'bengali.jpg')
    const hiOut = join(tempDir, 'hindi.png')

    const bnRes = await renderPhotoStudio(
      PhotoStudioRenderRequestSchema.parse({
        sourcePath: src,
        outputPath: bnOut,
        format: 'jpeg',
        nameDob: {
          enabled: true,
          candidateName: 'সত্যবান মণ্ডল (ক্ষত্রিয়)',
          dob: 'জন্ম তারিখ: ১৫/০৮/২০০১',
          fontFamily: 'auto',
          fontSizePt: 12,
          fontWeight: 'bold',
          position: 'below-image',
        },
      }),
    )

    expect(bnRes.fontUsed).toBe('Noto Sans Bengali')
    expect(bnRes.fileSizeBytes).toBe(statSync(bnOut).size)
    expect(bnRes.heightPx).toBeGreaterThan(531)

    const hiRes = await renderPhotoStudio(
      PhotoStudioRenderRequestSchema.parse({
        sourcePath: src,
        outputPath: hiOut,
        format: 'png',
        nameDob: {
          enabled: true,
          candidateName: 'राजेश कुमार शर्मा (श्री)',
          dob: 'जन्म तिथि: 15-08-2001',
          fontFamily: 'Noto Sans Devanagari',
          fontSizePt: 12,
          fontWeight: 'bold',
          position: 'overlay-bottom',
        },
      }),
    )

    expect(hiRes.fontUsed).toBe('Noto Sans Devanagari')
    expect(hiRes.fileSizeBytes).toBe(statSync(hiOut).size)
  })

  it('auto-fits long names and long dates without overflowing', async () => {
    const src = await createPortrait()
    const out = join(tempDir, 'long-name.jpg')

    const res = await renderPhotoStudio(
      PhotoStudioRenderRequestSchema.parse({
        sourcePath: src,
        outputPath: out,
        targetWidthPx: 300,
        targetHeightPx: 400,
        exactFinalDimensions: true,
        format: 'jpeg',
        nameDob: {
          enabled: true,
          candidateName:
            'Venkatanarasimharajuvaripeta Subramanian Balasubrahmanyam Chattopadhyay',
          dob: 'Date of Birth: Wednesday, 15th August 2001 (Verified)',
          fontFamily: 'Noto Sans',
          fontSizePt: 22,
          autoFit: true,
          position: 'below-image',
        },
      }),
    )

    expect(res.widthPx).toBe(300)
    expect(res.heightPx).toBe(400)
    expect(res.fontSizeUsedPt).toBeLessThanOrEqual(22)
  })

  it('applies outer border, inner border, padding, and guarantees exact final dimensions', async () => {
    const src = await createPortrait('photo.png', 500, 600)
    const out = join(tempDir, 'bordered.png')

    const res = await renderPhotoStudio(
      PhotoStudioRenderRequestSchema.parse({
        sourcePath: src,
        outputPath: out,
        targetWidthPx: 413,
        targetHeightPx: 531,
        exactFinalDimensions: true,
        format: 'png',
        border: {
          outerThicknessPx: 6,
          outerColour: '#111111',
          innerThicknessPx: 3,
          innerColour: '#FFFFFF',
          paddingTopPx: 8,
          paddingRightPx: 8,
          paddingBottomPx: 8,
          paddingLeftPx: 8,
          backgroundColour: '#F5F5F5',
        },
      }),
    )

    expect(res.widthPx).toBe(413)
    expect(res.heightPx).toBe(531)

    const meta = await sharp(out).metadata()
    expect(meta.width).toBe(413)
    expect(meta.height).toBe(531)
  })

  it('produces identical dimensions and format between previewOnly and exported file', async () => {
    const src = await createPortrait()
    const before = readFileSync(src)
    const out = join(tempDir, 'matched.jpg')

    const basePayload = {
      sourcePath: src,
      targetWidthPx: 413,
      targetHeightPx: 531,
      exactFinalDimensions: true,
      format: 'jpeg' as const,
      quality: 90,
      border: {
        outerThicknessPx: 4,
        outerColour: '#000000',
        innerThicknessPx: 2,
        innerColour: '#FFFFFF',
        paddingTopPx: 4,
        paddingRightPx: 4,
        paddingBottomPx: 4,
        paddingLeftPx: 4,
        backgroundColour: '#FFFFFF',
      },
      nameDob: {
        enabled: true,
        candidateName: 'অরিজিৎ সেন',
        dob: 'DOB: 01-01-2000',
        fontFamily: 'auto' as const,
        fontSizePt: 11,
        fontWeight: 'bold' as const,
        position: 'below-image' as const,
      },
    }

    const preview = await renderPhotoStudio(
      PhotoStudioRenderRequestSchema.parse({ ...basePayload, previewOnly: true }),
    )
    const exported = await renderPhotoStudio(
      PhotoStudioRenderRequestSchema.parse({ ...basePayload, outputPath: out, previewOnly: false }),
    )

    expect(preview.widthPx).toBe(exported.widthPx)
    expect(preview.heightPx).toBe(exported.heightPx)
    expect(preview.fontUsed).toBe(exported.fontUsed)
    expect(preview.fontSizeUsedPt).toBe(exported.fontSizeUsedPt)
    expect(preview.fileSizeBytes).toBe(exported.fileSizeBytes)
    expect(readFileSync(src).equals(before)).toBe(true)
  })
})

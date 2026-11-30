import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { randomUUID } from 'crypto'
import sharp from 'sharp'
import { PDFDocument } from 'pdf-lib'
import { initDatabase, closeDatabase } from '../../../src/main/db/connection'
import { PresetService } from '../../../src/main/services/preset.service'
import { WizardService } from '../../../src/main/services/wizard.service'
import type { WizardDraftState } from '../../../src/shared/types/wizard.types'

describe('Phase 11: Complete Form Preparation Wizard', () => {
  const testRoot = join(tmpdir(), `formease-wizard-test-${randomUUID()}`)
  const dataDir = join(testRoot, 'appdata')
  const exportBaseDir = join(testRoot, 'exports')
  let photoSrc = ''
  let sigSrc = ''
  let pdfSrc = ''

  beforeAll(async () => {
    mkdirSync(dataDir, { recursive: true })
    mkdirSync(exportBaseDir, { recursive: true })
    initDatabase(dataDir)

    photoSrc = join(testRoot, 'raw-photo.png')
    await sharp({
      create: {
        width: 500,
        height: 600,
        channels: 3,
        background: { r: 220, g: 230, b: 245 },
      },
    })
      .png()
      .toFile(photoSrc)

    sigSrc = join(testRoot, 'raw-sig.png')
    await sharp({
      create: {
        width: 400,
        height: 160,
        channels: 3,
        background: { r: 255, g: 255, b: 255 },
      },
    })
      .composite([
        {
          input: await sharp({
            create: {
              width: 180,
              height: 40,
              channels: 3,
              background: { r: 15, g: 25, b: 60 },
            },
          })
            .png()
            .toBuffer(),
          left: 110,
          top: 60,
        },
      ])
      .png()
      .toFile(sigSrc)

    pdfSrc = join(testRoot, 'marksheet.pdf')
    const pdfDoc = await PDFDocument.create()
    pdfDoc.addPage([595, 842])
    const pdfBytes = await pdfDoc.save()
    await import('fs').then((fs) => fs.writeFileSync(pdfSrc, pdfBytes))
  })

  afterAll(() => {
    closeDatabase()
    rmSync(testRoot, { recursive: true, force: true })
  })

  it('completes full 10-step offline workflow, persists/reopens draft, and exports structured package', async () => {
    const presetService = new PresetService()
    const preset = presetService.create({
      name: 'UPSC Test Preset',
      category: 'competitive-examinations',
      config: {
        schemaVersion: 1,
        verificationStatus: 'example',
        isFavorite: false,
        photo: {
          enabled: true,
          width: 300,
          height: 360,
          unit: 'px',
          dpi: 300,
          minKb: 5,
          maxKb: 50,
          formats: ['jpeg'],
          backgroundColour: '#FFFFFF',
          borderThicknessPx: 2,
          borderColour: '#000000',
          requireNameDob: true,
          nameDobPosition: 'below-image',
        },
        signature: {
          enabled: true,
          width: 240,
          height: 80,
          unit: 'px',
          dpi: 300,
          minKb: 2,
          maxKb: 30,
          formats: ['jpeg'],
          backgroundMode: 'white',
        },
        document: {
          enabled: true,
          maxKb: 500,
          maxPages: 5,
          formats: ['pdf'],
          pageSize: 'A4',
          pdfA: false,
        },
      },
    })

    const wizard = new WizardService()

    // Step 1-4: Prepare photograph
    const draft: WizardDraftState = {
      applicationName: 'UPSC Test Application 2026',
      presetId: preset.id,
      currentStep: 4,
      photo: {
        sourcePath: photoSrc,
        crop: { enabled: false, left: 0, top: 0, width: 400, height: 500 },
        resize: {
          enabled: true,
          width: 300,
          height: 360,
          unit: 'px',
          dpi: 300,
          maintainAspect: false,
        },
        compress: {
          enabled: true,
          mode: 'maxSize',
          targetKb: 50,
          quality: 85,
          minQuality: 50,
        },
        border: { enabled: true, thicknessPx: 2, colour: '#000000' },
        nameDob: {
          enabled: true,
          name: 'Aarav Sharma',
          dob: '15/08/2000',
          position: 'below-image',
          fontFamily: 'sans',
          fontSize: 16,
          textColour: '#111111',
          stripColour: '#ffffff',
        },
        format: 'jpeg',
      },
      signature: {
        sourcePath: sigSrc,
        clean: {
          autoTrim: true,
          grayscale: true,
          brightness: 1,
          contrast: 1.3,
          threshold: null,
          backgroundMode: 'white',
        },
        resize: {
          enabled: true,
          width: 240,
          height: 80,
          unit: 'px',
          dpi: 300,
        },
        compress: {
          enabled: true,
          targetKb: 30,
          minQuality: 50,
        },
        format: 'jpeg',
      },
      documents: [],
    }

    const photoResult = await wizard.preparePhoto(draft.photo)
    expect(existsSync(photoResult.preparedPath)).toBe(true)
    expect(photoResult.actualMetrics.fileSizeBytes).toBeLessThanOrEqual(50 * 1024)
    draft.photo.preparedPath = photoResult.preparedPath
    draft.photo.actualMetrics = photoResult.actualMetrics

    // Step 5-6: Prepare signature
    const sigResult = await wizard.prepareSignature(draft.signature)
    expect(existsSync(sigResult.preparedPath)).toBe(true)
    draft.signature.preparedPath = sigResult.preparedPath
    draft.signature.actualMetrics = sigResult.actualMetrics

    // Step 7-8: Import and validate document
    const validatedDoc = await wizard.validateDocument({
      sourcePath: pdfSrc,
      label: 'Marksheet',
      required: true,
      preset,
    })
    expect(validatedDoc.format).toBe('pdf')
    expect(validatedDoc.pageCount).toBe(1)
    expect(validatedDoc.validation.valid).toBe(true)
    draft.documents.push(validatedDoc)
    draft.currentStep = 9

    // Save draft, close & reopen DB to verify persistence
    const saved = wizard.saveDraft(draft)
    expect(saved.projectId).toBeTruthy()

    closeDatabase()
    initDatabase(dataDir)

    const drafts = wizard.listDrafts()
    expect(drafts.some((d) => d.projectId === saved.projectId)).toBe(true)

    const reopened = wizard.loadDraft(saved.projectId!)
    expect(reopened.applicationName).toBe('UPSC Test Application 2026')
    expect(reopened.currentStep).toBe(9)
    expect(reopened.documents).toHaveLength(1)

    // Step 9-10: Checklist & Export package
    const checklist = wizard.buildChecklist(reopened, preset)
    expect(checklist.length).toBeGreaterThanOrEqual(2)

    const exported = await wizard.exportPackage({
      draft: reopened,
      preset,
      baseOutputDir: exportBaseDir,
    })

    expect(existsSync(exported.packageDir)).toBe(true)
    expect(exported.photoPath && existsSync(exported.photoPath)).toBe(true)
    expect(exported.signaturePath && existsSync(exported.signaturePath)).toBe(true)
    expect(exported.documentPaths.length).toBe(1)
    expect(existsSync(exported.reportJsonPath)).toBe(true)
    expect(existsSync(exported.reportTxtPath)).toBe(true)

    // Verify structured folder layout
    expect(exported.photoPath).toContain(join('UPSC_Test_Application_2026', 'Photo'))
    expect(exported.signaturePath).toContain(join('UPSC_Test_Application_2026', 'Signature'))
    expect(exported.documentPaths[0]).toContain(join('UPSC_Test_Application_2026', 'Documents'))
    expect(exported.reportJsonPath).toContain(join('UPSC_Test_Application_2026', 'Reports'))

    // Verify report contents & offline-only disclaimer
    const reportJson = JSON.parse(readFileSync(exported.reportJsonPath, 'utf-8'))
    expect(reportJson.disclaimer).toContain('does not verify or guarantee acceptance')
    expect(reportJson.files.length).toBe(3)
    expect(reportJson.checklist.length).toBeGreaterThanOrEqual(2)
  }, 30000)
})

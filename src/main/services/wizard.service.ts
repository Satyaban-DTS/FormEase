import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'fs'
import { basename, dirname, extname, join } from 'path'
import { tmpdir } from 'os'
import { randomUUID } from 'crypto'
import type { PresetItem } from '@shared/types/preset.types'
import type {
  WizardDocumentItem,
  WizardDraftState,
  WizardDraftSummary,
  WizardExportResult,
  WizardPhotoConfig,
  WizardPreparationReport,
  WizardReportFileEntry,
  WizardSignatureConfig,
  WizardValidationItem,
} from '@shared/types/wizard.types'
import { ProjectRepository } from '../db/repositories/project.repository'
import { inspectImage, processImage } from '../workers/image.processor'
import { compressImage } from '../workers/compress.processor'
import { renderPhotoStudio } from '../workers/photoStudio.processor'
import { processSignature } from '../workers/signature.processor'
import { inspectPdf } from '../workers/pdf.processor'

const WIZARD_DRAFT_MARKER = '__FORMEASE_WIZARD_V1__:'
const OFFLINE_DISCLAIMER =
  'Validation checks are performed strictly against requirements configured locally in FormEase. FormEase does not verify or guarantee acceptance by any external application portal.'

function sanitizeFolderName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '')
  return cleaned || 'FormEase_Application'
}

function toPixels(val: number, unit: 'px' | 'mm' | 'inch', dpi: number): number {
  if (unit === 'px') return Math.max(1, Math.round(val))
  if (unit === 'inch') return Math.max(1, Math.round(val * dpi))
  return Math.max(1, Math.round((val / 25.4) * dpi))
}

function atomicWriteText(targetPath: string, content: string): void {
  mkdirSync(dirname(targetPath), { recursive: true })
  const tmpPath = `${targetPath}.tmp-${randomUUID()}`
  writeFileSync(tmpPath, content, 'utf-8')
  renameSync(tmpPath, targetPath)
}

function fileToDataUrl(filePath: string, format: string): string {
  const mime =
    format === 'png'
      ? 'image/png'
      : format === 'webp'
        ? 'image/webp'
        : 'image/jpeg'
  const buf = readFileSync(filePath)
  return `data:${mime};base64,${buf.toString('base64')}`
}

export class WizardService {
  private readonly workDir = join(tmpdir(), 'formease-wizard-work')

  constructor() {
    mkdirSync(this.workDir, { recursive: true })
  }

  saveDraft(draft: WizardDraftState): WizardDraftState {
    const repo = new ProjectRepository()
    const now = new Date().toISOString()
    const toSave: WizardDraftState = {
      ...draft,
      lastSavedAt: now,
    }
    // Strip large base64 previewDataUrl before persisting in SQLite
    const compact: WizardDraftState = {
      ...toSave,
      photo: { ...toSave.photo, previewDataUrl: undefined },
      signature: { ...toSave.signature, previewDataUrl: undefined },
    }
    const serialized = `${WIZARD_DRAFT_MARKER}${JSON.stringify(compact)}`

    let projectId = draft.projectId
    if (projectId && repo.findById(projectId)) {
      repo.update(projectId, {
        name: draft.applicationName.trim() || 'Untitled Application',
        description: serialized,
        presetId: draft.presetId || null,
        outputDir: draft.lastExportDir ?? null,
      })
      const existingAssets = repo.listAssets(projectId)
      for (const a of existingAssets) {
        repo.removeAsset(a.id)
      }
    } else {
      const created = repo.create({
        name: draft.applicationName.trim() || 'Untitled Application',
        description: serialized,
        presetId: draft.presetId || null,
        status: 'active',
        outputDir: draft.lastExportDir ?? null,
      })
      projectId = created.id
    }

    if (draft.photo.sourcePath) {
      repo.addAsset({
        projectId,
        role: 'photo',
        sourcePath: draft.photo.sourcePath,
        outputPath: draft.photo.preparedPath ?? null,
        widthPx: draft.photo.actualMetrics?.widthPx ?? null,
        heightPx: draft.photo.actualMetrics?.heightPx ?? null,
        fileSizeBytes: draft.photo.actualMetrics?.fileSizeBytes ?? null,
      })
    }
    if (draft.signature.sourcePath) {
      repo.addAsset({
        projectId,
        role: 'signature',
        sourcePath: draft.signature.sourcePath,
        outputPath: draft.signature.preparedPath ?? null,
        widthPx: draft.signature.actualMetrics?.widthPx ?? null,
        heightPx: draft.signature.actualMetrics?.heightPx ?? null,
        fileSizeBytes: draft.signature.actualMetrics?.fileSizeBytes ?? null,
      })
    }
    for (const doc of draft.documents) {
      repo.addAsset({
        projectId,
        role: 'document',
        sourcePath: doc.sourcePath,
        fileSizeBytes: doc.fileSizeBytes,
      })
    }

    return {
      ...toSave,
      projectId,
    }
  }

  listDrafts(): WizardDraftSummary[] {
    const repo = new ProjectRepository()
    const { projects } = repo.list({ limit: 50 })
    const drafts: WizardDraftSummary[] = []
    for (const p of projects) {
      if (!p.description.startsWith(WIZARD_DRAFT_MARKER)) continue
      try {
        const parsed = JSON.parse(
          p.description.slice(WIZARD_DRAFT_MARKER.length),
        ) as WizardDraftState
        drafts.push({
          projectId: p.id,
          applicationName: parsed.applicationName || p.name,
          presetId: parsed.presetId || p.presetId || '',
          currentStep: parsed.currentStep || 1,
          status: p.status,
          updatedAt: p.updatedAt,
        })
      } catch {
        // Ignore malformed entries
      }
    }
    return drafts
  }

  loadDraft(projectId: string): WizardDraftState {
    const repo = new ProjectRepository()
    const project = repo.findById(projectId)
    if (!project) {
      throw new Error(`Draft project not found: ${projectId}`)
    }
    if (!project.description.startsWith(WIZARD_DRAFT_MARKER)) {
      throw new Error(`Project ${projectId} is not a Form Wizard draft`)
    }
    const parsed = JSON.parse(
      project.description.slice(WIZARD_DRAFT_MARKER.length),
    ) as WizardDraftState
    return {
      ...parsed,
      projectId: project.id,
    }
  }

  deleteDraft(projectId: string): boolean {
    const repo = new ProjectRepository()
    return repo.softDelete(projectId)
  }

  async preparePhoto(config: WizardPhotoConfig): Promise<{
    preparedPath: string
    previewDataUrl: string
    actualMetrics: NonNullable<WizardPhotoConfig['actualMetrics']>
  }> {
    if (!config.sourcePath || !existsSync(config.sourcePath)) {
      throw new Error('Photo source file does not exist')
    }

    const stageDir = join(this.workDir, `photo-${randomUUID()}`)
    mkdirSync(stageDir, { recursive: true })

    try {
      let currentInput = config.sourcePath
      const targetExt = config.format === 'jpeg' ? '.jpg' : `.${config.format}`
      const finalOutPath = join(this.workDir, `prepared-photo-${randomUUID()}${targetExt}`)

      const needsCropOrResize =
        Boolean(config.crop?.enabled) || config.resize.enabled
      const needsBorderOrText =
        (config.border.enabled && config.border.thicknessPx > 0) ||
        config.nameDob.enabled
      const needsCompress = config.compress.enabled

      if (needsCropOrResize) {
        const nextIsFinal = !needsBorderOrText && !needsCompress
        const dest = nextIsFinal ? finalOutPath : join(stageDir, 'stage1.png')
        await processImage({
          sourcePath: currentInput,
          outputPath: dest,
          autoOrient: true,
          rotateDeg: 0,
          flipH: false,
          flipV: false,
          grayscale: false,
          dpi: config.resize.dpi,
          crop: config.crop?.enabled
            ? {
                left: config.crop.left,
                top: config.crop.top,
                width: config.crop.width,
                height: config.crop.height,
              }
            : undefined,
          resize: config.resize.enabled
            ? {
                mode: config.resize.unit,
                width: config.resize.width,
                height: config.resize.height,
                dpi: config.resize.dpi,
                maintainAspect: config.resize.maintainAspect,
                kernel: 'lanczos3',
                fit: config.resize.maintainAspect ? 'contain' : 'fill',
              }
            : undefined,
          format: nextIsFinal ? config.format : 'png',
          quality: 95,
          previewOnly: false,
        })
        currentInput = dest
      }

      if (needsBorderOrText) {
        const nextIsFinal = !needsCompress
        const dest = nextIsFinal ? finalOutPath : join(stageDir, 'stage2.png')

        const mappedFont =
          config.nameDob.fontFamily === 'bengali'
            ? 'Noto Sans Bengali'
            : config.nameDob.fontFamily === 'hindi'
              ? 'Noto Sans Devanagari'
              : 'auto'

        await renderPhotoStudio({
          sourcePath: currentInput,
          outputPath: dest,
          autoOrient: true,
          rotateDeg: 0,
          exactFinalDimensions: false,
          backgroundColour: '#ffffff',
          dpi: config.resize.dpi,
          format: nextIsFinal ? (config.format === 'webp' ? 'png' : config.format) : 'png',
          quality: 95,
          previewOnly: false,
          border: {
            outerThicknessPx: config.border.enabled ? config.border.thicknessPx : 0,
            outerColour: config.border.colour,
            innerThicknessPx: 0,
            innerColour: '#ffffff',
            paddingTopPx: 0,
            paddingRightPx: 0,
            paddingBottomPx: 0,
            paddingLeftPx: 0,
            backgroundColour: '#ffffff',
          },
          nameDob: {
            enabled: config.nameDob.enabled,
            candidateName: config.nameDob.name,
            dob: config.nameDob.dob,
            fontFamily: mappedFont,
            fontSizePt: config.nameDob.fontSize,
            fontWeight: 'bold',
            textColour: config.nameDob.textColour,
            align: 'center',
            position: config.nameDob.position,
            stripEnabled: true,
            stripColour: config.nameDob.stripColour,
            stripOpacity: 1,
            lineSpacing: 1.25,
            paddingPx: 10,
            autoFit: true,
          },
        })
        currentInput = dest
      }

      if (needsCompress) {
        await compressImage({
          sourcePath: currentInput,
          outputPath: finalOutPath,
          mode: config.compress.mode,
          format: config.format,
          quality: config.compress.quality,
          minQuality: config.compress.minQuality,
          targetKb:
            config.compress.mode === 'quality' ? undefined : config.compress.targetKb,
          allowDimensionReduction: false,
          autoOrient: true,
          previewOnly: false,
        })
      } else if (currentInput === config.sourcePath) {
        await processImage({
          sourcePath: currentInput,
          outputPath: finalOutPath,
          autoOrient: true,
          rotateDeg: 0,
          flipH: false,
          flipV: false,
          grayscale: false,
          dpi: config.resize.dpi,
          format: config.format,
          quality: 92,
          previewOnly: false,
        })
      }

      const info = await inspectImage(finalOutPath)
      const previewDataUrl = fileToDataUrl(finalOutPath, config.format)

      return {
        preparedPath: finalOutPath,
        previewDataUrl,
        actualMetrics: {
          widthPx: info.widthPx,
          heightPx: info.heightPx,
          fileSizeBytes: info.fileSizeBytes,
          format: info.format,
          dpi: info.dpi ?? config.resize.dpi,
        },
      }
    } finally {
      rmSync(stageDir, { recursive: true, force: true })
    }
  }

  async prepareSignature(config: WizardSignatureConfig): Promise<{
    preparedPath: string
    previewDataUrl: string
    actualMetrics: NonNullable<WizardSignatureConfig['actualMetrics']>
  }> {
    if (!config.sourcePath || !existsSync(config.sourcePath)) {
      throw new Error('Signature source file does not exist')
    }

    const ext = config.format === 'jpeg' ? '.jpg' : '.png'
    const finalOutPath = join(this.workDir, `prepared-sig-${randomUUID()}${ext}`)

    const widthPx = config.resize.enabled
      ? toPixels(config.resize.width, config.resize.unit, config.resize.dpi)
      : undefined
    const heightPx = config.resize.enabled
      ? toPixels(config.resize.height, config.resize.unit, config.resize.dpi)
      : undefined

    await processSignature({
      sourcePath: config.sourcePath,
      outputPath: finalOutPath,
      autoOrient: true,
      crop: config.crop?.enabled
        ? {
            left: config.crop.left,
            top: config.crop.top,
            width: config.crop.width,
            height: config.crop.height,
          }
        : undefined,
      autoTrim: config.clean.autoTrim,
      trimMarginPx: 8,
      grayscale: config.clean.grayscale,
      brightness: config.clean.brightness,
      contrast: config.clean.contrast,
      threshold: config.clean.threshold,
      noiseReduction: true,
      inkThickness: 0,
      inkColour: '#111111',
      backgroundMode: config.clean.backgroundMode,
      customBackgroundColour: '#FFFFFF',
      offlineSegmentation: false,
      widthPx,
      heightPx,
      maintainAspect: true,
      format: config.format,
      quality: 90,
      targetKb: config.compress.enabled ? config.compress.targetKb : undefined,
      dpi: config.resize.dpi,
      previewOnly: false,
    })

    const info = await inspectImage(finalOutPath)
    const previewDataUrl = fileToDataUrl(finalOutPath, config.format)

    return {
      preparedPath: finalOutPath,
      previewDataUrl,
      actualMetrics: {
        widthPx: info.widthPx,
        heightPx: info.heightPx,
        fileSizeBytes: info.fileSizeBytes,
        format: info.format,
      },
    }
  }

  async validateDocument(params: {
    id?: string
    sourcePath: string
    label: string
    required: boolean
    preset: PresetItem
  }): Promise<WizardDocumentItem> {
    const { sourcePath, label, required, preset } = params
    if (!existsSync(sourcePath)) {
      throw new Error(`Document file does not exist: ${sourcePath}`)
    }

    const fileName = basename(sourcePath)
    const rawExt = extname(sourcePath).toLowerCase().replace('.', '')
    const format = rawExt === 'jpg' ? 'jpeg' : rawExt
    const fileSizeBytes = statSync(sourcePath).size
    const warnings: string[] = []
    const errors: string[] = []

    let pageCount: number | undefined
    let widthPx: number | undefined
    let heightPx: number | undefined

    if (format === 'pdf') {
      try {
        const pdfInfo = await inspectPdf(sourcePath)
        pageCount = pdfInfo.pageCount
        if (pdfInfo.isEncrypted) {
          errors.push('PDF is encrypted or password-protected.')
        }
      } catch (err) {
        errors.push(err instanceof Error ? err.message : 'Failed to parse PDF.')
      }
    } else if (['jpeg', 'png', 'webp', 'tiff', 'bmp'].includes(format)) {
      try {
        const imgInfo = await inspectImage(sourcePath)
        widthPx = imgInfo.widthPx
        heightPx = imgInfo.heightPx
      } catch (err) {
        errors.push(err instanceof Error ? err.message : 'Failed to inspect image document.')
      }
    }

    const docSpec = preset.config.document
    if (docSpec?.enabled) {
      const allowedFormats = docSpec.formats as string[]
      if (allowedFormats.length > 0 && !allowedFormats.includes(format)) {
        errors.push(
          `Format "${format.toUpperCase()}" is not in configured formats (${allowedFormats.join(', ').toUpperCase()}).`,
        )
      }
      const sizeKb = fileSizeBytes / 1024
      if (docSpec.maxKb > 0 && sizeKb > docSpec.maxKb) {
        errors.push(
          `File size (${sizeKb.toFixed(1)} KB) exceeds configured limit (${docSpec.maxKb} KB).`,
        )
      } else if (docSpec.maxKb > 0 && sizeKb > docSpec.maxKb * 0.9) {
        warnings.push(
          `File size (${sizeKb.toFixed(1)} KB) is close to the ${docSpec.maxKb} KB limit.`,
        )
      }
      if (pageCount !== undefined && docSpec.maxPages > 0 && pageCount > docSpec.maxPages) {
        errors.push(
          `PDF has ${pageCount} pages, exceeding configured maximum (${docSpec.maxPages} pages).`,
        )
      }
    }

    return {
      id: params.id ?? randomUUID(),
      label: label.trim() || fileName,
      sourcePath,
      fileName,
      required,
      format,
      fileSizeBytes,
      pageCount,
      widthPx,
      heightPx,
      validation: {
        valid: errors.length === 0,
        warnings,
        errors,
      },
    }
  }

  buildChecklist(draft: WizardDraftState, preset: PresetItem): WizardValidationItem[] {
    const checklist: WizardValidationItem[] = []

    // 1. Photo check
    const photoSpec = preset.config.photo
    if (photoSpec?.enabled) {
      const metrics = draft.photo.actualMetrics
      if (!draft.photo.sourcePath) {
        checklist.push({
          category: 'photo',
          label: 'Candidate Photograph',
          required: true,
          status: 'fail',
          details: 'No photograph imported.',
          warnings: [],
        })
      } else if (!metrics) {
        checklist.push({
          category: 'photo',
          label: 'Candidate Photograph',
          required: true,
          status: 'warning',
          details: 'Photograph imported but not yet processed/prepared in Step 4.',
          warnings: ['Run "Apply & Preview" in Step 4 to generate the compliant photo.'],
        })
      } else {
        const warnings: string[] = []
        const kb = metrics.fileSizeBytes / 1024
        if (photoSpec.maxKb > 0 && kb > photoSpec.maxKb) {
          warnings.push(`Size ${kb.toFixed(1)} KB exceeds ${photoSpec.maxKb} KB.`)
        }
        if (photoSpec.minKb > 0 && kb < photoSpec.minKb) {
          warnings.push(`Size ${kb.toFixed(1)} KB is below ${photoSpec.minKb} KB.`)
        }
        if (
          photoSpec.formats.length > 0 &&
          !(photoSpec.formats as string[]).includes(
            metrics.format === 'jpg' ? 'jpeg' : metrics.format,
          )
        ) {
          warnings.push(`Format ${metrics.format} not in ${photoSpec.formats.join(', ')}.`)
        }
        checklist.push({
          category: 'photo',
          label: 'Candidate Photograph',
          required: true,
          status: warnings.length > 0 ? 'warning' : 'pass',
          details: `${metrics.widthPx}×${metrics.heightPx} px, ${kb.toFixed(1)} KB (${metrics.format.toUpperCase()})`,
          warnings,
        })
      }
    } else {
      checklist.push({
        category: 'photo',
        label: 'Candidate Photograph',
        required: false,
        status: draft.photo.sourcePath ? 'pass' : 'skipped',
        details: draft.photo.sourcePath ? 'Optional photograph included.' : 'Not required by preset.',
        warnings: [],
      })
    }

    // 2. Signature check
    const sigSpec = preset.config.signature
    if (sigSpec?.enabled) {
      const metrics = draft.signature.actualMetrics
      if (!draft.signature.sourcePath) {
        checklist.push({
          category: 'signature',
          label: 'Candidate Signature',
          required: true,
          status: 'fail',
          details: 'No signature imported.',
          warnings: [],
        })
      } else if (!metrics) {
        checklist.push({
          category: 'signature',
          label: 'Candidate Signature',
          required: true,
          status: 'warning',
          details: 'Signature imported but not yet cleaned/prepared in Step 6.',
          warnings: ['Run "Apply & Preview" in Step 6 to generate the compliant signature.'],
        })
      } else {
        const warnings: string[] = []
        const kb = metrics.fileSizeBytes / 1024
        if (sigSpec.maxKb > 0 && kb > sigSpec.maxKb) {
          warnings.push(`Size ${kb.toFixed(1)} KB exceeds ${sigSpec.maxKb} KB.`)
        }
        checklist.push({
          category: 'signature',
          label: 'Candidate Signature',
          required: true,
          status: warnings.length > 0 ? 'warning' : 'pass',
          details: `${metrics.widthPx}×${metrics.heightPx} px, ${kb.toFixed(1)} KB (${metrics.format.toUpperCase()})`,
          warnings,
        })
      }
    } else {
      checklist.push({
        category: 'signature',
        label: 'Candidate Signature',
        required: false,
        status: draft.signature.sourcePath ? 'pass' : 'skipped',
        details: draft.signature.sourcePath ? 'Optional signature included.' : 'Not required by preset.',
        warnings: [],
      })
    }

    // 3. Documents check
    const docSpec = preset.config.document
    if (docSpec?.enabled && draft.documents.length === 0) {
      checklist.push({
        category: 'document',
        label: 'Supporting Documents',
        required: true,
        status: 'fail',
        details: 'No supporting documents imported.',
        warnings: [],
      })
    } else {
      for (const doc of draft.documents) {
        const status =
          doc.validation.errors.length > 0
            ? 'fail'
            : doc.validation.warnings.length > 0
              ? 'warning'
              : 'pass'
        checklist.push({
          category: 'document',
          label: doc.label || doc.fileName,
          required: doc.required,
          status,
          details: `${(doc.fileSizeBytes / 1024).toFixed(1)} KB (${doc.format.toUpperCase()})${
            doc.pageCount ? ` · ${doc.pageCount} page(s)` : ''
          }`,
          warnings: [...doc.validation.errors, ...doc.validation.warnings],
        })
      }
    }

    return checklist
  }

  async exportPackage(params: {
    draft: WizardDraftState
    preset: PresetItem
    baseOutputDir: string
  }): Promise<WizardExportResult> {
    const { draft, preset, baseOutputDir } = params
    const folderName = sanitizeFolderName(draft.applicationName || preset.name)
    let packageDir = join(baseOutputDir, folderName)
    if (existsSync(packageDir)) {
      packageDir = join(baseOutputDir, `${folderName}_${Date.now()}`)
    }

    const photoDir = join(packageDir, 'Photo')
    const sigDir = join(packageDir, 'Signature')
    const docsDir = join(packageDir, 'Documents')
    const reportsDir = join(packageDir, 'Reports')

    mkdirSync(photoDir, { recursive: true })
    mkdirSync(sigDir, { recursive: true })
    mkdirSync(docsDir, { recursive: true })
    mkdirSync(reportsDir, { recursive: true })

    const files: WizardReportFileEntry[] = []
    let exportedPhotoPath: string | undefined
    let exportedSigPath: string | undefined
    const exportedDocPaths: string[] = []

    // Copy Photo
    const photoSrc = draft.photo.preparedPath && existsSync(draft.photo.preparedPath)
      ? draft.photo.preparedPath
      : draft.photo.sourcePath
    if (photoSrc && existsSync(photoSrc)) {
      const ext = extname(photoSrc) || '.jpg'
      const dest = join(photoDir, `photo${ext}`)
      copyFileSync(photoSrc, dest)
      exportedPhotoPath = dest
      const info = await inspectImage(dest)
      files.push({
        role: 'photo',
        fileName: basename(dest),
        outputPath: dest,
        format: info.format,
        dimensions: `${info.widthPx}x${info.heightPx} px`,
        fileSizeBytes: info.fileSizeBytes,
        validationStatus:
          preset.config.photo?.maxKb && info.fileSizeBytes / 1024 > preset.config.photo.maxKb
            ? 'warning'
            : 'pass',
        warnings: [],
      })
    }

    // Copy Signature
    const sigSrc = draft.signature.preparedPath && existsSync(draft.signature.preparedPath)
      ? draft.signature.preparedPath
      : draft.signature.sourcePath
    if (sigSrc && existsSync(sigSrc)) {
      const ext = extname(sigSrc) || '.png'
      const dest = join(sigDir, `signature${ext}`)
      copyFileSync(sigSrc, dest)
      exportedSigPath = dest
      const info = await inspectImage(dest)
      files.push({
        role: 'signature',
        fileName: basename(dest),
        outputPath: dest,
        format: info.format,
        dimensions: `${info.widthPx}x${info.heightPx} px`,
        fileSizeBytes: info.fileSizeBytes,
        validationStatus:
          preset.config.signature?.maxKb &&
          info.fileSizeBytes / 1024 > preset.config.signature.maxKb
            ? 'warning'
            : 'pass',
        warnings: [],
      })
    }

    // Copy Documents (collision-free)
    const usedDocNames = new Set<string>()
    for (const doc of draft.documents) {
      if (!existsSync(doc.sourcePath)) continue
      let targetName = basename(doc.sourcePath)
      let counter = 1
      while (usedDocNames.has(targetName.toLowerCase())) {
        const e = extname(doc.sourcePath)
        const b = basename(doc.sourcePath, e)
        targetName = `${b}_${counter}${e}`
        counter++
      }
      usedDocNames.add(targetName.toLowerCase())

      const dest = join(docsDir, targetName)
      copyFileSync(doc.sourcePath, dest)
      exportedDocPaths.push(dest)

      const actualSize = statSync(dest).size
      const status =
        doc.validation.errors.length > 0
          ? 'fail'
          : doc.validation.warnings.length > 0
            ? 'warning'
            : 'pass'

      files.push({
        role: 'document',
        fileName: targetName,
        outputPath: dest,
        format: doc.format,
        dimensions:
          doc.widthPx && doc.heightPx
            ? `${doc.widthPx}x${doc.heightPx} px`
            : doc.pageCount
              ? `${doc.pageCount} page(s)`
              : undefined,
        fileSizeBytes: actualSize,
        validationStatus: status,
        warnings: [...doc.validation.errors, ...doc.validation.warnings],
      })
    }

    const checklist = this.buildChecklist(draft, preset)
    const report: WizardPreparationReport = {
      applicationName: draft.applicationName || preset.name,
      presetName: preset.name,
      generatedAt: new Date().toISOString(),
      disclaimer: OFFLINE_DISCLAIMER,
      files,
      checklist,
    }

    const reportJsonPath = join(reportsDir, 'preparation-report.json')
    const reportTxtPath = join(reportsDir, 'preparation-report.txt')

    atomicWriteText(reportJsonPath, JSON.stringify(report, null, 2))

    const txtLines: string[] = [
      `FormEase Application Preparation Report`,
      `=======================================`,
      `Application: ${report.applicationName}`,
      `Preset:      ${report.presetName}`,
      `Generated:   ${report.generatedAt}`,
      ``,
      `Notice: ${report.disclaimer}`,
      ``,
      `Exported Files (${report.files.length}):`,
      ...report.files.map(
        (f) =>
          `- [${f.role.toUpperCase()}] ${f.fileName} | ${f.format.toUpperCase()} | ${
            f.dimensions ?? 'N/A'
          } | ${(f.fileSizeBytes / 1024).toFixed(1)} KB | Status: ${f.validationStatus.toUpperCase()}${
            f.warnings.length ? ` | Notes: ${f.warnings.join('; ')}` : ''
          }`,
      ),
      ``,
      `Requirements Checklist:`,
      ...report.checklist.map(
        (c) =>
          `- [${c.status.toUpperCase()}] ${c.label} (${c.required ? 'Required' : 'Optional'}): ${c.details}${
            c.warnings.length ? ` | ${c.warnings.join('; ')}` : ''
          }`,
      ),
    ]
    atomicWriteText(reportTxtPath, txtLines.join('\n'))

    if (draft.projectId) {
      try {
        const repo = new ProjectRepository()
        repo.update(draft.projectId, {
          status: 'completed',
          outputDir: packageDir,
        })
      } catch {
        // Non-fatal
      }
    }

    return {
      packageDir,
      photoPath: exportedPhotoPath,
      signaturePath: exportedSigPath,
      documentPaths: exportedDocPaths,
      reportJsonPath,
      reportTxtPath,
      report,
    }
  }
}

export const wizardService = new WizardService()

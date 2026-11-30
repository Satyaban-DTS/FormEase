import type { ImageFormat } from './image.types'

export interface WizardPhotoConfig {
  sourcePath?: string
  preparedPath?: string
  previewDataUrl?: string
  crop?: {
    enabled: boolean
    left: number
    top: number
    width: number
    height: number
  }
  resize: {
    enabled: boolean
    width: number
    height: number
    unit: 'px' | 'mm' | 'inch'
    dpi: number
    maintainAspect: boolean
  }
  compress: {
    enabled: boolean
    mode: 'maxSize' | 'exact' | 'quality'
    targetKb: number
    quality: number
    minQuality: number
  }
  border: {
    enabled: boolean
    thicknessPx: number
    colour: string
  }
  nameDob: {
    enabled: boolean
    name: string
    dob: string
    position: 'below-image' | 'overlay-bottom' | 'overlay-top'
    fontFamily: 'sans' | 'serif' | 'mono' | 'bengali' | 'hindi'
    fontSize: number
    textColour: string
    stripColour: string
  }
  format: 'jpeg' | 'png' | 'webp'
  actualMetrics?: {
    widthPx: number
    heightPx: number
    fileSizeBytes: number
    format: string
    dpi?: number
  }
}

export interface WizardSignatureConfig {
  sourcePath?: string
  preparedPath?: string
  previewDataUrl?: string
  crop?: {
    enabled: boolean
    left: number
    top: number
    width: number
    height: number
  }
  clean: {
    autoTrim: boolean
    grayscale: boolean
    brightness: number
    contrast: number
    threshold: number | null
    backgroundMode: 'white' | 'light-blue' | 'transparent'
  }
  resize: {
    enabled: boolean
    width: number
    height: number
    unit: 'px' | 'mm' | 'inch'
    dpi: number
  }
  compress: {
    enabled: boolean
    targetKb: number
    minQuality: number
  }
  format: 'jpeg' | 'png'
  actualMetrics?: {
    widthPx: number
    heightPx: number
    fileSizeBytes: number
    format: string
  }
}

export interface WizardDocumentItem {
  id: string
  label: string
  sourcePath: string
  fileName: string
  required: boolean
  format: string
  fileSizeBytes: number
  pageCount?: number
  widthPx?: number
  heightPx?: number
  validation: {
    valid: boolean
    warnings: string[]
    errors: string[]
  }
}

export interface WizardValidationItem {
  category: 'photo' | 'signature' | 'document'
  label: string
  required: boolean
  status: 'pass' | 'warning' | 'fail' | 'skipped'
  details: string
  warnings: string[]
}

export interface WizardDraftState {
  projectId?: string
  applicationName: string
  presetId: string
  currentStep: number
  photo: WizardPhotoConfig
  signature: WizardSignatureConfig
  documents: WizardDocumentItem[]
  lastSavedAt?: string
  lastExportDir?: string
}

export interface WizardDraftSummary {
  projectId: string
  applicationName: string
  presetId: string
  currentStep: number
  status: 'active' | 'completed' | 'archived'
  updatedAt: string
}

export interface WizardReportFileEntry {
  role: 'photo' | 'signature' | 'document'
  fileName: string
  outputPath: string
  format: string
  dimensions?: string
  fileSizeBytes: number
  validationStatus: 'pass' | 'warning' | 'fail'
  warnings: string[]
}

export interface WizardPreparationReport {
  applicationName: string
  presetName: string
  generatedAt: string
  disclaimer: string
  files: WizardReportFileEntry[]
  checklist: WizardValidationItem[]
}

export interface WizardExportResult {
  packageDir: string
  photoPath?: string
  signaturePath?: string
  documentPaths: string[]
  reportJsonPath: string
  reportTxtPath: string
  report: WizardPreparationReport
}

export type WizardSupportedImageFormat = ImageFormat

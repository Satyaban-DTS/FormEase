export const PRESET_CATEGORIES = [
  'government-recruitment',
  'competitive-examinations',
  'school-admission',
  'college-admission',
  'university-admission',
  'scholarships',
  'banking',
  'passport-and-visa',
  'private-employment',
  'custom-applications',
] as const

export type PresetCategory = (typeof PRESET_CATEGORIES)[number]

export const PRESET_CATEGORY_LABELS: Record<PresetCategory, string> = {
  'government-recruitment': 'Government Recruitment',
  'competitive-examinations': 'Competitive Examinations',
  'school-admission': 'School Admission',
  'college-admission': 'College Admission',
  'university-admission': 'University Admission',
  scholarships: 'Scholarships',
  banking: 'Banking',
  'passport-and-visa': 'Passport & Visa',
  'private-employment': 'Private Employment',
  'custom-applications': 'Custom Applications',
}

export type PresetVerificationStatus = 'example' | 'verified' | 'user-defined'

export interface PresetPhotoSpec {
  enabled: boolean
  width: number
  height: number
  unit: 'px' | 'mm' | 'inch'
  dpi: number
  minKb: number
  maxKb: number
  formats: Array<'jpeg' | 'png' | 'webp'>
  backgroundColour: string
  borderThicknessPx: number
  borderColour: string
  requireNameDob: boolean
  nameDobPosition: 'below-image' | 'overlay-bottom' | 'overlay-top'
}

export interface PresetSignatureSpec {
  enabled: boolean
  width: number
  height: number
  unit: 'px' | 'mm' | 'inch'
  dpi: number
  minKb: number
  maxKb: number
  formats: Array<'jpeg' | 'png'>
  backgroundMode: 'white' | 'transparent'
}

export interface PresetDocumentSpec {
  enabled: boolean
  maxKb: number
  maxPages: number
  formats: Array<'pdf' | 'jpeg' | 'png'>
  pageSize: 'A4' | 'Letter' | 'custom'
  pdfA: boolean
}

export interface PresetConfigV1 {
  schemaVersion: 1
  verificationStatus: PresetVerificationStatus
  referenceUrl?: string
  lastVerifiedDate?: string
  isFavorite: boolean
  notes?: string
  photo?: PresetPhotoSpec
  signature?: PresetSignatureSpec
  document?: PresetDocumentSpec
}

export interface PresetItem {
  id: string
  name: string
  category: PresetCategory
  isBuiltin: boolean
  createdAt: string
  updatedAt: string
  config: PresetConfigV1
}

export interface PresetExportPayload {
  format: 'formease-preset'
  schemaVersion: 1
  exportedAt: string
  preset: {
    name: string
    category: PresetCategory
    config: PresetConfigV1
  }
}

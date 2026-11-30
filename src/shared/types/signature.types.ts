export type SignatureBackgroundMode = 'white' | 'transparent' | 'light-blue' | 'custom'
export type SignatureFormat = 'png' | 'jpeg'

export interface SignatureProcessResult {
  jobId: string
  outputPath: string
  widthPx: number
  heightPx: number
  format: SignatureFormat
  fileSizeBytes: number
  hasAlpha: boolean
  trimmed: boolean
  targetKbAchieved: boolean
  previewDataUrl?: string
}

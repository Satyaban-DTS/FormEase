export type PhotoFontFamily = 'auto' | 'Noto Sans' | 'Noto Sans Bengali' | 'Noto Sans Devanagari'
export type PhotoFontWeight = 'normal' | 'bold'
export type PhotoTextAlign = 'left' | 'center' | 'right'
export type PhotoTextPosition = 'below-image' | 'overlay-bottom' | 'overlay-top'

export interface PhotoBorderConfig {
  outerThicknessPx: number
  outerColour: string
  innerThicknessPx: number
  innerColour: string
  paddingTopPx: number
  paddingRightPx: number
  paddingBottomPx: number
  paddingLeftPx: number
  backgroundColour: string
}

export interface PhotoNameDobConfig {
  enabled: boolean
  candidateName: string
  dob: string
  fontFamily: PhotoFontFamily
  fontSizePt: number
  fontWeight: PhotoFontWeight
  textColour: string
  align: PhotoTextAlign
  position: PhotoTextPosition
  stripEnabled: boolean
  stripColour: string
  stripOpacity: number
  lineSpacing: number
  paddingPx: number
  autoFit: boolean
}

export interface PhotoStudioResult {
  jobId: string
  outputPath: string
  widthPx: number
  heightPx: number
  dpi: number
  format: 'jpeg' | 'png'
  fileSizeBytes: number
  fontUsed: string
  fontSizeUsedPt: number
  previewDataUrl?: string
}

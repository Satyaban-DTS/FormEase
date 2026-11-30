export type PaperSizePreset =
  | 'A4'
  | 'A3'
  | 'A5'
  | 'B5'
  | 'Letter'
  | 'Legal'
  | 'Tabloid'
  | '4x6'
  | '5x7'
  | '6x8'
  | '8x10'
  | 'Custom'
export type PaperOrientation = 'portrait' | 'landscape'
export type SheetArrangementMode = 'auto' | 'manual'
export type PrintScaleMode = 'actual-size' | 'fit-to-page'

export interface PhotoSheetOverlayConfig {
  enabled: boolean
  showCounter: boolean
  counterFormat: 'hash' | 'index-of-total' | 'padded'
  counterStart?: number
  customText: string
  xPercent: number // 0..100 within sheet width
  yPercent: number // 0..100 within sheet height
  rotationDeg?: number // -180..180 clockwise
  fontSizePt: number
  textColour: string
  backgroundEnabled: boolean
  backgroundColour: string
  backgroundOpacity: number // 0..1
}

export interface PhotoSheetLayoutConfig {
  sourcePath: string
  paperSize: PaperSizePreset
  customWidthMm: number
  customHeightMm: number
  orientation: PaperOrientation
  photoWidthMm: number
  photoHeightMm: number
  photoRotationDeg?: 0 | 90 | 180 | 270
  copies: number
  arrangement: SheetArrangementMode
  manualRows: number
  manualCols: number
  horizontalSpacingMm: number
  verticalSpacingMm: number
  marginTopMm: number
  marginRightMm: number
  marginBottomMm: number
  marginLeftMm: number
  centerAlign: boolean
  cutLines: boolean
  borderEnabled: boolean
  borderThicknessMm: number
  borderColour: string
  dpi: number
  overlay?: PhotoSheetOverlayConfig
}

export interface SheetPlacement {
  page: number
  row: number
  col: number
  xMm: number
  yMm: number
  widthMm: number
  heightMm: number
}

export interface ComputedSheetLayout {
  pageWidthMm: number
  pageHeightMm: number
  rows: number
  cols: number
  maxPerPage: number
  totalPages: number
  totalPhotosPlaced: number
  overflowWarning?: string
  placements: SheetPlacement[]
}

export interface PhotoSheetExportResult {
  outputPath: string
  fileSizeBytes: number
  layout: ComputedSheetLayout
}

export interface PhotoSheetPreviewResult {
  layout: ComputedSheetLayout
  previewDataUrl: string
}

export interface PrinterInfo {
  name: string
  displayName: string
  description: string
  status: number
  isDefault: boolean
  options?: Record<string, string>
}

export interface PrintSheetRequest {
  config: PhotoSheetLayoutConfig
  printerName?: string
  copies: number
  scaleMode: PrintScaleMode
  orientation: PaperOrientation
  paperSize: PaperSizePreset
  silent?: boolean
}

export interface PrintSheetResult {
  success: boolean
  status: 'sent' | 'failed' | 'cancelled'
  message: string
  historyId?: string
}

export interface PrintHistoryItem {
  id: string
  filePath: string
  paperSize: string
  orientation: 'portrait' | 'landscape'
  copies: number
  status: 'sent' | 'failed' | 'cancelled'
  printedAt: string
}

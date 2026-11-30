export interface PdfPageInfo {
  pageNumber: number
  widthPt: number
  heightPt: number
  widthMm: number
  heightMm: number
  rotation: number
}

export interface PdfInspectResult {
  path: string
  name: string
  fileSizeBytes: number
  pageCount: number
  isEncrypted: boolean
  title: string | null
  author: string | null
  subject: string | null
  creator: string | null
  producer: string | null
  creationDate: string | null
  modificationDate: string | null
  pages: PdfPageInfo[]
}

export interface PdfOutputResult {
  outputPath: string
  pageCount: number
  fileSizeBytes: number
}

export interface PdfSplitResult {
  outputPaths: string[]
  fileCount: number
}

export interface PdfCompressResult {
  outputPath: string
  originalSizeBytes: number
  outputSizeBytes: number
  savingsPercent: number
  compressed: boolean
  methodUsed: 'ghostscript' | 'qpdf' | 'pdf-lib'
  warnings: string[]
}

export interface PdfToolsAvailability {
  qpdfAvailable: boolean
  ghostscriptAvailable: boolean
}

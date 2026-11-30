export type OcrLanguage = 'eng' | 'hin' | 'ben'

export interface OcrRegion {
  left: number
  top: number
  width: number
  height: number
}

export interface OcrWordBox {
  text: string
  confidence: number
  bbox: {
    x0: number
    y0: number
    x1: number
    y1: number
  }
}

export interface OcrRecognizeResult {
  jobId: string
  text: string
  confidence: number
  languages: OcrLanguage[]
  words: OcrWordBox[]
  durationMs: number
}

export interface OcrProgressEvent {
  jobId: string
  status: string
  progress: number // 0..1
  fileIndex?: number
  totalFiles?: number
}

export interface OcrBatchItemResult {
  sourcePath: string
  ok: boolean
  text?: string
  confidence?: number
  error?: string
}

export interface OcrBatchResult {
  jobId: string
  results: OcrBatchItemResult[]
  succeeded: number
  failed: number
}

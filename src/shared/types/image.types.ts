export const SUPPORTED_IMAGE_FORMATS = ['jpeg', 'jpg', 'png', 'webp', 'tiff', 'bmp'] as const
export type ImageFormat = (typeof SUPPORTED_IMAGE_FORMATS)[number]

export const IMAGE_UNITS = ['px', 'mm', 'inch', 'percent'] as const
export type ImageUnit = (typeof IMAGE_UNITS)[number]

export const RESAMPLE_KERNELS = ['lanczos3', 'lanczos2', 'mitchell', 'cubic', 'nearest'] as const
export type ResampleKernel = (typeof RESAMPLE_KERNELS)[number]

export interface ImageInspectResult {
  path: string
  name: string
  format: string
  widthPx: number
  heightPx: number
  effectiveWidthPx: number
  effectiveHeightPx: number
  orientation: number | null
  dpi: number
  colorSpace: string
  channels: number
  hasAlpha: boolean
  fileSizeBytes: number
}

export interface ImageProcessResult {
  jobId: string
  outputPath: string
  widthPx: number
  heightPx: number
  dpi: number
  format: string
  fileSizeBytes: number
  previewDataUrl?: string
}

export type CompressionMode = 'quality' | 'exact' | 'maxSize'
export type CompressionFormat = 'jpeg' | 'png' | 'webp'

export interface ImageCompressResult {
  jobId: string
  outputPath: string
  originalSizeBytes: number
  outputSizeBytes: number
  originalWidthPx: number
  originalHeightPx: number
  widthPx: number
  heightPx: number
  format: CompressionFormat
  mode: CompressionMode
  qualityUsed: number
  compressionRatio: number
  savingsPercent: number
  iterations: number
  targetBytes?: number
  targetAchieved: boolean
  dimensionsReduced: boolean
  warnings: string[]
  previewDataUrl?: string
}

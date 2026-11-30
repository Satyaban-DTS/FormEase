import type { ImageFormat } from './image.types'

export type BatchItemStatus = 'pending' | 'processing' | 'completed' | 'error' | 'cancelled'
export type BatchJobStatus = 'idle' | 'running' | 'paused' | 'completed' | 'cancelled'
export type BatchRenameMode = 'keep' | 'prefix' | 'suffix' | 'sequence'

export interface BatchPerFileOverride {
  targetKb?: number
  format?: ImageFormat
  width?: number
  height?: number
  customName?: string
}

export interface BatchPipelineConfig {
  resize: {
    enabled: boolean
    mode: 'px' | 'mm' | 'inch' | 'percent'
    width?: number
    height?: number
    percent?: number
    dpi: number
    maintainAspect: boolean
  }
  compress: {
    enabled: boolean
    mode: 'quality' | 'maxSize' | 'exact'
    quality: number
    minQuality: number
    targetKb?: number
    allowDimensionReduction: boolean
  }
  border: {
    enabled: boolean
    thicknessPx: number
    colour: string
  }
  format: ImageFormat
  rename: {
    mode: BatchRenameMode
    prefix: string
    suffix: string
    baseName: string
    startIndex: number
  }
}

export interface BatchQueueItem {
  id: string
  sourcePath: string
  fileName: string
  originalSizeBytes: number
  status: BatchItemStatus
  progress: number
  outputPath?: string
  outputSizeBytes?: number
  targetKb?: number
  error?: string
  overrides?: BatchPerFileOverride
}

export interface BatchProgressEvent {
  jobId: string
  jobStatus: BatchJobStatus
  total: number
  completed: number
  failed: number
  cancelled: number
  item: BatchQueueItem
}

export interface BatchJobSummary {
  jobId: string
  status: BatchJobStatus
  outputDir: string
  total: number
  completed: number
  failed: number
  cancelled: number
  startedAt: string
  completedAt?: string
  items: BatchQueueItem[]
}

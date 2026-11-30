import { ElectronAPI } from '@electron-toolkit/preload'
import type {
  ImageInspectResult,
  ImageProcessResult,
  ImageCompressResult,
} from '../shared/types/image.types'
import type { PhotoStudioResult } from '../shared/types/photoStudio.types'
import type { SignatureProcessResult } from '../shared/types/signature.types'
import type {
  PdfInspectResult,
  PdfOutputResult,
  PdfSplitResult,
  PdfCompressResult,
  PdfToolsAvailability,
} from '../shared/types/pdf.types'
import type {
  OcrRecognizeResult,
  OcrBatchResult,
  OcrProgressEvent,
} from '../shared/types/ocr.types'
import type { PresetItem } from '../shared/types/preset.types'
import type { BatchJobSummary, BatchProgressEvent } from '../shared/types/batch.types'
import type { BatchStartRequest } from '../shared/ipc.contracts'
import type {
  WizardDocumentItem,
  WizardDraftState,
  WizardDraftSummary,
  WizardExportResult,
  WizardPhotoConfig,
  WizardSignatureConfig,
} from '../shared/types/wizard.types'
import type {
  PhotoSheetExportResult,
  PhotoSheetLayoutConfig,
  PhotoSheetPreviewResult,
  PrintHistoryItem,
  PrintSheetRequest,
  PrintSheetResult,
  PrinterInfo,
} from '../shared/types/photoSheet.types'
import type {
  AppUpdateState,
  PresetPackCheckResult,
  RemotePresetEntry,
} from '../shared/types/updater.types'
import type {
  NetworkStatus,
  OnlineEnhancementConfig,
  OnlineOcrEnhanceResult,
} from '../shared/types/network.types'

interface Settings {
  get: (key: string) => Promise<{ ok: boolean; data?: { value: unknown }; error?: string }>
  set: (key: string, value: unknown) => Promise<{ ok: boolean; error?: string }>
  getAll: () => Promise<{ ok: boolean; data?: Record<string, unknown>; error?: string }>
}

interface SystemInfo {
  appVersion: string
  electronVersion: string
  nodeVersion: string
  chromeVersion: string
  platform: string
  arch: string
  osRelease: string
}

interface ProjectRow {
  id: string
  name: string
  description: string
  status: string
  presetId?: string | null
  outputDir?: string | null
  createdAt?: string
  updatedAt?: string
  created_at?: string
  updated_at?: string
}

interface FormEaseApi {
  settings: Settings
  system: {
    getVersion: () => Promise<{ ok: boolean; data?: SystemInfo; error?: string }>
    getInfo: () => Promise<{ ok: boolean; data?: Record<string, unknown>; error?: string }>
    clearCache: () => Promise<{ ok: boolean; data?: { removedCount: number; freedBytes: number }; error?: string }>
  }
  project: {
    list: (opts?: {
      limit?: number
      offset?: number
      search?: string
      status?: string
    }) => Promise<{ ok: boolean; data?: { projects: ProjectRow[]; total: number }; error?: string }>
    create: (data: {
      name: string
      description?: string
    }) => Promise<{ ok: boolean; data?: { project: ProjectRow }; error?: string }>
    get: (id: string) => Promise<{ ok: boolean; data?: { project: ProjectRow; assets: unknown[] }; error?: string }>
    rename: (id: string, name: string) => Promise<{ ok: boolean; data?: { project: ProjectRow }; error?: string }>
    save: (id: string, patch: Record<string, unknown>) => Promise<{ ok: boolean; data?: { project: ProjectRow }; error?: string }>
    duplicate: (id: string) => Promise<{ ok: boolean; data?: { project: ProjectRow; assets: unknown[] }; error?: string }>
    delete: (id: string) => Promise<{ ok: boolean; data?: { deleted: boolean }; error?: string }>
    autosave: (payload: {
      projectId: string
      name: string
      description?: string
    }) => Promise<{ ok: boolean; data?: { snapshot: { projectId: string; name: string; savedAt: string } }; error?: string }>
    listRecoverable: () => Promise<{
      ok: boolean
      data?: { snapshots: Array<{ projectId: string; name: string; description: string; savedAt: string }> }
      error?: string
    }>
    recover: (projectId: string) => Promise<{ ok: boolean; data?: { project: ProjectRow }; error?: string }>
    discardRecovery: (projectId: string) => Promise<{ ok: boolean; data?: { discarded: boolean }; error?: string }>
  }
  dialog: {
    openFile: (opts: {
      title?: string
      filters: Electron.FileFilter[]
      multiSelect?: boolean
    }) => Promise<{ ok: boolean; data?: { paths: string[] }; error?: string }>
    openDirectory: (opts?: {
      title?: string
    }) => Promise<{ ok: boolean; data?: { path: string | null }; error?: string }>
    saveFile: (opts: {
      title?: string
      defaultName?: string
      filters?: Electron.FileFilter[]
    }) => Promise<{ ok: boolean; data?: { path: string | null }; error?: string }>
  }
  db: {
    backup: (
      destPath?: string,
    ) => Promise<{ ok: boolean; data?: { backupPath: string; sizeBytes: number }; error?: string }>
    restore: (
      backupPath: string,
    ) => Promise<{ ok: boolean; data?: { restored: boolean }; error?: string }>
    cleanupHistory: (opts: {
      recentFiles?: boolean
      printHistory?: boolean
      ocrResults?: boolean
      processingJobs?: boolean
      olderThanDays?: number
    }) => Promise<{
      ok: boolean
      data?: {
        recentFilesRemoved: number
        printHistoryRemoved: number
        ocrResultsRemoved: number
        processingJobsRemoved: number
      }
      error?: string
    }>
  }
  recentFiles: {
    list: (
      limit?: number,
    ) => Promise<{ ok: boolean; data?: { files: Array<Record<string, unknown>> }; error?: string }>
  }
  image: {
    inspect: (
      sourcePath: string,
    ) => Promise<{ ok: boolean; data?: ImageInspectResult; error?: string; code?: string }>
    previewDataUrl: (
      sourcePath: string,
    ) => Promise<{ ok: boolean; data?: { dataUrl: string }; error?: string }>
    process: (
      request: Record<string, unknown>,
    ) => Promise<{ ok: boolean; data?: ImageProcessResult; error?: string; code?: string }>
    compress: (
      request: Record<string, unknown>,
    ) => Promise<{ ok: boolean; data?: ImageCompressResult; error?: string; code?: string }>
    renderPhotoStudio: (
      request: Record<string, unknown>,
    ) => Promise<{ ok: boolean; data?: PhotoStudioResult; error?: string; code?: string }>
    processSignature: (
      request: Record<string, unknown>,
    ) => Promise<{ ok: boolean; data?: SignatureProcessResult; error?: string; code?: string }>
    cancel: (jobId: string) => Promise<{ ok: boolean; data?: { cancelled: boolean }; error?: string }>
    getPathForFile: (file: File) => string
  }
  pdf: {
    inspect: (
      sourcePath: string,
    ) => Promise<{ ok: boolean; data?: PdfInspectResult; error?: string; code?: string }>
    readBytes: (
      sourcePath: string,
    ) => Promise<{ ok: boolean; data?: { base64: string }; error?: string }>
    checkTools: () => Promise<{ ok: boolean; data?: PdfToolsAvailability; error?: string }>
    merge: (
      sourcePaths: string[],
      outputPath: string,
    ) => Promise<{ ok: boolean; data?: PdfOutputResult; error?: string; code?: string }>
    split: (
      sourcePath: string,
      outputDir: string,
      ranges?: Array<{ from: number; to: number }>,
    ) => Promise<{ ok: boolean; data?: PdfSplitResult; error?: string; code?: string }>
    extractPages: (
      sourcePath: string,
      outputPath: string,
      pages: number[],
    ) => Promise<{ ok: boolean; data?: PdfOutputResult; error?: string; code?: string }>
    deletePages: (
      sourcePath: string,
      outputPath: string,
      pages: number[],
    ) => Promise<{ ok: boolean; data?: PdfOutputResult; error?: string; code?: string }>
    reorderPages: (
      sourcePath: string,
      outputPath: string,
      pageOrder: number[],
    ) => Promise<{ ok: boolean; data?: PdfOutputResult; error?: string; code?: string }>
    rotate: (
      sourcePath: string,
      outputPath: string,
      angleDeg: 90 | 180 | 270 | -90,
      pages?: number[],
    ) => Promise<{ ok: boolean; data?: PdfOutputResult; error?: string; code?: string }>
    imagesToPdf: (
      req: Record<string, unknown>,
    ) => Promise<{ ok: boolean; data?: PdfOutputResult; error?: string; code?: string }>
    convertPageSize: (
      req: Record<string, unknown>,
    ) => Promise<{ ok: boolean; data?: PdfOutputResult; error?: string; code?: string }>
    compress: (
      req: Record<string, unknown>,
    ) => Promise<{ ok: boolean; data?: PdfCompressResult; error?: string; code?: string }>
    saveRenderedPage: (
      req: Record<string, unknown>,
    ) => Promise<{ ok: boolean; data?: { outputPath: string; fileSizeBytes: number }; error?: string }>
  }
  ocr: {
    recognize: (
      req: Record<string, unknown>,
    ) => Promise<{ ok: boolean; data?: OcrRecognizeResult; error?: string; code?: string }>
    batch: (
      req: Record<string, unknown>,
    ) => Promise<{ ok: boolean; data?: OcrBatchResult; error?: string; code?: string }>
    saveText: (
      outputPath: string,
      text: string,
    ) => Promise<{ ok: boolean; data?: { outputPath: string; sizeBytes: number }; error?: string }>
    cancel: (jobId: string) => Promise<{ ok: boolean; data?: { cancelled: boolean }; error?: string }>
    onProgress: (cb: (event: OcrProgressEvent) => void) => () => void
  }
  preset: {
    list: (
      filters?: Record<string, unknown>,
    ) => Promise<{ ok: boolean; data?: { presets: PresetItem[] }; error?: string }>
    get: (id: string) => Promise<{ ok: boolean; data?: { preset: PresetItem }; error?: string }>
    create: (
      data: Record<string, unknown>,
    ) => Promise<{ ok: boolean; data?: { preset: PresetItem }; error?: string }>
    update: (
      data: Record<string, unknown>,
    ) => Promise<{ ok: boolean; data?: { preset: PresetItem }; error?: string }>
    duplicate: (id: string) => Promise<{ ok: boolean; data?: { preset: PresetItem }; error?: string }>
    delete: (
      id: string,
    ) => Promise<{ ok: boolean; data?: { deleted: boolean }; error?: string; code?: string }>
    toggleFavorite: (
      id: string,
    ) => Promise<{ ok: boolean; data?: { preset: PresetItem }; error?: string }>
    exportJson: (
      id: string,
      outputPath: string,
    ) => Promise<{ ok: boolean; data?: { outputPath: string }; error?: string }>
    importJson: (
      filePath: string,
    ) => Promise<{ ok: boolean; data?: { preset: PresetItem }; error?: string }>
  }
  batch: {
    start: (
      req: BatchStartRequest,
    ) => Promise<{ ok: boolean; data?: { summary: BatchJobSummary }; error?: string }>
    pause: (
      jobId: string,
    ) => Promise<{ ok: boolean; data?: { summary: BatchJobSummary }; error?: string }>
    resume: (
      jobId: string,
    ) => Promise<{ ok: boolean; data?: { summary: BatchJobSummary }; error?: string }>
    cancel: (
      jobId: string,
    ) => Promise<{ ok: boolean; data?: { summary: BatchJobSummary }; error?: string }>
    retryFailed: (
      jobId: string,
    ) => Promise<{ ok: boolean; data?: { summary: BatchJobSummary }; error?: string }>
    getStatus: (
      jobId: string,
    ) => Promise<{ ok: boolean; data?: { summary: BatchJobSummary }; error?: string }>
    exportReport: (
      jobId: string,
      outputPath: string,
      format: 'json' | 'csv',
    ) => Promise<{ ok: boolean; data?: { outputPath: string; format: 'json' | 'csv' }; error?: string }>
    onProgress: (cb: (event: BatchProgressEvent) => void) => () => void
  }
  wizard: {
    saveDraft: (
      draft: WizardDraftState,
    ) => Promise<{ ok: boolean; data?: { draft: WizardDraftState }; error?: string }>
    listDrafts: () => Promise<{
      ok: boolean
      data?: { drafts: WizardDraftSummary[] }
      error?: string
    }>
    loadDraft: (
      projectId: string,
    ) => Promise<{ ok: boolean; data?: { draft: WizardDraftState }; error?: string }>
    deleteDraft: (
      projectId: string,
    ) => Promise<{ ok: boolean; data?: { deleted: boolean }; error?: string }>
    preparePhoto: (config: WizardPhotoConfig) => Promise<{
      ok: boolean
      data?: {
        preparedPath: string
        previewDataUrl: string
        actualMetrics: NonNullable<WizardPhotoConfig['actualMetrics']>
      }
      error?: string
    }>
    prepareSignature: (config: WizardSignatureConfig) => Promise<{
      ok: boolean
      data?: {
        preparedPath: string
        previewDataUrl: string
        actualMetrics: NonNullable<WizardSignatureConfig['actualMetrics']>
      }
      error?: string
    }>
    validateDocument: (req: {
      id?: string
      sourcePath: string
      label: string
      required: boolean
      presetId: string
    }) => Promise<{ ok: boolean; data?: { document: WizardDocumentItem }; error?: string }>
    exportPackage: (req: {
      draft: WizardDraftState
      presetId: string
      baseOutputDir: string
    }) => Promise<{ ok: boolean; data?: { result: WizardExportResult }; error?: string }>
  }
  photoSheet: {
    preview: (
      config: PhotoSheetLayoutConfig,
    ) => Promise<{ ok: boolean; data?: PhotoSheetPreviewResult; error?: string }>
    exportPdf: (
      config: PhotoSheetLayoutConfig,
      outputPath: string,
    ) => Promise<{ ok: boolean; data?: PhotoSheetExportResult; error?: string }>
    exportRaster: (
      config: PhotoSheetLayoutConfig,
      outputPath: string,
    ) => Promise<{ ok: boolean; data?: { outputPath: string; fileSizeBytes: number }; error?: string }>
    getPrinters: () => Promise<{
      ok: boolean
      data?: { printers: PrinterInfo[] }
      error?: string
    }>
    print: (
      req: PrintSheetRequest,
    ) => Promise<{ ok: boolean; data?: PrintSheetResult; error?: string }>
    history: () => Promise<{
      ok: boolean
      data?: { history: PrintHistoryItem[] }
      error?: string
    }>
    clearHistory: () => Promise<{ ok: boolean; data?: { cleared: number }; error?: string }>
  }
  updater: {
    getState: () => Promise<{ ok: boolean; data?: { state: AppUpdateState }; error?: string }>
    checkApp: () => Promise<{ ok: boolean; data?: { state: AppUpdateState }; error?: string }>
    downloadApp: () => Promise<{ ok: boolean; data?: { state: AppUpdateState }; error?: string }>
    installApp: () => Promise<{ ok: boolean; error?: string }>
    checkPresets: (feedUrl?: string) => Promise<{
      ok: boolean
      data?: { result: PresetPackCheckResult }
      error?: string
    }>
    applyPresets: (presets: RemotePresetEntry[]) => Promise<{
      ok: boolean
      data?: { installedCount: number }
      error?: string
    }>
    onStatus: (cb: (state: AppUpdateState) => void) => () => void
  }
  network: {
    getStatus: () => Promise<{ ok: boolean; data?: { status: NetworkStatus }; error?: string }>
    getConfig: () => Promise<{
      ok: boolean
      data?: { config: OnlineEnhancementConfig }
      error?: string
    }>
    saveConfig: (patch: Partial<OnlineEnhancementConfig>) => Promise<{
      ok: boolean
      data?: { config: OnlineEnhancementConfig; status: NetworkStatus }
      error?: string
    }>
    enhanceOcr: (
      text: string,
      languages: string[],
    ) => Promise<{ ok: boolean; data?: { result: OnlineOcrEnhanceResult }; error?: string }>
  }
}

declare global {
  interface Window {
    electron: ElectronAPI
    api: FormEaseApi
  }
}

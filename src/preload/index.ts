import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

// Typed window.api exposed to renderer
const api = {
  settings: {
    get: (key: string) => ipcRenderer.invoke('settings:get', { key }),
    set: (key: string, value: unknown) => ipcRenderer.invoke('settings:set', { key, value }),
    getAll: () => ipcRenderer.invoke('settings:getAll', {}),
  },
  system: {
    getVersion: () => ipcRenderer.invoke('system:getVersion', {}),
    getInfo: () => ipcRenderer.invoke('system:getInfo', {}),
    clearCache: () => ipcRenderer.invoke('system:clearCache', {}),
  },
  project: {
    list: (opts?: { limit?: number; offset?: number; search?: string; status?: string }) =>
      ipcRenderer.invoke('project:list', opts ?? {}),
    create: (data: { name: string; description?: string }) =>
      ipcRenderer.invoke('project:create', data),
    get: (id: string) => ipcRenderer.invoke('project:get', { id }),
    rename: (id: string, name: string) => ipcRenderer.invoke('project:rename', { id, name }),
    save: (id: string, patch: Record<string, unknown>) =>
      ipcRenderer.invoke('project:save', { id, patch }),
    duplicate: (id: string) => ipcRenderer.invoke('project:duplicate', { id }),
    delete: (id: string) => ipcRenderer.invoke('project:delete', { id }),
    autosave: (payload: { projectId: string; name: string; description?: string }) =>
      ipcRenderer.invoke('project:autosave', payload),
    listRecoverable: () => ipcRenderer.invoke('project:listRecoverable'),
    recover: (projectId: string) => ipcRenderer.invoke('project:recover', { projectId }),
    discardRecovery: (projectId: string) =>
      ipcRenderer.invoke('project:discardRecovery', { projectId }),
  },
  dialog: {
    openFile: (opts: { title?: string; filters: Electron.FileFilter[]; multiSelect?: boolean }) =>
      ipcRenderer.invoke('dialog:openFile', opts),
    openDirectory: (opts?: { title?: string }) =>
      ipcRenderer.invoke('dialog:openDirectory', opts ?? {}),
    saveFile: (opts: {
      title?: string
      defaultName?: string
      filters?: Electron.FileFilter[]
    }) => ipcRenderer.invoke('dialog:saveFile', opts),
  },
  db: {
    backup: (destPath?: string) => ipcRenderer.invoke('db:backup', destPath ? { destPath } : {}),
    restore: (backupPath: string) => ipcRenderer.invoke('db:restore', { backupPath }),
    cleanupHistory: (opts: {
      recentFiles?: boolean
      printHistory?: boolean
      ocrResults?: boolean
      processingJobs?: boolean
      olderThanDays?: number
    }) => ipcRenderer.invoke('db:cleanupHistory', opts),
  },
  recentFiles: {
    list: (limit?: number) => ipcRenderer.invoke('recentFiles:list', { limit }),
  },
  image: {
    inspect: (sourcePath: string) => ipcRenderer.invoke('image:inspect', { sourcePath }),
    previewDataUrl: (sourcePath: string) => ipcRenderer.invoke('image:previewDataUrl', { sourcePath }),
    process: (request: Record<string, unknown>) => ipcRenderer.invoke('image:process', request),
    compress: (request: Record<string, unknown>) => ipcRenderer.invoke('image:compress', request),
    renderPhotoStudio: (request: Record<string, unknown>) =>
      ipcRenderer.invoke('photoStudio:render', request),
    processSignature: (request: Record<string, unknown>) =>
      ipcRenderer.invoke('signature:process', request),
    cancel: (jobId: string) => ipcRenderer.invoke('image:cancel', { jobId }),
    getPathForFile: (file: File) => webUtils.getPathForFile(file),
  },
  pdf: {
    inspect: (sourcePath: string) => ipcRenderer.invoke('pdf:inspect', { sourcePath }),
    readBytes: (sourcePath: string) => ipcRenderer.invoke('pdf:readBytes', { sourcePath }),
    checkTools: () => ipcRenderer.invoke('pdf:checkTools', {}),
    merge: (sourcePaths: string[], outputPath: string) =>
      ipcRenderer.invoke('pdf:merge', { sourcePaths, outputPath }),
    split: (sourcePath: string, outputDir: string, ranges?: Array<{ from: number; to: number }>) =>
      ipcRenderer.invoke('pdf:split', { sourcePath, outputDir, ranges }),
    extractPages: (sourcePath: string, outputPath: string, pages: number[]) =>
      ipcRenderer.invoke('pdf:extractPages', { sourcePath, outputPath, pages }),
    deletePages: (sourcePath: string, outputPath: string, pages: number[]) =>
      ipcRenderer.invoke('pdf:deletePages', { sourcePath, outputPath, pages }),
    reorderPages: (sourcePath: string, outputPath: string, pageOrder: number[]) =>
      ipcRenderer.invoke('pdf:reorderPages', { sourcePath, outputPath, pageOrder }),
    rotate: (
      sourcePath: string,
      outputPath: string,
      angleDeg: 90 | 180 | 270 | -90,
      pages?: number[],
    ) => ipcRenderer.invoke('pdf:rotate', { sourcePath, outputPath, angleDeg, pages }),
    imagesToPdf: (req: Record<string, unknown>) => ipcRenderer.invoke('pdf:imagesToPdf', req),
    convertPageSize: (req: Record<string, unknown>) =>
      ipcRenderer.invoke('pdf:convertPageSize', req),
    compress: (req: Record<string, unknown>) => ipcRenderer.invoke('pdf:compress', req),
    saveRenderedPage: (req: Record<string, unknown>) =>
      ipcRenderer.invoke('pdf:saveRenderedPage', req),
  },
  ocr: {
    recognize: (req: Record<string, unknown>) => ipcRenderer.invoke('ocr:recognize', req),
    batch: (req: Record<string, unknown>) => ipcRenderer.invoke('ocr:batch', req),
    saveText: (outputPath: string, text: string) =>
      ipcRenderer.invoke('ocr:saveText', { outputPath, text }),
    cancel: (jobId: string) => ipcRenderer.invoke('ocr:cancel', { jobId }),
    onProgress: (cb: (event: Record<string, unknown>) => void) => {
      const listener = (_: unknown, ev: Record<string, unknown>) => cb(ev)
      ipcRenderer.on('ocr:progress', listener)
      return () => {
        ipcRenderer.removeListener('ocr:progress', listener)
      }
    },
  },
  preset: {
    list: (filters?: Record<string, unknown>) => ipcRenderer.invoke('preset:list', filters ?? {}),
    get: (id: string) => ipcRenderer.invoke('preset:get', { id }),
    create: (data: Record<string, unknown>) => ipcRenderer.invoke('preset:create', data),
    update: (data: Record<string, unknown>) => ipcRenderer.invoke('preset:update', data),
    duplicate: (id: string) => ipcRenderer.invoke('preset:duplicate', { id }),
    delete: (id: string) => ipcRenderer.invoke('preset:delete', { id }),
    toggleFavorite: (id: string) => ipcRenderer.invoke('preset:toggleFavorite', { id }),
    exportJson: (id: string, outputPath: string) =>
      ipcRenderer.invoke('preset:exportJson', { id, outputPath }),
    importJson: (filePath: string) => ipcRenderer.invoke('preset:importJson', { filePath }),
  },
  batch: {
    start: (req: unknown) => ipcRenderer.invoke('batch:start', req),
    pause: (jobId: string) => ipcRenderer.invoke('batch:pause', { jobId }),
    resume: (jobId: string) => ipcRenderer.invoke('batch:resume', { jobId }),
    cancel: (jobId: string) => ipcRenderer.invoke('batch:cancel', { jobId }),
    retryFailed: (jobId: string) => ipcRenderer.invoke('batch:retryFailed', { jobId }),
    getStatus: (jobId: string) => ipcRenderer.invoke('batch:getStatus', { jobId }),
    exportReport: (jobId: string, outputPath: string, format: 'json' | 'csv') =>
      ipcRenderer.invoke('batch:exportReport', { jobId, outputPath, format }),
    onProgress: (cb: (event: unknown) => void) => {
      const listener = (_e: unknown, payload: unknown) => cb(payload)
      ipcRenderer.on('batch:progress', listener)
      return () => ipcRenderer.removeListener('batch:progress', listener)
    },
  },
  wizard: {
    saveDraft: (draft: unknown) => ipcRenderer.invoke('wizard:saveDraft', draft),
    listDrafts: () => ipcRenderer.invoke('wizard:listDrafts'),
    loadDraft: (projectId: string) => ipcRenderer.invoke('wizard:loadDraft', { projectId }),
    deleteDraft: (projectId: string) => ipcRenderer.invoke('wizard:deleteDraft', { projectId }),
    preparePhoto: (config: unknown) => ipcRenderer.invoke('wizard:preparePhoto', config),
    prepareSignature: (config: unknown) => ipcRenderer.invoke('wizard:prepareSignature', config),
    validateDocument: (req: unknown) => ipcRenderer.invoke('wizard:validateDocument', req),
    exportPackage: (req: unknown) => ipcRenderer.invoke('wizard:exportPackage', req),
  },
  photoSheet: {
    preview: (config: unknown) => ipcRenderer.invoke('photoSheet:preview', config),
    exportPdf: (config: unknown, outputPath: string) =>
      ipcRenderer.invoke('photoSheet:exportPdf', { config, outputPath }),
    exportRaster: (config: unknown, outputPath: string) =>
      ipcRenderer.invoke('photoSheet:exportRaster', { config, outputPath }),
    getPrinters: () => ipcRenderer.invoke('photoSheet:getPrinters'),
    print: (req: unknown) => ipcRenderer.invoke('photoSheet:print', req),
    history: () => ipcRenderer.invoke('photoSheet:history'),
    clearHistory: () => ipcRenderer.invoke('photoSheet:clearHistory'),
  },
  updater: {
    getState: () => ipcRenderer.invoke('updater:getState'),
    checkApp: () => ipcRenderer.invoke('updater:checkApp'),
    downloadApp: () => ipcRenderer.invoke('updater:downloadApp'),
    installApp: () => ipcRenderer.invoke('updater:installApp'),
    checkPresets: (feedUrl?: string) => ipcRenderer.invoke('updater:checkPresets', { feedUrl }),
    applyPresets: (presets: unknown[]) => ipcRenderer.invoke('updater:applyPresets', { presets }),
    onStatus: (cb: (state: unknown) => void) => {
      const listener = (_e: unknown, payload: unknown) => cb(payload)
      ipcRenderer.on('updater:status', listener)
      return () => ipcRenderer.removeListener('updater:status', listener)
    },
  },
  network: {
    getStatus: () => ipcRenderer.invoke('network:getStatus'),
    getConfig: () => ipcRenderer.invoke('network:getConfig'),
    saveConfig: (patch: unknown) => ipcRenderer.invoke('network:saveConfig', patch),
    enhanceOcr: (text: string, languages: string[]) =>
      ipcRenderer.invoke('network:enhanceOcr', { text, languages }),
  },
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error('Failed to expose contextBridge API:', error)
  }
} else {
  // @ts-ignore (only reached in non-sandboxed dev)
  window.electron = electronAPI
  // @ts-ignore
  window.api = api
}

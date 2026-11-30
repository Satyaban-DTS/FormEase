import type { IpcMain } from 'electron'
import log from 'electron-log'
import { registerSettingsHandlers } from './settings.ipc'
import { registerSystemHandlers } from './system.ipc'
import { registerProjectHandlers } from './project.ipc'
import { registerDialogHandlers } from './dialog.ipc'
import { registerDatabaseHandlers } from './database.ipc'
import { registerImageHandlers } from './image.ipc'
import { registerPdfHandlers } from './pdf.ipc'
import { registerOcrHandlers } from './ocr.ipc'
import { registerPresetHandlers } from './preset.ipc'
import { registerBatchHandlers } from './batch.ipc'
import { registerWizardHandlers } from './wizard.ipc'
import { registerPhotoSheetHandlers } from './photoSheet.ipc'
import { registerUpdaterHandlers } from './updater.ipc'
import { registerNetworkHandlers } from './network.ipc'

const ALLOWED_CHANNELS = new Set([
  'settings:get',
  'settings:set',
  'settings:getAll',
  'system:getInfo',
  'system:getVersion',
  'project:list',
  'project:create',
  'project:get',
  'project:rename',
  'project:save',
  'project:duplicate',
  'project:delete',
  'project:autosave',
  'project:listRecoverable',
  'project:recover',
  'project:discardRecovery',
  'system:clearCache',
  'dialog:openFile',
  'dialog:openDirectory',
  'dialog:saveFile',
  'db:backup',
  'db:restore',
  'db:cleanupHistory',
  'recentFiles:list',
  'image:inspect',
  'image:previewDataUrl',
  'image:process',
  'image:compress',
  'photoStudio:render',
  'signature:process',
  'image:cancel',
  'pdf:inspect',
  'pdf:readBytes',
  'pdf:checkTools',
  'pdf:merge',
  'pdf:split',
  'pdf:extractPages',
  'pdf:deletePages',
  'pdf:reorderPages',
  'pdf:rotate',
  'pdf:imagesToPdf',
  'pdf:convertPageSize',
  'pdf:compress',
  'pdf:saveRenderedPage',
  'ocr:recognize',
  'ocr:batch',
  'ocr:saveText',
  'ocr:cancel',
  'preset:list',
  'preset:get',
  'preset:create',
  'preset:update',
  'preset:duplicate',
  'preset:delete',
  'preset:toggleFavorite',
  'preset:exportJson',
  'preset:importJson',
  'batch:start',
  'batch:pause',
  'batch:resume',
  'batch:cancel',
  'batch:retryFailed',
  'batch:getStatus',
  'batch:exportReport',
  'wizard:saveDraft',
  'wizard:listDrafts',
  'wizard:loadDraft',
  'wizard:deleteDraft',
  'wizard:preparePhoto',
  'wizard:prepareSignature',
  'wizard:validateDocument',
  'wizard:exportPackage',
  'photoSheet:preview',
  'photoSheet:exportPdf',
  'photoSheet:exportRaster',
  'photoSheet:getPrinters',
  'photoSheet:print',
  'photoSheet:history',
  'photoSheet:clearHistory',
  'updater:getState',
  'updater:checkApp',
  'updater:downloadApp',
  'updater:installApp',
  'updater:checkPresets',
  'updater:applyPresets',
  'network:getStatus',
  'network:getConfig',
  'network:saveConfig',
  'network:enhanceOcr',
])

export function registerAllIpcHandlers(ipcMain: IpcMain): void {
  log.info('Registering IPC handlers', { channels: [...ALLOWED_CHANNELS] })

  registerSettingsHandlers(ipcMain)
  registerSystemHandlers(ipcMain)
  registerProjectHandlers(ipcMain)
  registerDialogHandlers(ipcMain)
  registerDatabaseHandlers(ipcMain)
  registerImageHandlers(ipcMain)
  registerPdfHandlers(ipcMain)
  registerOcrHandlers(ipcMain)
  registerPresetHandlers(ipcMain)
  registerBatchHandlers(ipcMain)
  registerWizardHandlers(ipcMain)
  registerPhotoSheetHandlers(ipcMain)
  registerUpdaterHandlers(ipcMain)
  registerNetworkHandlers(ipcMain)

  log.info('All IPC handlers registered')
}

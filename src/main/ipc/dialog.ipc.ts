import type { IpcMain } from 'electron'
import { dialog } from 'electron'
import log from 'electron-log'
import {
  DialogOpenFileRequestSchema,
  DialogOpenDirectoryRequestSchema,
  DialogSaveFileRequestSchema,
} from '@shared/ipc.contracts'
import { ipcSuccess, ipcError, validateSender } from '../utils/ipc'

export function registerDialogHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('dialog:openFile', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = DialogOpenFileRequestSchema.safeParse(payload ?? {})
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      const { title, filters, multiSelect } = parsed.data
      const result = await dialog.showOpenDialog({
        title: title ?? 'Open File',
        filters,
        properties: multiSelect ? ['openFile', 'multiSelections'] : ['openFile'],
      })
      if (result.canceled) return ipcSuccess({ paths: [] })
      return ipcSuccess({ paths: result.filePaths })
    } catch (err) {
      log.error('dialog:openFile error', err)
      return ipcError('DIALOG_ERROR', String(err))
    }
  })

  ipcMain.handle('dialog:openDirectory', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = DialogOpenDirectoryRequestSchema.safeParse(payload ?? {})
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      const { title } = parsed.data
      const result = await dialog.showOpenDialog({
        title: title ?? 'Select Folder',
        properties: ['openDirectory'],
      })
      if (result.canceled) return ipcSuccess({ path: null })
      return ipcSuccess({ path: result.filePaths[0] ?? null })
    } catch (err) {
      log.error('dialog:openDirectory error', err)
      return ipcError('DIALOG_ERROR', String(err))
    }
  })

  ipcMain.handle('dialog:saveFile', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = DialogSaveFileRequestSchema.safeParse(payload ?? {})
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      const { title, defaultName, filters } = parsed.data
      const result = await dialog.showSaveDialog({
        title: title ?? 'Save File',
        defaultPath: defaultName,
        filters,
      })
      if (result.canceled) return ipcSuccess({ path: null })
      return ipcSuccess({ path: result.filePath ?? null })
    } catch (err) {
      log.error('dialog:saveFile error', err)
      return ipcError('DIALOG_ERROR', String(err))
    }
  })
}

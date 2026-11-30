import type { IpcMain } from 'electron'
import log from 'electron-log'
import {
  ProjectListRequestSchema,
  ProjectCreateRequestSchema,
  ProjectDeleteRequestSchema,
} from '@shared/ipc.contracts'
import { projectService } from '../services/project.service'
import { ipcSuccess, ipcError, validateSender } from '../utils/ipc'

export function registerProjectHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('project:list', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = ProjectListRequestSchema.safeParse(payload ?? {})
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      const search = typeof (payload as { search?: unknown })?.search === 'string'
        ? (payload as { search: string }).search
        : undefined
      const status = (payload as { status?: 'active' | 'completed' | 'archived' })?.status
      return ipcSuccess(projectService.list({ ...parsed.data, search, status }))
    } catch (err) {
      log.error('project:list error', err)
      return ipcError('DB_ERROR', String(err))
    }
  })

  ipcMain.handle('project:create', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = ProjectCreateRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      const project = projectService.create(parsed.data)
      return ipcSuccess({ project })
    } catch (err) {
      log.error('project:create error', err)
      return ipcError('DB_ERROR', String(err))
    }
  })

  ipcMain.handle('project:get', async (event, payload: { id: string }) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const res = projectService.get(payload.id)
      if (!res) return ipcError('NOT_FOUND', 'Project not found')
      return ipcSuccess(res)
    } catch (err) {
      return ipcError('DB_ERROR', String(err))
    }
  })

  ipcMain.handle('project:rename', async (event, payload: { id: string; name: string }) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const project = projectService.rename(payload.id, payload.name)
      return ipcSuccess({ project })
    } catch (err) {
      return ipcError('DB_ERROR', String(err))
    }
  })

  ipcMain.handle('project:save', async (event, payload: { id: string; patch: Record<string, unknown> }) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const project = projectService.save(payload.id, payload.patch)
      return ipcSuccess({ project })
    } catch (err) {
      return ipcError('DB_ERROR', String(err))
    }
  })

  ipcMain.handle('project:duplicate', async (event, payload: { id: string }) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const res = projectService.duplicate(payload.id)
      return ipcSuccess(res)
    } catch (err) {
      return ipcError('DB_ERROR', String(err))
    }
  })

  ipcMain.handle('project:delete', async (event, payload) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const parsed = ProjectDeleteRequestSchema.safeParse(payload)
      if (!parsed.success) return ipcError('VALIDATION_FAILED', parsed.error.message)
      const deleted = projectService.delete(parsed.data.id)
      return ipcSuccess({ deleted })
    } catch (err) {
      log.error('project:delete error', err)
      return ipcError('DB_ERROR', String(err))
    }
  })

  ipcMain.handle('project:autosave', async (event, payload: { projectId: string; name: string; description?: string }) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const snapshot = projectService.autosave(payload)
      return ipcSuccess({ snapshot })
    } catch (err) {
      return ipcError('DB_ERROR', String(err))
    }
  })

  ipcMain.handle('project:listRecoverable', async (event) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      return ipcSuccess({ snapshots: projectService.listRecoverable() })
    } catch (err) {
      return ipcError('DB_ERROR', String(err))
    }
  })

  ipcMain.handle('project:recover', async (event, payload: { projectId: string }) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      const project = projectService.recoverProject(payload.projectId)
      return ipcSuccess({ project })
    } catch (err) {
      return ipcError('DB_ERROR', String(err))
    }
  })

  ipcMain.handle('project:discardRecovery', async (event, payload: { projectId: string }) => {
    if (!validateSender(event)) return ipcError('FORBIDDEN', 'Unauthorized sender')
    try {
      projectService.discardRecovery(payload.projectId)
      return ipcSuccess({ discarded: true })
    } catch (err) {
      return ipcError('DB_ERROR', String(err))
    }
  })
}

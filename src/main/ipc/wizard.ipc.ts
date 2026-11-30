import type { IpcMain } from 'electron'
import log from 'electron-log'
import {
  WizardExportPackageSchema,
  WizardProjectIdSchema,
  WizardValidateDocumentSchema,
} from '@shared/ipc.contracts'
import type {
  WizardDraftState,
  WizardPhotoConfig,
  WizardSignatureConfig,
} from '@shared/types/wizard.types'
import { PresetService } from '../services/preset.service'
import { wizardService } from '../services/wizard.service'
import { validateSender } from '../utils/ipc'

export function registerWizardHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('wizard:saveDraft', async (event, rawDraft) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    try {
      const draft = wizardService.saveDraft(rawDraft as WizardDraftState)
      return { ok: true, data: { draft } }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      log.error('wizard:saveDraft failed', { error: msg })
      return { ok: false, error: msg }
    }
  })

  ipcMain.handle('wizard:listDrafts', async (event) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    try {
      const drafts = wizardService.listDrafts()
      return { ok: true, data: { drafts } }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('wizard:loadDraft', async (event, rawReq) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    try {
      const parsed = WizardProjectIdSchema.safeParse(rawReq)
      if (!parsed.success) {
        return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid projectId' }
      }
      const draft = wizardService.loadDraft(parsed.data.projectId)
      return { ok: true, data: { draft } }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('wizard:deleteDraft', async (event, rawReq) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    try {
      const parsed = WizardProjectIdSchema.safeParse(rawReq)
      if (!parsed.success) {
        return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid projectId' }
      }
      const deleted = wizardService.deleteDraft(parsed.data.projectId)
      return { ok: true, data: { deleted } }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('wizard:preparePhoto', async (event, rawConfig) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    try {
      const result = await wizardService.preparePhoto(rawConfig as WizardPhotoConfig)
      return { ok: true, data: result }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('wizard:prepareSignature', async (event, rawConfig) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    try {
      const result = await wizardService.prepareSignature(rawConfig as WizardSignatureConfig)
      return { ok: true, data: result }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('wizard:validateDocument', async (event, rawReq) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    try {
      const parsed = WizardValidateDocumentSchema.safeParse(rawReq)
      if (!parsed.success) {
        return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid document request' }
      }
      const presetService = new PresetService()
      const preset = presetService.get(parsed.data.presetId)
      if (!preset) {
        return { ok: false, error: `Preset not found: ${parsed.data.presetId}` }
      }
      const document = await wizardService.validateDocument({
        id: parsed.data.id,
        sourcePath: parsed.data.sourcePath,
        label: parsed.data.label,
        required: parsed.data.required,
        preset,
      })
      return { ok: true, data: { document } }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('wizard:exportPackage', async (event, rawReq) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    try {
      const parsed = WizardExportPackageSchema.safeParse(rawReq)
      if (!parsed.success) {
        return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid export request' }
      }
      const presetService = new PresetService()
      const preset = presetService.get(parsed.data.presetId)
      if (!preset) {
        return { ok: false, error: `Preset not found: ${parsed.data.presetId}` }
      }
      const result = await wizardService.exportPackage({
        draft: parsed.data.draft as WizardDraftState,
        preset,
        baseOutputDir: parsed.data.baseOutputDir,
      })
      return { ok: true, data: { result } }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })
}

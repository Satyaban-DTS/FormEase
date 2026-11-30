import type { IpcMain } from 'electron'
import type { OnlineEnhancementConfig } from '@shared/types/network.types'
import { onlineEnhancementService } from '../services/onlineEnhancement.service'
import { validateSender } from '../utils/ipc'

export function registerNetworkHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('network:getStatus', async (event) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    return { ok: true, data: { status: onlineEnhancementService.getNetworkStatus() } }
  })

  ipcMain.handle('network:getConfig', async (event) => {
    if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
    return { ok: true, data: { config: onlineEnhancementService.getConfig() } }
  })

  ipcMain.handle(
    'network:saveConfig',
    async (event, patch: Partial<OnlineEnhancementConfig>) => {
      if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
      try {
        const config = onlineEnhancementService.saveConfig(patch)
        return {
          ok: true,
          data: { config, status: onlineEnhancementService.getNetworkStatus() },
        }
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) }
      }
    },
  )

  ipcMain.handle(
    'network:enhanceOcr',
    async (event, payload: { text: string; languages: string[] }) => {
      if (!validateSender(event)) return { ok: false, error: 'Unauthorized sender' }
      const result = await onlineEnhancementService.enhanceOcrText(
        payload.text,
        payload.languages ?? ['eng'],
      )
      return { ok: true, data: { result } }
    },
  )
}

import { app, net, type BrowserWindow } from 'electron'
import { autoUpdater } from 'electron-updater'
import log from 'electron-log'
import { z } from 'zod'
import { PresetCategorySchema, PresetConfigV1Schema } from '@shared/ipc.contracts'
import type {
  AppUpdateState,
  PresetPackCheckResult,
  RemotePresetEntry,
} from '@shared/types/updater.types'
import { PresetService } from './preset.service'

const RemotePresetEntrySchema = z.object({
  name: z.string().trim().min(1).max(120),
  category: PresetCategorySchema,
  config: PresetConfigV1Schema,
})

const PresetPackManifestSchema = z.object({
  schemaVersion: z.literal(1),
  packVersion: z.string().min(1),
  updatedAt: z.string().min(1),
  presets: z.array(RemotePresetEntrySchema).max(200),
})

export const DEFAULT_PRESET_PACK_URL =
  'https://raw.githubusercontent.com/dastechsolution/formease/main/resources/preset-pack.json'

export class UpdaterService {
  private state: AppUpdateState = {
    status: 'idle',
    currentVersion: '1.0.0',
  }
  private initialized = false
  private onStateChange?: (state: AppUpdateState) => void

  static formatUpdaterError(err: unknown): string {
    const raw = err instanceof Error ? err.message : String(err)
    if (/\b404\b/.test(raw) || /releases\.atom/i.test(raw) || /latest\.yml/i.test(raw)) {
      return 'No published release was found at the configured GitHub repository (404). Make sure the repository is public and has a published release with latest.yml.'
    }
    if (/ERR_INTERNET_DISCONNECTED|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN/i.test(raw)) {
      return 'Unable to reach the update server. Check your internet connection and try again.'
    }
    return raw.split(/\s*Headers:\s*\{/i)[0].trim() || 'Update check failed.'
  }

  init(getWindow: () => BrowserWindow | null): void {
    if (this.initialized) return
    this.initialized = true

    try {
      this.state.currentVersion = app.getVersion() || '1.0.0'
    } catch {
      this.state.currentVersion = '1.0.0'
    }

    autoUpdater.logger = log
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = true

    const emit = (patch: Partial<AppUpdateState>) => {
      this.state = { ...this.state, ...patch }
      const win = getWindow()
      if (win && !win.isDestroyed()) {
        win.webContents.send('updater:status', this.state)
      }
      this.onStateChange?.(this.state)
    }

    autoUpdater.on('checking-for-update', () => {
      emit({ status: 'checking', message: 'Checking GitHub Releases for updates...' })
    })

    autoUpdater.on('update-available', (info) => {
      emit({
        status: 'available',
        availableVersion: info.version,
        releaseNotes:
          typeof info.releaseNotes === 'string'
            ? info.releaseNotes
            : Array.isArray(info.releaseNotes)
              ? info.releaseNotes.map((r) => r.note).join('\n')
              : undefined,
        message: `Version v${info.version} is available.`,
        checkedAt: new Date().toISOString(),
      })
    })

    autoUpdater.on('update-not-available', () => {
      emit({
        status: 'not-available',
        availableVersion: undefined,
        message: 'You are running the latest version.',
        checkedAt: new Date().toISOString(),
      })
    })

    autoUpdater.on('download-progress', (progress) => {
      emit({
        status: 'downloading',
        downloadPercent: Math.round(progress.percent),
        message: `Downloading update (${Math.round(progress.percent)}%)...`,
      })
    })

    autoUpdater.on('update-downloaded', (info) => {
      emit({
        status: 'downloaded',
        availableVersion: info.version,
        downloadPercent: 100,
        message: `Update v${info.version} downloaded. Restart to install.`,
      })
    })

    autoUpdater.on('error', (err) => {
      emit({
        status: 'error',
        message: UpdaterService.formatUpdaterError(err),
        checkedAt: new Date().toISOString(),
      })
    })
  }

  getState(): AppUpdateState {
    return { ...this.state }
  }

  async checkForAppUpdates(): Promise<AppUpdateState> {
    if (!app.isPackaged) {
      this.state = {
        ...this.state,
        status: 'not-available',
        message: 'Running in development mode. Packaged releases check GitHub Releases automatically.',
        checkedAt: new Date().toISOString(),
      }
      return this.getState()
    }

    try {
      await autoUpdater.checkForUpdates()
    } catch (err) {
      this.state = {
        ...this.state,
        status: 'error',
        message: UpdaterService.formatUpdaterError(err),
        checkedAt: new Date().toISOString(),
      }
    }
    return this.getState()
  }

  async downloadAppUpdate(): Promise<AppUpdateState> {
    await autoUpdater.downloadUpdate()
    return this.getState()
  }

  installAppUpdate(): void {
    autoUpdater.quitAndInstall()
  }

  static validateHttpsFeedUrl(rawUrl: string): string {
    const parsed = new URL(rawUrl.trim())
    if (parsed.protocol !== 'https:') {
      throw new Error('SECURITY_ERROR: Preset pack feed URL must use HTTPS.')
    }
    return parsed.toString()
  }

  static parseAndFilterPresetPack(
    feedUrl: string,
    rawJson: unknown,
    existingPresetNames: Set<string>,
  ): PresetPackCheckResult {
    const manifest = PresetPackManifestSchema.parse(rawJson)
    const newPresets: RemotePresetEntry[] = manifest.presets.filter(
      (p) => !existingPresetNames.has(p.name.trim().toLowerCase()),
    )
    return {
      feedUrl,
      packVersion: manifest.packVersion,
      updatedAt: manifest.updatedAt,
      totalInPack: manifest.presets.length,
      newPresets,
    }
  }

  async checkPresetPackUpdates(feedUrl = DEFAULT_PRESET_PACK_URL): Promise<PresetPackCheckResult> {
    const safeUrl = UpdaterService.validateHttpsFeedUrl(feedUrl)

    const bodyText = await new Promise<string>((resolve, reject) => {
      const request = net.request(safeUrl)
      let data = ''
      request.on('response', (response) => {
        if (response.statusCode < 200 || response.statusCode >= 300) {
          reject(new Error(`HTTP_${response.statusCode}: Failed to fetch preset pack.`))
          return
        }
        response.on('data', (chunk) => {
          data += chunk.toString('utf-8')
        })
        response.on('end', () => resolve(data))
        response.on('error', (err) => reject(err))
      })
      request.on('error', (err) => reject(err))
      request.end()
    })

    const rawJson = JSON.parse(bodyText) as unknown
    const presetService = new PresetService()
    const existingNames = new Set(
      presetService.list().map((p) => p.name.trim().toLowerCase()),
    )
    return UpdaterService.parseAndFilterPresetPack(safeUrl, rawJson, existingNames)
  }

  applyPresetPackUpdates(presets: RemotePresetEntry[]): { installedCount: number } {
    const validated = z.array(RemotePresetEntrySchema).parse(presets)
    const presetService = new PresetService()
    const existingNames = new Set(
      presetService.list().map((p) => p.name.trim().toLowerCase()),
    )
    let installedCount = 0
    for (const entry of validated) {
      if (existingNames.has(entry.name.trim().toLowerCase())) continue
      presetService.create({
        name: entry.name,
        category: entry.category,
        config: entry.config,
      })
      installedCount++
    }
    return { installedCount }
  }
}

export const updaterService = new UpdaterService()

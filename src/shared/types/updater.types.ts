import type { PresetCategory, PresetConfigV1 } from './preset.types'

export type AppUpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error'

export interface AppUpdateState {
  status: AppUpdateStatus
  currentVersion: string
  availableVersion?: string
  releaseNotes?: string
  downloadPercent?: number
  message?: string
  checkedAt?: string
}

export interface RemotePresetEntry {
  name: string
  category: PresetCategory
  config: PresetConfigV1
}

export interface PresetPackCheckResult {
  feedUrl: string
  packVersion: string
  updatedAt: string
  totalInPack: number
  newPresets: RemotePresetEntry[]
}

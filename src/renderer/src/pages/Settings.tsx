import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Sun,
  Moon,
  Monitor,
  Globe,
  Info,
  Cpu,
  HardDrive,
  Check,
  Sliders,
  Database,
  FolderOpen,
  Trash2,
  Download,
  Upload,
  Settings as SettingsIcon,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react'
import type { NetworkStatus, OnlineEnhancementConfig } from '@shared/types/network.types'
import { useAppStore, type Theme, type Language } from '../stores/app.store'
import { cn } from '../lib/utils'
import { useQuery } from '@tanstack/react-query'
import { StudioHeader } from '../components/ui/StudioHeader'

const THEMES: {
  value: Theme
  labelKey: string
  Icon: React.ComponentType<{ className?: string }>
}[] = [
  { value: 'light', labelKey: 'settings.themeLight', Icon: Sun },
  { value: 'dark', labelKey: 'settings.themeDark', Icon: Moon },
  { value: 'system', labelKey: 'settings.themeSystem', Icon: Monitor },
]

const LANGUAGES: { value: Language; label: string; nativeLabel: string; flag: string }[] = [
  { value: 'en', label: 'English', nativeLabel: 'English', flag: '🇺🇸' },
  { value: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', flag: '🇮🇳' },
  { value: 'bn', label: 'Bengali', nativeLabel: 'বাংলা', flag: '🇧🇩' },
]

export function Settings() {
  const { theme, setTheme, language, setLanguage } = useAppStore()
  const { t } = useTranslation()

  const [defaultExportDir, setDefaultExportDir] = useState('')
  const [defaultFormat, setDefaultFormat] = useState('jpeg')
  const [defaultQuality, setDefaultQuality] = useState(85)
  const [defaultDpi, setDefaultDpi] = useState(300)
  const [defaultUnit, setDefaultUnit] = useState('px')
  const [netStatus, setNetStatus] = useState<NetworkStatus | null>(null)
  const [onlineCfg, setOnlineCfg] = useState<OnlineEnhancementConfig>({
    enabled: false,
    ocrEndpointUrl: '',
    imageEndpointUrl: '',
    apiKey: '',
    model: 'gpt-4o-mini',
  })
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; text: string } | null>(null)

  useEffect(() => {
    window.api.settings.getAll().then((res) => {
      if (res.ok && res.data) {
        const d = res.data
        if (typeof d.defaultExportDir === 'string') setDefaultExportDir(d.defaultExportDir)
        if (typeof d.defaultFormat === 'string') setDefaultFormat(d.defaultFormat)
        if (typeof d.defaultQuality === 'number') setDefaultQuality(d.defaultQuality)
        if (typeof d.defaultDpi === 'number') setDefaultDpi(d.defaultDpi)
        if (typeof d.defaultUnit === 'string') setDefaultUnit(d.defaultUnit)
      }
    })
    window.api.network.getStatus().then((res) => {
      if (res.ok && res.data?.status) setNetStatus(res.data.status)
    })
    window.api.network.getConfig().then((res) => {
      if (res.ok && res.data?.config) setOnlineCfg(res.data.config)
    })
  }, [])

  const handleSaveOnlineConfig = async () => {
    const res = await window.api.network.saveConfig(onlineCfg)
    if (res.ok && res.data) {
      setOnlineCfg(res.data.config)
      setNetStatus(res.data.status)
      setBanner({ type: 'success', text: t('notifications.saved') })
    } else {
      setBanner({ type: 'error', text: res.error ?? 'Invalid online configuration' })
    }
  }

  const handleSaveDefaults = async () => {
    if (defaultQuality < 1 || defaultQuality > 100) {
      setBanner({ type: 'error', text: t('validation.invalidQuality') })
      return
    }
    await Promise.all([
      window.api.settings.set('defaultExportDir', defaultExportDir),
      window.api.settings.set('defaultFormat', defaultFormat),
      window.api.settings.set('defaultQuality', defaultQuality),
      window.api.settings.set('defaultDpi', defaultDpi),
      window.api.settings.set('defaultUnit', defaultUnit),
    ])
    setBanner({ type: 'success', text: t('notifications.saved') })
  }

  const handleClearHistory = async () => {
    await window.api.db.cleanupHistory({
      recentFiles: true,
      printHistory: true,
      ocrResults: true,
      processingJobs: true,
    })
    setBanner({ type: 'success', text: t('notifications.historyCleared') })
  }

  const handleClearCache = async () => {
    const res = await window.api.system.clearCache()
    if (res.ok && res.data) {
      setBanner({
        type: 'success',
        text: t('notifications.cacheCleared', { count: res.data.removedCount }),
      })
    }
  }

  const handleBackupDb = async () => {
    const timestamp = new Date().toISOString().slice(0, 10)
    const saveRes = await window.api.dialog.saveFile({
      title: t('settings.backupDb'),
      defaultName: `formease-backup-${timestamp}.db`,
      filters: [{ name: 'SQLite Database', extensions: ['db'] }],
    })
    if (!saveRes.ok || !saveRes.data?.path) return

    const res = await window.api.db.backup(saveRes.data.path)
    if (res.ok && res.data) {
      setBanner({
        type: 'success',
        text: t('notifications.backupCreated', { path: res.data.backupPath }),
      })
    } else {
      setBanner({ type: 'error', text: res.error ?? 'Backup failed' })
    }
  }

  const handleRestoreDb = async () => {
    const pick = await window.api.dialog.openFile({
      title: t('settings.restoreDb'),
      multiSelect: false,
      filters: [{ name: 'SQLite Database', extensions: ['db', 'sqlite'] }],
    })
    if (!pick.ok || !pick.data?.paths?.[0]) return
    const res = await window.api.db.restore(pick.data.paths[0])
    if (res.ok) {
      setBanner({ type: 'success', text: t('notifications.backupRestored') })
    } else {
      setBanner({ type: 'error', text: res.error ?? 'Restore failed' })
    }
  }

  const { data: versionData } = useQuery({
    queryKey: ['system:version'],
    queryFn: async () => {
      const result = await window.api.system.getVersion()
      if (!result.ok) throw new Error(result.error)
      return result.data
    },
    staleTime: Infinity,
  })

  const { data: sysInfo } = useQuery({
    queryKey: ['system:info'],
    queryFn: async () => {
      const result = await window.api.system.getInfo()
      if (!result.ok) throw new Error(result.error)
      return result.data as { logPath?: string }
    },
    staleTime: Infinity,
  })

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <StudioHeader
        title={t('settings.title')}
        subtitle={t('settings.subtitle')}
        icon={SettingsIcon}
        accent="from-slate-600 to-slate-800 shadow-slate-500/20"
        headingTestId="settings-heading"
      />

      {banner && (
        <div
          className={cn(
            'flex items-center justify-between rounded-xl border px-4 py-3 text-sm',
            banner.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300',
          )}
        >
          <span className="break-words">{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs underline ml-4 shrink-0 cursor-pointer"
          >
            {t('common.dismiss')}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Appearance, Language, Default Preferences */}
        <div className="space-y-6 lg:col-span-7">
          <SettingsSection title={t('settings.appearance')} icon={Monitor}>
            <div className="space-y-3">
              <label className="text-xs font-medium text-muted-foreground block">
                {t('settings.theme')}
              </label>
              <div className="grid grid-cols-3 gap-3">
                {THEMES.map(({ value, labelKey, Icon }) => (
                  <button
                    key={value}
                    data-testid={`settings-theme-${value}`}
                    onClick={() => setTheme(value)}
                    className={cn(
                      'flex flex-col items-center gap-2 p-3.5 rounded-xl border text-sm transition-all cursor-pointer',
                      theme === value
                        ? 'border-primary bg-primary/10 text-primary shadow-sm'
                        : 'border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground',
                    )}
                  >
                    <Icon className="w-5 h-5" />
                    <span className="text-xs font-medium">{t(labelKey)}</span>
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                {theme === 'system'
                  ? t('settings.themeSystemHint')
                  : t('settings.themeActiveHint', { theme })}
              </p>
            </div>
          </SettingsSection>

          <SettingsSection title={t('settings.language')} icon={Globe}>
            <div className="space-y-3">
              <label className="text-xs font-medium text-muted-foreground block">
                {t('settings.interfaceLanguage')}
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {LANGUAGES.map((lang) => (
                  <button
                    key={lang.value}
                    data-testid={`settings-lang-${lang.value}`}
                    onClick={() => setLanguage(lang.value)}
                    className={cn(
                      'flex items-center gap-3 px-3.5 py-3 rounded-xl border text-sm transition-all cursor-pointer text-left',
                      language === lang.value
                        ? 'border-primary bg-primary/10 shadow-sm'
                        : 'border-border bg-background hover:border-primary/40',
                    )}
                  >
                    <span className="text-xl leading-none">{lang.flag}</span>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-foreground truncate">{lang.nativeLabel}</div>
                      <div className="text-[11px] text-muted-foreground truncate">{lang.label}</div>
                    </div>
                    {language === lang.value && (
                      <Check className="w-4 h-4 text-primary shrink-0" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          </SettingsSection>

          <SettingsSection title={t('settings.defaults')} icon={Sliders}>
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted-foreground">
                  {t('settings.defaultExportFolder')}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={defaultExportDir}
                    onChange={(e) => setDefaultExportDir(e.target.value)}
                    placeholder="Choose default export folder..."
                    className="flex-1 rounded-xl border border-border bg-background px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await window.api.dialog.openDirectory()
                      if (res.ok && res.data?.path) setDefaultExportDir(res.data.path)
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3.5 py-2 text-sm hover:bg-muted cursor-pointer"
                  >
                    <FolderOpen className="h-4 w-4" />
                    {t('common.browse')}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    {t('settings.defaultFormat')}
                  </label>
                  <select
                    value={defaultFormat}
                    onChange={(e) => setDefaultFormat(e.target.value)}
                    className="w-full rounded-xl border border-border bg-background px-2.5 py-2 text-sm"
                  >
                    <option value="jpeg">JPEG</option>
                    <option value="png">PNG</option>
                    <option value="webp">WebP</option>
                    <option value="tiff">TIFF</option>
                    <option value="bmp">BMP</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    {t('settings.defaultQuality')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={defaultQuality}
                    onChange={(e) => setDefaultQuality(Number(e.target.value) || 85)}
                    className="w-full rounded-xl border border-border bg-background px-2.5 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    {t('settings.defaultDpi')}
                  </label>
                  <select
                    value={defaultDpi}
                    onChange={(e) => setDefaultDpi(Number(e.target.value))}
                    className="w-full rounded-xl border border-border bg-background px-2.5 py-2 text-sm"
                  >
                    <option value={72}>72 DPI</option>
                    <option value={150}>150 DPI</option>
                    <option value={300}>300 DPI</option>
                    <option value={600}>600 DPI</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    {t('settings.defaultUnit')}
                  </label>
                  <select
                    value={defaultUnit}
                    onChange={(e) => setDefaultUnit(e.target.value)}
                    className="w-full rounded-xl border border-border bg-background px-2.5 py-2 text-sm"
                  >
                    <option value="px">px</option>
                    <option value="mm">mm</option>
                    <option value="inch">inch</option>
                    <option value="percent">%</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleSaveDefaults()}
                  className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 cursor-pointer"
                >
                  {t('settings.saveDefaults')}
                </button>
              </div>
            </div>
          </SettingsSection>

          <SettingsSection title="Online Connectivity & Output Enhancement" icon={Wifi}>
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 px-3.5 py-2.5 text-xs">
                <div className="flex items-center gap-2">
                  {netStatus?.isOnline ? (
                    <Wifi className="h-4 w-4 text-emerald-500" />
                  ) : (
                    <WifiOff className="h-4 w-4 text-amber-500" />
                  )}
                  <span className="font-medium text-foreground">
                    {netStatus?.isOnline
                      ? 'Internet Connected'
                      : 'Offline — All tools running 100% locally'}
                  </span>
                </div>
                <label className="flex items-center gap-2 font-medium text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlineCfg.enabled}
                    onChange={(e) =>
                      setOnlineCfg((p) => ({ ...p, enabled: e.target.checked }))
                    }
                  />
                  Enable Online Enhancements
                </label>
              </div>

              <p className="text-xs text-muted-foreground leading-relaxed">
                When enabled and internet is available, supported tools (such as OCR text
                cleanup) can use your configured HTTPS endpoint to improve output. If offline or
                unconfigured, FormEase automatically falls back to local processing.
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    HTTPS OCR Refinement Endpoint (OpenAI-compatible)
                  </label>
                  <input
                    type="url"
                    value={onlineCfg.ocrEndpointUrl}
                    onChange={(e) =>
                      setOnlineCfg((p) => ({ ...p, ocrEndpointUrl: e.target.value }))
                    }
                    placeholder="https://api.openai.com/v1/chat/completions"
                    className="w-full rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    API Key (stored locally)
                  </label>
                  <input
                    type="password"
                    value={onlineCfg.apiKey}
                    onChange={(e) => setOnlineCfg((p) => ({ ...p, apiKey: e.target.value }))}
                    placeholder="sk-..."
                    className="w-full rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Model
                  </label>
                  <input
                    type="text"
                    value={onlineCfg.model}
                    onChange={(e) => setOnlineCfg((p) => ({ ...p, model: e.target.value }))}
                    className="w-full rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleSaveOnlineConfig()}
                  className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 cursor-pointer"
                >
                  Save Online Settings
                </button>
              </div>
            </div>
          </SettingsSection>
        </div>

        {/* Right Column: Storage, Backup, System Info & Privacy */}
        <div className="space-y-6 lg:col-span-5">
          <SettingsSection title={t('settings.storageMaintenance')} icon={Database}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                title={t('tooltips.backup')}
                onClick={() => void handleBackupDb()}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary/10 px-3.5 py-2.5 text-sm font-medium text-primary hover:bg-primary/15 cursor-pointer"
              >
                <Download className="h-4 w-4" />
                {t('settings.backupDb')}
              </button>
              <button
                type="button"
                onClick={() => void handleRestoreDb()}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-border px-3.5 py-2.5 text-sm font-medium hover:bg-muted cursor-pointer"
              >
                <Upload className="h-4 w-4" />
                {t('settings.restoreDb')}
              </button>
              <button
                type="button"
                onClick={() => void handleClearHistory()}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-border px-3.5 py-2.5 text-sm hover:bg-muted cursor-pointer"
              >
                <Trash2 className="h-4 w-4 text-muted-foreground" />
                {t('settings.clearRecentHistory')}
              </button>
              <button
                type="button"
                title={t('tooltips.clearCache')}
                onClick={() => void handleClearCache()}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-border px-3.5 py-2.5 text-sm hover:bg-muted cursor-pointer"
              >
                <Trash2 className="h-4 w-4 text-muted-foreground" />
                {t('settings.clearCache')}
              </button>
            </div>
          </SettingsSection>

          <SettingsSection title={t('settings.systemInfo')} icon={Info}>
            <div className="space-y-2">
              {versionData ? (
                <>
                  <InfoRow label={t('settings.appVersion')} value={`v${versionData.appVersion}`} />
                  <InfoRow label={t('settings.electron')} value={versionData.electronVersion} />
                  <InfoRow label={t('settings.node')} value={versionData.nodeVersion} />
                  <InfoRow label={t('settings.chromium')} value={versionData.chromeVersion} />
                  <InfoRow
                    label={t('settings.platform')}
                    value={`${versionData.platform} (${versionData.arch})`}
                  />
                  {sysInfo?.logPath && (
                    <InfoRow label={t('settings.logFile')} value={sysInfo.logPath} />
                  )}
                </>
              ) : (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Cpu className="w-4 h-4 animate-pulse" />
                  Loading system information…
                </div>
              )}
            </div>
          </SettingsSection>

          <SettingsSection title={t('settings.privacySecurity')} icon={HardDrive}>
            <div className="space-y-2.5 text-xs text-muted-foreground">
              {[
                'All processing is 100% local — no data leaves your machine',
                'Node.js integration disabled in renderer (contextIsolation: true)',
                'Restrictive Content Security Policy — no outbound connections',
                'No telemetry, no analytics, no cloud services',
                'All IPC channels validated with strict type checking',
              ].map((line) => (
                <div key={line} className="flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  <span>{line}</span>
                </div>
              ))}
            </div>
          </SettingsSection>
        </div>
      </div>
    </div>
  )
}

function SettingsSection({
  title,
  icon: Icon,
  children,
}: {
  title: string
  icon: React.ComponentType<{ className?: string }>
  children: React.ReactNode
}) {
  return (
    <section className="rounded-2xl border border-border bg-card overflow-hidden shadow-sm">
      <div className="flex items-center gap-2.5 px-5 py-3.5 border-b border-border bg-muted/30">
        <Icon className="w-4 h-4 text-primary" />
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      </div>
      <div className="p-5">{children}</div>
    </section>
  )
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-1.5 border-b border-border/50 last:border-0">
      <span className="text-xs text-muted-foreground shrink-0">{label}</span>
      <span className="text-xs font-medium font-mono text-foreground truncate" title={value}>
        {value}
      </span>
    </div>
  )
}

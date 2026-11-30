import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  CheckCircle2,
  Code2,
  Download,
  ExternalLink,
  GitBranch,
  Globe,
  Info,
  Mail,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react'
import type { AppUpdateState, PresetPackCheckResult } from '@shared/types/updater.types'
import { StudioHeader } from '../components/ui/StudioHeader'
import { useAppStore } from '../stores/app.store'
import { cn } from '../lib/utils'

export function About() {
  const { t } = useTranslation()
  const { appVersion } = useAppStore()

  const [updateState, setUpdateState] = useState<AppUpdateState>({
    status: 'idle',
    currentVersion: appVersion || '1.0.0',
  })
  const [autoCheck, setAutoCheck] = useState(false)
  const [presetFeedUrl, setPresetFeedUrl] = useState(
    'https://raw.githubusercontent.com/dastechsolution/formease/main/resources/preset-pack.json',
  )
  const [presetResult, setPresetResult] = useState<PresetPackCheckResult | null>(null)
  const [presetBusy, setPresetBusy] = useState(false)
  const [presetMsg, setPresetMsg] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null,
  )

  useEffect(() => {
    window.api.updater.getState().then((res) => {
      if (res.ok && res.data?.state) setUpdateState(res.data.state)
    })
    window.api.settings.get('autoCheckUpdates').then((res) => {
      if (res.ok && typeof res.data?.value === 'boolean') {
        setAutoCheck(res.data.value)
      }
    })
    const unsub = window.api.updater.onStatus((next) => {
      setUpdateState(next)
    })
    return unsub
  }, [])

  const handleToggleAutoCheck = async (checked: boolean) => {
    setAutoCheck(checked)
    await window.api.settings.set('autoCheckUpdates', checked)
  }

  const handleCheckAppUpdates = async () => {
    setUpdateState((prev) => ({
      ...prev,
      status: 'checking',
      message: 'Checking GitHub Releases...',
    }))
    const res = await window.api.updater.checkApp()
    if (res.ok && res.data?.state) {
      setUpdateState(res.data.state)
    }
  }

  const handleCheckPresetPack = async () => {
    setPresetBusy(true)
    setPresetMsg(null)
    try {
      const res = await window.api.updater.checkPresets(presetFeedUrl)
      if (res.ok && res.data?.result) {
        setPresetResult(res.data.result)
        setPresetMsg({
          type: 'success',
          text:
            res.data.result.newPresets.length > 0
              ? `Found ${res.data.result.newPresets.length} new preset(s) in pack v${res.data.result.packVersion}.`
              : `Preset library is up to date (pack v${res.data.result.packVersion}).`,
        })
      } else {
        setPresetMsg({ type: 'error', text: res.error ?? 'Failed to check preset pack.' })
      }
    } finally {
      setPresetBusy(false)
    }
  }

  const handleInstallNewPresets = async () => {
    if (!presetResult || presetResult.newPresets.length === 0) return
    setPresetBusy(true)
    try {
      const res = await window.api.updater.applyPresets(presetResult.newPresets)
      if (res.ok && res.data) {
        setPresetMsg({
          type: 'success',
          text: `Installed ${res.data.installedCount} new preset(s) into Preset Library.`,
        })
        setPresetResult({ ...presetResult, newPresets: [] })
      } else {
        setPresetMsg({ type: 'error', text: res.error ?? 'Failed to apply preset updates.' })
      }
    } finally {
      setPresetBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <StudioHeader
        title={t('nav.about', 'About FormEase')}
        subtitle="Application purpose, developer details, offline architecture & online updates"
        icon={Info}
        accent="from-indigo-500 to-violet-600 shadow-indigo-500/20"
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Purpose & Developer Details */}
        <div className="space-y-6 lg:col-span-7">
          {/* App Purpose */}
          <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
            <div className="flex items-center gap-3.5 mb-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/25">
                <Zap className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-foreground">
                  FormEase v{updateState.currentVersion}
                </h2>
                <p className="text-xs text-muted-foreground">{t('app.tagline')}</p>
              </div>
            </div>

            <h3 className="text-sm font-semibold text-foreground mb-2">Purpose of the App</h3>
            <p className="text-sm text-muted-foreground leading-relaxed">
              FormEase is a 100% offline desktop studio built to prepare photographs, signatures,
              and PDF documents for government recruitment, competitive exams, scholarships,
              passports, and academic admission portals — without uploading sensitive personal
              documents to any external server.
            </p>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2.5">
                <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0" />
                <span>Zero Cloud Uploads</span>
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2.5">
                <Sparkles className="h-4 w-4 text-indigo-500 shrink-0" />
                <span>EN · HI · BN Support</span>
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2.5">
                <Code2 className="h-4 w-4 text-violet-500 shrink-0" />
                <span>MIT Open License</span>
              </div>
            </div>
          </section>

          {/* Developer Details */}
          <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
            <h3 className="text-sm font-semibold text-foreground mb-4">Developer Details</h3>
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between border-b border-border/60 pb-2.5">
                <span className="text-muted-foreground">Developer / Organization</span>
                <span className="font-semibold text-foreground">Das Tech Solution</span>
              </div>
              <div className="flex items-center justify-between border-b border-border/60 pb-2.5">
                <span className="text-muted-foreground">Lead Maintainer</span>
                <span className="font-medium text-foreground">Satyaban Das</span>
              </div>
              <div className="flex items-center justify-between border-b border-border/60 pb-2.5">
                <span className="text-muted-foreground">Support Email</span>
                <a
                  href="mailto:info.dastechsolution@gmail.com"
                  className="inline-flex items-center gap-1.5 text-primary hover:underline"
                >
                  <Mail className="h-3.5 w-3.5" />
                  info.dastechsolution@gmail.com
                </a>
              </div>
              <div className="flex items-center justify-between border-b border-border/60 pb-2.5">
                <span className="text-muted-foreground">Website</span>
                <a
                  href="https://dastechsolution.in"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-primary hover:underline"
                >
                  <Globe className="h-3.5 w-3.5" />
                  dastechsolution.in
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Source & Releases</span>
                <a
                  href="https://github.com/dastechsolution/formease"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-primary hover:underline"
                >
                  <GitBranch className="h-3.5 w-3.5" />
                  github.com/dastechsolution/formease
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          </section>
        </div>

        {/* Right: App Updates & Feature/Preset Pack Updates */}
        <div className="space-y-6 lg:col-span-5">
          {/* Full App Updater */}
          <section className="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-foreground">Application Updates</h3>
              <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
                v{updateState.currentVersion}
              </span>
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed">
              Updates are checked directly from the Main Process via GitHub Releases only when
              you click below or opt in. The renderer stays 100% network-isolated.
            </p>

            <label className="flex items-center justify-between rounded-xl border border-border bg-muted/30 px-3.5 py-2.5 text-xs cursor-pointer">
              <span className="font-medium text-foreground">
                Check for updates automatically on startup
              </span>
              <input
                type="checkbox"
                checked={autoCheck}
                onChange={(e) => void handleToggleAutoCheck(e.target.checked)}
              />
            </label>

            {updateState.message && (
              <div
                className={cn(
                  'rounded-xl border px-3.5 py-2.5 text-xs',
                  updateState.status === 'error'
                    ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300'
                    : updateState.status === 'available' || updateState.status === 'downloaded'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : 'border-border bg-muted/40 text-muted-foreground',
                )}
              >
                <div className="font-medium">{updateState.message}</div>
                {updateState.status === 'downloading' && updateState.downloadPercent !== undefined && (
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/10">
                    <div
                      className="h-full bg-primary transition-all"
                      style={{ width: `${updateState.downloadPercent}%` }}
                    />
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={
                  updateState.status === 'checking' || updateState.status === 'downloading'
                }
                onClick={() => void handleCheckAppUpdates()}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={cn(
                    'h-3.5 w-3.5',
                    updateState.status === 'checking' && 'animate-spin',
                  )}
                />
                Check for App Updates
              </button>

              {updateState.status === 'available' && (
                <button
                  type="button"
                  onClick={() => void window.api.updater.downloadApp()}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download v{updateState.availableVersion}
                </button>
              )}

              {updateState.status === 'downloaded' && (
                <button
                  type="button"
                  onClick={() => void window.api.updater.installApp()}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restart & Install
                </button>
              )}
            </div>
          </section>

          {/* Feature & Preset Pack Updates */}
          <section className="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <PackageCheck className="h-4 w-4 text-primary" />
              <h3 className="text-sm font-semibold text-foreground">
                Feature & Preset Pack Updates
              </h3>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Fetch new exam & portal preset templates over HTTPS without reinstalling the app.
              Every preset is schema-validated before saving locally.
            </p>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                HTTPS Preset Pack Feed URL
              </label>
              <input
                type="url"
                value={presetFeedUrl}
                onChange={(e) => setPresetFeedUrl(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-mono"
              />
            </div>

            {presetMsg && (
              <div
                className={cn(
                  'rounded-xl border px-3.5 py-2.5 text-xs',
                  presetMsg.type === 'error'
                    ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300',
                )}
              >
                {presetMsg.text}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={presetBusy}
                onClick={() => void handleCheckPresetPack()}
                className="inline-flex items-center gap-2 rounded-xl border border-border px-3.5 py-2 text-xs font-medium hover:bg-muted disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={cn('h-3.5 w-3.5', presetBusy && 'animate-spin')} />
                Check Preset Pack
              </button>

              {presetResult && presetResult.newPresets.length > 0 && (
                <button
                  type="button"
                  disabled={presetBusy}
                  onClick={() => void handleInstallNewPresets()}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-700 cursor-pointer"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Install {presetResult.newPresets.length} New Preset(s)
                </button>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}

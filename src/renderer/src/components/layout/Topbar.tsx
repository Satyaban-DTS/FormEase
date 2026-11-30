import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Moon, Sun, Monitor, Sparkles, ShieldCheck, Wifi } from 'lucide-react'
import type { NetworkStatus } from '@shared/types/network.types'
import { useAppStore, type Theme } from '../../stores/app.store'
import { cn } from '../../lib/utils'

const PAGE_TITLE_KEYS: Record<string, string> = {
  '/dashboard': 'nav.dashboard',
  '/wizard': 'nav.wizard',
  '/resize': 'nav.resize',
  '/compress': 'nav.compress',
  '/crop': 'nav.crop',
  '/photo-studio': 'nav.photoStudio',
  '/signature': 'nav.signature',
  '/pdf': 'nav.pdf',
  '/ocr': 'nav.ocr',
  '/batch': 'nav.batch',
  '/photo-sheet': 'nav.photoSheet',
  '/presets': 'nav.presets',
  '/projects': 'nav.projects',
  '/settings': 'nav.settings',
  '/about': 'nav.about',
}

const THEME_OPTIONS: {
  value: Theme
  labelKey: string
  Icon: React.ComponentType<{ className?: string }>
}[] = [
  { value: 'light', labelKey: 'settings.themeLight', Icon: Sun },
  { value: 'dark', labelKey: 'settings.themeDark', Icon: Moon },
  { value: 'system', labelKey: 'settings.themeSystem', Icon: Monitor },
]

export function Topbar() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { theme, setTheme, appVersion } = useAppStore()
  const { t } = useTranslation()
  const [netStatus, setNetStatus] = useState<NetworkStatus | null>(null)

  useEffect(() => {
    const refresh = () => {
      window.api.network.getStatus().then((res) => {
        if (res.ok && res.data?.status) setNetStatus(res.data.status)
      })
    }
    refresh()
    window.addEventListener('online', refresh)
    window.addEventListener('offline', refresh)
    const interval = setInterval(refresh, 30_000)
    return () => {
      window.removeEventListener('online', refresh)
      window.removeEventListener('offline', refresh)
      clearInterval(interval)
    }
  }, [pathname])

  const titleKey = PAGE_TITLE_KEYS[pathname]
  const pageTitle = titleKey ? t(titleKey) : t('app.name')

  return (
    <header className="flex items-center justify-between h-13 px-5 border-b border-border bg-card/80 backdrop-blur-md shrink-0">
      {/* Page title + offline indicator */}
      <div className="flex items-center gap-3 min-w-0">
        <h1 data-testid="topbar-title" className="text-sm font-semibold text-foreground truncate">
          {pageTitle}
        </h1>
        {netStatus?.mode === 'online-enhanced' ? (
          <button
            type="button"
            onClick={() => navigate('/settings')}
            title="Internet connected & online enhancements enabled (falls back to local if offline)"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 cursor-pointer"
          >
            <Wifi className="w-3 h-3" />
            Online Enhanced
          </button>
        ) : (
          <button
            type="button"
            onClick={() => navigate('/settings')}
            title={
              netStatus?.isOnline
                ? 'Running 100% locally (enable Online Enhancements in Settings if desired)'
                : 'No internet detected — running 100% locally'
            }
            className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 cursor-pointer"
          >
            <ShieldCheck className="w-3 h-3" />
            Offline Local
          </button>
        )}
      </div>

      {/* Right controls */}
      <div className="flex items-center gap-2.5">
        {pathname !== '/wizard' && (
          <button
            type="button"
            onClick={() => navigate('/wizard')}
            className="hidden md:inline-flex items-center gap-1.5 rounded-lg bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/15 transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {t('nav.wizard')}
          </button>
        )}

        {/* Theme cycle control */}
        <div className="flex items-center rounded-lg border border-border bg-muted/40 p-0.5">
          {THEME_OPTIONS.map(({ value, labelKey, Icon }) => (
            <button
              key={value}
              data-testid={`theme-btn-${value}`}
              onClick={() => setTheme(value)}
              title={t(labelKey)}
              className={cn(
                'flex items-center justify-center w-7 h-6.5 rounded-md text-xs transition-all cursor-pointer',
                theme === value
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Icon className="w-3.5 h-3.5" />
            </button>
          ))}
        </div>

        {/* App version badge */}
        {appVersion && (
          <span
            data-testid="app-version-badge"
            className="text-[11px] font-medium text-muted-foreground px-2.5 py-1 rounded-full bg-muted/60 border border-border"
          >
            v{appVersion}
          </span>
        )}
      </div>
    </header>
  )
}

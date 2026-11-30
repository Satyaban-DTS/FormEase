import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Maximize2,
  Archive,
  Crop,
  Camera,
  PenTool,
  FileText,
  ScanText,
  Layers,
  Grid3X3,
  ClipboardList,
  BookOpen,
  FolderOpen,
  Sparkles,
  Shield,
  Zap,
  ArrowRight,
  Printer,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAppStore } from '../stores/app.store'
import { cn } from '../lib/utils'

interface QuickAction {
  labelKey: string
  fallbackLabel: string
  description: string
  path: string
  icon: React.ComponentType<{ className?: string }>
  accent: string
  category: string
}

const STUDIO_ACTIONS: QuickAction[] = [
  {
    labelKey: 'nav.wizard',
    fallbackLabel: 'Form Preparation',
    description: '10-step guided workflow from preset to export package',
    path: '/wizard',
    icon: ClipboardList,
    accent: 'from-indigo-500 to-violet-600 shadow-indigo-500/20',
    category: 'Guided',
  },
  {
    labelKey: 'nav.resize',
    fallbackLabel: 'Resize Studio',
    description: 'Exact px, mm, inch & DPI resizing with zero quality loss',
    path: '/resize',
    icon: Maximize2,
    accent: 'from-blue-500 to-cyan-500 shadow-blue-500/20',
    category: 'Image',
  },
  {
    labelKey: 'nav.compress',
    fallbackLabel: 'Compression',
    description: 'Hit exact 20 KB – 1 MB targets with iterative quality control',
    path: '/compress',
    icon: Archive,
    accent: 'from-emerald-500 to-teal-500 shadow-emerald-500/20',
    category: 'Image',
  },
  {
    labelKey: 'nav.crop',
    fallbackLabel: 'Crop Studio',
    description: 'Interactive crop box, preset ratios & rule-of-thirds grid',
    path: '/crop',
    icon: Crop,
    accent: 'from-purple-500 to-fuchsia-500 shadow-purple-500/20',
    category: 'Image',
  },
  {
    labelKey: 'nav.photoStudio',
    fallbackLabel: 'Photo Studio',
    description: 'Borders, Name/DOB strips & English/Hindi/Bengali shaping',
    path: '/photo-studio',
    icon: Camera,
    accent: 'from-orange-500 to-amber-500 shadow-orange-500/20',
    category: 'Image',
  },
  {
    labelKey: 'nav.signature',
    fallbackLabel: 'Signature Studio',
    description: 'Auto-trim, threshold cleanup & white/transparent backgrounds',
    path: '/signature',
    icon: PenTool,
    accent: 'from-pink-500 to-rose-500 shadow-pink-500/20',
    category: 'Image',
  },
  {
    labelKey: 'nav.pdf',
    fallbackLabel: 'PDF Tools',
    description: 'Merge, split, rotate, reorder, compress & image-to-PDF',
    path: '/pdf',
    icon: FileText,
    accent: 'from-red-500 to-orange-500 shadow-red-500/20',
    category: 'Document',
  },
  {
    labelKey: 'nav.ocr',
    fallbackLabel: 'OCR Studio',
    description: 'Offline text extraction in English, Hindi & Bengali',
    path: '/ocr',
    icon: ScanText,
    accent: 'from-cyan-500 to-sky-500 shadow-cyan-500/20',
    category: 'Document',
  },
  {
    labelKey: 'nav.batch',
    fallbackLabel: 'Batch Processing',
    description: 'Worker-powered queue for 50+ files with pause & retry',
    path: '/batch',
    icon: Layers,
    accent: 'from-amber-500 to-yellow-500 shadow-amber-500/20',
    category: 'Automation',
  },
  {
    labelKey: 'nav.photoSheet',
    fallbackLabel: 'Photo Sheet Maker',
    description: 'A4/A3/Letter print sheets with exact mm dimensions & cut lines',
    path: '/photo-sheet',
    icon: Grid3X3,
    accent: 'from-teal-500 to-emerald-600 shadow-teal-500/20',
    category: 'Print',
  },
  {
    labelKey: 'nav.presets',
    fallbackLabel: 'Preset Library',
    description: 'Exam & portal templates with custom JSON import/export',
    path: '/presets',
    icon: BookOpen,
    accent: 'from-violet-500 to-indigo-600 shadow-violet-500/20',
    category: 'Library',
  },
  {
    labelKey: 'nav.projects',
    fallbackLabel: 'Projects',
    description: 'Save, reopen, duplicate & recover application workspaces',
    path: '/projects',
    icon: FolderOpen,
    accent: 'from-slate-600 to-slate-800 shadow-slate-500/20',
    category: 'Workspace',
  },
]

export function Dashboard() {
  const { appVersion } = useAppStore()
  const navigate = useNavigate()
  const { t } = useTranslation()

  const [stats, setStats] = useState({ presets: 0, projects: 0, prints: 0 })

  useEffect(() => {
    Promise.all([
      window.api.preset.list(),
      window.api.project.list({ limit: 100 }),
      window.api.photoSheet.history(),
    ])
      .then(([pr, pj, ph]) => {
        setStats({
          presets: pr.ok && pr.data?.presets ? pr.data.presets.length : 0,
          projects: pj.ok && pj.data?.projects ? pj.data.total : 0,
          prints: ph.ok && ph.data?.history ? ph.data.history.length : 0,
        })
      })
      .catch(() => { })
  }, [])

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-7">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-950 to-violet-950 p-8 text-white shadow-xl">
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="max-w-xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 backdrop-blur px-3 py-1 text-xs font-medium text-indigo-200 mb-4 border border-white/10">
              <Sparkles className="w-3.5 h-3.5 text-indigo-300" />
              <span>Desktop Document & Photo Suite</span>
            </div>
            <h2 className="text-3xl font-bold tracking-tight leading-tight">
              {t('app.name')} — {t('app.tagline')}
            </h2>
            <p className="text-slate-300 text-sm mt-2.5 leading-relaxed">
              {t('dashboard.heroDescription')}
            </p>
            <div className="flex flex-wrap items-center gap-3 mt-6">
              <button
                type="button"
                onClick={() => navigate('/wizard')}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 shadow-lg hover:bg-indigo-50 transition-all cursor-pointer"
              >
                <ClipboardList className="w-4 h-4 text-indigo-600" />
                {t('nav.wizard')}
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/presets')}
                className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-medium text-white backdrop-blur border border-white/15 hover:bg-white/20 transition-all cursor-pointer"
              >
                <BookOpen className="w-4 h-4" />
                {t('nav.presets')}
              </button>
            </div>
          </div>

          {/* Trust & Capability Badges */}
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-2.5 shrink-0">
            <div className="flex items-center gap-2.5 rounded-xl bg-white/10 backdrop-blur border border-white/10 px-4 py-2.5 text-xs">
              <Shield className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{t('dashboard.localProcessing')}</span>
            </div>
            <div className="flex items-center gap-2.5 rounded-xl bg-white/10 backdrop-blur border border-white/10 px-4 py-2.5 text-xs">
              <Zap className="w-4 h-4 text-amber-300 shrink-0" />
              <span>{t('dashboard.noCloud')}</span>
            </div>
            <div className="flex items-center gap-2.5 rounded-xl bg-white/10 backdrop-blur border border-white/10 px-4 py-2.5 text-xs">
              <Sparkles className="w-4 h-4 text-sky-300 shrink-0" />
              <span>{t('dashboard.languages')}</span>
            </div>
          </div>
        </div>

        {/* Decorative glow orbs */}
        <div className="pointer-events-none absolute -top-24 -right-24 w-80 h-80 rounded-full bg-indigo-500/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 right-24 w-64 h-64 rounded-full bg-violet-500/20 blur-3xl" />
      </section>

      {/* Workspace Snapshot Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => navigate('/presets')}
          className="flex items-center justify-between rounded-xl border border-border bg-card p-4 text-left hover:border-primary/40 hover:shadow-sm transition-all cursor-pointer"
        >
          <div>
            <p className="text-xs text-muted-foreground">{t('nav.presets')}</p>
            <p className="text-2xl font-bold text-foreground mt-0.5">{stats.presets}</p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-500">
            <BookOpen className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/projects')}
          className="flex items-center justify-between rounded-xl border border-border bg-card p-4 text-left hover:border-primary/40 hover:shadow-sm transition-all cursor-pointer"
        >
          <div>
            <p className="text-xs text-muted-foreground">{t('nav.projects')}</p>
            <p className="text-2xl font-bold text-foreground mt-0.5">{stats.projects}</p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500">
            <FolderOpen className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/photo-sheet')}
          className="flex items-center justify-between rounded-xl border border-border bg-card p-4 text-left hover:border-primary/40 hover:shadow-sm transition-all cursor-pointer"
        >
          <div>
            <p className="text-xs text-muted-foreground">Print Jobs</p>
            <p className="text-2xl font-bold text-foreground mt-0.5">{stats.prints}</p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-500">
            <Printer className="w-5 h-5" />
          </div>
        </button>
      </section>

      {/* Studios Bento Grid */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-semibold text-foreground">{t('dashboard.quickActions')}</h3>
          <span className="text-xs text-muted-foreground">{t('dashboard.selectTool')}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {STUDIO_ACTIONS.map((action) => {
            const Icon = action.icon
            return (
              <button
                key={action.path}
                onClick={() => navigate(action.path)}
                className={cn(
                  'group flex flex-col justify-between p-4.5 rounded-xl border border-border',
                  'bg-card text-card-foreground',
                  'hover:border-primary/50 hover:-translate-y-0.5 hover:shadow-lg',
                  'transition-all duration-200 text-left cursor-pointer',
                )}
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div
                      className={cn(
                        'flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-br text-white shadow-md',
                        action.accent,
                      )}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                      {action.category}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
                      {t(action.labelKey, action.fallbackLabel)}
                    </span>
                    <ArrowRight className="w-4 h-4 text-muted-foreground opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all" />
                  </div>
                  <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                    {action.description}
                  </p>
                </div>
              </button>
            )
          })}
        </div>
      </section>

      {/* Version footer */}
      {appVersion && (
        <p className="text-center text-xs text-muted-foreground pt-2">
          FormEase v{appVersion} · Developed by Das Tech Solution
        </p>
      )}
    </div>
  )
}

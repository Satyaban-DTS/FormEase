import { Construction, Clock, ArrowLeft } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { cn } from '../lib/utils'

interface PlannedFeatureProps {
  title: string
  description: string
  phase: 'Phase 1' | 'Phase 2' | 'Phase 3'
}

const PHASE_COLORS: Record<string, string> = {
  'Phase 1': 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20',
  'Phase 2': 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
  'Phase 3': 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20',
}

export function PlannedFeature({ title, description, phase }: PlannedFeatureProps) {
  const navigate = useNavigate()
  const { t } = useTranslation()

  return (
    <div className="flex flex-col items-center justify-center h-full p-8 text-center">
      <div className="max-w-md">
        {/* Icon */}
        <div className="flex items-center justify-center w-20 h-20 rounded-2xl bg-muted mb-6 mx-auto">
          <Construction className="w-10 h-10 text-muted-foreground" />
        </div>

        {/* Phase badge */}
        <span
          className={cn(
            'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border mb-4',
            PHASE_COLORS[phase] ?? 'bg-muted text-muted-foreground border-border',
          )}
        >
          <Clock className="w-3 h-3" />
          Planned — {phase}
        </span>

        {/* Title */}
        <h2 className="text-xl font-semibold mb-3">{title}</h2>

        {/* Description */}
        <p className="text-sm text-muted-foreground leading-relaxed mb-8">{description}</p>

        {/* Notice box */}
        <div className="rounded-lg bg-muted/50 border border-border p-4 text-left mb-6">
          <p className="text-xs text-muted-foreground leading-relaxed">
            <strong className="text-foreground">{t('planned.notImplemented')}</strong> This module is part of
            the FormEase development roadmap and will be built in {phase}. The architecture,
            IPC contracts, and database schema are already designed and documented.
          </p>
        </div>

        {/* Back button */}
        <button
          onClick={() => navigate('/dashboard')}
          className="flex items-center gap-2 mx-auto px-4 py-2 rounded-md bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          {t('planned.backToDashboard')}
        </button>
      </div>
    </div>
  )
}

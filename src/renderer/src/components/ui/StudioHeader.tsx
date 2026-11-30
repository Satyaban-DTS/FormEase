import type { ComponentType, ReactNode } from 'react'
import { cn } from '../../lib/utils'

interface StudioHeaderProps {
  title: string
  subtitle: string
  icon: ComponentType<{ className?: string }>
  accent?: string
  headingTestId?: string
  actions?: ReactNode
}

export function StudioHeader({
  title,
  subtitle,
  icon: Icon,
  accent = 'from-indigo-500 to-violet-600 shadow-indigo-500/20',
  headingTestId,
  actions,
}: StudioHeaderProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card p-5 shadow-sm">
      <div className="flex items-center gap-3.5 min-w-0">
        <div
          className={cn(
            'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-md',
            accent,
          )}
        >
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <h1
            data-testid={headingTestId}
            className="text-xl font-bold tracking-tight text-foreground truncate"
          >
            {title}
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5 truncate">{subtitle}</p>
        </div>
      </div>

      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

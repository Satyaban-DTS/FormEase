import { NavLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  LayoutDashboard,
  ClipboardList,
  Maximize2,
  Archive,
  Crop,
  Camera,
  PenTool,
  FileText,
  ScanText,
  Layers,
  Grid3X3,
  BookOpen,
  FolderOpen,
  Settings,
  Info,
  ChevronLeft,
  ChevronRight,
  Zap,
} from 'lucide-react'
import { useAppStore } from '../../stores/app.store'
import { cn } from '../../lib/utils'

interface NavItem {
  labelKey: string
  path: string
  icon: React.ComponentType<{ className?: string }>
  pill?: string
}

interface NavGroup {
  title: string
  items: NavItem[]
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Overview',
    items: [
      { labelKey: 'nav.dashboard', path: '/dashboard', icon: LayoutDashboard },
      { labelKey: 'nav.wizard', path: '/wizard', icon: ClipboardList, pill: '10-Step' },
    ],
  },
  {
    title: 'Image Studios',
    items: [
      { labelKey: 'nav.resize', path: '/resize', icon: Maximize2 },
      { labelKey: 'nav.compress', path: '/compress', icon: Archive },
      { labelKey: 'nav.crop', path: '/crop', icon: Crop },
      { labelKey: 'nav.photoStudio', path: '/photo-studio', icon: Camera },
      { labelKey: 'nav.signature', path: '/signature', icon: PenTool },
    ],
  },
  {
    title: 'Documents & Batch',
    items: [
      { labelKey: 'nav.pdf', path: '/pdf', icon: FileText },
      { labelKey: 'nav.ocr', path: '/ocr', icon: ScanText },
      { labelKey: 'nav.batch', path: '/batch', icon: Layers },
      { labelKey: 'nav.photoSheet', path: '/photo-sheet', icon: Grid3X3 },
    ],
  },
  {
    title: 'Workspace',
    items: [
      { labelKey: 'nav.presets', path: '/presets', icon: BookOpen },
      { labelKey: 'nav.projects', path: '/projects', icon: FolderOpen },
    ],
  },
]

const BOTTOM_ITEMS: NavItem[] = [
  { labelKey: 'nav.settings', path: '/settings', icon: Settings },
  { labelKey: 'nav.about', path: '/about', icon: Info },
]

export function Sidebar() {
  const { sidebarCollapsed, toggleSidebar } = useAppStore()
  const { t } = useTranslation()

  return (
    <aside
      data-testid="sidebar"
      className={cn(
        'flex flex-col h-full bg-[hsl(var(--sidebar-bg))] border-r border-white/10 transition-all duration-200 shrink-0',
        sidebarCollapsed ? 'w-16' : 'w-62',
      )}
    >
      {/* Logo / Brand */}
      <div
        className={cn(
          'flex items-center gap-3 px-4 py-4 border-b border-white/10 select-none',
          sidebarCollapsed && 'justify-center px-0',
        )}
      >
        <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/25 shrink-0">
          <Zap className="w-4.5 h-4.5" />
        </div>
        {!sidebarCollapsed && (
          <div className="min-w-0">
            <span className="text-white font-bold text-sm tracking-tight block">
              {t('app.name')}
            </span>
            <p className="text-[11px] text-[hsl(var(--sidebar-fg))] leading-none mt-1 truncate">
              {t('app.tagline')}
            </p>
          </div>
        )}
      </div>

      {/* Grouped Navigation */}
      <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.title} className="space-y-1">
            {!sidebarCollapsed && (
              <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-white/35">
                {group.title}
              </div>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <SidebarNavItem key={item.path} item={item} collapsed={sidebarCollapsed} />
              ))}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom nav */}
      <div className="border-t border-white/10 py-2.5 px-2.5 space-y-1">
        {BOTTOM_ITEMS.map((item) => (
          <SidebarNavItem key={item.path} item={item} collapsed={sidebarCollapsed} />
        ))}

        {/* Collapse toggle */}
        <button
          onClick={toggleSidebar}
          className={cn(
            'flex items-center w-full rounded-lg px-2.5 py-2 text-xs',
            'text-[hsl(var(--sidebar-fg))] hover:bg-[hsl(var(--sidebar-hover-bg))] hover:text-white',
            'transition-colors duration-150 cursor-pointer',
            sidebarCollapsed && 'justify-center px-0',
          )}
          title={sidebarCollapsed ? t('nav.expand') : t('nav.collapse')}
        >
          {sidebarCollapsed ? (
            <ChevronRight className="w-4 h-4" />
          ) : (
            <>
              <ChevronLeft className="w-4 h-4 mr-2" />
              <span>{t('nav.collapse')}</span>
            </>
          )}
        </button>
      </div>
    </aside>
  )
}

function SidebarNavItem({ item, collapsed }: { item: NavItem; collapsed: boolean }) {
  const Icon = item.icon
  const { t } = useTranslation()
  const label = t(item.labelKey)

  return (
    <NavLink
      to={item.path}
      title={collapsed ? label : undefined}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-3 rounded-lg px-2.5 py-2 text-xs font-medium transition-all duration-150 group relative',
          isActive
            ? 'bg-[hsl(var(--sidebar-active-bg))] text-[hsl(var(--sidebar-active-fg))] shadow-md shadow-indigo-500/20'
            : 'text-[hsl(var(--sidebar-fg))] hover:bg-[hsl(var(--sidebar-hover-bg))] hover:text-white',
          collapsed && 'justify-center px-0 w-full',
        )
      }
    >
      <Icon className="w-4 h-4 shrink-0" />
      {!collapsed && (
        <>
          <span className="flex-1 truncate">{label}</span>
          {item.pill && (
            <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-white/15 text-white/90 leading-none">
              {item.pill}
            </span>
          )}
        </>
      )}
    </NavLink>
  )
}

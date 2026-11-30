import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  AlertTriangle,
  Copy,
  Edit3,
  FolderOpen,
  FolderPlus,
  RotateCcw,
  Save,
  Search,
  Trash2,
} from 'lucide-react'
import { formatLocalizedDate, formatLocalizedNumber } from '../i18n/formatters'

interface ProjectItem {
  id: string
  name: string
  description: string
  status: string
  presetId?: string | null
  outputDir?: string | null
  createdAt?: string
  updatedAt?: string
}

interface RecoverySnapshot {
  projectId: string
  name: string
  description: string
  savedAt: string
}

export function Projects() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const lang = i18n.language

  const [projects, setProjects] = useState<ProjectItem[]>([])
  const [recoverable, setRecoverable] = useState<RecoverySnapshot[]>([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('')
  const [newName, setNewName] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [selectedProject, setSelectedProject] = useState<{
    project: ProjectItem
    assets: unknown[]
  } | null>(null)
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; text: string } | null>(null)

  const loadData = useCallback(async () => {
    const [pRes, rRes] = await Promise.all([
      window.api.project.list({
        limit: 100,
        search: search.trim() || undefined,
        status: statusFilter || undefined,
      }),
      window.api.project.listRecoverable(),
    ])
    if (pRes.ok && pRes.data?.projects) {
      setProjects(pRes.data.projects as ProjectItem[])
    }
    if (rRes.ok && rRes.data?.snapshots) {
      setRecoverable(rRes.data.snapshots)
    }
  }, [search, statusFilter])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const handleCreate = async () => {
    if (!newName.trim()) {
      setBanner({ type: 'error', text: t('validation.nameRequired') })
      return
    }
    const res = await window.api.project.create({
      name: newName.trim(),
      description: newDesc.trim(),
    })
    if (res.ok) {
      setNewName('')
      setNewDesc('')
      setShowCreate(false)
      setBanner({ type: 'success', text: t('notifications.projectCreated') })
      void loadData()
    } else {
      setBanner({ type: 'error', text: res.error ?? 'Error' })
    }
  }

  const handleRename = async (id: string) => {
    if (!renameValue.trim()) {
      setBanner({ type: 'error', text: t('validation.nameRequired') })
      return
    }
    const res = await window.api.project.rename(id, renameValue.trim())
    if (res.ok) {
      setRenamingId(null)
      setBanner({ type: 'success', text: t('notifications.projectRenamed') })
      void loadData()
    }
  }

  const handleDuplicate = async (id: string) => {
    const res = await window.api.project.duplicate(id)
    if (res.ok) {
      setBanner({ type: 'success', text: t('notifications.projectDuplicated') })
      void loadData()
    }
  }

  const handleDelete = async (id: string) => {
    const res = await window.api.project.delete(id)
    if (res.ok) {
      if (selectedProject?.project.id === id) setSelectedProject(null)
      setBanner({ type: 'success', text: t('notifications.projectDeleted') })
      void loadData()
    }
  }

  const handleReopen = async (id: string) => {
    const res = await window.api.project.get(id)
    if (res.ok && res.data) {
      setSelectedProject(res.data)
    }
  }

  const handleSaveSelected = async () => {
    if (!selectedProject) return
    const res = await window.api.project.save(selectedProject.project.id, {
      name: selectedProject.project.name,
      description: selectedProject.project.description,
    })
    if (res.ok) {
      setBanner({ type: 'success', text: t('notifications.saved') })
      void loadData()
    }
  }

  const handleRecover = async (projectId: string) => {
    const res = await window.api.project.recover(projectId)
    if (res.ok) {
      setBanner({ type: 'success', text: t('notifications.projectRecovered') })
      void loadData()
    }
  }

  const handleDiscardRecovery = async (projectId: string) => {
    await window.api.project.discardRecovery(projectId)
    void loadData()
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
            <FolderOpen className="h-6 w-6 shrink-0 text-primary" />
            <span className="break-words">{t('projects.title')}</span>
          </h1>
          <p className="text-sm text-muted-foreground break-words">{t('projects.subtitle')}</p>
        </div>

        <button
          type="button"
          title={t('tooltips.autosave')}
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
        >
          <FolderPlus className="h-4 w-4 shrink-0" />
          <span>{t('projects.newProject')}</span>
        </button>
      </div>

      {/* Recovery Banner */}
      {recoverable.map((snap) => (
        <div
          key={snap.projectId}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
        >
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div className="min-w-0">
              <div className="font-semibold">{t('projects.recoveryTitle')}</div>
              <p className="text-xs break-words">
                {t('projects.recoveryHint', {
                  name: snap.name,
                  date: formatLocalizedDate(snap.savedAt, lang),
                })}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleRecover(snap.projectId)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t('common.recover')}
            </button>
            <button
              type="button"
              onClick={() => void handleDiscardRecovery(snap.projectId)}
              className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100"
            >
              {t('common.discard')}
            </button>
          </div>
        </div>
      ))}

      {banner && (
        <div
          className={`flex items-center justify-between rounded-lg border px-4 py-2.5 text-sm ${
            banner.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          <span className="break-words">{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="text-xs underline">
            {t('common.dismiss')}
          </button>
        </div>
      )}

      {/* Search & Status Filter */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('projects.searchPlaceholder')}
            className="w-full rounded-lg border border-border bg-card py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-border bg-card px-3 py-2 text-sm"
        >
          <option value="">{t('projects.allStatuses')}</option>
          <option value="active">{t('projects.statusActive')}</option>
          <option value="completed">{t('projects.statusCompleted')}</option>
          <option value="archived">{t('projects.statusArchived')}</option>
        </select>
      </div>

      {/* Projects List */}
      {projects.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card py-16 text-center">
          <p className="text-base font-medium text-foreground">{t('projects.emptyTitle')}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t('projects.emptyHint')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <div
              key={p.id}
              className="flex flex-col justify-between rounded-xl border border-border bg-card p-4 shadow-sm"
            >
              <div className="space-y-2">
                {renamingId === p.id ? (
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      className="flex-1 rounded border border-border px-2 py-1 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => void handleRename(p.id)}
                      className="rounded bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground"
                    >
                      {t('common.save')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRenamingId(null)}
                      className="rounded border border-border px-2 py-1 text-xs"
                    >
                      {t('common.cancel')}
                    </button>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-foreground break-words">{p.name}</h3>
                    <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                      {p.status}
                    </span>
                  </div>
                )}

                {p.description && !p.description.startsWith('__FORMEASE_WIZARD_V1__:') && (
                  <p className="text-xs text-muted-foreground line-clamp-2 break-words">
                    {p.description}
                  </p>
                )}

                <p className="text-[11px] text-muted-foreground">
                  {t('projects.updatedAt', {
                    date: formatLocalizedDate(p.updatedAt ?? p.createdAt, lang),
                  })}
                </p>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleReopen(p.id)}
                    className="rounded-lg bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/20"
                  >
                    {t('common.reopen')}
                  </button>
                  {p.description.startsWith('__FORMEASE_WIZARD_V1__:') && (
                    <button
                      type="button"
                      onClick={() => navigate('/wizard')}
                      className="rounded-lg border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted"
                    >
                      {t('projects.openInWizard')}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    title={t('common.rename')}
                    onClick={() => {
                      setRenamingId(p.id)
                      setRenameValue(p.name)
                    }}
                    className="rounded p-1.5 text-muted-foreground hover:bg-muted"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title={t('common.duplicate')}
                    onClick={() => void handleDuplicate(p.id)}
                    className="rounded p-1.5 text-muted-foreground hover:bg-muted"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title={t('common.delete')}
                    onClick={() => void handleDelete(p.id)}
                    className="rounded p-1.5 text-muted-foreground hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-card p-5 shadow-xl border border-border">
            <h3 className="mb-3 text-base font-semibold text-foreground">
              {t('projects.newProject')}
            </h3>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  {t('projects.projectName')}
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  {t('projects.projectDescription')}
                </label>
                <textarea
                  rows={2}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg border border-border px-4 py-2 text-sm font-medium"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={() => void handleCreate()}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
              >
                {t('common.create')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reopened Project Detail Modal */}
      {selectedProject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-xl bg-card p-5 shadow-xl border border-border">
            <h3 className="text-base font-semibold text-foreground break-words">
              {selectedProject.project.name}
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {t('projects.assetsCount', {
                count: formatLocalizedNumber(selectedProject.assets.length, lang),
              })}
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  {t('projects.projectName')}
                </label>
                <input
                  type="text"
                  value={selectedProject.project.name}
                  onChange={(e) =>
                    setSelectedProject((prev) =>
                      prev
                        ? { ...prev, project: { ...prev.project, name: e.target.value } }
                        : null,
                    )
                  }
                  className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedProject(null)}
                className="rounded-lg border border-border px-4 py-2 text-sm font-medium"
              >
                {t('common.close')}
              </button>
              <button
                type="button"
                onClick={() => void handleSaveSelected()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
              >
                <Save className="h-4 w-4" />
                {t('common.save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

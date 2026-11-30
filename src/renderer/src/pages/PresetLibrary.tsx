import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BookOpen,
  Plus,
  Search,
  Star,
  Copy,
  Trash2,
  Edit3,
  Download,
  Upload,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Save,
  X,
  ArrowRight,
} from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '../stores/app.store'
import {
  PRESET_CATEGORIES,
  PRESET_CATEGORY_LABELS,
  type PresetCategory,
  type PresetConfigV1,
  type PresetItem,
  type PresetVerificationStatus,
} from '@shared/types/preset.types'
import { cn } from '../lib/utils'

function createBlankConfig(): PresetConfigV1 {
  return {
    schemaVersion: 1,
    verificationStatus: 'user-defined',
    referenceUrl: '',
    lastVerifiedDate: new Date().toISOString().slice(0, 10),
    isFavorite: false,
    notes: '',
    photo: {
      enabled: true,
      width: 35,
      height: 45,
      unit: 'mm',
      dpi: 300,
      minKb: 20,
      maxKb: 100,
      formats: ['jpeg'],
      backgroundColour: '#FFFFFF',
      borderThicknessPx: 0,
      borderColour: '#000000',
      requireNameDob: false,
      nameDobPosition: 'below-image',
    },
    signature: {
      enabled: true,
      width: 140,
      height: 60,
      unit: 'px',
      dpi: 300,
      minKb: 10,
      maxKb: 50,
      formats: ['jpeg', 'png'],
      backgroundMode: 'white',
    },
    document: {
      enabled: true,
      maxKb: 500,
      maxPages: 10,
      formats: ['pdf'],
      pageSize: 'A4',
      pdfA: false,
    },
  }
}

export function PresetLibrary() {
  const navigate = useNavigate()
  const { setActivePreset } = useAppStore()
  const [presets, setPresets] = useState<PresetItem[]>([])
  const [search, setSearch] = useState<string>('')
  const [categoryFilter, setCategoryFilter] = useState<string>('all')
  const [favoritesOnly, setFavoritesOnly] = useState<boolean>(false)
  const [selected, setSelected] = useState<PresetItem | null>(null)

  // Editor state
  const [isEditing, setIsEditing] = useState<boolean>(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [editName, setEditName] = useState<string>('')
  const [editCategory, setEditCategory] = useState<PresetCategory>('custom-applications')
  const [editConfig, setEditConfig] = useState<PresetConfigV1>(createBlankConfig())

  const loadPresets = useCallback(async () => {
    const res = await window.api.preset.list({
      category: categoryFilter === 'all' ? undefined : categoryFilter,
      search: search || undefined,
      favoritesOnly: favoritesOnly || undefined,
    })
    if (res.ok && res.data) {
      setPresets(res.data.presets)
      if (selected) {
        const refreshed = res.data.presets.find((p) => p.id === selected.id)
        if (refreshed) setSelected(refreshed)
      }
    }
  }, [categoryFilter, search, favoritesOnly, selected])

  useEffect(() => {
    loadPresets()
  }, [categoryFilter, search, favoritesOnly])

  const startCreate = () => {
    setEditId(null)
    setEditName('')
    setEditCategory('custom-applications')
    setEditConfig(createBlankConfig())
    setIsEditing(true)
  }

  const startEdit = (item: PresetItem) => {
    setEditId(item.id)
    setEditName(item.name)
    setEditCategory(item.category)
    setEditConfig(JSON.parse(JSON.stringify(item.config)))
    setIsEditing(true)
  }

  const handleSave = async () => {
    if (!editName.trim()) {
      toast.error('Preset name is required')
      return
    }
    const res = editId
      ? await window.api.preset.update({
          id: editId,
          name: editName.trim(),
          category: editCategory,
          config: editConfig,
        })
      : await window.api.preset.create({
          name: editName.trim(),
          category: editCategory,
          config: editConfig,
        })

    if (!res.ok || !res.data) {
      toast.error(res.error ?? 'Failed to save preset')
      return
    }
    toast.success(editId ? 'Preset updated' : 'Preset created')
    setIsEditing(false)
    setSelected(res.data.preset)
    await loadPresets()
  }

  const handleDuplicate = async (id: string) => {
    const res = await window.api.preset.duplicate(id)
    if (!res.ok || !res.data) {
      toast.error(res.error ?? 'Duplicate failed')
      return
    }
    toast.success(`Created "${res.data.preset.name}"`)
    setSelected(res.data.preset)
    await loadPresets()
  }

  const handleDelete = async (item: PresetItem) => {
    const res = await window.api.preset.delete(item.id)
    if (!res.ok) {
      toast.error(res.error ?? 'Delete failed')
      return
    }
    toast.success(`Deleted "${item.name}"`)
    if (selected?.id === item.id) setSelected(null)
    await loadPresets()
  }

  const handleToggleFavorite = async (id: string) => {
    const res = await window.api.preset.toggleFavorite(id)
    if (res.ok && res.data) {
      if (selected?.id === id) setSelected(res.data.preset)
      await loadPresets()
    }
  }

  const handleExportJson = async (item: PresetItem) => {
    const saveRes = await window.api.dialog.saveFile({
      title: 'Export Preset JSON',
      defaultName: `${item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    })
    if (!saveRes.ok || !saveRes.data?.path) return
    const res = await window.api.preset.exportJson(item.id, saveRes.data.path)
    if (!res.ok) {
      toast.error(res.error ?? 'Export failed')
      return
    }
    toast.success('Preset exported as JSON')
  }

  const handleImportJson = async () => {
    const openRes = await window.api.dialog.openFile({
      title: 'Import Preset JSON',
      filters: [{ name: 'JSON', extensions: ['json'] }],
      multiSelect: false,
    })
    const path = openRes.data?.paths?.[0]
    if (!openRes.ok || !path) return

    const res = await window.api.preset.importJson(path)
    if (!res.ok || !res.data) {
      toast.error(res.error ?? 'Import failed')
      return
    }
    toast.success(`Imported "${res.data.preset.name}"`)
    setSelected(res.data.preset)
    await loadPresets()
  }

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold">Application Preset Library</h2>
            <p className="text-xs text-muted-foreground">
              Manage photo, signature, and document specs. Example templates are clearly marked;
              verify against official portal notices.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleImportJson}
            className="px-3 py-2 rounded-md border border-border text-xs font-medium hover:bg-muted cursor-pointer flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            Import JSON
          </button>
          <button
            onClick={startCreate}
            className="px-3 py-2 rounded-md bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90 cursor-pointer flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            New Preset
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search presets..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-md border border-border bg-card pl-8 pr-3 py-1.5 text-xs"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-md border border-border bg-card px-3 py-1.5 text-xs"
        >
          <option value="all">All Categories</option>
          {PRESET_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {PRESET_CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
        <button
          onClick={() => setFavoritesOnly((v) => !v)}
          className={cn(
            'px-3 py-1.5 rounded-md border text-xs flex items-center gap-1.5 cursor-pointer',
            favoritesOnly
              ? 'border-amber-500 bg-amber-500/10 text-amber-500'
              : 'border-border bg-card text-muted-foreground hover:text-foreground',
          )}
        >
          <Star className={cn('w-3.5 h-3.5', favoritesOnly && 'fill-current')} />
          Favourites
        </button>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-12 gap-6">
        {/* Preset List */}
        <div className="col-span-12 lg:col-span-5 space-y-2 max-h-[540px] overflow-y-auto pr-1">
          {presets.length === 0 ? (
            <div className="rounded-xl border border-border bg-card p-8 text-center text-xs text-muted-foreground">
              No presets match your filters.
            </div>
          ) : (
            presets.map((p) => (
              <div
                key={p.id}
                onClick={() => {
                  setSelected(p)
                  setIsEditing(false)
                }}
                className={cn(
                  'rounded-xl border p-3.5 cursor-pointer transition-colors',
                  selected?.id === p.id
                    ? 'border-primary bg-primary/5'
                    : 'border-border bg-card hover:border-primary/40',
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium truncate">{p.name}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                        {PRESET_CATEGORY_LABELS[p.category]}
                      </span>
                      <VerificationBadge status={p.config.verificationStatus} />
                    </div>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      handleToggleFavorite(p.id)
                    }}
                    className="p-1 rounded hover:bg-muted cursor-pointer"
                    title="Toggle favourite"
                  >
                    <Star
                      className={cn(
                        'w-4 h-4',
                        p.config.isFavorite ? 'text-amber-500 fill-amber-500' : 'text-muted-foreground',
                      )}
                    />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Detail / Editor */}
        <div className="col-span-12 lg:col-span-7 rounded-xl border border-border bg-card p-5">
          {isEditing ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <h3 className="text-sm font-semibold">
                  {editId ? 'Edit Preset Specifications' : 'Create Custom Preset'}
                </h3>
                <button
                  onClick={() => setIsEditing(false)}
                  className="p-1 rounded hover:bg-muted cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">Preset Name</label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">Category</label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value as PresetCategory)}
                    className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
                  >
                    {PRESET_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {PRESET_CATEGORY_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">Status</label>
                  <select
                    value={editConfig.verificationStatus}
                    onChange={(e) =>
                      setEditConfig((c) => ({
                        ...c,
                        verificationStatus: e.target.value as PresetVerificationStatus,
                      }))
                    }
                    className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
                  >
                    <option value="user-defined">User-Defined</option>
                    <option value="verified">Verified</option>
                    <option value="example">Example Template</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">Reference URL</label>
                  <input
                    type="url"
                    placeholder="https://..."
                    value={editConfig.referenceUrl ?? ''}
                    onChange={(e) =>
                      setEditConfig((c) => ({ ...c, referenceUrl: e.target.value }))
                    }
                    className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">Last Verified</label>
                  <input
                    type="date"
                    value={editConfig.lastVerifiedDate ?? ''}
                    onChange={(e) =>
                      setEditConfig((c) => ({ ...c, lastVerifiedDate: e.target.value }))
                    }
                    className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
                  />
                </div>
              </div>

              {/* Photo Spec */}
              {editConfig.photo && (
                <div className="rounded-lg border border-border p-3 space-y-2">
                  <div className="text-xs font-semibold">Photo Specification</div>
                  <div className="grid grid-cols-4 gap-2">
                    <div>
                      <label className="text-[11px] text-muted-foreground">Width</label>
                      <input
                        type="number"
                        value={editConfig.photo.width}
                        onChange={(e) =>
                          setEditConfig((c) => ({
                            ...c,
                            photo: { ...c.photo!, width: Number(e.target.value) },
                          }))
                        }
                        className="w-full rounded border border-border bg-background px-2 py-1 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-muted-foreground">Height</label>
                      <input
                        type="number"
                        value={editConfig.photo.height}
                        onChange={(e) =>
                          setEditConfig((c) => ({
                            ...c,
                            photo: { ...c.photo!, height: Number(e.target.value) },
                          }))
                        }
                        className="w-full rounded border border-border bg-background px-2 py-1 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-muted-foreground">Unit</label>
                      <select
                        value={editConfig.photo.unit}
                        onChange={(e) =>
                          setEditConfig((c) => ({
                            ...c,
                            photo: { ...c.photo!, unit: e.target.value as 'px' | 'mm' | 'inch' },
                          }))
                        }
                        className="w-full rounded border border-border bg-background px-2 py-1 text-xs"
                      >
                        <option value="px">px</option>
                        <option value="mm">mm</option>
                        <option value="inch">inch</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] text-muted-foreground">Max KB</label>
                      <input
                        type="number"
                        value={editConfig.photo.maxKb}
                        onChange={(e) =>
                          setEditConfig((c) => ({
                            ...c,
                            photo: { ...c.photo!, maxKb: Number(e.target.value) },
                          }))
                        }
                        className="w-full rounded border border-border bg-background px-2 py-1 text-xs font-mono"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Signature Spec */}
              {editConfig.signature && (
                <div className="rounded-lg border border-border p-3 space-y-2">
                  <div className="text-xs font-semibold">Signature Specification</div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="text-[11px] text-muted-foreground">Width (px)</label>
                      <input
                        type="number"
                        value={editConfig.signature.width}
                        onChange={(e) =>
                          setEditConfig((c) => ({
                            ...c,
                            signature: { ...c.signature!, width: Number(e.target.value) },
                          }))
                        }
                        className="w-full rounded border border-border bg-background px-2 py-1 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-muted-foreground">Height (px)</label>
                      <input
                        type="number"
                        value={editConfig.signature.height}
                        onChange={(e) =>
                          setEditConfig((c) => ({
                            ...c,
                            signature: { ...c.signature!, height: Number(e.target.value) },
                          }))
                        }
                        className="w-full rounded border border-border bg-background px-2 py-1 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-muted-foreground">Max KB</label>
                      <input
                        type="number"
                        value={editConfig.signature.maxKb}
                        onChange={(e) =>
                          setEditConfig((c) => ({
                            ...c,
                            signature: { ...c.signature!, maxKb: Number(e.target.value) },
                          }))
                        }
                        className="w-full rounded border border-border bg-background px-2 py-1 text-xs font-mono"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setIsEditing(false)}
                  className="px-3 py-1.5 rounded-md border border-border text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSave}
                  className="px-4 py-1.5 rounded-md bg-primary text-primary-foreground text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save Preset
                </button>
              </div>
            </div>
          ) : selected ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-3">
                <div>
                  <h3 className="text-base font-semibold">{selected.name}</h3>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-xs text-muted-foreground">
                      {PRESET_CATEGORY_LABELS[selected.category]}
                    </span>
                    <VerificationBadge status={selected.config.verificationStatus} />
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => startEdit(selected)}
                    className="px-2.5 py-1.5 rounded border border-border text-xs hover:bg-muted cursor-pointer flex items-center gap-1"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    onClick={() => handleDuplicate(selected.id)}
                    className="px-2.5 py-1.5 rounded border border-border text-xs hover:bg-muted cursor-pointer flex items-center gap-1"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Duplicate
                  </button>
                  <button
                    onClick={() => handleExportJson(selected)}
                    className="px-2.5 py-1.5 rounded border border-border text-xs hover:bg-muted cursor-pointer flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export
                  </button>
                  {!selected.isBuiltin && (
                    <button
                      onClick={() => handleDelete(selected)}
                      className="px-2.5 py-1.5 rounded border border-destructive/40 text-destructive text-xs hover:bg-destructive/10 cursor-pointer flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {selected.config.notes && (
                <p className="text-xs text-muted-foreground bg-muted/40 rounded-lg p-3">
                  {selected.config.notes}
                </p>
              )}

              <div className="grid grid-cols-2 gap-3 text-xs">
                {selected.config.photo && (
                  <div className="rounded-lg border border-border p-3 space-y-1">
                    <div className="font-semibold text-foreground">Photo Spec</div>
                    <div className="text-muted-foreground">
                      {selected.config.photo.width}×{selected.config.photo.height}{' '}
                      {selected.config.photo.unit} @ {selected.config.photo.dpi} DPI
                    </div>
                    <div className="text-muted-foreground">
                      Size: {selected.config.photo.minKb}–{selected.config.photo.maxKb} KB ·{' '}
                      {selected.config.photo.formats.join(', ').toUpperCase()}
                    </div>
                    <div className="text-muted-foreground">
                      Name/DOB: {selected.config.photo.requireNameDob ? 'Required' : 'Optional'}
                    </div>
                  </div>
                )}

                {selected.config.signature && (
                  <div className="rounded-lg border border-border p-3 space-y-1">
                    <div className="font-semibold text-foreground">Signature Spec</div>
                    <div className="text-muted-foreground">
                      {selected.config.signature.width}×{selected.config.signature.height}{' '}
                      {selected.config.signature.unit} @ {selected.config.signature.dpi} DPI
                    </div>
                    <div className="text-muted-foreground">
                      Size: {selected.config.signature.minKb}–{selected.config.signature.maxKb} KB ·{' '}
                      {selected.config.signature.formats.join(', ').toUpperCase()}
                    </div>
                  </div>
                )}

                {selected.config.document && (
                  <div className="rounded-lg border border-border p-3 space-y-1">
                    <div className="font-semibold text-foreground">Document Spec</div>
                    <div className="text-muted-foreground">
                      Max {selected.config.document.maxKb} KB · {selected.config.document.maxPages}{' '}
                      pages · {selected.config.document.pageSize}
                    </div>
                  </div>
                )}
              </div>

              {(selected.config.referenceUrl || selected.config.lastVerifiedDate) && (
                <div className="text-xs text-muted-foreground flex flex-wrap gap-4 pt-1">
                  {selected.config.lastVerifiedDate && (
                    <span>Last verified: {selected.config.lastVerifiedDate}</span>
                  )}
                  {selected.config.referenceUrl && (
                    <span className="flex items-center gap-1 font-mono">
                      <ExternalLink className="w-3 h-3" />
                      {selected.config.referenceUrl}
                    </span>
                  )}
                </div>
              )}

              {/* Use Directly in Studios */}
              <div className="border-t border-border pt-4 space-y-2">
                <div className="text-xs font-semibold text-foreground">Use Preset Directly</div>
                <div className="flex flex-wrap gap-2">
                  {selected.config.photo?.enabled && (
                    <>
                      <button
                        onClick={() => {
                          setActivePreset(selected)
                          navigate('/resize')
                          toast.success(`Applied "${selected.name}" to Resize Studio`)
                        }}
                        className="px-3 py-1.5 rounded-md bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90 cursor-pointer flex items-center gap-1.5"
                      >
                        Resize Studio
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => {
                          setActivePreset(selected)
                          navigate('/photo-studio')
                          toast.success(`Applied "${selected.name}" to Photo Studio`)
                        }}
                        className="px-3 py-1.5 rounded-md border border-border text-xs font-medium hover:bg-muted cursor-pointer flex items-center gap-1.5"
                      >
                        Photo Studio
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => {
                          setActivePreset(selected)
                          navigate('/compress')
                          toast.success(`Applied "${selected.name}" to Compression`)
                        }}
                        className="px-3 py-1.5 rounded-md border border-border text-xs font-medium hover:bg-muted cursor-pointer flex items-center gap-1.5"
                      >
                        Compression
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  {selected.config.signature?.enabled && (
                    <button
                      onClick={() => {
                        setActivePreset(selected)
                        navigate('/signature')
                        toast.success(`Applied "${selected.name}" to Signature Studio`)
                      }}
                      className="px-3 py-1.5 rounded-md border border-border text-xs font-medium hover:bg-muted cursor-pointer flex items-center gap-1.5"
                    >
                      Signature Studio
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-muted-foreground py-24">
              Select a preset from the list to inspect, edit, duplicate, or export.
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function VerificationBadge({ status }: { status: PresetVerificationStatus }) {
  if (status === 'verified') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-green-500/10 text-green-600 dark:text-green-400">
        <CheckCircle2 className="w-2.5 h-2.5" />
        Verified
      </span>
    )
  }
  if (status === 'example') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400">
        <AlertCircle className="w-2.5 h-2.5" />
        Example Template
      </span>
    )
  }
  return (
    <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400">
      User-Defined
    </span>
  )
}

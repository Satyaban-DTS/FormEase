import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FilePlus2,
  FolderOpen,
  Layers,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react'
import type {
  BatchJobSummary,
  BatchPerFileOverride,
  BatchPipelineConfig,
  BatchQueueItem,
  BatchRenameMode,
} from '@shared/types/batch.types'
import type { ImageFormat } from '@shared/types/image.types'
import type { PresetItem } from '@shared/types/preset.types'
import { StudioHeader } from '../components/ui/StudioHeader'

function formatBytes(bytes?: number): string {
  if (bytes === undefined || bytes <= 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(1)} KB`
  return `${(kb / 1024).toFixed(2)} MB`
}

const DEFAULT_PIPELINE: BatchPipelineConfig = {
  resize: {
    enabled: false,
    mode: 'px',
    width: 413,
    height: 531,
    percent: 100,
    dpi: 300,
    maintainAspect: true,
  },
  compress: {
    enabled: true,
    mode: 'maxSize',
    quality: 85,
    minQuality: 55,
    targetKb: 100,
    allowDimensionReduction: false,
  },
  border: {
    enabled: false,
    thicknessPx: 2,
    colour: '#000000',
  },
  format: 'jpeg',
  rename: {
    mode: 'keep',
    prefix: 'fe_',
    suffix: '_processed',
    baseName: 'document',
    startIndex: 1,
  },
}

const STATUS_BADGES: Record<
  BatchQueueItem['status'],
  { label: string; className: string }
> = {
  pending: { label: 'Pending', className: 'bg-slate-100 text-slate-700' },
  processing: { label: 'Processing', className: 'bg-blue-100 text-blue-700' },
  completed: { label: 'Completed', className: 'bg-emerald-100 text-emerald-700' },
  error: { label: 'Failed', className: 'bg-red-100 text-red-700' },
  cancelled: { label: 'Cancelled', className: 'bg-amber-100 text-amber-700' },
}

export function BatchProcessing() {
  const [items, setItems] = useState<BatchQueueItem[]>([])
  const [pipeline, setPipeline] = useState<BatchPipelineConfig>(DEFAULT_PIPELINE)
  const [outputDir, setOutputDir] = useState<string>('')
  const [concurrency, setConcurrency] = useState<number>(2)
  const [presets, setPresets] = useState<PresetItem[]>([])
  const [selectedPresetId, setSelectedPresetId] = useState<string>('')
  const [jobSummary, setJobSummary] = useState<BatchJobSummary | null>(null)
  const [editingItemId, setEditingItemId] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; text: string } | null>(null)

  useEffect(() => {
    window.api.preset
      .list()
      .then((res) => {
        if (res.ok && res.data?.presets) {
          setPresets(res.data.presets)
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    const unsub = window.api.batch.onProgress((event) => {
      setItems((prev) =>
        prev.map((item) => (item.id === event.item.id ? { ...item, ...event.item } : item)),
      )
      setJobSummary((prev) =>
        prev && prev.jobId === event.jobId
          ? {
              ...prev,
              status: event.jobStatus,
              total: event.total,
              completed: event.completed,
              failed: event.failed,
              cancelled: event.cancelled,
            }
          : prev,
      )
    })
    return unsub
  }, [])

  const addSourcePaths = useCallback(async (paths: string[]) => {
    if (paths.length === 0) return
    const uniqueNew = paths.filter(Boolean)
    const nextItems: BatchQueueItem[] = []
    for (const sourcePath of uniqueNew) {
      let size = 0
      try {
        const info = await window.api.image.inspect(sourcePath)
        if (info.ok && info.data) {
          size = info.data.fileSizeBytes
        }
      } catch {
        size = 0
      }
      const parts = sourcePath.split(/[/\\]/)
      const fileName = parts[parts.length - 1] || sourcePath
      nextItems.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        sourcePath,
        fileName,
        originalSizeBytes: size,
        status: 'pending',
        progress: 0,
      })
    }

    setItems((prev) => {
      const existing = new Set(prev.map((p) => p.sourcePath))
      const filtered = nextItems.filter((n) => !existing.has(n.sourcePath))
      return [...prev, ...filtered]
    })

    if (!outputDir && uniqueNew[0]) {
      const idx = Math.max(uniqueNew[0].lastIndexOf('/'), uniqueNew[0].lastIndexOf('\\'))
      if (idx > 0) {
        setOutputDir(`${uniqueNew[0].slice(0, idx)}${uniqueNew[0][idx]}FormEase-Batch-Out`)
      }
    }
  }, [outputDir])

  const handleImportFiles = async () => {
    const res = await window.api.dialog.openFile({
      title: 'Select Images for Batch Processing',
      multiSelect: true,
      filters: [
        {
          name: 'Images',
          extensions: ['jpg', 'jpeg', 'png', 'webp', 'tiff', 'tif', 'bmp'],
        },
      ],
    })
    if (res.ok && res.data?.paths?.length) {
      await addSourcePaths(res.data.paths)
    }
  }

  const handleSelectOutputDir = async () => {
    const res = await window.api.dialog.openDirectory({ title: 'Select Output Folder' })
    if (res.ok && res.data?.path) {
      setOutputDir(res.data.path)
    }
  }

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setIsDragging(false)
    const files = Array.from(e.dataTransfer.files)
    const paths = files
      .map((f) => window.api.image.getPathForFile(f))
      .filter((p): p is string => Boolean(p))
    await addSourcePaths(paths)
  }

  const handleApplyPreset = (presetId: string) => {
    setSelectedPresetId(presetId)
    const preset = presets.find((p) => p.id === presetId)
    if (!preset) return
    const photo = preset.config.photo
    const sig = preset.config.signature
    if (photo) {
      setPipeline((prev) => ({
        ...prev,
        resize: {
          ...prev.resize,
          enabled: photo.enabled,
          mode: photo.unit,
          width: photo.width,
          height: photo.height,
          dpi: photo.dpi,
        },
        compress: {
          ...prev.compress,
          enabled: photo.maxKb > 0,
          mode: 'maxSize',
          targetKb: photo.maxKb,
        },
        border: {
          ...prev.border,
          enabled: photo.borderThicknessPx > 0,
          thicknessPx: photo.borderThicknessPx,
          colour: photo.borderColour,
        },
        format: (photo.formats[0] ?? 'jpeg') as ImageFormat,
      }))
      setBanner({ type: 'success', text: `Applied preset "${preset.name}" to batch pipeline.` })
    } else if (sig) {
      setPipeline((prev) => ({
        ...prev,
        resize: {
          ...prev.resize,
          enabled: sig.enabled,
          mode: sig.unit,
          width: sig.width,
          height: sig.height,
          dpi: sig.dpi,
        },
        compress: {
          ...prev.compress,
          enabled: sig.maxKb > 0,
          mode: 'maxSize',
          targetKb: sig.maxKb,
        },
        format: (sig.formats[0] ?? 'jpeg') as ImageFormat,
      }))
      setBanner({
        type: 'success',
        text: `Applied signature preset "${preset.name}" to batch pipeline.`,
      })
    }
  }

  const isRunning = jobSummary?.status === 'running'
  const isPaused = jobSummary?.status === 'paused'

  const handleStart = async () => {
    setBanner(null)
    if (items.length === 0) {
      setBanner({ type: 'error', text: 'Add at least one image to the batch queue.' })
      return
    }
    if (!outputDir.trim()) {
      setBanner({ type: 'error', text: 'Select an output folder first.' })
      return
    }

    const res = await window.api.batch.start({
      outputDir,
      concurrency,
      pipeline,
      items: items.map((i) => ({
        id: i.id,
        sourcePath: i.sourcePath,
        overrides: i.overrides,
      })),
    })

    if (res.ok && res.data?.summary) {
      setJobSummary(res.data.summary)
      setItems(res.data.summary.items)
    } else {
      setBanner({ type: 'error', text: res.error ?? 'Failed to start batch job.' })
    }
  }

  const handlePause = async () => {
    if (!jobSummary) return
    const res = await window.api.batch.pause(jobSummary.jobId)
    if (res.ok && res.data?.summary) setJobSummary(res.data.summary)
  }

  const handleResume = async () => {
    if (!jobSummary) return
    const res = await window.api.batch.resume(jobSummary.jobId)
    if (res.ok && res.data?.summary) setJobSummary(res.data.summary)
  }

  const handleCancel = async () => {
    if (!jobSummary) return
    const res = await window.api.batch.cancel(jobSummary.jobId)
    if (res.ok && res.data?.summary) {
      setJobSummary(res.data.summary)
      setItems(res.data.summary.items)
    }
  }

  const handleRetryFailed = async () => {
    if (!jobSummary) return
    const res = await window.api.batch.retryFailed(jobSummary.jobId)
    if (res.ok && res.data?.summary) {
      setJobSummary(res.data.summary)
      setItems(res.data.summary.items)
    }
  }

  const handleExportReport = async (format: 'json' | 'csv') => {
    if (!jobSummary) return
    const saveRes = await window.api.dialog.saveFile({
      title: `Export Batch Report (${format.toUpperCase()})`,
      defaultName: `formease-batch-report.${format}`,
      filters: [{ name: format.toUpperCase(), extensions: [format] }],
    })
    if (!saveRes.ok || !saveRes.data?.path) return

    const res = await window.api.batch.exportReport(jobSummary.jobId, saveRes.data.path, format)
    if (res.ok) {
      setBanner({ type: 'success', text: `Report exported to ${saveRes.data.path}` })
    } else {
      setBanner({ type: 'error', text: res.error ?? 'Failed to export report.' })
    }
  }

  const updateOverride = (itemId: string, patch: BatchPerFileOverride) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? {
              ...item,
              overrides: { ...item.overrides, ...patch },
              targetKb: patch.targetKb ?? item.targetKb,
            }
          : item,
      ),
    )
  }

  const stats = useMemo(() => {
    const total = items.length
    const completed = items.filter((i) => i.status === 'completed').length
    const failed = items.filter((i) => i.status === 'error').length
    const cancelled = items.filter((i) => i.status === 'cancelled').length
    const pct = total > 0 ? Math.round(((completed + failed + cancelled) / total) * 100) : 0
    return { total, completed, failed, cancelled, pct }
  }, [items])

  const editingItem = items.find((i) => i.id === editingItemId) ?? null

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 p-6">
      <StudioHeader
        title="Batch Processing"
        subtitle="Queue multiple images for resize, compression, format conversion, border, and renaming."
        icon={Layers}
        accent="from-amber-500 to-yellow-500 shadow-amber-500/20"
        actions={
          <>
            <button
              type="button"
              onClick={handleImportFiles}
              disabled={isRunning}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <FilePlus2 className="h-4 w-4" />
              Add Images
            </button>
            <button
              type="button"
              onClick={() => {
                setItems([])
                setJobSummary(null)
                setBanner(null)
              }}
              disabled={isRunning || items.length === 0}
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
              Clear Queue
            </button>
          </>
        }
      />

      {banner && (
        <div
          className={`flex items-center justify-between rounded-lg border px-4 py-2.5 text-sm ${
            banner.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Pipeline Configuration */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold text-slate-800">Preset & Output</h2>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Apply Application Preset
              </label>
              <select
                value={selectedPresetId}
                onChange={(e) => handleApplyPreset(e.target.value)}
                disabled={isRunning}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="">Custom Pipeline</option>
                {presets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Output Folder</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={outputDir}
                  onChange={(e) => setOutputDir(e.target.value)}
                  disabled={isRunning}
                  placeholder="Choose output folder..."
                  className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                />
                <button
                  type="button"
                  onClick={handleSelectOutputDir}
                  disabled={isRunning}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm hover:bg-slate-50"
                >
                  <FolderOpen className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Format</label>
                <select
                  value={pipeline.format}
                  onChange={(e) =>
                    setPipeline((p) => ({ ...p, format: e.target.value as ImageFormat }))
                  }
                  disabled={isRunning}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                >
                  <option value="jpeg">JPEG</option>
                  <option value="png">PNG</option>
                  <option value="webp">WebP</option>
                  <option value="tiff">TIFF</option>
                  <option value="bmp">BMP</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Worker Concurrency
                </label>
                <select
                  value={concurrency}
                  onChange={(e) => setConcurrency(Number(e.target.value))}
                  disabled={isRunning}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                >
                  <option value={1}>1 worker</option>
                  <option value={2}>2 workers</option>
                  <option value={3}>3 workers</option>
                  <option value={4}>4 workers</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Resize & Border */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-800">Resize & Border</h2>
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={pipeline.resize.enabled}
                onChange={(e) =>
                  setPipeline((p) => ({
                    ...p,
                    resize: { ...p.resize, enabled: e.target.checked },
                  }))
                }
                disabled={isRunning}
              />
              Enable Resize
            </label>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="mb-1 block text-xs text-slate-500">Unit</label>
              <select
                value={pipeline.resize.mode}
                disabled={!pipeline.resize.enabled || isRunning}
                onChange={(e) =>
                  setPipeline((p) => ({
                    ...p,
                    resize: {
                      ...p.resize,
                      mode: e.target.value as BatchPipelineConfig['resize']['mode'],
                    },
                  }))
                }
                className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
              >
                <option value="px">px</option>
                <option value="mm">mm</option>
                <option value="inch">inch</option>
                <option value="percent">%</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">Width</label>
              <input
                type="number"
                disabled={!pipeline.resize.enabled || isRunning}
                value={pipeline.resize.width ?? ''}
                onChange={(e) =>
                  setPipeline((p) => ({
                    ...p,
                    resize: { ...p.resize, width: Number(e.target.value) || undefined },
                  }))
                }
                className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">Height</label>
              <input
                type="number"
                disabled={!pipeline.resize.enabled || isRunning}
                value={pipeline.resize.height ?? ''}
                onChange={(e) =>
                  setPipeline((p) => ({
                    ...p,
                    resize: { ...p.resize, height: Number(e.target.value) || undefined },
                  }))
                }
                className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
              />
            </div>
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2 text-xs">
            <label className="flex items-center gap-1.5 text-slate-700">
              <input
                type="checkbox"
                disabled={!pipeline.resize.enabled || isRunning}
                checked={pipeline.resize.maintainAspect}
                onChange={(e) =>
                  setPipeline((p) => ({
                    ...p,
                    resize: { ...p.resize, maintainAspect: e.target.checked },
                  }))
                }
              />
              Lock Aspect
            </label>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500">DPI</span>
              <select
                value={pipeline.resize.dpi}
                disabled={isRunning}
                onChange={(e) =>
                  setPipeline((p) => ({
                    ...p,
                    resize: { ...p.resize, dpi: Number(e.target.value) },
                  }))
                }
                className="rounded border border-slate-200 px-2 py-0.5 text-xs"
              >
                <option value={150}>150</option>
                <option value={300}>300</option>
                <option value={600}>600</option>
              </select>
            </div>
          </div>

          <div className="mt-4 border-t border-slate-100 pt-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">Border</span>
              <label className="flex items-center gap-1.5 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={pipeline.border.enabled}
                  onChange={(e) =>
                    setPipeline((p) => ({
                      ...p,
                      border: { ...p.border, enabled: e.target.checked },
                    }))
                  }
                  disabled={isRunning}
                />
                Enable Border
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs text-slate-500">Thickness (px)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  disabled={!pipeline.border.enabled || isRunning}
                  value={pipeline.border.thicknessPx}
                  onChange={(e) =>
                    setPipeline((p) => ({
                      ...p,
                      border: { ...p.border, thicknessPx: Number(e.target.value) || 0 },
                    }))
                  }
                  className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">Colour</label>
                <input
                  type="color"
                  disabled={!pipeline.border.enabled || isRunning}
                  value={pipeline.border.colour}
                  onChange={(e) =>
                    setPipeline((p) => ({
                      ...p,
                      border: { ...p.border, colour: e.target.value },
                    }))
                  }
                  className="h-8 w-full rounded border border-slate-200 p-0.5"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Compression & Renaming */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-800">Compression & Renaming</h2>
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={pipeline.compress.enabled}
                onChange={(e) =>
                  setPipeline((p) => ({
                    ...p,
                    compress: { ...p.compress, enabled: e.target.checked },
                  }))
                }
                disabled={isRunning}
              />
              Compress
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs text-slate-500">Mode</label>
              <select
                value={pipeline.compress.mode}
                disabled={!pipeline.compress.enabled || isRunning}
                onChange={(e) =>
                  setPipeline((p) => ({
                    ...p,
                    compress: {
                      ...p.compress,
                      mode: e.target.value as BatchPipelineConfig['compress']['mode'],
                    },
                  }))
                }
                className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
              >
                <option value="maxSize">Max Size (KB)</option>
                <option value="exact">Exact Size (KB)</option>
                <option value="quality">Quality Only</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">Target (KB)</label>
              <input
                type="number"
                disabled={
                  !pipeline.compress.enabled || pipeline.compress.mode === 'quality' || isRunning
                }
                value={pipeline.compress.targetKb ?? 100}
                onChange={(e) =>
                  setPipeline((p) => ({
                    ...p,
                    compress: { ...p.compress, targetKb: Number(e.target.value) || 50 },
                  }))
                }
                className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
              />
            </div>
          </div>

          <div className="mt-4 border-t border-slate-100 pt-3">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Output Filename Rule
            </label>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={pipeline.rename.mode}
                disabled={isRunning}
                onChange={(e) =>
                  setPipeline((p) => ({
                    ...p,
                    rename: { ...p.rename, mode: e.target.value as BatchRenameMode },
                  }))
                }
                className="rounded border border-slate-200 px-2 py-1 text-sm"
              >
                <option value="keep">Keep Original</option>
                <option value="prefix">Add Prefix</option>
                <option value="suffix">Add Suffix</option>
                <option value="sequence">Sequence (001...)</option>
              </select>

              {pipeline.rename.mode === 'prefix' && (
                <input
                  type="text"
                  value={pipeline.rename.prefix}
                  disabled={isRunning}
                  onChange={(e) =>
                    setPipeline((p) => ({
                      ...p,
                      rename: { ...p.rename, prefix: e.target.value },
                    }))
                  }
                  placeholder="Prefix..."
                  className="rounded border border-slate-200 px-2 py-1 text-sm"
                />
              )}
              {pipeline.rename.mode === 'suffix' && (
                <input
                  type="text"
                  value={pipeline.rename.suffix}
                  disabled={isRunning}
                  onChange={(e) =>
                    setPipeline((p) => ({
                      ...p,
                      rename: { ...p.rename, suffix: e.target.value },
                    }))
                  }
                  placeholder="Suffix..."
                  className="rounded border border-slate-200 px-2 py-1 text-sm"
                />
              )}
              {pipeline.rename.mode === 'sequence' && (
                <input
                  type="text"
                  value={pipeline.rename.baseName}
                  disabled={isRunning}
                  onChange={(e) =>
                    setPipeline((p) => ({
                      ...p,
                      rename: { ...p.rename, baseName: e.target.value },
                    }))
                  }
                  placeholder="Base name..."
                  className="rounded border border-slate-200 px-2 py-1 text-sm"
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Controls & Progress */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          {!isRunning && !isPaused && (
            <button
              type="button"
              onClick={handleStart}
              disabled={items.length === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Play className="h-4 w-4" />
              Start Batch ({items.length})
            </button>
          )}
          {isRunning && (
            <button
              type="button"
              onClick={handlePause}
              className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-medium text-white hover:bg-amber-600"
            >
              <Pause className="h-4 w-4" />
              Pause
            </button>
          )}
          {isPaused && (
            <button
              type="button"
              onClick={handleResume}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
            >
              <Play className="h-4 w-4" />
              Resume
            </button>
          )}
          {(isRunning || isPaused) && (
            <button
              type="button"
              onClick={handleCancel}
              className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
            >
              <XCircle className="h-4 w-4" />
              Cancel
            </button>
          )}
          {stats.failed > 0 && !isRunning && (
            <button
              type="button"
              onClick={handleRetryFailed}
              className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-sm font-medium text-red-700 hover:bg-red-100"
            >
              <RotateCcw className="h-4 w-4" />
              Retry Failed ({stats.failed})
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="min-w-[200px]">
            <div className="mb-1 flex justify-between text-xs text-slate-600">
              <span>
                {stats.completed} done · {stats.failed} failed
              </span>
              <span>{stats.pct}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full bg-indigo-600 transition-all"
                style={{ width: `${stats.pct}%` }}
              />
            </div>
          </div>

          {jobSummary && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleExportReport('json')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                JSON Report
              </button>
              <button
                type="button"
                onClick={() => handleExportReport('csv')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                CSV Report
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Dropzone & Queue Table */}
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setIsDragging(true)
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-xl border-2 border-dashed transition-colors ${
          isDragging ? 'border-indigo-500 bg-indigo-50/50' : 'border-slate-200 bg-white'
        }`}
      >
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <Upload className="mb-3 h-10 w-10 text-slate-400" />
            <p className="text-sm font-medium text-slate-700">
              Drag and drop multiple images here, or click Add Images
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Supports JPEG, PNG, WebP, TIFF, BMP · Individual failures never stop the queue
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">File Name</th>
                  <th className="px-4 py-3">Original Size</th>
                  <th className="px-4 py-3">Target Size</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Progress</th>
                  <th className="px-4 py-3">Output Location</th>
                  <th className="px-4 py-3">Error Details</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => {
                  const badge = STATUS_BADGES[item.status]
                  const effectiveTarget =
                    item.overrides?.targetKb ??
                    item.targetKb ??
                    (pipeline.compress.enabled && pipeline.compress.mode !== 'quality'
                      ? pipeline.compress.targetKb
                      : undefined)
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-medium text-slate-800">{item.fileName}</td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {formatBytes(item.originalSizeBytes)}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {effectiveTarget ? `${effectiveTarget} KB` : '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${badge.className}`}
                        >
                          {item.status === 'completed' && <CheckCircle2 className="h-3 w-3" />}
                          {item.status === 'error' && <AlertCircle className="h-3 w-3" />}
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full ${
                                item.status === 'error' ? 'bg-red-500' : 'bg-indigo-600'
                              }`}
                              style={{ width: `${item.progress}%` }}
                            />
                          </div>
                          <span className="text-xs text-slate-500">{item.progress}%</span>
                        </div>
                      </td>
                      <td className="max-w-[220px] truncate px-4 py-2.5 text-xs text-slate-600">
                        {item.outputPath
                          ? `${item.outputPath}${
                              item.outputSizeBytes
                                ? ` (${formatBytes(item.outputSizeBytes)})`
                                : ''
                            }`
                          : '—'}
                      </td>
                      <td className="max-w-[200px] truncate px-4 py-2.5 text-xs text-red-600">
                        {item.error ?? '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isRunning}
                            onClick={() => setEditingItemId(item.id)}
                            title="Per-file settings"
                            className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-40"
                          >
                            <SlidersHorizontal className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={isRunning}
                            onClick={() =>
                              setItems((prev) => prev.filter((i) => i.id !== item.id))
                            }
                            title="Remove"
                            className="rounded p-1 text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Per-file override modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h3 className="mb-1 text-base font-semibold text-slate-900">Per-File Settings</h3>
            <p className="mb-4 truncate text-xs text-slate-500">{editingItem.fileName}</p>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Custom Output Name (optional)
                </label>
                <input
                  type="text"
                  value={editingItem.overrides?.customName ?? ''}
                  onChange={(e) =>
                    updateOverride(editingItem.id, {
                      customName: e.target.value || undefined,
                    })
                  }
                  placeholder="Leave blank to use batch rule"
                  className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Target Size (KB)
                  </label>
                  <input
                    type="number"
                    value={editingItem.overrides?.targetKb ?? ''}
                    onChange={(e) =>
                      updateOverride(editingItem.id, {
                        targetKb: e.target.value ? Number(e.target.value) : undefined,
                      })
                    }
                    placeholder="Default"
                    className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Format</label>
                  <select
                    value={editingItem.overrides?.format ?? ''}
                    onChange={(e) =>
                      updateOverride(editingItem.id, {
                        format: (e.target.value || undefined) as ImageFormat | undefined,
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                  >
                    <option value="">Default</option>
                    <option value="jpeg">JPEG</option>
                    <option value="png">PNG</option>
                    <option value="webp">WebP</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setEditingItemId(null)}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

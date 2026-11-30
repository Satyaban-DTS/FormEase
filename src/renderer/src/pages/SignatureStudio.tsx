import { useState, useCallback, useEffect } from 'react'
import {
  PenTool,
  Undo2,
  Redo2,
  RotateCcw,
  Download,
  RefreshCw,
  Upload,
  Sliders,
  Layers,
} from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '../stores/app.store'
import type { ImageInspectResult } from '@shared/types/image.types'
import type {
  SignatureBackgroundMode,
  SignatureFormat,
  SignatureProcessResult,
} from '@shared/types/signature.types'
import { cn } from '../lib/utils'

interface SignatureEditState {
  autoTrim: boolean
  trimMarginPx: number
  grayscale: boolean
  brightness: number
  contrast: number
  autoThreshold: boolean
  threshold: number
  noiseReduction: boolean
  inkThickness: number
  inkColour: string
  backgroundMode: SignatureBackgroundMode
  customBackgroundColour: string
  offlineSegmentation: boolean
  widthPx: string
  heightPx: string
  maintainAspect: boolean
  format: SignatureFormat
  quality: number
  targetKb: string
}

const DEFAULT_SIG_STATE: SignatureEditState = {
  autoTrim: true,
  trimMarginPx: 8,
  grayscale: true,
  brightness: 1,
  contrast: 1.2,
  autoThreshold: true,
  threshold: 180,
  noiseReduction: true,
  inkThickness: 0,
  inkColour: '#111111',
  backgroundMode: 'white',
  customBackgroundColour: '#FFFFFF',
  offlineSegmentation: false,
  widthPx: '',
  heightPx: '',
  maintainAspect: true,
  format: 'png',
  quality: 90,
  targetKb: '',
}

export function SignatureStudio() {
  const [sourceInfo, setSourceInfo] = useState<ImageInspectResult | null>(null)
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string | null>(null)
  const [previewResult, setPreviewResult] = useState<SignatureProcessResult | null>(null)
  const [history, setHistory] = useState<SignatureEditState[]>([DEFAULT_SIG_STATE])
  const [historyIndex, setHistoryIndex] = useState<number>(0)
  const [isProcessing, setIsProcessing] = useState<boolean>(false)
  const [isDragging, setIsDragging] = useState<boolean>(false)
  const { activePreset } = useAppStore()

  useEffect(() => {
    const sig = activePreset?.config.signature
    if (!sig?.enabled) return
    const toPx = (v: number) =>
      sig.unit === 'px' ? Math.round(v) : sig.unit === 'mm' ? Math.round((v / 25.4) * sig.dpi) : Math.round(v * sig.dpi)
    setHistory((prev) => [
      {
        ...prev[0],
        widthPx: String(toPx(sig.width)),
        heightPx: String(toPx(sig.height)),
        targetKb: String(sig.maxKb),
        backgroundMode: sig.backgroundMode,
        format: sig.formats[0] ?? 'jpeg',
      },
    ])
    setHistoryIndex(0)
  }, [activePreset])

  const state = history[historyIndex]

  const pushState = useCallback(
    (updater: (prev: SignatureEditState) => SignatureEditState) => {
      setHistory((prev) => {
        const next = updater(prev[historyIndex])
        const sliced = prev.slice(0, historyIndex + 1)
        const updated = [...sliced, next].slice(-30)
        setHistoryIndex(updated.length - 1)
        return updated
      })
    },
    [historyIndex],
  )

  const canUndo = historyIndex > 0
  const canRedo = historyIndex < history.length - 1

  const handleUndo = useCallback(() => {
    if (canUndo) setHistoryIndex((i) => i - 1)
  }, [canUndo])

  const handleRedo = useCallback(() => {
    if (canRedo) setHistoryIndex((i) => i + 1)
  }, [canRedo])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) handleRedo()
        else handleUndo()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        handleRedo()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleUndo, handleRedo])

  const buildPayload = (s: SignatureEditState, previewOnly: boolean, outputPath?: string) => ({
    sourcePath: sourceInfo!.path,
    outputPath,
    autoOrient: true,
    autoTrim: s.autoTrim,
    trimMarginPx: s.trimMarginPx,
    grayscale: s.grayscale,
    brightness: s.brightness,
    contrast: s.contrast,
    threshold: s.autoThreshold ? null : s.threshold,
    noiseReduction: s.noiseReduction,
    inkThickness: s.inkThickness,
    inkColour: s.inkColour,
    backgroundMode: s.backgroundMode,
    customBackgroundColour: s.customBackgroundColour,
    offlineSegmentation: s.offlineSegmentation,
    widthPx: s.widthPx ? Number(s.widthPx) : undefined,
    heightPx: s.heightPx ? Number(s.heightPx) : undefined,
    maintainAspect: s.maintainAspect,
    format: s.backgroundMode === 'transparent' ? 'png' : s.format,
    quality: s.quality,
    targetKb: s.targetKb ? Number(s.targetKb) : undefined,
    previewOnly,
  })

  const renderPreview = useCallback(async (srcPath: string, s: SignatureEditState) => {
    setIsProcessing(true)
    try {
      const res = await window.api.image.processSignature({
        sourcePath: srcPath,
        autoOrient: true,
        autoTrim: s.autoTrim,
        trimMarginPx: s.trimMarginPx,
        grayscale: s.grayscale,
        brightness: s.brightness,
        contrast: s.contrast,
        threshold: s.autoThreshold ? null : s.threshold,
        noiseReduction: s.noiseReduction,
        inkThickness: s.inkThickness,
        inkColour: s.inkColour,
        backgroundMode: s.backgroundMode,
        customBackgroundColour: s.customBackgroundColour,
        offlineSegmentation: s.offlineSegmentation,
        widthPx: s.widthPx ? Number(s.widthPx) : undefined,
        heightPx: s.heightPx ? Number(s.heightPx) : undefined,
        maintainAspect: s.maintainAspect,
        format: s.backgroundMode === 'transparent' ? 'png' : s.format,
        quality: s.quality,
        targetKb: s.targetKb ? Number(s.targetKb) : undefined,
        previewOnly: true,
      })
      if (res.ok && res.data) {
        setPreviewResult(res.data)
      } else if (res.error) {
        toast.error(res.error)
      }
    } finally {
      setIsProcessing(false)
    }
  }, [])

  const loadFile = useCallback(
    async (filePath: string) => {
      const inspectRes = await window.api.image.inspect(filePath)
      if (!inspectRes.ok || !inspectRes.data) {
        toast.error(inspectRes.error ?? 'Failed to inspect signature image')
        return
      }
      setSourceInfo(inspectRes.data)
      setHistory([DEFAULT_SIG_STATE])
      setHistoryIndex(0)

      const previewRes = await window.api.image.previewDataUrl(filePath)
      if (previewRes.ok && previewRes.data) {
        setSourcePreviewUrl(previewRes.data.dataUrl)
      }
      await renderPreview(inspectRes.data.path, DEFAULT_SIG_STATE)
    },
    [renderPreview],
  )

  const handleBrowse = async () => {
    const res = await window.api.dialog.openFile({
      title: 'Import Signature Image',
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'tiff', 'bmp'] }],
      multiSelect: false,
    })
    if (res.ok && res.data?.paths?.[0]) {
      await loadFile(res.data.paths[0])
    }
  }

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    const file = e.dataTransfer.files?.[0]
    if (!file) return
    const filePath = window.api.image.getPathForFile(file)
    if (filePath) await loadFile(filePath)
  }

  const handleExport = async () => {
    if (!sourceInfo) return
    const effectiveFormat = state.backgroundMode === 'transparent' ? 'png' : state.format
    const ext = effectiveFormat === 'jpeg' ? 'jpg' : 'png'
    const baseName = sourceInfo.name.replace(/\.[^.]+$/, '')
    const saveRes = await window.api.dialog.saveFile({
      title: 'Export Signature',
      defaultName: `${baseName}-signature.${ext}`,
      filters: [{ name: effectiveFormat.toUpperCase(), extensions: [ext] }],
    })
    const outPath = saveRes.data?.path
    if (!saveRes.ok || !outPath) return

    setIsProcessing(true)
    try {
      const res = await window.api.image.processSignature(buildPayload(state, false, outPath))
      if (!res.ok || !res.data) {
        toast.error(res.error ?? 'Export failed')
        return
      }
      toast.success(
        `Exported signature ${res.data.widthPx}×${res.data.heightPx}px (${(res.data.fileSizeBytes / 1024).toFixed(1)} KB)`,
      )
    } finally {
      setIsProcessing(false)
    }
  }

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {!sourceInfo ? (
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setIsDragging(true)
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={cn(
            'flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-16 text-center transition-colors',
            isDragging
              ? 'border-primary bg-primary/5'
              : 'border-border bg-card hover:border-primary/50',
          )}
        >
          <div className="w-16 h-16 rounded-2xl bg-pink-500/10 text-pink-500 flex items-center justify-center mb-4">
            <PenTool className="w-8 h-8" />
          </div>
          <h2 className="text-lg font-semibold mb-1">Signature &amp; Background Studio</h2>
          <p className="text-sm text-muted-foreground mb-6">
            Clean noisy signature scans, adjust ink thickness, auto-trim margins, and export with
            white, light-blue, or transparent backgrounds.
          </p>
          <button
            onClick={handleBrowse}
            className="px-4 py-2 rounded-md bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 cursor-pointer flex items-center gap-2"
          >
            <Upload className="w-4 h-4" />
            Import Signature
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-12 gap-6">
          {/* Controls */}
          <div className="col-span-12 lg:col-span-5 space-y-4">
            <div className="flex items-center justify-between rounded-xl border border-border bg-card px-3 py-2">
              <div className="flex items-center gap-1">
                <button
                  onClick={handleUndo}
                  disabled={!canUndo}
                  title="Undo (Ctrl+Z)"
                  className="p-1.5 rounded hover:bg-muted disabled:opacity-40 cursor-pointer"
                >
                  <Undo2 className="w-4 h-4" />
                </button>
                <button
                  onClick={handleRedo}
                  disabled={!canRedo}
                  title="Redo (Ctrl+Y)"
                  className="p-1.5 rounded hover:bg-muted disabled:opacity-40 cursor-pointer"
                >
                  <Redo2 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => {
                    setHistory([DEFAULT_SIG_STATE])
                    setHistoryIndex(0)
                  }}
                  title="Reset"
                  className="p-1.5 rounded hover:bg-muted cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
              <button
                onClick={handleBrowse}
                className="text-xs text-primary hover:underline cursor-pointer"
              >
                Change image
              </button>
            </div>

            {/* Ink & Cleanup */}
            <section className="rounded-xl border border-border bg-card p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Sliders className="w-4 h-4 text-primary" />
                <span>Ink &amp; Scan Cleanup</span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">
                    Brightness ({state.brightness.toFixed(1)})
                  </label>
                  <input
                    type="range"
                    min={0.5}
                    max={2}
                    step={0.1}
                    value={state.brightness}
                    onChange={(e) =>
                      pushState((s) => ({ ...s, brightness: Number(e.target.value) }))
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">
                    Contrast ({state.contrast.toFixed(1)})
                  </label>
                  <input
                    type="range"
                    min={0.5}
                    max={2.5}
                    step={0.1}
                    value={state.contrast}
                    onChange={(e) =>
                      pushState((s) => ({ ...s, contrast: Number(e.target.value) }))
                    }
                    className="w-full"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">
                    Ink Thickness ({state.inkThickness > 0 ? `+${state.inkThickness}` : state.inkThickness})
                  </label>
                  <input
                    type="range"
                    min={-2}
                    max={3}
                    step={1}
                    value={state.inkThickness}
                    onChange={(e) =>
                      pushState((s) => ({ ...s, inkThickness: Number(e.target.value) }))
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">Ink Color</label>
                  <input
                    type="color"
                    value={state.inkColour}
                    disabled={!state.grayscale}
                    onChange={(e) => pushState((s) => ({ ...s, inkColour: e.target.value }))}
                    className="w-full h-8 rounded border border-border cursor-pointer"
                  />
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={state.autoThreshold}
                    onChange={(e) =>
                      pushState((s) => ({ ...s, autoThreshold: e.target.checked }))
                    }
                  />
                  Auto Otsu threshold (adaptive for light/dark scans)
                </label>
                {!state.autoThreshold && (
                  <input
                    type="range"
                    min={20}
                    max={240}
                    value={state.threshold}
                    onChange={(e) =>
                      pushState((s) => ({ ...s, threshold: Number(e.target.value) }))
                    }
                    className="w-full"
                  />
                )}
                <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={state.noiseReduction}
                    onChange={(e) =>
                      pushState((s) => ({ ...s, noiseReduction: e.target.checked }))
                    }
                  />
                  Noise reduction (despeckle scan)
                </label>
                <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={state.autoTrim}
                    onChange={(e) => pushState((s) => ({ ...s, autoTrim: e.target.checked }))}
                  />
                  Auto-trim blank margins ({state.trimMarginPx}px padding)
                </label>
              </div>
            </section>

            {/* Background Tools */}
            <section className="rounded-xl border border-border bg-card p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Layers className="w-4 h-4 text-primary" />
                <span>Background &amp; Export</span>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { id: 'white', label: 'White' },
                  { id: 'transparent', label: 'Transparent' },
                  { id: 'light-blue', label: 'Light Blue' },
                  { id: 'custom', label: 'Custom' },
                ].map((bg) => (
                  <button
                    key={bg.id}
                    onClick={() =>
                      pushState((s) => ({
                        ...s,
                        backgroundMode: bg.id as SignatureBackgroundMode,
                      }))
                    }
                    className={cn(
                      'px-2 py-1.5 rounded-md border text-[11px] font-medium cursor-pointer',
                      state.backgroundMode === bg.id
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {bg.label}
                  </button>
                ))}
              </div>

              {state.backgroundMode === 'custom' && (
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">
                    Custom Background Color
                  </label>
                  <input
                    type="color"
                    value={state.customBackgroundColour}
                    onChange={(e) =>
                      pushState((s) => ({ ...s, customBackgroundColour: e.target.value }))
                    }
                    className="w-full h-8 rounded border border-border cursor-pointer"
                  />
                </div>
              )}

              <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={state.offlineSegmentation}
                  onChange={(e) =>
                    pushState((s) => ({ ...s, offlineSegmentation: e.target.checked }))
                  }
                />
                Use offline uniform-background segmentation
              </label>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">Width (px)</label>
                  <input
                    type="number"
                    placeholder="Auto"
                    value={state.widthPx}
                    onChange={(e) => pushState((s) => ({ ...s, widthPx: e.target.value }))}
                    className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">Height (px)</label>
                  <input
                    type="number"
                    placeholder="Auto"
                    value={state.heightPx}
                    onChange={(e) => pushState((s) => ({ ...s, heightPx: e.target.value }))}
                    className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">Target KB</label>
                  <input
                    type="number"
                    placeholder="Optional"
                    value={state.targetKb}
                    onChange={(e) => pushState((s) => ({ ...s, targetKb: e.target.value }))}
                    className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  onClick={() => renderPreview(sourceInfo.path, state)}
                  disabled={isProcessing}
                  className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-md border border-border text-sm font-medium hover:bg-muted disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={cn('w-4 h-4', isProcessing && 'animate-spin')} />
                  Preview
                </button>
                <button
                  onClick={handleExport}
                  disabled={isProcessing}
                  className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Export
                </button>
              </div>
            </section>
          </div>

          {/* Previews */}
          <div className="col-span-12 lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-border bg-card p-4 flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold">Before</span>
                <span className="text-[11px] font-mono text-muted-foreground">
                  {sourceInfo.effectiveWidthPx}×{sourceInfo.effectiveHeightPx}px
                </span>
              </div>
              <div className="flex-1 min-h-[260px] rounded-lg bg-muted/40 flex items-center justify-center p-2 overflow-hidden">
                {sourcePreviewUrl && (
                  <img
                    src={sourcePreviewUrl}
                    alt="Original signature"
                    className="max-h-[340px] max-w-full object-contain"
                  />
                )}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card p-4 flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold">After</span>
                {previewResult && (
                  <span className="text-[11px] font-mono text-primary">
                    {previewResult.widthPx}×{previewResult.heightPx}px ·{' '}
                    {(previewResult.fileSizeBytes / 1024).toFixed(1)} KB
                  </span>
                )}
              </div>
              <div
                className="flex-1 min-h-[260px] rounded-lg flex items-center justify-center p-2 overflow-hidden"
                style={{
                  backgroundImage:
                    'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
                  backgroundSize: '16px 16px',
                  backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                }}
              >
                {previewResult?.previewDataUrl && (
                  <img
                    src={previewResult.previewDataUrl}
                    alt="Processed signature"
                    className="max-h-[340px] max-w-full object-contain"
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

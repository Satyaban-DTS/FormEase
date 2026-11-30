import { useState, useCallback, useEffect } from 'react'
import {
  Camera,
  Undo2,
  Redo2,
  RotateCcw,
  Download,
  RefreshCw,
  Upload,
  Frame,
  Type,
  Sliders,
} from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '../stores/app.store'
import type { ImageInspectResult } from '@shared/types/image.types'
import type {
  PhotoBorderConfig,
  PhotoNameDobConfig,
  PhotoStudioResult,
  PhotoFontFamily,
  PhotoFontWeight,
  PhotoTextAlign,
  PhotoTextPosition,
} from '@shared/types/photoStudio.types'
import { cn } from '../lib/utils'

interface PhotoStudioEditState {
  rotateDeg: number
  cropEnabled: boolean
  cropLeft: number
  cropTop: number
  cropWidth: number
  cropHeight: number
  targetWidthPx: number
  targetHeightPx: number
  exactFinalDimensions: boolean
  backgroundColour: string
  border: PhotoBorderConfig
  nameDob: PhotoNameDobConfig
  format: 'jpeg' | 'png'
  quality: number
  dpi: number
}

const DEFAULT_EDIT_STATE: PhotoStudioEditState = {
  rotateDeg: 0,
  cropEnabled: false,
  cropLeft: 0,
  cropTop: 0,
  cropWidth: 413,
  cropHeight: 531,
  targetWidthPx: 413,
  targetHeightPx: 531,
  exactFinalDimensions: true,
  backgroundColour: '#FFFFFF',
  border: {
    outerThicknessPx: 2,
    outerColour: '#000000',
    innerThicknessPx: 0,
    innerColour: '#FFFFFF',
    paddingTopPx: 0,
    paddingRightPx: 0,
    paddingBottomPx: 0,
    paddingLeftPx: 0,
    backgroundColour: '#FFFFFF',
  },
  nameDob: {
    enabled: true,
    candidateName: '',
    dob: '',
    fontFamily: 'auto',
    fontSizePt: 12,
    fontWeight: 'bold',
    textColour: '#000000',
    align: 'center',
    position: 'below-image',
    stripEnabled: true,
    stripColour: '#FFFFFF',
    stripOpacity: 1,
    lineSpacing: 1.2,
    paddingPx: 8,
    autoFit: true,
  },
  format: 'jpeg',
  quality: 92,
  dpi: 300,
}

export function PhotoStudio() {
  const [sourceInfo, setSourceInfo] = useState<ImageInspectResult | null>(null)
  const [history, setHistory] = useState<PhotoStudioEditState[]>([DEFAULT_EDIT_STATE])
  const [historyIndex, setHistoryIndex] = useState<number>(0)
  const [activeTab, setActiveTab] = useState<'image' | 'border' | 'namedob'>('namedob')
  const [previewResult, setPreviewResult] = useState<PhotoStudioResult | null>(null)
  const [isProcessing, setIsProcessing] = useState<boolean>(false)
  const [isDragging, setIsDragging] = useState<boolean>(false)
  const { activePreset } = useAppStore()

  useEffect(() => {
    const p = activePreset?.config.photo
    if (!p?.enabled) return
    const toPx = (v: number) =>
      p.unit === 'px' ? Math.round(v) : p.unit === 'mm' ? Math.round((v / 25.4) * p.dpi) : Math.round(v * p.dpi)
    setHistory((prev) => {
      const base = prev[0]
      return [
        {
          ...base,
          targetWidthPx: toPx(p.width),
          targetHeightPx: toPx(p.height),
          dpi: p.dpi,
          backgroundColour: p.backgroundColour,
          border: {
            ...base.border,
            outerThicknessPx: p.borderThicknessPx,
            outerColour: p.borderColour,
            backgroundColour: p.backgroundColour,
          },
          nameDob: {
            ...base.nameDob,
            enabled: p.requireNameDob,
            position: p.nameDobPosition,
          },
        },
      ]
    })
    setHistoryIndex(0)
  }, [activePreset])

  const state = history[historyIndex]

  const pushState = useCallback(
    (updater: (prev: PhotoStudioEditState) => PhotoStudioEditState) => {
      setHistory((prevHistory) => {
        const current = prevHistory[historyIndex]
        const next = updater(current)
        const sliced = prevHistory.slice(0, historyIndex + 1)
        const updated = [...sliced, next].slice(-30) // max 30 undo steps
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

  const handleReset = () => {
    if (!sourceInfo) return
    const resetState: PhotoStudioEditState = {
      ...DEFAULT_EDIT_STATE,
      cropWidth: sourceInfo.effectiveWidthPx,
      cropHeight: sourceInfo.effectiveHeightPx,
    }
    setHistory([resetState])
    setHistoryIndex(0)
  }

  // Keyboard shortcuts Ctrl+Z / Ctrl+Y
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

  const renderPreview = useCallback(
    async (srcPath: string, editState: PhotoStudioEditState) => {
      setIsProcessing(true)
      try {
        const res = await window.api.image.renderPhotoStudio({
          sourcePath: srcPath,
          autoOrient: true,
          rotateDeg: editState.rotateDeg,
          crop: editState.cropEnabled
            ? {
                left: editState.cropLeft,
                top: editState.cropTop,
                width: editState.cropWidth,
                height: editState.cropHeight,
              }
            : undefined,
          targetWidthPx: editState.targetWidthPx,
          targetHeightPx: editState.targetHeightPx,
          exactFinalDimensions: editState.exactFinalDimensions,
          backgroundColour: editState.backgroundColour,
          border: editState.border,
          nameDob: editState.nameDob,
          format: editState.format,
          quality: editState.quality,
          dpi: editState.dpi,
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
    },
    [],
  )

  const loadFile = useCallback(
    async (filePath: string) => {
      const inspectRes = await window.api.image.inspect(filePath)
      if (!inspectRes.ok || !inspectRes.data) {
        toast.error(inspectRes.error ?? 'Failed to inspect image')
        return
      }
      const info = inspectRes.data
      setSourceInfo(info)
      const initial: PhotoStudioEditState = {
        ...DEFAULT_EDIT_STATE,
        cropWidth: info.effectiveWidthPx,
        cropHeight: info.effectiveHeightPx,
      }
      setHistory([initial])
      setHistoryIndex(0)
      await renderPreview(info.path, initial)
    },
    [renderPreview],
  )

  const handleBrowse = async () => {
    const res = await window.api.dialog.openFile({
      title: 'Select Photo',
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
    const baseName = sourceInfo.name.replace(/\.[^.]+$/, '')
    const ext = state.format === 'jpeg' ? 'jpg' : 'png'
    const saveRes = await window.api.dialog.saveFile({
      title: 'Export Photo',
      defaultName: `${baseName}-studio.${ext}`,
      filters: [{ name: state.format.toUpperCase(), extensions: [ext] }],
    })
    const outPath = saveRes.data?.path
    if (!saveRes.ok || !outPath) return

    setIsProcessing(true)
    try {
      const res = await window.api.image.renderPhotoStudio({
        sourcePath: sourceInfo.path,
        outputPath: outPath,
        autoOrient: true,
        rotateDeg: state.rotateDeg,
        crop: state.cropEnabled
          ? {
              left: state.cropLeft,
              top: state.cropTop,
              width: state.cropWidth,
              height: state.cropHeight,
            }
          : undefined,
        targetWidthPx: state.targetWidthPx,
        targetHeightPx: state.targetHeightPx,
        exactFinalDimensions: state.exactFinalDimensions,
        backgroundColour: state.backgroundColour,
        border: state.border,
        nameDob: state.nameDob,
        format: state.format,
        quality: state.quality,
        dpi: state.dpi,
        previewOnly: false,
      })
      if (!res.ok || !res.data) {
        toast.error(res.error ?? 'Export failed')
        return
      }
      toast.success(
        `Exported ${res.data.widthPx}×${res.data.heightPx}px (${(res.data.fileSizeBytes / 1024).toFixed(1)} KB)`,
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
          <div className="w-16 h-16 rounded-2xl bg-orange-500/10 text-orange-500 flex items-center justify-center mb-4">
            <Camera className="w-8 h-8" />
          </div>
          <h2 className="text-lg font-semibold mb-1">Photo Editing Studio</h2>
          <p className="text-sm text-muted-foreground mb-6">
            Add borders, padding, and English/Bengali/Hindi Name &amp; DOB strips with bundled
            Indic-script fonts.
          </p>
          <button
            onClick={handleBrowse}
            className="px-4 py-2 rounded-md bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 cursor-pointer flex items-center gap-2"
          >
            <Upload className="w-4 h-4" />
            Select Photo
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-12 gap-6">
          {/* Left Controls */}
          <div className="col-span-12 lg:col-span-5 space-y-4">
            {/* Toolbar: Undo/Redo/Reset */}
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
                  onClick={handleReset}
                  title="Reset edits"
                  className="p-1.5 rounded hover:bg-muted cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
              <button
                onClick={handleBrowse}
                className="text-xs text-primary hover:underline cursor-pointer"
              >
                Change photo
              </button>
            </div>

            {/* Tabs */}
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
              {[
                { id: 'namedob', label: 'Name & DOB', icon: Type },
                { id: 'border', label: 'Border', icon: Frame },
                { id: 'image', label: 'Image', icon: Sliders },
              ].map((t) => {
                const Icon = t.icon
                return (
                  <button
                    key={t.id}
                    onClick={() => setActiveTab(t.id as 'image' | 'border' | 'namedob')}
                    className={cn(
                      'flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors',
                      activeTab === t.id
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {t.label}
                  </button>
                )
              })}
            </div>

            {/* Tab Content */}
            <section className="rounded-xl border border-border bg-card p-4 space-y-3">
              {activeTab === 'namedob' && (
                <>
                  <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={state.nameDob.enabled}
                      onChange={(e) =>
                        pushState((s) => ({
                          ...s,
                          nameDob: { ...s.nameDob, enabled: e.target.checked },
                        }))
                      }
                    />
                    Enable Name &amp; DOB Strip
                  </label>

                  <div>
                    <label className="text-xs text-muted-foreground block mb-1">
                      Candidate Name (English / বাংলা / हिन्दी)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. সত্যবান মণ্ডল / राजेश कुमार"
                      value={state.nameDob.candidateName}
                      onChange={(e) =>
                        pushState((s) => ({
                          ...s,
                          nameDob: { ...s.nameDob, candidateName: e.target.value },
                        }))
                      }
                      className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm"
                    />
                  </div>

                  <div>
                    <label className="text-xs text-muted-foreground block mb-1">
                      Date of Birth
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. DOB: 15-08-2001"
                      value={state.nameDob.dob}
                      onChange={(e) =>
                        pushState((s) => ({
                          ...s,
                          nameDob: { ...s.nameDob, dob: e.target.value },
                        }))
                      }
                      className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs text-muted-foreground block mb-1">
                        Bundled Font
                      </label>
                      <select
                        value={state.nameDob.fontFamily}
                        onChange={(e) =>
                          pushState((s) => ({
                            ...s,
                            nameDob: {
                              ...s.nameDob,
                              fontFamily: e.target.value as PhotoFontFamily,
                            },
                          }))
                        }
                        className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
                      >
                        <option value="auto">Auto (Script-aware)</option>
                        <option value="Noto Sans">Noto Sans (Latin)</option>
                        <option value="Noto Sans Bengali">Noto Sans Bengali</option>
                        <option value="Noto Sans Devanagari">Noto Sans Devanagari</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground block mb-1">Weight</label>
                      <select
                        value={state.nameDob.fontWeight}
                        onChange={(e) =>
                          pushState((s) => ({
                            ...s,
                            nameDob: {
                              ...s.nameDob,
                              fontWeight: e.target.value as PhotoFontWeight,
                            },
                          }))
                        }
                        className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
                      >
                        <option value="bold">Bold</option>
                        <option value="normal">Regular</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="text-xs text-muted-foreground block mb-1">Size (pt)</label>
                      <input
                        type="number"
                        min={5}
                        max={72}
                        value={state.nameDob.fontSizePt}
                        onChange={(e) =>
                          pushState((s) => ({
                            ...s,
                            nameDob: { ...s.nameDob, fontSizePt: Number(e.target.value) },
                          }))
                        }
                        className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground block mb-1">Align</label>
                      <select
                        value={state.nameDob.align}
                        onChange={(e) =>
                          pushState((s) => ({
                            ...s,
                            nameDob: { ...s.nameDob, align: e.target.value as PhotoTextAlign },
                          }))
                        }
                        className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
                      >
                        <option value="center">Center</option>
                        <option value="left">Left</option>
                        <option value="right">Right</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground block mb-1">Position</label>
                      <select
                        value={state.nameDob.position}
                        onChange={(e) =>
                          pushState((s) => ({
                            ...s,
                            nameDob: {
                              ...s.nameDob,
                              position: e.target.value as PhotoTextPosition,
                            },
                          }))
                        }
                        className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
                      >
                        <option value="below-image">Below Photo</option>
                        <option value="overlay-bottom">Overlay Bottom</option>
                        <option value="overlay-top">Overlay Top</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="text-xs text-muted-foreground block mb-1">Text Color</label>
                      <input
                        type="color"
                        value={state.nameDob.textColour}
                        onChange={(e) =>
                          pushState((s) => ({
                            ...s,
                            nameDob: { ...s.nameDob, textColour: e.target.value },
                          }))
                        }
                        className="w-full h-8 rounded border border-border cursor-pointer"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground block mb-1">
                        Strip Color
                      </label>
                      <input
                        type="color"
                        value={state.nameDob.stripColour}
                        onChange={(e) =>
                          pushState((s) => ({
                            ...s,
                            nameDob: { ...s.nameDob, stripColour: e.target.value },
                          }))
                        }
                        className="w-full h-8 rounded border border-border cursor-pointer"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground block mb-1">
                        Padding (px)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={60}
                        value={state.nameDob.paddingPx}
                        onChange={(e) =>
                          pushState((s) => ({
                            ...s,
                            nameDob: { ...s.nameDob, paddingPx: Number(e.target.value) },
                          }))
                        }
                        className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs font-mono"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={state.nameDob.autoFit}
                      onChange={(e) =>
                        pushState((s) => ({
                          ...s,
                          nameDob: { ...s.nameDob, autoFit: e.target.checked },
                        }))
                      }
                    />
                    Auto-fit long names &amp; dates cleanly inside frame
                  </label>
                </>
              )}

              {activeTab === 'border' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-muted-foreground block mb-1">
                        Outer Border (px)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={state.border.outerThicknessPx}
                        onChange={(e) =>
                          pushState((s) => ({
                            ...s,
                            border: { ...s.border, outerThicknessPx: Number(e.target.value) },
                          }))
                        }
                        className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground block mb-1">
                        Outer Color
                      </label>
                      <input
                        type="color"
                        value={state.border.outerColour}
                        onChange={(e) =>
                          pushState((s) => ({
                            ...s,
                            border: { ...s.border, outerColour: e.target.value },
                          }))
                        }
                        className="w-full h-8 rounded border border-border cursor-pointer"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground block mb-1">
                        Inner Border (px)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={state.border.innerThicknessPx}
                        onChange={(e) =>
                          pushState((s) => ({
                            ...s,
                            border: { ...s.border, innerThicknessPx: Number(e.target.value) },
                          }))
                        }
                        className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground block mb-1">
                        Inner Color
                      </label>
                      <input
                        type="color"
                        value={state.border.innerColour}
                        onChange={(e) =>
                          pushState((s) => ({
                            ...s,
                            border: { ...s.border, innerColour: e.target.value },
                          }))
                        }
                        className="w-full h-8 rounded border border-border cursor-pointer"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-2 pt-1">
                    {(['paddingTopPx', 'paddingRightPx', 'paddingBottomPx', 'paddingLeftPx'] as const).map(
                      (side) => (
                        <div key={side}>
                          <label className="text-[11px] text-muted-foreground block mb-1">
                            {side.replace('padding', '').replace('Px', '')}
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={200}
                            value={state.border[side]}
                            onChange={(e) =>
                              pushState((s) => ({
                                ...s,
                                border: { ...s.border, [side]: Number(e.target.value) },
                              }))
                            }
                            className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs font-mono"
                          />
                        </div>
                      ),
                    )}
                  </div>
                </>
              )}

              {activeTab === 'image' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-muted-foreground block mb-1">
                        Final Width (px)
                      </label>
                      <input
                        type="number"
                        min={50}
                        max={8000}
                        value={state.targetWidthPx}
                        onChange={(e) =>
                          pushState((s) => ({ ...s, targetWidthPx: Number(e.target.value) }))
                        }
                        className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground block mb-1">
                        Final Height (px)
                      </label>
                      <input
                        type="number"
                        min={50}
                        max={8000}
                        value={state.targetHeightPx}
                        onChange={(e) =>
                          pushState((s) => ({ ...s, targetHeightPx: Number(e.target.value) }))
                        }
                        className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs font-mono"
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={state.exactFinalDimensions}
                      onChange={(e) =>
                        pushState((s) => ({ ...s, exactFinalDimensions: e.target.checked }))
                      }
                    />
                    Enforce exact final dimensions (including borders &amp; text strip)
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-muted-foreground block mb-1">
                        Rotate (deg)
                      </label>
                      <input
                        type="number"
                        min={-180}
                        max={180}
                        value={state.rotateDeg}
                        onChange={(e) =>
                          pushState((s) => ({ ...s, rotateDeg: Number(e.target.value) }))
                        }
                        className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground block mb-1">
                        Background Color
                      </label>
                      <input
                        type="color"
                        value={state.backgroundColour}
                        onChange={(e) =>
                          pushState((s) => ({
                            ...s,
                            backgroundColour: e.target.value,
                            border: { ...s.border, backgroundColour: e.target.value },
                          }))
                        }
                        className="w-full h-8 rounded border border-border cursor-pointer"
                      />
                    </div>
                  </div>
                </>
              )}
            </section>

            {/* Export & Render Actions */}
            <section className="rounded-xl border border-border bg-card p-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">Format</label>
                  <select
                    value={state.format}
                    onChange={(e) =>
                      pushState((s) => ({ ...s, format: e.target.value as 'jpeg' | 'png' }))
                    }
                    className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
                  >
                    <option value="jpeg">JPEG</option>
                    <option value="png">PNG</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">
                    Quality ({state.quality}%)
                  </label>
                  <input
                    type="range"
                    min={1}
                    max={100}
                    disabled={state.format === 'png'}
                    value={state.quality}
                    onChange={(e) =>
                      pushState((s) => ({ ...s, quality: Number(e.target.value) }))
                    }
                    className="w-full mt-2"
                  />
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => renderPreview(sourceInfo.path, state)}
                  disabled={isProcessing}
                  className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-md border border-border text-sm font-medium hover:bg-muted disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={cn('w-4 h-4', isProcessing && 'animate-spin')} />
                  Render Preview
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

          {/* Right Live Preview */}
          <div className="col-span-12 lg:col-span-7 rounded-xl border border-border bg-card p-4 flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold">
                Exact Output Preview (Bundled Noto + Pango/HarfBuzz)
              </span>
              {previewResult && (
                <span className="text-[11px] font-mono text-primary">
                  {previewResult.widthPx}×{previewResult.heightPx}px ·{' '}
                  {(previewResult.fileSizeBytes / 1024).toFixed(1)} KB · {previewResult.fontUsed} (
                  {previewResult.fontSizeUsedPt}pt)
                </span>
              )}
            </div>
            <div className="flex-1 min-h-[420px] rounded-lg bg-muted/40 flex items-center justify-center p-4 overflow-hidden">
              {previewResult?.previewDataUrl ? (
                <img
                  src={previewResult.previewDataUrl}
                  alt="Photo Studio Preview"
                  className="max-h-[500px] max-w-full object-contain shadow-md"
                />
              ) : (
                <p className="text-xs text-muted-foreground">Rendering preview…</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

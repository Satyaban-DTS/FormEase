import { useState, useCallback, useRef, useEffect } from 'react'
import { useAppStore } from '../stores/app.store'
import {
  Upload,
  Lock,
  Unlock,
  RotateCw,
  FlipHorizontal2,
  FlipVertical2,
  Download,
  RefreshCw,
  X,
  Image as ImageIcon,
  FileText as FileInfoIcon,
  Sliders,
  Sparkles,
} from 'lucide-react'
import { toast } from 'sonner'
import type {
  ImageInspectResult,
  ImageProcessResult,
  ImageUnit,
  ImageFormat,
  ResampleKernel,
} from '@shared/types/image.types'
import { cn } from '../lib/utils'

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function pxToUnit(px: number, unit: ImageUnit, dpi: number): number {
  if (unit === 'px') return px
  if (unit === 'mm') return Number(((px / dpi) * 25.4).toFixed(1))
  if (unit === 'inch') return Number((px / dpi).toFixed(2))
  return 100
}

export function ImageResize() {
  const [sourceInfo, setSourceInfo] = useState<ImageInspectResult | null>(null)
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string | null>(null)
  const [outputPreview, setOutputPreview] = useState<ImageProcessResult | null>(null)

  const [unit, setUnit] = useState<ImageUnit>('px')
  const [widthVal, setWidthVal] = useState<number>(413)
  const [heightVal, setHeightVal] = useState<number>(531)
  const [percentVal, setPercentVal] = useState<number>(100)
  const [aspectLocked, setAspectLocked] = useState<boolean>(true)
  const [dpi, setDpi] = useState<number>(300)
  const [kernel, setKernel] = useState<ResampleKernel>('lanczos3')

  const [autoOrient, setAutoOrient] = useState<boolean>(true)
  const [rotateDeg, setRotateDeg] = useState<number>(0)
  const [flipH, setFlipH] = useState<boolean>(false)
  const [flipV, setFlipV] = useState<boolean>(false)
  const [grayscale, setGrayscale] = useState<boolean>(false)

  const [format, setFormat] = useState<ImageFormat>('jpeg')
  const [quality, setQuality] = useState<number>(90)

  const [isDragging, setIsDragging] = useState<boolean>(false)
  const [isProcessing, setIsProcessing] = useState<boolean>(false)
  const activeJobIdRef = useRef<string | null>(null)
  const { activePreset } = useAppStore()

  useEffect(() => {
    const p = activePreset?.config.photo
    if (!p?.enabled) return
    setUnit(p.unit)
    setWidthVal(p.width)
    setHeightVal(p.height)
    setDpi(p.dpi)
    if (p.formats[0]) setFormat(p.formats[0])
  }, [activePreset])

  const loadImageFile = useCallback(async (filePath: string) => {
    try {
      const inspectRes = await window.api.image.inspect(filePath)
      if (!inspectRes.ok || !inspectRes.data) {
        toast.error(inspectRes.error ?? 'Failed to inspect image')
        return
      }
      const info = inspectRes.data
      setSourceInfo(info)
      setUnit('px')
      setWidthVal(info.effectiveWidthPx)
      setHeightVal(info.effectiveHeightPx)
      setPercentVal(100)
      setDpi(info.dpi || 300)
      setRotateDeg(0)
      setFlipH(false)
      setFlipV(false)
      setGrayscale(false)
      setOutputPreview(null)

      const previewRes = await window.api.image.previewDataUrl(filePath)
      if (previewRes.ok && previewRes.data) {
        setSourcePreviewUrl(previewRes.data.dataUrl)
      }
      toast.success(`Loaded ${info.name}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load image')
    }
  }, [])

  const handleBrowse = async () => {
    const res = await window.api.dialog.openFile({
      title: 'Select Image',
      filters: [
        { name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'tiff', 'tif', 'bmp'] },
      ],
      multiSelect: false,
    })
    if (res.ok && res.data?.paths?.[0]) {
      await loadImageFile(res.data.paths[0])
    }
  }

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    const file = e.dataTransfer.files?.[0]
    if (!file) return
    const filePath = window.api.image.getPathForFile(file)
    if (!filePath) {
      toast.error('Could not resolve dropped file path')
      return
    }
    await loadImageFile(filePath)
  }

  const handleUnitChange = (nextUnit: ImageUnit) => {
    if (sourceInfo && nextUnit !== 'percent') {
      setWidthVal(pxToUnit(sourceInfo.effectiveWidthPx, nextUnit, dpi))
      setHeightVal(pxToUnit(sourceInfo.effectiveHeightPx, nextUnit, dpi))
    }
    setUnit(nextUnit)
  }

  const handleWidthChange = (val: number) => {
    const clean = Math.max(0.1, val)
    setWidthVal(clean)
    if (aspectLocked && sourceInfo) {
      const aspect = sourceInfo.effectiveWidthPx / sourceInfo.effectiveHeightPx
      const decimals = unit === 'px' ? 0 : unit === 'mm' ? 1 : 2
      setHeightVal(Number((clean / aspect).toFixed(decimals)))
    }
  }

  const handleHeightChange = (val: number) => {
    const clean = Math.max(0.1, val)
    setHeightVal(clean)
    if (aspectLocked && sourceInfo) {
      const aspect = sourceInfo.effectiveWidthPx / sourceInfo.effectiveHeightPx
      const decimals = unit === 'px' ? 0 : unit === 'mm' ? 1 : 2
      setWidthVal(Number((clean * aspect).toFixed(decimals)))
    }
  }

  const buildRequest = (previewOnly: boolean, outputPath?: string) => {
    const jobId = crypto.randomUUID()
    activeJobIdRef.current = jobId
    return {
      jobId,
      sourcePath: sourceInfo!.path,
      outputPath,
      autoOrient,
      rotateDeg,
      flipH,
      flipV,
      grayscale,
      dpi,
      format,
      quality,
      previewOnly,
      resize: {
        mode: unit,
        width: unit === 'percent' ? undefined : widthVal,
        height: unit === 'percent' ? undefined : heightVal,
        percent: unit === 'percent' ? percentVal : undefined,
        dpi,
        maintainAspect: aspectLocked,
        kernel,
        fit: aspectLocked ? 'inside' : 'fill',
      },
    }
  }

  const handleGeneratePreview = useCallback(async () => {
    if (!sourceInfo) return
    setIsProcessing(true)
    try {
      const req = buildRequest(true)
      const res = await window.api.image.process(req)
      if (!res.ok || !res.data) {
        if (res.code !== 'CANCELLED') {
          toast.error(res.error ?? 'Preview generation failed')
        }
        return
      }
      setOutputPreview(res.data)
    } finally {
      activeJobIdRef.current = null
      setIsProcessing(false)
    }
  }, [
    sourceInfo,
    unit,
    widthVal,
    heightVal,
    percentVal,
    dpi,
    aspectLocked,
    rotateDeg,
    flipH,
    flipV,
    grayscale,
    format,
    quality,
    kernel,
  ])

  useEffect(() => {
    if (!sourceInfo) return
    const timer = setTimeout(() => {
      void handleGeneratePreview()
    }, 300)
    return () => clearTimeout(timer)
  }, [sourceInfo, handleGeneratePreview])

  const handleExport = async () => {
    if (!sourceInfo) return
    const baseName = sourceInfo.name.replace(/\.[^.]+$/, '')
    const ext = format === 'jpeg' ? 'jpg' : format
    const saveRes = await window.api.dialog.saveFile({
      title: 'Export Resized Image',
      defaultName: `${baseName}-resized.${ext}`,
      filters: [{ name: format.toUpperCase(), extensions: [ext] }],
    })
    const outPath = saveRes.data?.path
    if (!saveRes.ok || !outPath) return

    setIsProcessing(true)
    try {
      const req = buildRequest(false, outPath)
      const res = await window.api.image.process(req)
      if (!res.ok || !res.data) {
        if (res.code !== 'CANCELLED') {
          toast.error(res.error ?? 'Export failed')
        }
        return
      }
      setOutputPreview(res.data)
      toast.success(
        `Exported ${res.data.widthPx}×${res.data.heightPx}px (${formatBytes(res.data.fileSizeBytes)})`,
      )
    } finally {
      activeJobIdRef.current = null
      setIsProcessing(false)
    }
  }

  const handleCancel = async () => {
    if (activeJobIdRef.current) {
      await window.api.image.cancel(activeJobIdRef.current)
      activeJobIdRef.current = null
      setIsProcessing(false)
      toast.info('Processing cancelled')
    }
  }

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Drop Zone / Header */}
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
          <div className="w-16 h-16 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mb-4">
            <Upload className="w-8 h-8" />
          </div>
          <h2 className="text-lg font-semibold mb-1">Drop an image to begin</h2>
          <p className="text-sm text-muted-foreground mb-6">
            Supports JPEG, PNG, WebP, TIFF, and BMP. Your original file is never modified.
          </p>
          <button
            onClick={handleBrowse}
            className="px-4 py-2 rounded-md bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors cursor-pointer"
          >
            Browse Image
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-12 gap-6">
          {/* Left Column: Controls */}
          <div className="col-span-12 lg:col-span-5 space-y-4">
            {/* File Information */}
            <section className="rounded-xl border border-border bg-card p-4 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <FileInfoIcon className="w-4 h-4 text-primary" />
                  <span>File Information</span>
                </div>
                <button
                  onClick={handleBrowse}
                  className="text-xs text-primary hover:underline cursor-pointer"
                >
                  Change file
                </button>
              </div>
              <div className="grid grid-cols-2 gap-y-1 text-xs pt-1">
                <span className="text-muted-foreground">Name</span>
                <span className="font-medium truncate text-right" title={sourceInfo.name}>
                  {sourceInfo.name}
                </span>
                <span className="text-muted-foreground">Dimensions</span>
                <span className="font-mono text-right">
                  {sourceInfo.effectiveWidthPx} × {sourceInfo.effectiveHeightPx} px
                </span>
                <span className="text-muted-foreground">Format / DPI</span>
                <span className="font-mono text-right">
                  {sourceInfo.format.toUpperCase()} · {sourceInfo.dpi} DPI
                </span>
                <span className="text-muted-foreground">File Size</span>
                <span className="font-mono text-right">
                  {formatBytes(sourceInfo.fileSizeBytes)}
                </span>
              </div>
            </section>

            {/* Dimensions & Units */}
            <section className="rounded-xl border border-border bg-card p-4 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Sliders className="w-4 h-4 text-primary" />
                  <span>Resize Dimensions</span>
                </div>
                <select
                  value={unit}
                  onChange={(e) => handleUnitChange(e.target.value as ImageUnit)}
                  className="text-xs rounded-md border border-border bg-background px-2 py-1"
                >
                  <option value="px">Pixels (px)</option>
                  <option value="mm">Millimetres (mm)</option>
                  <option value="inch">Inches (in)</option>
                  <option value="percent">Percentage (%)</option>
                </select>
              </div>

              {unit === 'percent' ? (
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">
                    Scale Percentage (%)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={percentVal}
                    onChange={(e) => setPercentVal(Number(e.target.value))}
                    className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm font-mono"
                  />
                </div>
              ) : (
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <label className="text-xs text-muted-foreground block mb-1">
                      Width ({unit})
                    </label>
                    <input
                      type="number"
                      step={unit === 'px' ? 1 : 0.1}
                      min={0.1}
                      value={widthVal}
                      onChange={(e) => handleWidthChange(Number(e.target.value))}
                      className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm font-mono"
                    />
                  </div>
                  <button
                    onClick={() => setAspectLocked((v) => !v)}
                    title={aspectLocked ? 'Unlock aspect ratio' : 'Lock aspect ratio'}
                    className={cn(
                      'p-2 rounded-md border border-border cursor-pointer transition-colors',
                      aspectLocked
                        ? 'bg-primary/10 text-primary border-primary/40'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {aspectLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                  </button>
                  <div className="flex-1">
                    <label className="text-xs text-muted-foreground block mb-1">
                      Height ({unit})
                    </label>
                    <input
                      type="number"
                      step={unit === 'px' ? 1 : 0.1}
                      min={0.1}
                      value={heightVal}
                      onChange={(e) => handleHeightChange(Number(e.target.value))}
                      className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm font-mono"
                    />
                  </div>
                </div>
              )}

              {/* DPI & Kernel */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">DPI Metadata</label>
                  <input
                    type="number"
                    min={72}
                    max={1200}
                    value={dpi}
                    onChange={(e) => setDpi(Number(e.target.value))}
                    className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">Resampling</label>
                  <select
                    value={kernel}
                    onChange={(e) => setKernel(e.target.value as ResampleKernel)}
                    className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
                  >
                    <option value="lanczos3">Lanczos3 (Best)</option>
                    <option value="lanczos2">Lanczos2</option>
                    <option value="mitchell">Mitchell</option>
                    <option value="cubic">Bicubic</option>
                    <option value="nearest">Nearest</option>
                  </select>
                </div>
              </div>

              {/* Transforms */}
              <div className="pt-1 flex flex-wrap gap-2">
                <button
                  onClick={() => setRotateDeg((d) => (d + 90) % 360)}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border text-xs hover:bg-muted cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  Rotate ({rotateDeg}°)
                </button>
                <button
                  onClick={() => setFlipH((v) => !v)}
                  className={cn(
                    'flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs cursor-pointer',
                    flipH ? 'border-primary bg-primary/10 text-primary' : 'border-border hover:bg-muted',
                  )}
                >
                  <FlipHorizontal2 className="w-3.5 h-3.5" />
                  Flip H
                </button>
                <button
                  onClick={() => setFlipV((v) => !v)}
                  className={cn(
                    'flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs cursor-pointer',
                    flipV ? 'border-primary bg-primary/10 text-primary' : 'border-border hover:bg-muted',
                  )}
                >
                  <FlipVertical2 className="w-3.5 h-3.5" />
                  Flip V
                </button>
                <button
                  onClick={() => setGrayscale((v) => !v)}
                  className={cn(
                    'flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs cursor-pointer',
                    grayscale ? 'border-primary bg-primary/10 text-primary' : 'border-border hover:bg-muted',
                  )}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Grayscale
                </button>
              </div>
              <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoOrient}
                  onChange={(e) => setAutoOrient(e.target.checked)}
                />
                Auto-correct EXIF orientation
              </label>
            </section>

            {/* Export Settings */}
            <section className="rounded-xl border border-border bg-card p-4 space-y-3">
              <h3 className="text-sm font-semibold">Export Settings</h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">Format</label>
                  <select
                    value={format}
                    onChange={(e) => setFormat(e.target.value as ImageFormat)}
                    className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
                  >
                    <option value="jpeg">JPEG</option>
                    <option value="png">PNG</option>
                    <option value="webp">WebP</option>
                    <option value="tiff">TIFF</option>
                    <option value="bmp">BMP</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">
                    Quality ({quality}%)
                  </label>
                  <input
                    type="range"
                    min={1}
                    max={100}
                    value={quality}
                    disabled={format === 'png' || format === 'bmp'}
                    onChange={(e) => setQuality(Number(e.target.value))}
                    className="w-full mt-2"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  onClick={handleGeneratePreview}
                  disabled={isProcessing}
                  className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-md border border-border text-sm font-medium hover:bg-muted disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={cn('w-4 h-4', isProcessing && 'animate-spin')} />
                  Preview Output
                </button>
                {isProcessing ? (
                  <button
                    onClick={handleCancel}
                    className="flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-destructive text-destructive-foreground text-sm font-medium cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                    Cancel
                  </button>
                ) : (
                  <button
                    onClick={handleExport}
                    className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    Export
                  </button>
                )}
              </div>
            </section>
          </div>

          {/* Right Column: Previews */}
          <div className="col-span-12 lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-border bg-card p-4 flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-muted-foreground" />
                  Original
                </span>
                <span className="text-[11px] font-mono text-muted-foreground">
                  {sourceInfo.effectiveWidthPx}×{sourceInfo.effectiveHeightPx} ·{' '}
                  {formatBytes(sourceInfo.fileSizeBytes)}
                </span>
              </div>
              <div className="flex-1 min-h-[260px] rounded-lg bg-muted/40 flex items-center justify-center overflow-hidden p-2">
                {sourcePreviewUrl && (
                  <img
                    src={sourcePreviewUrl}
                    alt="Original"
                    className="max-h-[360px] max-w-full object-contain"
                  />
                )}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card p-4 flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-primary" />
                  Output Preview
                </span>
                {outputPreview && (
                  <span className="text-[11px] font-mono text-primary">
                    {outputPreview.widthPx}×{outputPreview.heightPx} ·{' '}
                    {formatBytes(outputPreview.fileSizeBytes)}
                  </span>
                )}
              </div>
              <div className="flex-1 min-h-[260px] rounded-lg bg-muted/40 flex items-center justify-center overflow-hidden p-2">
                {outputPreview?.previewDataUrl ? (
                  <img
                    src={outputPreview.previewDataUrl}
                    alt="Output Preview"
                    className="max-h-[360px] max-w-full object-contain"
                  />
                ) : (
                  <p className="text-xs text-muted-foreground text-center px-4">
                    Click &ldquo;Preview Output&rdquo; to render and inspect the processed result.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

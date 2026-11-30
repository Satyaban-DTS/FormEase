import { useState, useCallback, useRef, useEffect } from 'react'
import { useAppStore } from '../stores/app.store'
import {
  Upload,
  Archive,
  AlertTriangle,
  CheckCircle2,
  Download,
  RefreshCw,
  X,
  Image as ImageIcon,
  Sliders,
} from 'lucide-react'
import { toast } from 'sonner'
import type {
  ImageInspectResult,
  ImageCompressResult,
  CompressionMode,
  CompressionFormat,
} from '@shared/types/image.types'
import { cn } from '../lib/utils'

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

const TARGET_PRESETS_KB = [
  { label: '20 KB', kb: 20 },
  { label: '50 KB', kb: 50 },
  { label: '100 KB', kb: 100 },
  { label: '200 KB', kb: 200 },
  { label: '500 KB', kb: 500 },
  { label: '1 MB', kb: 1024 },
]

export function ImageCompress() {
  const [sourceInfo, setSourceInfo] = useState<ImageInspectResult | null>(null)
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string | null>(null)
  const [result, setResult] = useState<ImageCompressResult | null>(null)

  const [mode, setMode] = useState<CompressionMode>('maxSize')
  const [format, setFormat] = useState<CompressionFormat>('jpeg')
  const [targetKb, setTargetKb] = useState<number>(100)
  const [quality, setQuality] = useState<number>(85)
  const [minQuality, setMinQuality] = useState<number>(60)
  const [allowDimensionReduction, setAllowDimensionReduction] = useState<boolean>(false)
  const [maxWidthPx, setMaxWidthPx] = useState<string>('')
  const [maxHeightPx, setMaxHeightPx] = useState<string>('')

  const [isDragging, setIsDragging] = useState<boolean>(false)
  const [isProcessing, setIsProcessing] = useState<boolean>(false)
  const activeJobIdRef = useRef<string | null>(null)
  const { activePreset } = useAppStore()

  useEffect(() => {
    const p = activePreset?.config.photo
    if (!p?.enabled) return
    setMode('maxSize')
    setTargetKb(p.maxKb)
    if (p.formats[0]) setFormat(p.formats[0])
  }, [activePreset])

  const loadFile = useCallback(async (filePath: string) => {
    const inspectRes = await window.api.image.inspect(filePath)
    if (!inspectRes.ok || !inspectRes.data) {
      toast.error(inspectRes.error ?? 'Failed to inspect image')
      return
    }
    setSourceInfo(inspectRes.data)
    setResult(null)
    const previewRes = await window.api.image.previewDataUrl(filePath)
    if (previewRes.ok && previewRes.data) {
      setSourcePreviewUrl(previewRes.data.dataUrl)
    }
    toast.success(`Loaded ${inspectRes.data.name}`)
  }, [])

  const handleBrowse = async () => {
    const res = await window.api.dialog.openFile({
      title: 'Select Image to Compress',
      filters: [
        { name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'tiff', 'tif', 'bmp'] },
      ],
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
    if (!filePath) {
      toast.error('Could not resolve dropped file path')
      return
    }
    await loadFile(filePath)
  }

  const buildRequest = (previewOnly: boolean, outputPath?: string) => {
    const jobId = crypto.randomUUID()
    activeJobIdRef.current = jobId
    return {
      jobId,
      sourcePath: sourceInfo!.path,
      outputPath,
      mode,
      format,
      quality,
      minQuality,
      targetKb: mode === 'quality' ? undefined : targetKb,
      maxWidthPx: maxWidthPx ? Number(maxWidthPx) : undefined,
      maxHeightPx: maxHeightPx ? Number(maxHeightPx) : undefined,
      allowDimensionReduction,
      autoOrient: true,
      previewOnly,
    }
  }

  const handleCompressPreview = useCallback(async () => {
    if (!sourceInfo) return
    setIsProcessing(true)
    try {
      const res = await window.api.image.compress(buildRequest(true))
      if (!res.ok || !res.data) {
        if (res.code !== 'CANCELLED') {
          toast.error(res.error ?? 'Compression failed')
        }
        return
      }
      setResult(res.data)
    } finally {
      activeJobIdRef.current = null
      setIsProcessing(false)
    }
  }, [
    sourceInfo,
    mode,
    format,
    quality,
    minQuality,
    targetKb,
    allowDimensionReduction,
    maxWidthPx,
    maxHeightPx,
  ])

  useEffect(() => {
    if (!sourceInfo) return
    const timer = setTimeout(() => {
      void handleCompressPreview()
    }, 350)
    return () => clearTimeout(timer)
  }, [sourceInfo, handleCompressPreview])

  const handleExport = async () => {
    if (!sourceInfo) return
    const baseName = sourceInfo.name.replace(/\.[^.]+$/, '')
    const ext = format === 'jpeg' ? 'jpg' : format
    const saveRes = await window.api.dialog.saveFile({
      title: 'Export Compressed Image',
      defaultName: `${baseName}-compressed.${ext}`,
      filters: [{ name: format.toUpperCase(), extensions: [ext] }],
    })
    const outPath = saveRes.data?.path
    if (!saveRes.ok || !outPath) return

    setIsProcessing(true)
    try {
      const res = await window.api.image.compress(buildRequest(false, outPath))
      if (!res.ok || !res.data) {
        if (res.code !== 'CANCELLED') {
          toast.error(res.error ?? 'Export failed')
        }
        return
      }
      setResult((prev) => ({
        ...res.data!,
        previewDataUrl: prev?.previewDataUrl,
      }))
      if (res.data.targetAchieved) {
        toast.success(`Exported ${formatBytes(res.data.outputSizeBytes)}`)
      } else {
        toast.warning(`Exported ${formatBytes(res.data.outputSizeBytes)} (target not reached)`)
      }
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
      toast.info('Compression cancelled')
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
          <div className="w-16 h-16 rounded-2xl bg-green-500/10 text-green-500 flex items-center justify-center mb-4">
            <Archive className="w-8 h-8" />
          </div>
          <h2 className="text-lg font-semibold mb-1">Drop an image to compress</h2>
          <p className="text-sm text-muted-foreground mb-6">
            Hit exact portal KB limits (50 KB, 100 KB, 200 KB) with iterative quality control.
          </p>
          <button
            onClick={handleBrowse}
            className="px-4 py-2 rounded-md bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 cursor-pointer flex items-center gap-2"
          >
            <Upload className="w-4 h-4" />
            Browse Image
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-12 gap-6">
          {/* Controls */}
          <div className="col-span-12 lg:col-span-5 space-y-4">
            <section className="rounded-xl border border-border bg-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Sliders className="w-4 h-4 text-primary" />
                  <span>Compression Mode</span>
                </div>
                <button
                  onClick={handleBrowse}
                  className="text-xs text-primary hover:underline cursor-pointer"
                >
                  Change file
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'maxSize', label: 'Max Size' },
                  { id: 'exact', label: 'Exact Target' },
                  { id: 'quality', label: 'Quality' },
                ].map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setMode(m.id as CompressionMode)}
                    className={cn(
                      'px-2 py-2 rounded-md border text-xs font-medium cursor-pointer transition-colors',
                      mode === m.id
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {mode !== 'quality' && (
                <div className="space-y-2 pt-1">
                  <label className="text-xs text-muted-foreground block">Target Size (KB)</label>
                  <input
                    type="number"
                    min={1}
                    max={102400}
                    value={targetKb}
                    onChange={(e) => setTargetKb(Math.max(1, Number(e.target.value)))}
                    className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm font-mono"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {TARGET_PRESETS_KB.map((p) => (
                      <button
                        key={p.kb}
                        onClick={() => setTargetKb(p.kb)}
                        className={cn(
                          'px-2 py-1 rounded text-[11px] border cursor-pointer',
                          targetKb === p.kb
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">Output Format</label>
                  <select
                    value={format}
                    onChange={(e) => setFormat(e.target.value as CompressionFormat)}
                    className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
                  >
                    <option value="jpeg">JPEG</option>
                    <option value="webp">WebP</option>
                    <option value="png">PNG</option>
                  </select>
                </div>
                {mode === 'quality' ? (
                  <div>
                    <label className="text-xs text-muted-foreground block mb-1">
                      Quality ({quality}%)
                    </label>
                    <input
                      type="range"
                      min={1}
                      max={100}
                      value={quality}
                      onChange={(e) => setQuality(Number(e.target.value))}
                      className="w-full mt-2"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="text-xs text-muted-foreground block mb-1">
                      Min Quality Floor ({minQuality}%)
                    </label>
                    <input
                      type="range"
                      min={10}
                      max={90}
                      value={minQuality}
                      onChange={(e) => setMinQuality(Number(e.target.value))}
                      className="w-full mt-2"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">
                    Max Width (px, optional)
                  </label>
                  <input
                    type="number"
                    placeholder={`${sourceInfo.effectiveWidthPx}`}
                    value={maxWidthPx}
                    onChange={(e) => setMaxWidthPx(e.target.value)}
                    className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">
                    Max Height (px, optional)
                  </label>
                  <input
                    type="number"
                    placeholder={`${sourceInfo.effectiveHeightPx}`}
                    value={maxHeightPx}
                    onChange={(e) => setMaxHeightPx(e.target.value)}
                    className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs font-mono"
                  />
                </div>
              </div>

              {mode !== 'quality' && (
                <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={allowDimensionReduction}
                    onChange={(e) => setAllowDimensionReduction(e.target.checked)}
                  />
                  Allow automatic dimension reduction if quality floor is reached
                </label>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  onClick={handleCompressPreview}
                  disabled={isProcessing}
                  className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-md border border-border text-sm font-medium hover:bg-muted disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={cn('w-4 h-4', isProcessing && 'animate-spin')} />
                  Compress &amp; Preview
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

            {/* Measured Stats */}
            {result && (
              <section className="rounded-xl border border-border bg-card p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold">Measured Output</span>
                  {result.targetAchieved ? (
                    <span className="flex items-center gap-1 text-green-500 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Target Met
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-amber-500 font-medium">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Target Exceeded
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-y-1 text-xs">
                  <span className="text-muted-foreground">Original Size</span>
                  <span className="font-mono text-right">{formatBytes(result.originalSizeBytes)}</span>
                  <span className="text-muted-foreground">Actual Output Size</span>
                  <span className="font-mono font-semibold text-right text-primary">
                    {formatBytes(result.outputSizeBytes)}
                  </span>
                  <span className="text-muted-foreground">Savings / Ratio</span>
                  <span className="font-mono text-right">
                    {result.savingsPercent}% ({result.compressionRatio}×)
                  </span>
                  <span className="text-muted-foreground">Quality / Iterations</span>
                  <span className="font-mono text-right">
                    {result.qualityUsed}% ({result.iterations} passes)
                  </span>
                  <span className="text-muted-foreground">Output Dimensions</span>
                  <span className="font-mono text-right">
                    {result.widthPx} × {result.heightPx} px
                  </span>
                </div>

                {result.warnings.length > 0 && (
                  <div className="mt-2 rounded-lg bg-amber-500/10 border border-amber-500/30 p-3 space-y-1">
                    {result.warnings.map((w, i) => (
                      <p key={i} className="text-xs text-amber-600 dark:text-amber-400">
                        {w}
                      </p>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>

          {/* Previews */}
          <div className="col-span-12 lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-border bg-card p-4 flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-muted-foreground" />
                  Before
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
                    alt="Before compression"
                    className="max-h-[360px] max-w-full object-contain"
                  />
                )}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card p-4 flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <Archive className="w-3.5 h-3.5 text-primary" />
                  After
                </span>
                {result && (
                  <span className="text-[11px] font-mono text-primary">
                    {result.widthPx}×{result.heightPx} · {formatBytes(result.outputSizeBytes)}
                  </span>
                )}
              </div>
              <div className="flex-1 min-h-[260px] rounded-lg bg-muted/40 flex items-center justify-center overflow-hidden p-2">
                {result?.previewDataUrl ? (
                  <img
                    src={result.previewDataUrl}
                    alt="After compression"
                    className="max-h-[360px] max-w-full object-contain"
                  />
                ) : (
                  <p className="text-xs text-muted-foreground text-center px-4">
                    Click &ldquo;Compress &amp; Preview&rdquo; to measure actual output size and
                    inspect quality.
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

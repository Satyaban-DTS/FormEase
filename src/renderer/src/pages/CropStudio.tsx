import { useCallback, useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  Crop as CropIcon,
  Download,
  Eye,
  FlipHorizontal,
  FlipVertical,
  Grid,
  ImagePlus,
  RotateCcw,
  RotateCw,
  Upload,
} from 'lucide-react'
import type { ImageFormat, ImageInspectResult } from '@shared/types/image.types'
import { StudioHeader } from '../components/ui/StudioHeader'

interface AspectPreset {
  id: string
  label: string
  ratio: number | null // width / height, null = free
}

const ASPECT_PRESETS: AspectPreset[] = [
  { id: 'free', label: 'Free', ratio: null },
  { id: '1:1', label: '1:1 (Square)', ratio: 1 },
  { id: '35:45', label: '35×45 mm (Passport)', ratio: 35 / 45 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '3:2', label: '3:2', ratio: 3 / 2 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: 'a4', label: 'A4 (210:297)', ratio: 210 / 297 },
]

interface CropRect {
  left: number
  top: number
  width: number
  height: number
}

export function CropStudio() {
  const [sourcePath, setSourcePath] = useState('')
  const [sourceInfo, setSourceInfo] = useState<ImageInspectResult | null>(null)
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState('')
  const [outputPreviewUrl, setOutputPreviewUrl] = useState('')
  const [crop, setCrop] = useState<CropRect>({ left: 0, top: 0, width: 100, height: 100 })
  const [aspectId, setAspectId] = useState<string>('free')
  const [showGrid, setShowGrid] = useState(true)
  const [rotateDeg, setRotateDeg] = useState<number>(0)
  const [flipH, setFlipH] = useState(false)
  const [flipV, setFlipV] = useState(false)
  const [grayscale, setGrayscale] = useState(false)
  const [format, setFormat] = useState<ImageFormat>('jpeg')
  const [quality, setQuality] = useState(92)
  const [dpi, setDpi] = useState(300)
  const [busy, setBusy] = useState(false)
  const [isDraggingFile, setIsDraggingFile] = useState(false)
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; text: string } | null>(null)

  const containerRef = useRef<HTMLDivElement | null>(null)
  const dragState = useRef<{
    mode: 'move' | 'se'
    startX: number
    startY: number
    startCrop: CropRect
  } | null>(null)

  const imgW = sourceInfo?.effectiveWidthPx ?? 1
  const imgH = sourceInfo?.effectiveHeightPx ?? 1

  const loadImageFile = useCallback(async (filePath: string) => {
    setBusy(true)
    setBanner(null)
    setOutputPreviewUrl('')
    try {
      const inspectRes = await window.api.image.inspect(filePath)
      if (!inspectRes.ok || !inspectRes.data) {
        setBanner({ type: 'error', text: inspectRes.error ?? 'Failed to inspect image.' })
        return
      }
      const info = inspectRes.data
      setSourcePath(filePath)
      setSourceInfo(info)
      setRotateDeg(0)
      setFlipH(false)
      setFlipV(false)
      setGrayscale(false)
      setAspectId('free')

      const w = info.effectiveWidthPx
      const h = info.effectiveHeightPx
      setCrop({
        left: Math.round(w * 0.1),
        top: Math.round(h * 0.1),
        width: Math.max(10, Math.round(w * 0.8)),
        height: Math.max(10, Math.round(h * 0.8)),
      })

      const prevRes = await window.api.image.process({
        sourcePath: filePath,
        autoOrient: true,
        rotateDeg: 0,
        flipH: false,
        flipV: false,
        grayscale: false,
        dpi: info.dpi || 300,
        format: 'png',
        quality: 90,
        previewOnly: true,
      })
      if (prevRes.ok && prevRes.data?.previewDataUrl) {
        setSourcePreviewUrl(prevRes.data.previewDataUrl)
      }
    } finally {
      setBusy(false)
    }
  }, [])

  const handleOpenFile = async () => {
    const res = await window.api.dialog.openFile({
      title: 'Select Image to Crop',
      multiSelect: false,
      filters: [
        { name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'tiff', 'tif', 'bmp'] },
      ],
    })
    if (res.ok && res.data?.paths?.[0]) {
      await loadImageFile(res.data.paths[0])
    }
  }

  const handleDropFile = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setIsDraggingFile(false)
    const file = e.dataTransfer.files[0]
    if (!file) return
    const path = window.api.image.getPathForFile(file)
    if (path) await loadImageFile(path)
  }

  const clampCrop = useCallback(
    (next: CropRect): CropRect => {
      const w = Math.max(10, Math.min(imgW, Math.round(next.width)))
      const h = Math.max(10, Math.min(imgH, Math.round(next.height)))
      const left = Math.max(0, Math.min(imgW - w, Math.round(next.left)))
      const top = Math.max(0, Math.min(imgH - h, Math.round(next.top)))
      return { left, top, width: w, height: h }
    },
    [imgW, imgH],
  )

  const applyAspectPreset = (preset: AspectPreset) => {
    setAspectId(preset.id)
    if (!preset.ratio || !sourceInfo) return
    const ratio = preset.ratio
    let newW = crop.width
    let newH = Math.round(newW / ratio)
    if (newH > imgH) {
      newH = imgH
      newW = Math.round(newH * ratio)
    }
    if (newW > imgW) {
      newW = imgW
      newH = Math.round(newW / ratio)
    }
    setCrop((prev) => clampCrop({ ...prev, width: newW, height: newH }))
  }

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!dragState.current || !containerRef.current || !sourceInfo) return
      const rect = containerRef.current.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      const scaleX = imgW / rect.width
      const scaleY = imgH / rect.height
      const dx = (e.clientX - dragState.current.startX) * scaleX
      const dy = (e.clientY - dragState.current.startY) * scaleY
      const start = dragState.current.startCrop

      if (dragState.current.mode === 'move') {
        setCrop(
          clampCrop({
            ...start,
            left: start.left + dx,
            top: start.top + dy,
          }),
        )
      } else {
        const activePreset = ASPECT_PRESETS.find((p) => p.id === aspectId)
        let newW = Math.max(20, start.width + dx)
        let newH = activePreset?.ratio
          ? Math.max(20, newW / activePreset.ratio)
          : Math.max(20, start.height + dy)
        if (start.left + newW > imgW) {
          newW = imgW - start.left
          if (activePreset?.ratio) newH = newW / activePreset.ratio
        }
        if (start.top + newH > imgH) {
          newH = imgH - start.top
          if (activePreset?.ratio) newW = newH * activePreset.ratio
        }
        setCrop(clampCrop({ left: start.left, top: start.top, width: newW, height: newH }))
      }
    }

    const onMouseUp = () => {
      dragState.current = null
    }

    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)
    return () => {
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
    }
  }, [aspectId, clampCrop, imgH, imgW, sourceInfo])

  const handlePreviewCrop = useCallback(async () => {
    if (!sourcePath) return
    setBusy(true)
    setBanner(null)
    try {
      const res = await window.api.image.process({
        sourcePath,
        autoOrient: true,
        rotateDeg,
        flipH,
        flipV,
        grayscale,
        dpi,
        crop,
        format: format === 'bmp' || format === 'tiff' ? 'png' : format,
        quality,
        previewOnly: true,
      })
      if (res.ok && res.data?.previewDataUrl) {
        setOutputPreviewUrl(res.data.previewDataUrl)
      } else {
        setBanner({ type: 'error', text: res.error ?? 'Failed to preview crop.' })
      }
    } finally {
      setBusy(false)
    }
  }, [sourcePath, rotateDeg, flipH, flipV, grayscale, dpi, crop, format, quality])

  useEffect(() => {
    if (!sourcePath) return
    const timer = setTimeout(() => {
      void handlePreviewCrop()
    }, 300)
    return () => clearTimeout(timer)
  }, [sourcePath, handlePreviewCrop])

  const handleExport = async () => {
    if (!sourcePath) return
    const ext = format === 'jpeg' ? 'jpg' : format
    const saveRes = await window.api.dialog.saveFile({
      title: 'Export Cropped Image',
      defaultName: `cropped-image.${ext}`,
      filters: [{ name: format.toUpperCase(), extensions: [ext] }],
    })
    if (!saveRes.ok || !saveRes.data?.path) return

    setBusy(true)
    setBanner(null)
    try {
      const res = await window.api.image.process({
        sourcePath,
        outputPath: saveRes.data.path,
        autoOrient: true,
        rotateDeg,
        flipH,
        flipV,
        grayscale,
        dpi,
        crop,
        format,
        quality,
        previewOnly: false,
      })
      if (res.ok && res.data) {
        setBanner({
          type: 'success',
          text: `Exported ${res.data.widthPx}×${res.data.heightPx} px (${(
            res.data.fileSizeBytes / 1024
          ).toFixed(1)} KB) to ${res.data.outputPath}`,
        })
      } else {
        setBanner({ type: 'error', text: res.error ?? 'Export failed.' })
      }
    } finally {
      setBusy(false)
    }
  }

  const pctLeft = (crop.left / imgW) * 100
  const pctTop = (crop.top / imgH) * 100
  const pctW = (crop.width / imgW) * 100
  const pctH = (crop.height / imgH) * 100

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 p-6">
      <StudioHeader
        title="Crop & Aspect Ratio Studio"
        subtitle="Crop images with preset aspect ratios, rotation, flip, and rule-of-thirds grid."
        icon={CropIcon}
        accent="from-purple-500 to-fuchsia-500 shadow-purple-500/20"
        actions={
          <>
            <button
              type="button"
              onClick={handleOpenFile}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground shadow-sm hover:opacity-90 cursor-pointer"
            >
              <ImagePlus className="h-4 w-4" />
              {sourcePath ? 'Change Image' : 'Select Image'}
            </button>
            <button
              type="button"
              disabled={!sourcePath || busy}
              onClick={() => void handlePreviewCrop()}
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50 cursor-pointer"
            >
              <Eye className="h-4 w-4" />
              Preview
            </button>
            <button
              type="button"
              disabled={!sourcePath || busy}
              onClick={() => void handleExport()}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              Export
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
          <span className="flex items-center gap-2">
            {banner.type === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0" />}
            {banner.text}
          </span>
          <button type="button" onClick={() => setBanner(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {!sourcePath ? (
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setIsDraggingFile(true)
          }}
          onDragLeave={() => setIsDraggingFile(false)}
          onDrop={handleDropFile}
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed py-24 text-center transition-colors ${
            isDraggingFile ? 'border-indigo-500 bg-indigo-50/50' : 'border-slate-200 bg-white'
          }`}
        >
          <Upload className="mb-3 h-10 w-10 text-slate-400" />
          <p className="text-sm font-medium text-slate-700">
            Drag and drop an image here, or click Select Image
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Supports JPEG, PNG, WebP, TIFF, BMP · Original file is never modified
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Interactive Crop Canvas */}
          <div className="space-y-4 lg:col-span-8">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between text-xs text-slate-500">
                <span>
                  Source: {imgW}×{imgH} px · Crop: {crop.width}×{crop.height} px
                </span>
                <label className="flex items-center gap-1.5 font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={showGrid}
                    onChange={(e) => setShowGrid(e.target.checked)}
                  />
                  <Grid className="h-3.5 w-3.5" />
                  Rule-of-Thirds Grid
                </label>
              </div>

              <div className="flex justify-center rounded-lg bg-slate-900/90 p-4">
                <div
                  ref={containerRef}
                  className="relative inline-block select-none overflow-hidden"
                  style={{ maxHeight: '460px' }}
                >
                  <img
                    src={sourcePreviewUrl}
                    alt="Crop source"
                    draggable={false}
                    className="block max-h-[460px] w-auto object-contain"
                  />

                  {/* Crop Selection Overlay */}
                  <div
                    onMouseDown={(e) => {
                      e.preventDefault()
                      dragState.current = {
                        mode: 'move',
                        startX: e.clientX,
                        startY: e.clientY,
                        startCrop: { ...crop },
                      }
                    }}
                    style={{
                      left: `${pctLeft}%`,
                      top: `${pctTop}%`,
                      width: `${pctW}%`,
                      height: `${pctH}%`,
                      boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.52)',
                    }}
                    className="absolute cursor-move border-2 border-white"
                  >
                    {showGrid && (
                      <>
                        <div className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-white/45" />
                        <div className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-white/45" />
                        <div className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-white/45" />
                        <div className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-white/45" />
                      </>
                    )}

                    {/* Bottom-right resize handle */}
                    <div
                      onMouseDown={(e) => {
                        e.stopPropagation()
                        e.preventDefault()
                        dragState.current = {
                          mode: 'se',
                          startX: e.clientX,
                          startY: e.clientY,
                          startCrop: { ...crop },
                        }
                      }}
                      className="absolute -bottom-1.5 -right-1.5 h-4 w-4 cursor-nwse-resize rounded-sm border border-indigo-700 bg-white shadow"
                    />
                  </div>
                </div>
              </div>
            </div>

            {outputPreviewUrl && (
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <h3 className="mb-2 text-sm font-semibold text-slate-800">Cropped Output Preview</h3>
                <div className="flex justify-center rounded-lg bg-slate-100 p-4">
                  <img
                    src={outputPreviewUrl}
                    alt="Cropped preview"
                    className="max-h-64 rounded border border-slate-300 object-contain"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Controls */}
          <div className="space-y-4 lg:col-span-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-sm font-semibold text-slate-800">Aspect Ratio Presets</h2>
              <div className="grid grid-cols-2 gap-2">
                {ASPECT_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyAspectPreset(preset)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      aspectId === preset.id
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setCrop((p) =>
                      clampCrop({
                        ...p,
                        left: Math.round((imgW - p.width) / 2),
                        top: Math.round((imgH - p.height) / 2),
                      }),
                    )
                  }
                  className="rounded border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                >
                  Center Crop
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCrop((p) =>
                      clampCrop({
                        ...p,
                        width: p.height,
                        height: p.width,
                      }),
                    )
                  }
                  className="rounded border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                >
                  Swap W ↔ H
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAspectId('free')
                    setCrop({ left: 0, top: 0, width: imgW, height: imgH })
                  }}
                  className="rounded border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                >
                  Full Image
                </button>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-500">X (px)</label>
                  <input
                    type="number"
                    value={crop.left}
                    onChange={(e) =>
                      setCrop((p) => clampCrop({ ...p, left: Number(e.target.value) || 0 }))
                    }
                    className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-500">Y (px)</label>
                  <input
                    type="number"
                    value={crop.top}
                    onChange={(e) =>
                      setCrop((p) => clampCrop({ ...p, top: Number(e.target.value) || 0 }))
                    }
                    className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-500">Width (px)</label>
                  <input
                    type="number"
                    value={crop.width}
                    onChange={(e) =>
                      setCrop((p) => clampCrop({ ...p, width: Number(e.target.value) || 10 }))
                    }
                    className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-500">Height (px)</label>
                  <input
                    type="number"
                    value={crop.height}
                    onChange={(e) =>
                      setCrop((p) => clampCrop({ ...p, height: Number(e.target.value) || 10 }))
                    }
                    className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
                  />
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-sm font-semibold text-slate-800">Transform & Export</h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setRotateDeg((d) => (d + 270) % 360)}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1.5 text-xs hover:bg-slate-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  -90°
                </button>
                <button
                  type="button"
                  onClick={() => setRotateDeg((d) => (d + 90) % 360)}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1.5 text-xs hover:bg-slate-50"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  +90° ({rotateDeg}°)
                </button>
                <button
                  type="button"
                  onClick={() => setFlipH((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded border px-2.5 py-1.5 text-xs ${
                    flipH ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-slate-200'
                  }`}
                >
                  <FlipHorizontal className="h-3.5 w-3.5" />
                  Flip H
                </button>
                <button
                  type="button"
                  onClick={() => setFlipV((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded border px-2.5 py-1.5 text-xs ${
                    flipV ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-slate-200'
                  }`}
                >
                  <FlipVertical className="h-3.5 w-3.5" />
                  Flip V
                </button>
              </div>

              <label className="mt-3 flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={grayscale}
                  onChange={(e) => setGrayscale(e.target.checked)}
                />
                Convert to Grayscale
              </label>

              <div className="mt-4 grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-500">Format</label>
                  <select
                    value={format}
                    onChange={(e) => setFormat(e.target.value as ImageFormat)}
                    className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
                  >
                    <option value="jpeg">JPEG</option>
                    <option value="png">PNG</option>
                    <option value="webp">WebP</option>
                    <option value="tiff">TIFF</option>
                    <option value="bmp">BMP</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-500">Quality</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={quality}
                    onChange={(e) => setQuality(Number(e.target.value) || 90)}
                    className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-500">DPI</label>
                  <input
                    type="number"
                    min={72}
                    max={1200}
                    value={dpi}
                    onChange={(e) => setDpi(Number(e.target.value) || 300)}
                    className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

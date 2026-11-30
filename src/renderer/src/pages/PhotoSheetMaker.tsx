import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  FileDown,
  Grid3X3,
  History,
  ImagePlus,
  Printer,
  RefreshCw,
  RotateCw,
  Trash2,
} from 'lucide-react'
import type {
  ComputedSheetLayout,
  PaperOrientation,
  PaperSizePreset,
  PhotoSheetLayoutConfig,
  PrintHistoryItem,
  PrintScaleMode,
  PrinterInfo,
  SheetArrangementMode,
} from '@shared/types/photoSheet.types'
import { StudioHeader } from '../components/ui/StudioHeader'

const DEFAULT_CONFIG: PhotoSheetLayoutConfig = {
  sourcePath: '',
  paperSize: 'A4',
  customWidthMm: 210,
  customHeightMm: 297,
  orientation: 'portrait',
  photoWidthMm: 35,
  photoHeightMm: 45,
  photoRotationDeg: 0,
  copies: 12,
  arrangement: 'auto',
  manualRows: 4,
  manualCols: 3,
  horizontalSpacingMm: 4,
  verticalSpacingMm: 4,
  marginTopMm: 10,
  marginRightMm: 10,
  marginBottomMm: 10,
  marginLeftMm: 10,
  centerAlign: true,
  cutLines: true,
  borderEnabled: true,
  borderThicknessMm: 0.3,
  borderColour: '#000000',
  dpi: 300,
  overlay: {
    enabled: false,
    showCounter: true,
    counterFormat: 'hash',
    counterStart: undefined,
    customText: '',
    xPercent: 50,
    yPercent: 95,
    rotationDeg: 0,
    fontSizePt: 10,
    textColour: '#ffffff',
    backgroundEnabled: true,
    backgroundColour: '#000000',
    backgroundOpacity: 0.7,
  },
}

export function PhotoSheetMaker() {
  const [config, setConfig] = useState<PhotoSheetLayoutConfig>(DEFAULT_CONFIG)
  const [previewUrl, setPreviewUrl] = useState<string>('')
  const [layout, setLayout] = useState<ComputedSheetLayout | null>(null)
  const [printers, setPrinters] = useState<PrinterInfo[]>([])
  const [selectedPrinter, setSelectedPrinter] = useState<string>('')
  const [printCopies, setPrintCopies] = useState<number>(1)
  const [scaleMode, setScaleMode] = useState<PrintScaleMode>('actual-size')
  const [showPrintConfirm, setShowPrintConfirm] = useState(false)
  const [history, setHistory] = useState<PrintHistoryItem[]>([])
  const [busy, setBusy] = useState(false)
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; text: string } | null>(null)
  const previewContainerRef = useRef<HTMLDivElement | null>(null)
  const overlayDragRef = useRef<{
    mode: 'move' | 'rotate'
    centerX: number
    centerY: number
  } | null>(null)

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!overlayDragRef.current || !previewContainerRef.current) return
      const rect = previewContainerRef.current.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return

      if (overlayDragRef.current.mode === 'move') {
        const xPct = Math.round(((e.clientX - rect.left) / rect.width) * 100)
        const yPct = Math.round(((e.clientY - rect.top) / rect.height) * 100)
        setConfig((p) => ({
          ...p,
          overlay: {
            ...p.overlay!,
            xPercent: Math.max(0, Math.min(100, xPct)),
            yPercent: Math.max(0, Math.min(100, yPct)),
          },
        }))
      } else {
        const dx = e.clientX - overlayDragRef.current.centerX
        const dy = e.clientY - overlayDragRef.current.centerY
        const angleDeg = Math.round((Math.atan2(dy, dx) * 180) / Math.PI + 90)
        const normalized = ((angleDeg + 180) % 360) - 180
        setConfig((p) => ({
          ...p,
          overlay: {
            ...p.overlay!,
            rotationDeg: normalized,
          },
        }))
      }
    }

    const onUp = () => {
      overlayDragRef.current = null
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [])

  const refreshPrintersAndHistory = useCallback(async () => {
    const [pRes, hRes] = await Promise.all([
      window.api.photoSheet.getPrinters(),
      window.api.photoSheet.history(),
    ])
    if (pRes.ok && pRes.data?.printers) {
      setPrinters(pRes.data.printers)
      const def = pRes.data.printers.find((p) => p.isDefault) ?? pRes.data.printers[0]
      if (def && !selectedPrinter) setSelectedPrinter(def.name)
    }
    if (hRes.ok && hRes.data?.history) {
      setHistory(hRes.data.history)
    }
  }, [selectedPrinter])

  useEffect(() => {
    void refreshPrintersAndHistory()
  }, [refreshPrintersAndHistory])

  const updatePreview = useCallback(async (cfg: PhotoSheetLayoutConfig) => {
    if (!cfg.sourcePath) return
    const res = await window.api.photoSheet.preview(cfg)
    if (res.ok && res.data) {
      setPreviewUrl(res.data.previewDataUrl)
      setLayout(res.data.layout)
    }
  }, [])

  useEffect(() => {
    if (!config.sourcePath) return
    const timer = setTimeout(() => {
      void updatePreview(config)
    }, 250)
    return () => clearTimeout(timer)
  }, [config, updatePreview])

  const handleSelectPhoto = async () => {
    const res = await window.api.dialog.openFile({
      title: 'Select Photograph for Sheet',
      multiSelect: false,
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'tiff'] }],
    })
    if (res.ok && res.data?.paths?.[0]) {
      setConfig((prev) => ({ ...prev, sourcePath: res.data!.paths[0] }))
    }
  }

  const handleExportPdf = async () => {
    if (!config.sourcePath) return
    const saveRes = await window.api.dialog.saveFile({
      title: 'Export Print-Ready Photo Sheet PDF',
      defaultName: `photo-sheet-${config.paperSize.toLowerCase()}.pdf`,
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    })
    if (!saveRes.ok || !saveRes.data?.path) return
    setBusy(true)
    setBanner(null)
    try {
      const res = await window.api.photoSheet.exportPdf(config, saveRes.data.path)
      if (res.ok && res.data) {
        setBanner({
          type: 'success',
          text: `Print-ready PDF exported (${(res.data.fileSizeBytes / 1024).toFixed(1)} KB) at exact physical dimensions.`,
        })
      } else {
        setBanner({ type: 'error', text: res.error ?? 'Failed to export PDF.' })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleExportRaster = async () => {
    if (!config.sourcePath) return
    const saveRes = await window.api.dialog.saveFile({
      title: 'Export 300 DPI PNG Sheet',
      defaultName: `photo-sheet-${config.paperSize.toLowerCase()}-300dpi.png`,
      filters: [{ name: 'PNG Image', extensions: ['png'] }],
    })
    if (!saveRes.ok || !saveRes.data?.path) return
    setBusy(true)
    setBanner(null)
    try {
      const res = await window.api.photoSheet.exportRaster(config, saveRes.data.path)
      if (res.ok && res.data) {
        setBanner({
          type: 'success',
          text: `300 DPI PNG exported (${(res.data.fileSizeBytes / 1024).toFixed(1)} KB).`,
        })
      } else {
        setBanner({ type: 'error', text: res.error ?? 'Failed to export PNG.' })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleConfirmPrint = async () => {
    setShowPrintConfirm(false)
    if (!config.sourcePath) return
    setBusy(true)
    setBanner(null)
    try {
      const res = await window.api.photoSheet.print({
        config,
        printerName: selectedPrinter || undefined,
        copies: printCopies,
        scaleMode,
        orientation: config.orientation,
        paperSize: config.paperSize,
        silent: false,
      })
      if (res.ok && res.data) {
        setBanner({
          type: res.data.success ? 'success' : 'error',
          text: res.data.message,
        })
        void refreshPrintersAndHistory()
      } else {
        setBanner({ type: 'error', text: res.error ?? 'Print failed.' })
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 p-6">
      <StudioHeader
        title="Photo Sheet Maker & Printing"
        subtitle="Generate print-ready photo sheets with exact physical millimeter dimensions and native printing."
        icon={Grid3X3}
        accent="from-teal-500 to-emerald-600 shadow-teal-500/20"
        actions={
          <>
            <button
              type="button"
              onClick={handleSelectPhoto}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground shadow-sm hover:opacity-90 cursor-pointer"
            >
              <ImagePlus className="h-4 w-4" />
              {config.sourcePath ? 'Change Photo' : 'Select Photo'}
            </button>
            <button
              type="button"
              disabled={!config.sourcePath || busy}
              onClick={() => void handleExportPdf()}
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50 cursor-pointer"
            >
              <FileDown className="h-4 w-4" />
              Export PDF
            </button>
            <button
              type="button"
              disabled={!config.sourcePath || busy}
              onClick={() => void handleExportRaster()}
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50 cursor-pointer"
            >
              <FileDown className="h-4 w-4" />
              Export 300 DPI PNG
            </button>
            <button
              type="button"
              disabled={!config.sourcePath || busy}
              onClick={() => setShowPrintConfirm(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              Print Sheet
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Controls */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-semibold text-slate-800">Paper & Photo Size (mm)</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-slate-600">Paper Size</label>
                <select
                  value={config.paperSize}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, paperSize: e.target.value as PaperSizePreset }))
                  }
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                >
                  <option value="A4">A4 (210 × 297 mm)</option>
                  <option value="A3">A3 (297 × 420 mm)</option>
                  <option value="A5">A5 (148 × 210 mm)</option>
                  <option value="B5">B5 (176 × 250 mm)</option>
                  <option value="Letter">Letter (215.9 × 279.4 mm)</option>
                  <option value="Legal">Legal (215.9 × 355.6 mm)</option>
                  <option value="Tabloid">Tabloid / Ledger (279.4 × 431.8 mm)</option>
                  <option value="4x6">4×6 in Photo (101.6 × 152.4 mm)</option>
                  <option value="5x7">5×7 in Photo (127 × 177.8 mm)</option>
                  <option value="6x8">6×8 in Photo (152.4 × 203.2 mm)</option>
                  <option value="8x10">8×10 in Photo (203.2 × 254 mm)</option>
                  <option value="Custom">Custom (mm)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-600">Orientation</label>
                <select
                  value={config.orientation}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, orientation: e.target.value as PaperOrientation }))
                  }
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                >
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </div>
            </div>

            {config.paperSize === 'Custom' && (
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-600">Paper Width (mm)</label>
                  <input
                    type="number"
                    value={config.customWidthMm}
                    onChange={(e) =>
                      setConfig((p) => ({ ...p, customWidthMm: Number(e.target.value) || 100 }))
                    }
                    className="w-full rounded border border-slate-200 px-2.5 py-1 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-600">Paper Height (mm)</label>
                  <input
                    type="number"
                    value={config.customHeightMm}
                    onChange={(e) =>
                      setConfig((p) => ({ ...p, customHeightMm: Number(e.target.value) || 150 }))
                    }
                    className="w-full rounded border border-slate-200 px-2.5 py-1 text-sm"
                  />
                </div>
              </div>
            )}

            <div className="mt-3 flex flex-wrap gap-1.5">
              {[
                { label: '35×45 mm (Passport)', w: 35, h: 45 },
                { label: '25×35 mm (Stamp)', w: 25, h: 35 },
                { label: '51×51 mm (US Visa)', w: 51, h: 51 },
              ].map((q) => (
                <button
                  key={q.label}
                  type="button"
                  onClick={() =>
                    setConfig((p) => ({ ...p, photoWidthMm: q.w, photoHeightMm: q.h }))
                  }
                  className="rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
                >
                  {q.label}
                </button>
              ))}
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-xs text-slate-600">Photo W (mm)</label>
                <input
                  type="number"
                  value={config.photoWidthMm}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, photoWidthMm: Number(e.target.value) || 10 }))
                  }
                  className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-600">Photo H (mm)</label>
                <input
                  type="number"
                  value={config.photoHeightMm}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, photoHeightMm: Number(e.target.value) || 10 }))
                  }
                  className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-600">Copies</label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={config.copies}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, copies: Math.max(1, Number(e.target.value) || 1) }))
                  }
                  className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
                />
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                  <RotateCw className="h-3.5 w-3.5" />
                  Rotate Photo:
                </span>
                {([0, 90, 180, 270] as const).map((deg) => (
                  <button
                    key={deg}
                    type="button"
                    onClick={() => setConfig((p) => ({ ...p, photoRotationDeg: deg }))}
                    className={`rounded border px-2 py-0.5 text-xs font-medium ${
                      (config.photoRotationDeg ?? 0) === deg
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {deg}°
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() =>
                  setConfig((p) => ({
                    ...p,
                    photoWidthMm: p.photoHeightMm,
                    photoHeightMm: p.photoWidthMm,
                  }))
                }
                className="rounded border border-slate-200 px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-50"
              >
                Swap W ↔ H
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-semibold text-slate-800">
              Arrangement, Spacing & Margins
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-slate-600">Arrangement</label>
                <select
                  value={config.arrangement}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      arrangement: e.target.value as SheetArrangementMode,
                    }))
                  }
                  className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
                >
                  <option value="auto">Automatic Fit</option>
                  <option value="manual">Manual Grid</option>
                </select>
              </div>
              {config.arrangement === 'manual' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs text-slate-600">Rows</label>
                    <input
                      type="number"
                      min={1}
                      value={config.manualRows}
                      onChange={(e) =>
                        setConfig((p) => ({
                          ...p,
                          manualRows: Math.max(1, Number(e.target.value) || 1),
                        }))
                      }
                      className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-600">Cols</label>
                    <input
                      type="number"
                      min={1}
                      value={config.manualCols}
                      onChange={(e) =>
                        setConfig((p) => ({
                          ...p,
                          manualCols: Math.max(1, Number(e.target.value) || 1),
                        }))
                      }
                      className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-xs text-slate-600">H Spacing (mm)</label>
                <input
                  type="number"
                  min={0}
                  value={config.horizontalSpacingMm}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      horizontalSpacingMm: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-600">V Spacing (mm)</label>
                <input
                  type="number"
                  min={0}
                  value={config.verticalSpacingMm}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      verticalSpacingMm: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-600">Margin (mm)</label>
                <input
                  type="number"
                  min={0}
                  value={config.marginLeftMm}
                  onChange={(e) => {
                    const m = Math.max(0, Number(e.target.value) || 0)
                    setConfig((p) => ({
                      ...p,
                      marginTopMm: m,
                      marginRightMm: m,
                      marginBottomMm: m,
                      marginLeftMm: m,
                    }))
                  }}
                  className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
                />
              </div>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-xs text-slate-600">Output DPI</label>
                <select
                  value={config.dpi}
                  onChange={(e) => setConfig((p) => ({ ...p, dpi: Number(e.target.value) }))}
                  className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
                >
                  <option value={150}>150 DPI</option>
                  <option value={300}>300 DPI</option>
                  <option value={600}>600 DPI</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-600">Border (mm)</label>
                <input
                  type="number"
                  step={0.1}
                  min={0.1}
                  max={5}
                  disabled={!config.borderEnabled}
                  value={config.borderThicknessMm}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      borderThicknessMm: Number(e.target.value) || 0.3,
                    }))
                  }
                  className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-600">Border Colour</label>
                <input
                  type="color"
                  disabled={!config.borderEnabled}
                  value={config.borderColour}
                  onChange={(e) => setConfig((p) => ({ ...p, borderColour: e.target.value }))}
                  className="h-8 w-full rounded border border-slate-200 p-0.5"
                />
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-4 text-xs">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={config.centerAlign}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, centerAlign: e.target.checked }))
                  }
                />
                Center Align
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={config.cutLines}
                  onChange={(e) => setConfig((p) => ({ ...p, cutLines: e.target.checked }))}
                />
                Cut Lines
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={config.borderEnabled}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, borderEnabled: e.target.checked }))
                  }
                />
                Photo Borders
              </label>
            </div>
          </div>

          {/* Photo Counter & Custom Text Overlay */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-800">
                Photo Counter & Text Overlay
              </h2>
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(config.overlay?.enabled)}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      overlay: { ...p.overlay!, enabled: e.target.checked },
                    }))
                  }
                />
                Enable Overlay
              </label>
            </div>

            {config.overlay?.enabled && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <label className="flex items-center gap-1.5 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={config.overlay.showCounter}
                      onChange={(e) =>
                        setConfig((p) => ({
                          ...p,
                          overlay: { ...p.overlay!, showCounter: e.target.checked },
                        }))
                      }
                    />
                    Show Sheet Counter
                  </label>
                  <select
                    disabled={!config.overlay.showCounter}
                    value={config.overlay.counterFormat}
                    onChange={(e) =>
                      setConfig((p) => ({
                        ...p,
                        overlay: {
                          ...p.overlay!,
                          counterFormat: e.target.value as 'hash' | 'index-of-total' | 'padded',
                        },
                      }))
                    }
                    className="rounded border border-slate-200 px-2 py-1 text-xs"
                  >
                    <option value="hash">#1, #2, #3</option>
                    <option value="index-of-total">1/2, 2/2</option>
                    <option value="padded">01, 02, 03</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    disabled={!config.overlay.showCounter}
                    value={config.overlay.counterStart ?? ''}
                    onChange={(e) =>
                      setConfig((p) => ({
                        ...p,
                        overlay: {
                          ...p.overlay!,
                          counterStart:
                            e.target.value === ''
                              ? undefined
                              : Math.max(0, Number(e.target.value)),
                        },
                      }))
                    }
                    placeholder="Start: 1"
                    title="Custom start number (defaults to 1 if blank)"
                    className="rounded border border-slate-200 px-2 py-1 text-xs"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs text-slate-600">
                    Custom Text (optional)
                  </label>
                  <input
                    type="text"
                    value={config.overlay.customText}
                    onChange={(e) =>
                      setConfig((p) => ({
                        ...p,
                        overlay: { ...p.overlay!, customText: e.target.value },
                      }))
                    }
                    placeholder="e.g. Candidate Name or Batch ID"
                    className="w-full rounded border border-slate-200 px-2.5 py-1.5 text-sm"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs text-slate-600">
                    <span>Rotate Overlay ({config.overlay.rotationDeg ?? 0}°)</span>
                    <button
                      type="button"
                      onClick={() =>
                        setConfig((p) => ({
                          ...p,
                          overlay: { ...p.overlay!, rotationDeg: 0 },
                        }))
                      }
                      className="text-[11px] text-indigo-600 hover:underline"
                    >
                      Reset 0°
                    </button>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    value={config.overlay.rotationDeg ?? 0}
                    onChange={(e) =>
                      setConfig((p) => ({
                        ...p,
                        overlay: { ...p.overlay!, rotationDeg: Number(e.target.value) },
                      }))
                    }
                    className="w-full"
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs text-slate-600">
                    <span>Sheet Placement (or click anywhere on sheet preview)</span>
                    <span>
                      X: {Math.round(config.overlay.xPercent)}% · Y:{' '}
                      {Math.round(config.overlay.yPercent)}%
                    </span>
                  </div>
                  <div className="mb-2 flex flex-wrap gap-1">
                    {[
                      { label: 'Top-Left', x: 5, y: 5 },
                      { label: 'Top-Center', x: 50, y: 5 },
                      { label: 'Top-Right', x: 95, y: 5 },
                      { label: 'Bottom-Left', x: 5, y: 95 },
                      { label: 'Bottom-Center', x: 50, y: 95 },
                      { label: 'Bottom-Right', x: 95, y: 95 },
                    ].map((pos) => (
                      <button
                        key={pos.label}
                        type="button"
                        onClick={() =>
                          setConfig((p) => ({
                            ...p,
                            overlay: { ...p.overlay!, xPercent: pos.x, yPercent: pos.y },
                          }))
                        }
                        className="rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50"
                      >
                        {pos.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={config.overlay.xPercent}
                      onChange={(e) =>
                        setConfig((p) => ({
                          ...p,
                          overlay: { ...p.overlay!, xPercent: Number(e.target.value) },
                        }))
                      }
                      className="w-full"
                    />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={config.overlay.yPercent}
                      onChange={(e) =>
                        setConfig((p) => ({
                          ...p,
                          overlay: { ...p.overlay!, yPercent: Number(e.target.value) },
                        }))
                      }
                      className="w-full"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2 text-xs">
                  <div>
                    <label className="mb-1 block text-slate-600">Size (pt)</label>
                    <input
                      type="number"
                      min={5}
                      max={24}
                      value={config.overlay.fontSizePt}
                      onChange={(e) =>
                        setConfig((p) => ({
                          ...p,
                          overlay: { ...p.overlay!, fontSizePt: Number(e.target.value) || 8 },
                        }))
                      }
                      className="w-full rounded border border-slate-200 px-2 py-1 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-slate-600">Text</label>
                    <input
                      type="color"
                      value={config.overlay.textColour}
                      onChange={(e) =>
                        setConfig((p) => ({
                          ...p,
                          overlay: { ...p.overlay!, textColour: e.target.value },
                        }))
                      }
                      className="h-8 w-full rounded border border-slate-200 p-0.5"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-slate-600">Strip</label>
                    <input
                      type="color"
                      disabled={!config.overlay.backgroundEnabled}
                      value={config.overlay.backgroundColour}
                      onChange={(e) =>
                        setConfig((p) => ({
                          ...p,
                          overlay: { ...p.overlay!, backgroundColour: e.target.value },
                        }))
                      }
                      className="h-8 w-full rounded border border-slate-200 p-0.5"
                    />
                  </div>
                  <div className="flex items-end pb-1">
                    <label className="flex items-center gap-1 text-slate-700">
                      <input
                        type="checkbox"
                        checked={config.overlay.backgroundEnabled}
                        onChange={(e) =>
                          setConfig((p) => ({
                            ...p,
                            overlay: {
                              ...p.overlay!,
                              backgroundEnabled: e.target.checked,
                            },
                          }))
                        }
                      />
                      Bg Pill
                    </label>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Printer Settings */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-800">Direct Printer Settings</h2>
              <button
                type="button"
                onClick={() => void refreshPrintersAndHistory()}
                className="inline-flex items-center gap-1 text-xs text-indigo-600 hover:underline"
              >
                <RefreshCw className="h-3 w-3" />
                Refresh
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs text-slate-600">Printer</label>
                <select
                  value={selectedPrinter}
                  onChange={(e) => setSelectedPrinter(e.target.value)}
                  className="w-full rounded border border-slate-200 px-2 py-1.5 text-sm"
                >
                  {printers.length === 0 ? (
                    <option value="">System Default Printer</option>
                  ) : (
                    printers.map((pr) => (
                      <option key={pr.name} value={pr.name}>
                        {pr.displayName} {pr.isDefault ? '(Default)' : ''}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-600">Print Copies</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={printCopies}
                  onChange={(e) => setPrintCopies(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full rounded border border-slate-200 px-2 py-1.5 text-sm"
                />
              </div>
            </div>
            <div className="mt-3">
              <label className="mb-1 block text-xs text-slate-600">Print Scaling</label>
              <select
                value={scaleMode}
                onChange={(e) => setScaleMode(e.target.value as PrintScaleMode)}
                className="w-full rounded border border-slate-200 px-2.5 py-1.5 text-sm"
              >
                <option value="actual-size">Actual Size (100% — Exact Physical mm)</option>
                <option value="fit-to-page">Fit to Page</option>
              </select>
            </div>
          </div>
        </div>

        {/* Preview & Print History */}
        <div className="space-y-4 lg:col-span-7">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-800">Sheet Preview</h2>
              {layout && (
                <span className="text-xs text-slate-500">
                  {layout.cols}×{layout.rows} grid ({layout.maxPerPage}/page) · {layout.totalPages}{' '}
                  page(s) · {layout.pageWidthMm}×{layout.pageHeightMm} mm
                </span>
              )}
            </div>

            {layout?.overflowWarning && (
              <div className="mb-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {layout.overflowWarning}
              </div>
            )}

            <div className="flex min-h-[380px] items-center justify-center rounded-lg border border-slate-200 bg-slate-100 p-4">
              {previewUrl ? (
                <div ref={previewContainerRef} className="relative inline-block select-none">
                  <img
                    src={previewUrl}
                    alt="Photo sheet preview"
                    draggable={false}
                    onClick={(e) => {
                      if (!config.overlay?.enabled) return
                      const rect = e.currentTarget.getBoundingClientRect()
                      const xPct = Math.round(((e.clientX - rect.left) / rect.width) * 100)
                      const yPct = Math.round(((e.clientY - rect.top) / rect.height) * 100)
                      setConfig((p) => ({
                        ...p,
                        overlay: {
                          ...p.overlay!,
                          xPercent: Math.max(0, Math.min(100, xPct)),
                          yPercent: Math.max(0, Math.min(100, yPct)),
                        },
                      }))
                    }}
                    className={`max-h-[460px] rounded border border-slate-300 bg-white object-contain shadow-md ${
                      config.overlay?.enabled ? 'cursor-crosshair' : ''
                    }`}
                  />

                  {config.overlay?.enabled && (
                    <div
                      onMouseDown={(e) => {
                        e.stopPropagation()
                        e.preventDefault()
                        if (!previewContainerRef.current) return
                        const rect = previewContainerRef.current.getBoundingClientRect()
                        overlayDragRef.current = {
                          mode: 'move',
                          centerX: rect.left + (config.overlay!.xPercent / 100) * rect.width,
                          centerY: rect.top + (config.overlay!.yPercent / 100) * rect.height,
                        }
                      }}
                      style={{
                        left: `${config.overlay.xPercent}%`,
                        top: `${config.overlay.yPercent}%`,
                        transform: `translate(-50%, -50%) rotate(${config.overlay.rotationDeg ?? 0}deg)`,
                      }}
                      title="Drag to move overlay"
                      className="absolute z-10 cursor-move rounded border-2 border-dashed border-indigo-500 bg-indigo-500/15 px-3 py-1.5 shadow-sm"
                    >
                      {/* Rotate handle stem + knob */}
                      <div
                        onMouseDown={(e) => {
                          e.stopPropagation()
                          e.preventDefault()
                          if (!previewContainerRef.current) return
                          const rect = previewContainerRef.current.getBoundingClientRect()
                          overlayDragRef.current = {
                            mode: 'rotate',
                            centerX: rect.left + (config.overlay!.xPercent / 100) * rect.width,
                            centerY: rect.top + (config.overlay!.yPercent / 100) * rect.height,
                          }
                        }}
                        title="Drag to rotate overlay"
                        className="absolute -top-6 left-1/2 flex -translate-x-1/2 cursor-grab flex-col items-center active:cursor-grabbing"
                      >
                        <div className="flex h-4 w-4 items-center justify-center rounded-full border border-indigo-600 bg-white text-[9px] text-indigo-700 shadow">
                          ↻
                        </div>
                        <div className="h-2 w-0.5 bg-indigo-500" />
                      </div>

                      <span className="whitespace-nowrap text-[10px] font-semibold text-indigo-700">
                        {config.overlay.customText.trim() ||
                          (config.overlay.showCounter
                            ? `#${config.overlay.counterStart ?? 1}`
                            : 'Overlay')}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm text-slate-500">
                  Select a photograph to preview the print sheet layout.
                </p>
              )}
            </div>
          </div>

          {/* Print History */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <History className="h-4 w-4 text-slate-500" />
                Print History
              </h2>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    await window.api.photoSheet.clearHistory()
                    void refreshPrintersAndHistory()
                  }}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear
                </button>
              )}
            </div>
            {history.length === 0 ? (
              <p className="text-xs text-slate-500">No print jobs recorded yet.</p>
            ) : (
              <div className="max-h-40 overflow-y-auto text-xs">
                <table className="w-full text-left">
                  <thead className="border-b border-slate-100 text-slate-500">
                    <tr>
                      <th className="py-1.5">Paper</th>
                      <th className="py-1.5">Copies</th>
                      <th className="py-1.5">Status</th>
                      <th className="py-1.5">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {history.map((h) => (
                      <tr key={h.id}>
                        <td className="py-1.5">
                          {h.paperSize} ({h.orientation})
                        </td>
                        <td className="py-1.5">{h.copies}</td>
                        <td className="py-1.5">
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              h.status === 'sent' ? 'text-emerald-700' : 'text-red-600'
                            }`}
                          >
                            {h.status === 'sent' && <CheckCircle2 className="h-3 w-3" />}
                            {h.status}
                          </span>
                        </td>
                        <td className="py-1.5 text-slate-400">
                          {new Date(h.printedAt).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Print Confirmation Modal */}
      {showPrintConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">Confirm Print Job</h3>
            <p className="mt-2 text-sm text-slate-600">
              Send <strong>{printCopies}</strong> copy/copies of{' '}
              <strong>
                {config.paperSize} ({config.orientation})
              </strong>{' '}
              using{' '}
              <strong>
                {scaleMode === 'actual-size' ? 'Actual Size (100%)' : 'Fit to Page'}
              </strong>{' '}
              to <strong>{selectedPrinter || 'System Default Printer'}</strong>?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPrintConfirm(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmPrint()}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
              >
                Confirm & Print
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

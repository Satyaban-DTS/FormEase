import { useState, useRef, useEffect } from 'react'
import * as pdfjsLib from 'pdfjs-dist'
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import {
  ScanText,
  Upload,
  Copy,
  Download,
  Search,
  X,
  FileText,
  Layers,
  Check,
  Crop,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { toast } from 'sonner'
import type { OcrLanguage, OcrProgressEvent, OcrRegion } from '@shared/types/ocr.types'
import { cn } from '../lib/utils'

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl

export function OcrStudio() {
  const [sourceType, setSourceType] = useState<'image' | 'pdf' | 'batch' | null>(null)
  const [sourcePath, setSourcePath] = useState<string>('')
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null)
  const [imageDims, setImageDims] = useState<{ w: number; h: number } | null>(null)

  // PDF state
  const [pdfProxy, setPdfProxy] = useState<pdfjsLib.PDFDocumentProxy | null>(null)
  const [pdfPage, setPdfPage] = useState<number>(1)
  const pdfCanvasRef = useRef<HTMLCanvasElement | null>(null)

  // Batch state
  const [batchPaths, setBatchPaths] = useState<string[]>([])

  // Languages & options
  const [languages, setLanguages] = useState<OcrLanguage[]>(['eng'])
  const [enhanceLowRes, setEnhanceLowRes] = useState<boolean>(true)
  const [useRegion, setUseRegion] = useState<boolean>(false)
  const [region, setRegion] = useState<OcrRegion>({ left: 0, top: 0, width: 200, height: 100 })

  // Run state
  const [isRunning, setIsRunning] = useState<boolean>(false)
  const [progress, setProgress] = useState<OcrProgressEvent | null>(null)
  const activeJobIdRef = useRef<string | null>(null)

  // Output state
  const [extractedText, setExtractedText] = useState<string>('')
  const [confidence, setConfidence] = useState<number | null>(null)
  const [durationMs, setDurationMs] = useState<number | null>(null)
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [copied, setCopied] = useState<boolean>(false)

  useEffect(() => {
    const unsub = window.api.ocr.onProgress((ev) => {
      setProgress(ev)
    })
    return unsub
  }, [])

  useEffect(() => {
    if (sourceType !== 'pdf' || !pdfProxy) return
    const render = async () => {
      const canvas = pdfCanvasRef.current
      if (!canvas) return
      const page = await pdfProxy.getPage(pdfPage)
      const viewport = page.getViewport({ scale: 2.0 })
      const ctx = canvas.getContext('2d')!
      canvas.width = viewport.width
      canvas.height = viewport.height
      await page.render({ canvasContext: ctx, viewport, canvas }).promise
    }
    render().catch((err) => console.error('PDF OCR preview error', err))
  }, [sourceType, pdfProxy, pdfPage])

  const toggleLanguage = (lang: OcrLanguage) => {
    setLanguages((prev) => {
      if (prev.includes(lang)) {
        return prev.length > 1 ? prev.filter((l) => l !== lang) : prev
      }
      return [...prev, lang]
    })
  }

  const handleOpenImage = async () => {
    const res = await window.api.dialog.openFile({
      title: 'Select Image for OCR',
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'tiff', 'bmp'] }],
      multiSelect: false,
    })
    const path = res.data?.paths?.[0]
    if (!res.ok || !path) return

    const inspect = await window.api.image.inspect(path)
    if (!inspect.ok || !inspect.data) {
      toast.error(inspect.error ?? 'Failed to inspect image')
      return
    }
    setSourceType('image')
    setSourcePath(path)
    setPdfProxy(null)
    setImageDims({ w: inspect.data.effectiveWidthPx, h: inspect.data.effectiveHeightPx })
    setRegion({
      left: 0,
      top: 0,
      width: Math.min(200, inspect.data.effectiveWidthPx),
      height: Math.min(100, inspect.data.effectiveHeightPx),
    })

    const prev = await window.api.image.previewDataUrl(path)
    if (prev.ok && prev.data) setImagePreviewUrl(prev.data.dataUrl)
  }

  const handleOpenPdf = async () => {
    const res = await window.api.dialog.openFile({
      title: 'Select Scanned PDF for OCR',
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
      multiSelect: false,
    })
    const path = res.data?.paths?.[0]
    if (!res.ok || !path) return

    const bytesRes = await window.api.pdf.readBytes(path)
    if (!bytesRes.ok || !bytesRes.data) {
      toast.error(bytesRes.error ?? 'Failed to read PDF')
      return
    }
    const raw = Uint8Array.from(atob(bytesRes.data.base64), (c) => c.charCodeAt(0))
    const proxy = await pdfjsLib.getDocument({ data: raw }).promise
    setSourceType('pdf')
    setSourcePath(path)
    setPdfProxy(proxy)
    setPdfPage(1)
    setImagePreviewUrl(null)
  }

  const handleOpenBatch = async () => {
    const res = await window.api.dialog.openFile({
      title: 'Select Multiple Images for Batch OCR',
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'tiff', 'bmp'] }],
      multiSelect: true,
    })
    if (!res.ok || !res.data?.paths?.length) return
    setSourceType('batch')
    setBatchPaths(res.data.paths)
    setPdfProxy(null)
    setImagePreviewUrl(null)
  }

  const handleRunOcr = async () => {
    if (!sourceType) return
    const jobId = crypto.randomUUID()
    activeJobIdRef.current = jobId
    setIsRunning(true)
    setProgress({ jobId, status: 'initializing', progress: 0 })

    try {
      if (sourceType === 'batch') {
        const res = await window.api.ocr.batch({
          jobId,
          sourcePaths: batchPaths,
          languages,
          enhanceLowRes,
        })
        if (!res.ok || !res.data) {
          if (res.code !== 'CANCELLED') toast.error(res.error ?? 'Batch OCR failed')
          return
        }
        const combined = res.data.results
          .map((r) => `=== ${r.sourcePath.split(/[\\/]/).pop()} ===\n${r.ok ? r.text : `[ERROR: ${r.error}]`}`)
          .join('\n\n')
        setExtractedText(combined)
        setConfidence(null)
        setDurationMs(null)
        toast.success(`Batch OCR complete: ${res.data.succeeded} succeeded, ${res.data.failed} failed`)
      } else if (sourceType === 'pdf' && pdfCanvasRef.current) {
        const dataUrl = pdfCanvasRef.current.toDataURL('image/png')
        const res = await window.api.ocr.recognize({
          jobId,
          imageDataUrl: dataUrl,
          languages,
          enhanceLowRes,
        })
        if (!res.ok || !res.data) {
          if (res.code !== 'CANCELLED') toast.error(res.error ?? 'PDF OCR failed')
          return
        }
        setExtractedText(res.data.text)
        setConfidence(res.data.confidence)
        setDurationMs(res.data.durationMs)
        toast.success(`Extracted ${res.data.text.length} characters`)
      } else {
        const res = await window.api.ocr.recognize({
          jobId,
          sourcePath,
          languages,
          region: useRegion ? region : undefined,
          enhanceLowRes,
        })
        if (!res.ok || !res.data) {
          if (res.code !== 'CANCELLED') toast.error(res.error ?? 'OCR failed')
          return
        }
        setExtractedText(res.data.text)
        setConfidence(res.data.confidence)
        setDurationMs(res.data.durationMs)
        toast.success(`Extracted ${res.data.text.length} characters (${res.data.confidence}% confidence)`)
      }
    } finally {
      activeJobIdRef.current = null
      setIsRunning(false)
    }
  }

  const handleCancel = async () => {
    if (activeJobIdRef.current) {
      await window.api.ocr.cancel(activeJobIdRef.current)
      activeJobIdRef.current = null
      setIsRunning(false)
      toast.info('OCR cancelled')
    }
  }

  const handleCopy = async () => {
    await navigator.clipboard.writeText(extractedText)
    setCopied(true)
    toast.success('Copied to clipboard')
    setTimeout(() => setCopied(false), 1500)
  }

  const handleSaveTxt = async () => {
    const saveRes = await window.api.dialog.saveFile({
      title: 'Save Extracted Text',
      defaultName: 'ocr-extracted.txt',
      filters: [{ name: 'Text File', extensions: ['txt'] }],
    })
    if (!saveRes.ok || !saveRes.data?.path) return
    const res = await window.api.ocr.saveText(saveRes.data.path, extractedText)
    if (!res.ok || !res.data) {
      toast.error(res.error ?? 'Save failed')
      return
    }
    toast.success(`Saved (${res.data.sizeBytes} bytes)`)
  }

  const matchCount =
    searchQuery.trim().length > 0
      ? extractedText.split(new RegExp(searchQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')).length - 1
      : 0

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Header / Source Picker */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-cyan-500/10 text-cyan-500 flex items-center justify-center">
            <ScanText className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold">Offline OCR Studio</h2>
            <p className="text-xs text-muted-foreground">
              100% local Tesseract OCR using bundled English, Hindi, and Bengali traineddata.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleOpenImage}
            disabled={isRunning}
            className="px-3 py-2 rounded-md bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90 cursor-pointer flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            Image OCR
          </button>
          <button
            onClick={handleOpenPdf}
            disabled={isRunning}
            className="px-3 py-2 rounded-md border border-border text-xs font-medium hover:bg-muted cursor-pointer flex items-center gap-1.5"
          >
            <FileText className="w-3.5 h-3.5" />
            PDF Page OCR
          </button>
          <button
            onClick={handleOpenBatch}
            disabled={isRunning}
            className="px-3 py-2 rounded-md border border-border text-xs font-medium hover:bg-muted cursor-pointer flex items-center gap-1.5"
          >
            <Layers className="w-3.5 h-3.5" />
            Batch OCR
          </button>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-6">
        {/* Left: Options & Source Preview */}
        <div className="col-span-12 lg:col-span-6 space-y-4">
          <section className="rounded-xl border border-border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">OCR Languages (Multi-language supported)</span>
              <span className="text-[11px] text-muted-foreground">Offline bundled</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {[
                { code: 'eng' as const, label: 'English (eng)' },
                { code: 'hin' as const, label: 'Hindi / हिन्दी (hin)' },
                { code: 'ben' as const, label: 'Bengali / বাংলা (ben)' },
              ].map((l) => (
                <button
                  key={l.code}
                  onClick={() => toggleLanguage(l.code)}
                  className={cn(
                    'px-3 py-1.5 rounded-md border text-xs font-medium cursor-pointer transition-colors',
                    languages.includes(l.code)
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border text-muted-foreground hover:text-foreground',
                  )}
                >
                  {l.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={enhanceLowRes}
                  onChange={(e) => setEnhanceLowRes(e.target.checked)}
                />
                Enhance low-resolution scans
              </label>
              {sourceType === 'image' && imageDims && (
                <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useRegion}
                    onChange={(e) => setUseRegion(e.target.checked)}
                  />
                  <Crop className="w-3.5 h-3.5" />
                  Select region
                </label>
              )}
            </div>

            {sourceType === 'image' && useRegion && imageDims && (
              <div className="grid grid-cols-4 gap-2 pt-1">
                {(['left', 'top', 'width', 'height'] as const).map((k) => (
                  <div key={k}>
                    <label className="text-[11px] text-muted-foreground block mb-1 capitalize">
                      {k} (px)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={k === 'left' || k === 'width' ? imageDims.w : imageDims.h}
                      value={region[k]}
                      onChange={(e) => setRegion((r) => ({ ...r, [k]: Number(e.target.value) }))}
                      className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs font-mono"
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              {isRunning ? (
                <button
                  onClick={handleCancel}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-destructive text-destructive-foreground text-sm font-medium cursor-pointer"
                >
                  <X className="w-4 h-4" />
                  Cancel OCR ({Math.round((progress?.progress ?? 0) * 100)}%)
                </button>
              ) : (
                <button
                  onClick={handleRunOcr}
                  disabled={!sourceType}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 disabled:opacity-40 cursor-pointer"
                >
                  <ScanText className="w-4 h-4" />
                  Run Offline OCR
                </button>
              )}
            </div>
            {isRunning && progress && (
              <div className="space-y-1">
                <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full bg-primary transition-all duration-150"
                    style={{ width: `${Math.round(progress.progress * 100)}%` }}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {progress.fileIndex ? `File ${progress.fileIndex}/${progress.totalFiles} · ` : ''}
                  {progress.status} ({Math.round(progress.progress * 100)}%)
                </p>
              </div>
            )}
          </section>

          {/* Source Preview */}
          <section className="rounded-xl border border-border bg-card p-4 flex flex-col min-h-[300px]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold">Document Preview</span>
              {sourceType === 'pdf' && pdfProxy && (
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setPdfPage((p) => Math.max(1, p - 1))}
                    disabled={pdfPage <= 1}
                    className="p-1 rounded border border-border disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-xs font-mono">
                    {pdfPage} / {pdfProxy.numPages}
                  </span>
                  <button
                    onClick={() => setPdfPage((p) => Math.min(pdfProxy.numPages, p + 1))}
                    disabled={pdfPage >= pdfProxy.numPages}
                    className="p-1 rounded border border-border disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
            <div className="flex-1 rounded-lg bg-muted/40 flex items-center justify-center p-3 overflow-auto">
              {sourceType === 'image' && imagePreviewUrl ? (
                <img
                  src={imagePreviewUrl}
                  alt="OCR Source"
                  className="max-h-[340px] max-w-full object-contain"
                />
              ) : sourceType === 'pdf' && pdfProxy ? (
                <canvas ref={pdfCanvasRef} className="max-w-full shadow bg-white" />
              ) : sourceType === 'batch' ? (
                <div className="text-xs text-muted-foreground space-y-1 w-full">
                  <p className="font-medium text-foreground mb-2">
                    {batchPaths.length} files queued for Batch OCR:
                  </p>
                  {batchPaths.map((p) => (
                    <div key={p} className="truncate font-mono text-[11px]">
                      • {p}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Select an image, scanned PDF, or batch of images above.
                </p>
              )}
            </div>
          </section>
        </div>

        {/* Right: Extracted Text, Search, Correction, Copy/Save */}
        <div className="col-span-12 lg:col-span-6 rounded-xl border border-border bg-card p-4 flex flex-col space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold">Extracted Text (Editable)</span>
              {confidence !== null && (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-primary/10 text-primary font-mono">
                  {confidence}% confidence · {durationMs}ms
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={async () => {
                  if (!extractedText) return
                  const res = await window.api.network.enhanceOcr(extractedText, languages)
                  if (res.ok && res.data?.result) {
                    setExtractedText(res.data.result.text)
                    if (res.data.result.usedOnline) {
                      toast.success(res.data.result.note)
                    } else {
                      toast.info(res.data.result.note)
                    }
                  }
                }}
                disabled={!extractedText || isRunning}
                title="Refine OCR text online if connected & configured (falls back to local offline output)"
                className="px-2.5 py-1 rounded border border-border text-xs hover:bg-muted disabled:opacity-40 cursor-pointer flex items-center gap-1"
              >
                Refine Online
              </button>
              <button
                onClick={handleCopy}
                disabled={!extractedText}
                className="px-2.5 py-1 rounded border border-border text-xs hover:bg-muted disabled:opacity-40 cursor-pointer flex items-center gap-1"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />}
                Copy
              </button>
              <button
                onClick={handleSaveTxt}
                disabled={!extractedText}
                className="px-2.5 py-1 rounded bg-primary text-primary-foreground text-xs hover:bg-primary/90 disabled:opacity-40 cursor-pointer flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                Save TXT
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search extracted text…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-md border border-border bg-background pl-8 pr-3 py-1.5 text-xs"
              />
            </div>
            {searchQuery.trim() && (
              <span className="text-xs text-muted-foreground font-mono">
                {matchCount} match{matchCount === 1 ? '' : 'es'}
              </span>
            )}
          </div>

          <textarea
            value={extractedText}
            onChange={(e) => setExtractedText(e.target.value)}
            placeholder="Recognized Unicode text will appear here. You can edit and correct any text before copying or saving."
            className="flex-1 min-h-[380px] w-full rounded-lg border border-border bg-background p-3 text-sm leading-relaxed font-sans resize-none focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>
      </div>
    </div>
  )
}

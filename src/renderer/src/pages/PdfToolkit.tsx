import { useState, useRef, useEffect, useCallback } from 'react'
import * as pdfjsLib from 'pdfjs-dist'
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import {
  FileText,
  Upload,
  RotateCw,
  Scissors,
  Layers,
  Image as ImageIcon,
  Archive,
  ChevronLeft,
  ChevronRight,
  Info,
  AlertTriangle,
} from 'lucide-react'
import { toast } from 'sonner'
import type { PdfInspectResult, PdfToolsAvailability } from '@shared/types/pdf.types'
import { cn } from '../lib/utils'

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function PdfToolkit() {
  const [pdfInfo, setPdfInfo] = useState<PdfInspectResult | null>(null)
  const [pdfDocProxy, setPdfDocProxy] = useState<pdfjsLib.PDFDocumentProxy | null>(null)
  const [currentPage, setCurrentPage] = useState<number>(1)
  const [activeTab, setActiveTab] = useState<'pages' | 'mergeSplit' | 'convert' | 'compress'>('pages')
  const [tools, setTools] = useState<PdfToolsAvailability | null>(null)
  const [isBusy, setIsBusy] = useState<boolean>(false)

  // Operation inputs
  const [pageListInput, setPageListInput] = useState<string>('1')
  const [rotateAngle, setRotateAngle] = useState<90 | 180 | 270>(90)
  const [mergePaths, setMergePaths] = useState<string[]>([])
  const [pageSizePreset, setPageSizePreset] = useState<'A4' | 'Letter' | 'custom'>('A4')
  const [customWidthMm, setCustomWidthMm] = useState<number>(210)
  const [customHeightMm, setCustomHeightMm] = useState<number>(297)
  const [exportDpi, setExportDpi] = useState<number>(150)
  const [compressPreset, setCompressPreset] = useState<'ebook' | 'screen' | 'printer'>('ebook')

  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    window.api.pdf.checkTools().then((res) => {
      if (res.ok && res.data) setTools(res.data)
    })
  }, [])

  const renderPageToCanvas = useCallback(
    async (doc: pdfjsLib.PDFDocumentProxy, pageNum: number) => {
      const canvas = canvasRef.current
      if (!canvas) return
      const page = await doc.getPage(pageNum)
      const viewport = page.getViewport({ scale: 1.3 })
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      canvas.width = viewport.width
      canvas.height = viewport.height
      await page.render({ canvasContext: ctx, viewport, canvas }).promise
    },
    [],
  )

  useEffect(() => {
    if (pdfDocProxy && currentPage >= 1 && currentPage <= pdfDocProxy.numPages) {
      renderPageToCanvas(pdfDocProxy, currentPage).catch((err) => {
        console.error('PDF.js render error', err)
      })
    }
  }, [pdfDocProxy, currentPage, renderPageToCanvas])

  const loadPdfFile = async (filePath: string) => {
    setIsBusy(true)
    try {
      const inspectRes = await window.api.pdf.inspect(filePath)
      if (!inspectRes.ok || !inspectRes.data) {
        toast.error(inspectRes.error ?? 'Failed to inspect PDF')
        return
      }
      setPdfInfo(inspectRes.data)
      setCurrentPage(1)

      if (inspectRes.data.isEncrypted) {
        setPdfDocProxy(null)
        toast.warning('This PDF is encrypted. Structural editing requires an unencrypted PDF.')
        return
      }

      const bytesRes = await window.api.pdf.readBytes(filePath)
      if (bytesRes.ok && bytesRes.data) {
        const raw = Uint8Array.from(atob(bytesRes.data.base64), (c) => c.charCodeAt(0))
        const proxy = await pdfjsLib.getDocument({ data: raw }).promise
        setPdfDocProxy(proxy)
      }
      toast.success(`Loaded ${inspectRes.data.name} (${inspectRes.data.pageCount} pages)`)
    } finally {
      setIsBusy(false)
    }
  }

  const handleOpenPdf = async () => {
    const res = await window.api.dialog.openFile({
      title: 'Select PDF Document',
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
      multiSelect: false,
    })
    if (res.ok && res.data?.paths?.[0]) {
      await loadPdfFile(res.data.paths[0])
    }
  }

  const parsePageNumbers = (input: string): number[] =>
    input
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n >= 1)

  const handleExtractOrDelete = async (mode: 'extract' | 'delete' | 'reorder') => {
    if (!pdfInfo) return
    const pages = parsePageNumbers(pageListInput)
    if (pages.length === 0) {
      toast.error('Enter comma-separated page numbers (e.g. 1, 3, 2)')
      return
    }
    const saveRes = await window.api.dialog.saveFile({
      title: 'Save PDF',
      defaultName: `${pdfInfo.name.replace(/\.pdf$/i, '')}-${mode}.pdf`,
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    })
    if (!saveRes.ok || !saveRes.data?.path) return

    setIsBusy(true)
    try {
      const res =
        mode === 'extract'
          ? await window.api.pdf.extractPages(pdfInfo.path, saveRes.data.path, pages)
          : mode === 'delete'
            ? await window.api.pdf.deletePages(pdfInfo.path, saveRes.data.path, pages)
            : await window.api.pdf.reorderPages(pdfInfo.path, saveRes.data.path, pages)
      if (!res.ok || !res.data) {
        toast.error(res.error ?? 'Operation failed')
        return
      }
      toast.success(`Saved ${res.data.pageCount} pages (${formatBytes(res.data.fileSizeBytes)})`)
    } finally {
      setIsBusy(false)
    }
  }

  const handleRotate = async () => {
    if (!pdfInfo) return
    const saveRes = await window.api.dialog.saveFile({
      title: 'Save Rotated PDF',
      defaultName: `${pdfInfo.name.replace(/\.pdf$/i, '')}-rotated.pdf`,
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    })
    if (!saveRes.ok || !saveRes.data?.path) return

    setIsBusy(true)
    try {
      const pages = pageListInput.trim() ? parsePageNumbers(pageListInput) : undefined
      const res = await window.api.pdf.rotate(pdfInfo.path, saveRes.data.path, rotateAngle, pages)
      if (!res.ok || !res.data) {
        toast.error(res.error ?? 'Rotate failed')
        return
      }
      toast.success(`Rotated PDF saved (${formatBytes(res.data.fileSizeBytes)})`)
    } finally {
      setIsBusy(false)
    }
  }

  const handlePickMergeFiles = async () => {
    const res = await window.api.dialog.openFile({
      title: 'Select PDFs to Merge',
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
      multiSelect: true,
    })
    if (res.ok && res.data?.paths) {
      setMergePaths(res.data.paths)
    }
  }

  const handleMerge = async () => {
    if (mergePaths.length < 2) {
      toast.error('Select at least 2 PDF files to merge')
      return
    }
    const saveRes = await window.api.dialog.saveFile({
      title: 'Save Merged PDF',
      defaultName: 'merged.pdf',
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    })
    if (!saveRes.ok || !saveRes.data?.path) return

    setIsBusy(true)
    try {
      const res = await window.api.pdf.merge(mergePaths, saveRes.data.path)
      if (!res.ok || !res.data) {
        toast.error(res.error ?? 'Merge failed')
        return
      }
      toast.success(`Merged ${res.data.pageCount} pages (${formatBytes(res.data.fileSizeBytes)})`)
    } finally {
      setIsBusy(false)
    }
  }

  const handleSplitAll = async () => {
    if (!pdfInfo) return
    const dirRes = await window.api.dialog.openDirectory({ title: 'Select Output Folder for Split Pages' })
    if (!dirRes.ok || !dirRes.data?.path) return

    setIsBusy(true)
    try {
      const res = await window.api.pdf.split(pdfInfo.path, dirRes.data.path)
      if (!res.ok || !res.data) {
        toast.error(res.error ?? 'Split failed')
        return
      }
      toast.success(`Split into ${res.data.fileCount} PDF files`)
    } finally {
      setIsBusy(false)
    }
  }

  const handleImagesToPdf = async () => {
    const pickRes = await window.api.dialog.openFile({
      title: 'Select Images for PDF',
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'tiff', 'bmp'] }],
      multiSelect: true,
    })
    if (!pickRes.ok || !pickRes.data?.paths?.length) return

    const saveRes = await window.api.dialog.saveFile({
      title: 'Save PDF',
      defaultName: 'images-combined.pdf',
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    })
    if (!saveRes.ok || !saveRes.data?.path) return

    setIsBusy(true)
    try {
      const res = await window.api.pdf.imagesToPdf({
        imagePaths: pickRes.data.paths,
        outputPath: saveRes.data.path,
        pageSize: pageSizePreset,
        customWidthMm,
        customHeightMm,
        marginMm: 10,
      })
      if (!res.ok || !res.data) {
        toast.error(res.error ?? 'Images to PDF failed')
        return
      }
      toast.success(`Created ${res.data.pageCount}-page PDF (${formatBytes(res.data.fileSizeBytes)})`)
    } finally {
      setIsBusy(false)
    }
  }

  const handleExportCurrentPageAsImage = async () => {
    if (!pdfDocProxy || !pdfInfo) return
    const saveRes = await window.api.dialog.saveFile({
      title: 'Save Page as PNG',
      defaultName: `${pdfInfo.name.replace(/\.pdf$/i, '')}-page-${currentPage}.png`,
      filters: [{ name: 'PNG', extensions: ['png'] }],
    })
    if (!saveRes.ok || !saveRes.data?.path) return

    setIsBusy(true)
    try {
      const page = await pdfDocProxy.getPage(currentPage)
      const scale = exportDpi / 72
      const viewport = page.getViewport({ scale })
      const offscreen = document.createElement('canvas')
      offscreen.width = Math.round(viewport.width)
      offscreen.height = Math.round(viewport.height)
      const ctx = offscreen.getContext('2d')!
      await page.render({ canvasContext: ctx, viewport, canvas: offscreen }).promise
      const dataUrl = offscreen.toDataURL('image/png')

      const res = await window.api.pdf.saveRenderedPage({
        dataUrl,
        outputPath: saveRes.data.path,
        format: 'png',
        quality: 95,
        dpi: exportDpi,
      })
      if (!res.ok || !res.data) {
        toast.error(res.error ?? 'Failed to save page image')
        return
      }
      toast.success(`Exported page ${currentPage} at ${exportDpi} DPI`)
    } finally {
      setIsBusy(false)
    }
  }

  const handleConvertPageSize = async () => {
    if (!pdfInfo) return
    const saveRes = await window.api.dialog.saveFile({
      title: 'Save Converted PDF',
      defaultName: `${pdfInfo.name.replace(/\.pdf$/i, '')}-${pageSizePreset}.pdf`,
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    })
    if (!saveRes.ok || !saveRes.data?.path) return

    setIsBusy(true)
    try {
      const res = await window.api.pdf.convertPageSize({
        sourcePath: pdfInfo.path,
        outputPath: saveRes.data.path,
        pageSize: pageSizePreset,
        customWidthMm,
        customHeightMm,
        preserveOrientation: true,
      })
      if (!res.ok || !res.data) {
        toast.error(res.error ?? 'Page size conversion failed')
        return
      }
      toast.success(`Converted ${res.data.pageCount} pages to ${pageSizePreset}`)
    } finally {
      setIsBusy(false)
    }
  }

  const handleCompressPdf = async () => {
    if (!pdfInfo) return
    const saveRes = await window.api.dialog.saveFile({
      title: 'Save Compressed PDF',
      defaultName: `${pdfInfo.name.replace(/\.pdf$/i, '')}-compressed.pdf`,
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    })
    if (!saveRes.ok || !saveRes.data?.path) return

    setIsBusy(true)
    try {
      const res = await window.api.pdf.compress({
        sourcePath: pdfInfo.path,
        outputPath: saveRes.data.path,
        preset: compressPreset,
      })
      if (!res.ok || !res.data) {
        toast.error(res.error ?? 'PDF compression failed')
        return
      }
      if (res.data.compressed) {
        toast.success(
          `Compressed by ${res.data.savingsPercent}% (${formatBytes(res.data.outputSizeBytes)}) via ${res.data.methodUsed}`,
        )
      } else {
        toast.warning(res.data.warnings[0] ?? 'File size could not be reduced further')
      }
    } finally {
      setIsBusy(false)
    }
  }

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-red-500/10 text-red-500 flex items-center justify-center">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold">PDF Toolkit</h2>
            <p className="text-xs text-muted-foreground">
              {pdfInfo
                ? `${pdfInfo.name} · ${pdfInfo.pageCount} pages · ${formatBytes(pdfInfo.fileSizeBytes)}`
                : 'Open a PDF or convert images into a PDF'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleOpenPdf}
            disabled={isBusy}
            className="px-3 py-2 rounded-md bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90 cursor-pointer flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            Open PDF
          </button>
          <button
            onClick={handleImagesToPdf}
            disabled={isBusy}
            className="px-3 py-2 rounded-md border border-border text-xs font-medium hover:bg-muted cursor-pointer flex items-center gap-1.5"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            Images to PDF
          </button>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-6">
        {/* Left: Operations + Metadata */}
        <div className="col-span-12 lg:col-span-5 space-y-4">
          <div className="grid grid-cols-4 gap-1 rounded-lg bg-muted p-1">
            {[
              { id: 'pages', label: 'Pages', icon: RotateCw },
              { id: 'mergeSplit', label: 'Merge/Split', icon: Layers },
              { id: 'convert', label: 'Convert', icon: Scissors },
              { id: 'compress', label: 'Compress', icon: Archive },
            ].map((t) => {
              const Icon = t.icon
              return (
                <button
                  key={t.id}
                  onClick={() => setActiveTab(t.id as typeof activeTab)}
                  className={cn(
                    'flex items-center justify-center gap-1 py-1.5 rounded-md text-[11px] font-medium cursor-pointer',
                    activeTab === t.id
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Icon className="w-3 h-3" />
                  {t.label}
                </button>
              )
            })}
          </div>

          <section className="rounded-xl border border-border bg-card p-4 space-y-3">
            {activeTab === 'pages' && (
              <>
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">
                    Pages (comma-separated, e.g. 1, 3, 2)
                  </label>
                  <input
                    type="text"
                    value={pageListInput}
                    onChange={(e) => setPageListInput(e.target.value)}
                    className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-xs font-mono"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    onClick={() => handleExtractOrDelete('extract')}
                    disabled={!pdfInfo || isBusy}
                    className="px-2 py-1.5 rounded-md border border-border text-xs hover:bg-muted disabled:opacity-40 cursor-pointer"
                  >
                    Extract
                  </button>
                  <button
                    onClick={() => handleExtractOrDelete('delete')}
                    disabled={!pdfInfo || isBusy}
                    className="px-2 py-1.5 rounded-md border border-border text-xs hover:bg-muted disabled:opacity-40 cursor-pointer"
                  >
                    Delete
                  </button>
                  <button
                    onClick={() => handleExtractOrDelete('reorder')}
                    disabled={!pdfInfo || isBusy}
                    className="px-2 py-1.5 rounded-md border border-border text-xs hover:bg-muted disabled:opacity-40 cursor-pointer"
                  >
                    Reorder
                  </button>
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-border">
                  <select
                    value={rotateAngle}
                    onChange={(e) => setRotateAngle(Number(e.target.value) as 90 | 180 | 270)}
                    className="rounded-md border border-border bg-background px-2 py-1.5 text-xs"
                  >
                    <option value={90}>90° CW</option>
                    <option value={180}>180°</option>
                    <option value={270}>270° (90° CCW)</option>
                  </select>
                  <button
                    onClick={handleRotate}
                    disabled={!pdfInfo || isBusy}
                    className="flex-1 px-3 py-1.5 rounded-md bg-primary text-primary-foreground text-xs font-medium disabled:opacity-40 cursor-pointer"
                  >
                    Rotate &amp; Save
                  </button>
                </div>
              </>
            )}

            {activeTab === 'mergeSplit' && (
              <>
                <div className="space-y-2">
                  <button
                    onClick={handlePickMergeFiles}
                    className="w-full px-3 py-2 rounded-md border border-border text-xs hover:bg-muted cursor-pointer"
                  >
                    Select PDFs to Merge ({mergePaths.length} selected)
                  </button>
                  <button
                    onClick={handleMerge}
                    disabled={mergePaths.length < 2 || isBusy}
                    className="w-full px-3 py-2 rounded-md bg-primary text-primary-foreground text-xs font-medium disabled:opacity-40 cursor-pointer"
                  >
                    Merge Selected PDFs
                  </button>
                </div>
                <div className="pt-2 border-t border-border">
                  <button
                    onClick={handleSplitAll}
                    disabled={!pdfInfo || isBusy}
                    className="w-full px-3 py-2 rounded-md border border-border text-xs hover:bg-muted disabled:opacity-40 cursor-pointer"
                  >
                    Split Current PDF into Individual Pages
                  </button>
                </div>
              </>
            )}

            {activeTab === 'convert' && (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={pageSizePreset}
                    onChange={(e) => setPageSizePreset(e.target.value as 'A4' | 'Letter' | 'custom')}
                    className="rounded-md border border-border bg-background px-2 py-1.5 text-xs"
                  >
                    <option value="A4">A4 (210×297 mm)</option>
                    <option value="Letter">Letter</option>
                    <option value="custom">Custom (mm)</option>
                  </select>
                  <input
                    type="number"
                    disabled={pageSizePreset !== 'custom'}
                    value={customWidthMm}
                    onChange={(e) => setCustomWidthMm(Number(e.target.value))}
                    className="rounded-md border border-border bg-background px-2 py-1.5 text-xs font-mono disabled:opacity-40"
                  />
                  <input
                    type="number"
                    disabled={pageSizePreset !== 'custom'}
                    value={customHeightMm}
                    onChange={(e) => setCustomHeightMm(Number(e.target.value))}
                    className="rounded-md border border-border bg-background px-2 py-1.5 text-xs font-mono disabled:opacity-40"
                  />
                </div>
                <button
                  onClick={handleConvertPageSize}
                  disabled={!pdfInfo || isBusy}
                  className="w-full px-3 py-2 rounded-md bg-primary text-primary-foreground text-xs font-medium disabled:opacity-40 cursor-pointer"
                >
                  Convert PDF Page Size
                </button>
                <div className="flex items-center gap-2 pt-2 border-t border-border">
                  <input
                    type="number"
                    min={72}
                    max={600}
                    value={exportDpi}
                    onChange={(e) => setExportDpi(Number(e.target.value))}
                    className="w-24 rounded-md border border-border bg-background px-2 py-1.5 text-xs font-mono"
                  />
                  <button
                    onClick={handleExportCurrentPageAsImage}
                    disabled={!pdfDocProxy || isBusy}
                    className="flex-1 px-3 py-1.5 rounded-md border border-border text-xs hover:bg-muted disabled:opacity-40 cursor-pointer"
                  >
                    Export Page {currentPage} as PNG
                  </button>
                </div>
              </>
            )}

            {activeTab === 'compress' && (
              <>
                <select
                  value={compressPreset}
                  onChange={(e) => setCompressPreset(e.target.value as 'ebook' | 'screen' | 'printer')}
                  className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
                >
                  <option value="ebook">Standard (150 DPI / eBook)</option>
                  <option value="screen">Maximum (72 DPI / Screen)</option>
                  <option value="printer">High Quality (300 DPI / Print)</option>
                </select>
                <button
                  onClick={handleCompressPdf}
                  disabled={!pdfInfo || isBusy}
                  className="w-full px-3 py-2 rounded-md bg-primary text-primary-foreground text-xs font-medium disabled:opacity-40 cursor-pointer"
                >
                  Compress PDF
                </button>
                {tools && (
                  <p className="text-[11px] text-muted-foreground">
                    qpdf: {tools.qpdfAvailable ? 'Installed' : 'Not detected'} · Ghostscript:{' '}
                    {tools.ghostscriptAvailable ? 'Installed' : 'Not detected (using pdf-lib)'}
                  </p>
                )}
              </>
            )}
          </section>

          {/* Metadata Inspection */}
          {pdfInfo && (
            <section className="rounded-xl border border-border bg-card p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Info className="w-3.5 h-3.5 text-primary" />
                <span>Metadata Inspection</span>
              </div>
              <div className="grid grid-cols-2 gap-y-1 text-xs">
                <span className="text-muted-foreground">Pages</span>
                <span className="font-mono text-right">{pdfInfo.pageCount}</span>
                <span className="text-muted-foreground">Encrypted</span>
                <span className="font-mono text-right">{pdfInfo.isEncrypted ? 'Yes' : 'No'}</span>
                <span className="text-muted-foreground">Title</span>
                <span className="truncate text-right">{pdfInfo.title || '—'}</span>
                <span className="text-muted-foreground">Producer</span>
                <span className="truncate text-right">{pdfInfo.producer || '—'}</span>
                {pdfInfo.pages[currentPage - 1] && (
                  <>
                    <span className="text-muted-foreground">Page {currentPage} Size</span>
                    <span className="font-mono text-right">
                      {pdfInfo.pages[currentPage - 1].widthMm}×
                      {pdfInfo.pages[currentPage - 1].heightMm} mm (
                      {pdfInfo.pages[currentPage - 1].rotation}°)
                    </span>
                  </>
                )}
              </div>
            </section>
          )}
        </div>

        {/* Right: PDF.js Canvas Preview */}
        <div className="col-span-12 lg:col-span-7 rounded-xl border border-border bg-card p-4 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold">PDF.js Preview</span>
            {pdfDocProxy && (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage <= 1}
                  className="p-1 rounded border border-border disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono">
                  {currentPage} / {pdfDocProxy.numPages}
                </span>
                <button
                  onClick={() => setCurrentPage((p) => Math.min(pdfDocProxy.numPages, p + 1))}
                  disabled={currentPage >= pdfDocProxy.numPages}
                  className="p-1 rounded border border-border disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
          <div className="flex-1 min-h-[420px] rounded-lg bg-muted/40 flex items-center justify-center p-4 overflow-auto">
            {pdfInfo?.isEncrypted ? (
              <div className="text-center space-y-2 max-w-sm">
                <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto" />
                <p className="text-xs text-muted-foreground">
                  Encrypted PDF preview is unavailable without unlocking.
                </p>
              </div>
            ) : pdfDocProxy ? (
              <canvas ref={canvasRef} className="max-w-full shadow-md bg-white" />
            ) : (
              <p className="text-xs text-muted-foreground">
                Open a PDF document to inspect pages, metadata, and preview.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

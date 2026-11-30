import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FilePlus2,
  FolderArchive,
  FolderOpen,
  Image as ImageIcon,
  PenTool,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react'
import type { PresetItem } from '@shared/types/preset.types'
import type {
  WizardDocumentItem,
  WizardDraftState,
  WizardDraftSummary,
  WizardExportResult,
  WizardValidationItem,
} from '@shared/types/wizard.types'
import { StudioHeader } from '../components/ui/StudioHeader'

const WIZARD_STEPS = [
  { id: 1, label: 'Select Preset' },
  { id: 2, label: 'Requirements' },
  { id: 3, label: 'Import Photo' },
  { id: 4, label: 'Prepare Photo' },
  { id: 5, label: 'Import Signature' },
  { id: 6, label: 'Prepare Signature' },
  { id: 7, label: 'Import Documents' },
  { id: 8, label: 'Validate Docs' },
  { id: 9, label: 'Checklist' },
  { id: 10, label: 'Export Package' },
]

function createInitialDraft(): WizardDraftState {
  return {
    applicationName: '',
    presetId: '',
    currentStep: 1,
    photo: {
      crop: { enabled: false, left: 0, top: 0, width: 400, height: 500 },
      resize: {
        enabled: true,
        width: 413,
        height: 531,
        unit: 'px',
        dpi: 300,
        maintainAspect: false,
      },
      compress: {
        enabled: true,
        mode: 'maxSize',
        targetKb: 50,
        quality: 85,
        minQuality: 50,
      },
      border: {
        enabled: false,
        thicknessPx: 2,
        colour: '#000000',
      },
      nameDob: {
        enabled: false,
        name: '',
        dob: '',
        position: 'below-image',
        fontFamily: 'sans',
        fontSize: 16,
        textColour: '#111111',
        stripColour: '#ffffff',
      },
      format: 'jpeg',
    },
    signature: {
      crop: { enabled: false, left: 0, top: 0, width: 300, height: 100 },
      clean: {
        autoTrim: true,
        grayscale: true,
        brightness: 1,
        contrast: 1.3,
        threshold: null,
        backgroundMode: 'white',
      },
      resize: {
        enabled: true,
        width: 300,
        height: 100,
        unit: 'px',
        dpi: 300,
      },
      compress: {
        enabled: true,
        targetKb: 30,
        minQuality: 50,
      },
      format: 'jpeg',
    },
    documents: [],
  }
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 KB'
  return `${(bytes / 1024).toFixed(1)} KB`
}

export function FormWizard() {
  const [draft, setDraft] = useState<WizardDraftState>(createInitialDraft)
  const [presets, setPresets] = useState<PresetItem[]>([])
  const [savedDrafts, setSavedDrafts] = useState<WizardDraftSummary[]>([])
  const [presetSearch, setPresetSearch] = useState('')
  const [exportDir, setExportDir] = useState('')
  const [exportResult, setExportResult] = useState<WizardExportResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [saveStatus, setSaveStatus] = useState<string>('')
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; text: string } | null>(null)
  const [photoSourcePreview, setPhotoSourcePreview] = useState<string>('')
  const [photoSourceMeta, setPhotoSourceMeta] = useState<{
    widthPx: number
    heightPx: number
    fileSizeBytes: number
    format: string
    dpi: number
  } | null>(null)
  const [sigSourcePreview, setSigSourcePreview] = useState<string>('')
  const [sigSourceMeta, setSigSourceMeta] = useState<{
    widthPx: number
    heightPx: number
    fileSizeBytes: number
    format: string
  } | null>(null)
  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const loadSourcePreview = useCallback(async (kind: 'photo' | 'signature', filePath: string) => {
    const [inspectRes, prevRes] = await Promise.all([
      window.api.image.inspect(filePath),
      window.api.image.process({
        sourcePath: filePath,
        autoOrient: true,
        rotateDeg: 0,
        flipH: false,
        flipV: false,
        grayscale: false,
        dpi: 300,
        format: 'png',
        quality: 85,
        previewOnly: true,
      }),
    ])
    if (kind === 'photo') {
      if (inspectRes.ok && inspectRes.data) {
        setPhotoSourceMeta({
          widthPx: inspectRes.data.effectiveWidthPx,
          heightPx: inspectRes.data.effectiveHeightPx,
          fileSizeBytes: inspectRes.data.fileSizeBytes,
          format: inspectRes.data.format,
          dpi: inspectRes.data.dpi,
        })
      }
      if (prevRes.ok && prevRes.data?.previewDataUrl) {
        setPhotoSourcePreview(prevRes.data.previewDataUrl)
      }
    } else {
      if (inspectRes.ok && inspectRes.data) {
        setSigSourceMeta({
          widthPx: inspectRes.data.effectiveWidthPx,
          heightPx: inspectRes.data.effectiveHeightPx,
          fileSizeBytes: inspectRes.data.fileSizeBytes,
          format: inspectRes.data.format,
        })
      }
      if (prevRes.ok && prevRes.data?.previewDataUrl) {
        setSigSourcePreview(prevRes.data.previewDataUrl)
      }
    }
  }, [])

  const selectedPreset = useMemo(
    () => presets.find((p) => p.id === draft.presetId) ?? null,
    [presets, draft.presetId],
  )

  const refreshDrafts = useCallback(async () => {
    const res = await window.api.wizard.listDrafts()
    if (res.ok && res.data?.drafts) {
      setSavedDrafts(res.data.drafts)
    }
  }, [])

  useEffect(() => {
    window.api.preset.list().then((res) => {
      if (res.ok && res.data?.presets) setPresets(res.data.presets)
    })
    void refreshDrafts()
  }, [refreshDrafts])

  const handleSaveDraft = useCallback(
    async (silent = false) => {
      if (!draft.presetId && !draft.applicationName.trim()) return
      const res = await window.api.wizard.saveDraft(draft)
      if (res.ok && res.data?.draft) {
        setDraft((prev) => ({
          ...prev,
          projectId: res.data!.draft.projectId,
          lastSavedAt: res.data!.draft.lastSavedAt,
        }))
        setSaveStatus(`Saved at ${new Date().toLocaleTimeString()}`)
        void refreshDrafts()
        if (!silent) {
          setBanner({ type: 'success', text: 'Draft saved locally.' })
        }
      }
    },
    [draft, refreshDrafts],
  )

  // Debounced autosave when presetId is chosen
  useEffect(() => {
    if (!draft.presetId) return
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current)
    autosaveTimer.current = setTimeout(() => {
      void handleSaveDraft(true)
    }, 1500)
    return () => {
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current)
    }
  }, [
    draft.presetId,
    draft.applicationName,
    draft.currentStep,
    draft.photo.preparedPath,
    draft.signature.preparedPath,
    draft.documents.length,
    handleSaveDraft,
  ])

  const applyPresetToDraft = (preset: PresetItem) => {
    const p = preset.config.photo
    const s = preset.config.signature
    setDraft((prev) => ({
      ...prev,
      presetId: preset.id,
      applicationName: prev.applicationName.trim() ? prev.applicationName : preset.name,
      photo: p
        ? {
            ...prev.photo,
            resize: {
              ...prev.photo.resize,
              enabled: p.enabled,
              width: p.width,
              height: p.height,
              unit: p.unit,
              dpi: p.dpi,
            },
            compress: {
              ...prev.photo.compress,
              enabled: p.maxKb > 0,
              targetKb: p.maxKb,
            },
            border: {
              ...prev.photo.border,
              enabled: p.borderThicknessPx > 0,
              thicknessPx: p.borderThicknessPx,
              colour: p.borderColour,
            },
            nameDob: {
              ...prev.photo.nameDob,
              enabled: p.requireNameDob,
              position: p.nameDobPosition,
            },
            format: (p.formats[0] ?? 'jpeg') as 'jpeg' | 'png' | 'webp',
          }
        : prev.photo,
      signature: s
        ? {
            ...prev.signature,
            resize: {
              ...prev.signature.resize,
              enabled: s.enabled,
              width: s.width,
              height: s.height,
              unit: s.unit,
              dpi: s.dpi,
            },
            compress: {
              ...prev.signature.compress,
              enabled: s.maxKb > 0,
              targetKb: s.maxKb,
            },
            clean: {
              ...prev.signature.clean,
              backgroundMode: s.backgroundMode === 'transparent' ? 'transparent' : 'white',
            },
            format: (s.formats[0] ?? 'jpeg') as 'jpeg' | 'png',
          }
        : prev.signature,
    }))
    setBanner(null)
  }

  const handleLoadDraft = async (projectId: string) => {
    const res = await window.api.wizard.loadDraft(projectId)
    if (res.ok && res.data?.draft) {
      setDraft(res.data.draft)
      setExportResult(null)
      setBanner({ type: 'success', text: `Resumed draft "${res.data.draft.applicationName}".` })
    } else {
      setBanner({ type: 'error', text: res.error ?? 'Failed to load draft.' })
    }
  }

  const handleDeleteDraft = async (projectId: string) => {
    await window.api.wizard.deleteDraft(projectId)
    void refreshDrafts()
  }

  const handlePickPhoto = async () => {
    const res = await window.api.dialog.openFile({
      title: 'Select Photograph',
      multiSelect: false,
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'tiff'] }],
    })
    if (res.ok && res.data?.paths?.[0]) {
      const sourcePath = res.data.paths[0]
      setDraft((prev) => ({
        ...prev,
        photo: {
          ...prev.photo,
          sourcePath,
          preparedPath: undefined,
          previewDataUrl: undefined,
          actualMetrics: undefined,
        },
      }))
      void loadSourcePreview('photo', sourcePath)
    }
  }

  const handlePreparePhoto = useCallback(async () => {
    if (!draft.photo.sourcePath) return
    setBusy(true)
    setBanner(null)
    try {
      const res = await window.api.wizard.preparePhoto(draft.photo)
      if (res.ok && res.data) {
        setDraft((prev) => ({
          ...prev,
          photo: {
            ...prev.photo,
            preparedPath: res.data!.preparedPath,
            previewDataUrl: res.data!.previewDataUrl,
            actualMetrics: res.data!.actualMetrics,
          },
        }))
      } else {
        setBanner({ type: 'error', text: res.error ?? 'Failed to process photograph.' })
      }
    } finally {
      setBusy(false)
    }
  }, [draft.photo])

  useEffect(() => {
    if (draft.currentStep !== 4 || !draft.photo.sourcePath) return
    const timer = setTimeout(() => {
      void handlePreparePhoto()
    }, 350)
    return () => clearTimeout(timer)
  }, [
    draft.currentStep,
    draft.photo.sourcePath,
    draft.photo.resize,
    draft.photo.compress,
    draft.photo.border,
    draft.photo.nameDob,
    draft.photo.format,
  ])

  const handlePickSignature = async () => {
    const res = await window.api.dialog.openFile({
      title: 'Select Signature Image',
      multiSelect: false,
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'tiff'] }],
    })
    if (res.ok && res.data?.paths?.[0]) {
      const sourcePath = res.data.paths[0]
      setDraft((prev) => ({
        ...prev,
        signature: {
          ...prev.signature,
          sourcePath,
          preparedPath: undefined,
          previewDataUrl: undefined,
          actualMetrics: undefined,
        },
      }))
      void loadSourcePreview('signature', sourcePath)
    }
  }

  const handlePrepareSignature = useCallback(async () => {
    if (!draft.signature.sourcePath) return
    setBusy(true)
    setBanner(null)
    try {
      const res = await window.api.wizard.prepareSignature(draft.signature)
      if (res.ok && res.data) {
        setDraft((prev) => ({
          ...prev,
          signature: {
            ...prev.signature,
            preparedPath: res.data!.preparedPath,
            previewDataUrl: res.data!.previewDataUrl,
            actualMetrics: res.data!.actualMetrics,
          },
        }))
      } else {
        setBanner({ type: 'error', text: res.error ?? 'Failed to process signature.' })
      }
    } finally {
      setBusy(false)
    }
  }, [draft.signature])

  useEffect(() => {
    if (draft.currentStep !== 6 || !draft.signature.sourcePath) return
    const timer = setTimeout(() => {
      void handlePrepareSignature()
    }, 350)
    return () => clearTimeout(timer)
  }, [
    draft.currentStep,
    draft.signature.sourcePath,
    draft.signature.clean,
    draft.signature.resize,
    draft.signature.compress,
    draft.signature.format,
  ])

  const handleAddDocuments = async () => {
    if (!draft.presetId) return
    const res = await window.api.dialog.openFile({
      title: 'Import Supporting Documents',
      multiSelect: true,
      filters: [
        { name: 'Documents & Images', extensions: ['pdf', 'jpg', 'jpeg', 'png', 'webp'] },
      ],
    })
    if (!res.ok || !res.data?.paths?.length) return

    setBusy(true)
    try {
      const added: WizardDocumentItem[] = []
      for (const path of res.data.paths) {
        const valRes = await window.api.wizard.validateDocument({
          sourcePath: path,
          label: '',
          required: true,
          presetId: draft.presetId,
        })
        if (valRes.ok && valRes.data?.document) {
          added.push(valRes.data.document)
        }
      }
      setDraft((prev) => ({
        ...prev,
        documents: [...prev.documents, ...added],
      }))
    } finally {
      setBusy(false)
    }
  }

  const handleValidateAllDocuments = async () => {
    if (!draft.presetId) return
    setBusy(true)
    try {
      const updated: WizardDocumentItem[] = []
      for (const doc of draft.documents) {
        const res = await window.api.wizard.validateDocument({
          id: doc.id,
          sourcePath: doc.sourcePath,
          label: doc.label,
          required: doc.required,
          presetId: draft.presetId,
        })
        updated.push(res.ok && res.data?.document ? res.data.document : doc)
      }
      setDraft((prev) => ({ ...prev, documents: updated }))
      setBanner({ type: 'success', text: 'Document validation completed.' })
    } finally {
      setBusy(false)
    }
  }

  const checklist: WizardValidationItem[] = useMemo(() => {
    if (!selectedPreset) return []
    const items: WizardValidationItem[] = []
    const pSpec = selectedPreset.config.photo
    if (pSpec?.enabled) {
      if (!draft.photo.sourcePath) {
        items.push({
          category: 'photo',
          label: 'Candidate Photograph',
          required: true,
          status: 'fail',
          details: 'No photograph imported.',
          warnings: [],
        })
      } else if (!draft.photo.actualMetrics) {
        items.push({
          category: 'photo',
          label: 'Candidate Photograph',
          required: true,
          status: 'warning',
          details: 'Imported, but not yet processed in Step 4.',
          warnings: ['Click "Apply & Preview" in Step 4.'],
        })
      } else {
        const kb = draft.photo.actualMetrics.fileSizeBytes / 1024
        const warnings: string[] = []
        if (pSpec.maxKb > 0 && kb > pSpec.maxKb) {
          warnings.push(`Size ${kb.toFixed(1)} KB exceeds ${pSpec.maxKb} KB.`)
        }
        items.push({
          category: 'photo',
          label: 'Candidate Photograph',
          required: true,
          status: warnings.length ? 'warning' : 'pass',
          details: `${draft.photo.actualMetrics.widthPx}×${draft.photo.actualMetrics.heightPx} px · ${kb.toFixed(1)} KB`,
          warnings,
        })
      }
    }

    const sSpec = selectedPreset.config.signature
    if (sSpec?.enabled) {
      if (!draft.signature.sourcePath) {
        items.push({
          category: 'signature',
          label: 'Candidate Signature',
          required: true,
          status: 'fail',
          details: 'No signature imported.',
          warnings: [],
        })
      } else if (!draft.signature.actualMetrics) {
        items.push({
          category: 'signature',
          label: 'Candidate Signature',
          required: true,
          status: 'warning',
          details: 'Imported, but not yet processed in Step 6.',
          warnings: ['Click "Apply & Preview" in Step 6.'],
        })
      } else {
        const kb = draft.signature.actualMetrics.fileSizeBytes / 1024
        const warnings: string[] = []
        if (sSpec.maxKb > 0 && kb > sSpec.maxKb) {
          warnings.push(`Size ${kb.toFixed(1)} KB exceeds ${sSpec.maxKb} KB.`)
        }
        items.push({
          category: 'signature',
          label: 'Candidate Signature',
          required: true,
          status: warnings.length ? 'warning' : 'pass',
          details: `${draft.signature.actualMetrics.widthPx}×${draft.signature.actualMetrics.heightPx} px · ${kb.toFixed(1)} KB`,
          warnings,
        })
      }
    }

    const dSpec = selectedPreset.config.document
    if (dSpec?.enabled && draft.documents.length === 0) {
      items.push({
        category: 'document',
        label: 'Supporting Documents',
        required: true,
        status: 'fail',
        details: 'No supporting documents imported.',
        warnings: [],
      })
    } else {
      for (const doc of draft.documents) {
        items.push({
          category: 'document',
          label: doc.label || doc.fileName,
          required: doc.required,
          status: doc.validation.errors.length
            ? 'fail'
            : doc.validation.warnings.length
              ? 'warning'
              : 'pass',
          details: `${formatBytes(doc.fileSizeBytes)} · ${doc.format.toUpperCase()}`,
          warnings: [...doc.validation.errors, ...doc.validation.warnings],
        })
      }
    }
    return items
  }, [draft, selectedPreset])

  const handleExportPackage = async () => {
    if (!draft.presetId) return
    if (!exportDir.trim()) {
      setBanner({ type: 'error', text: 'Select a destination folder for the package.' })
      return
    }
    setBusy(true)
    setBanner(null)
    try {
      const res = await window.api.wizard.exportPackage({
        draft,
        presetId: draft.presetId,
        baseOutputDir: exportDir,
      })
      if (res.ok && res.data?.result) {
        setExportResult(res.data.result)
        setDraft((prev) => ({ ...prev, lastExportDir: res.data!.result.packageDir }))
        setBanner({
          type: 'success',
          text: `Application package exported to ${res.data.result.packageDir}`,
        })
        void refreshDrafts()
      } else {
        setBanner({ type: 'error', text: res.error ?? 'Failed to export application package.' })
      }
    } finally {
      setBusy(false)
    }
  }

  const filteredPresets = useMemo(() => {
    const q = presetSearch.trim().toLowerCase()
    if (!q) return presets
    return presets.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q),
    )
  }, [presets, presetSearch])

  const step = draft.currentStep

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 p-6">
      {/* Header */}
      <StudioHeader
        title="Form Preparation Wizard"
        subtitle="Guided 10-step offline workflow to prepare, validate, and package application files."
        icon={Sparkles}
        accent="from-indigo-500 to-violet-600 shadow-indigo-500/20"
        actions={
          <>
            {saveStatus && <span className="text-xs text-muted-foreground">{saveStatus}</span>}
            <button
              type="button"
              onClick={() => void handleSaveDraft(false)}
              disabled={!draft.presetId && !draft.applicationName.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50 cursor-pointer"
            >
              <Save className="h-4 w-4" />
              Save Draft
            </button>
          </>
        }
      />

      {/* Stepper */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex min-w-[780px] items-center justify-between gap-1">
          {WIZARD_STEPS.map((s) => {
            const active = s.id === step
            const done = s.id < step
            return (
              <button
                key={s.id}
                type="button"
                disabled={!draft.presetId && s.id > 1}
                onClick={() => setDraft((prev) => ({ ...prev, currentStep: s.id }))}
                className={`flex flex-1 flex-col items-center gap-1 rounded-lg px-2 py-1.5 text-center transition-colors disabled:opacity-40 ${
                  active
                    ? 'bg-indigo-50 text-indigo-700'
                    : done
                      ? 'text-emerald-700 hover:bg-slate-50'
                      : 'text-slate-500 hover:bg-slate-50'
                }`}
              >
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                    active
                      ? 'bg-indigo-600 text-white'
                      : done
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {s.id}
                </span>
                <span className="text-[11px] font-medium leading-tight">{s.label}</span>
              </button>
            )
          })}
        </div>
      </div>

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

      {/* Step Content */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        {/* STEP 1 */}
        {step === 1 && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
              <h2 className="text-lg font-semibold text-slate-900">
                Step 1: Select Application Preset
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Application / Project Name *
                  </label>
                  <input
                    type="text"
                    value={draft.applicationName}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, applicationName: e.target.value }))
                    }
                    placeholder="e.g. UPSC CSE 2026 - John Doe"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Search Presets
                  </label>
                  <input
                    type="text"
                    value={presetSearch}
                    onChange={(e) => setPresetSearch(e.target.value)}
                    placeholder="Filter by exam or portal..."
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid max-h-[340px] grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
                {filteredPresets.map((p) => {
                  const selected = p.id === draft.presetId
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyPresetToDraft(p)}
                      className={`rounded-lg border p-3 text-left transition-all ${
                        selected
                          ? 'border-indigo-600 bg-indigo-50 ring-1 ring-indigo-600'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-900">{p.name}</span>
                        {selected && <CheckCircle2 className="h-4 w-4 text-indigo-600" />}
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        Photo: {p.config.photo?.enabled ? `${p.config.photo.width}×${p.config.photo.height} ${p.config.photo.unit}, ≤${p.config.photo.maxKb} KB` : 'Optional'}
                      </p>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Saved Drafts */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <h3 className="mb-3 text-sm font-semibold text-slate-800">Resume Saved Draft</h3>
              {savedDrafts.length === 0 ? (
                <p className="text-xs text-slate-500">No saved drafts yet.</p>
              ) : (
                <div className="space-y-2">
                  {savedDrafts.map((d) => (
                    <div
                      key={d.projectId}
                      className="flex items-center justify-between rounded-lg border border-slate-200 bg-white p-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => void handleLoadDraft(d.projectId)}
                        className="flex-1 text-left"
                      >
                        <div className="text-sm font-medium text-slate-800">
                          {d.applicationName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Step {d.currentStep}/10 · {d.status}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteDraft(d.projectId)}
                        className="rounded p-1 text-slate-400 hover:text-red-600"
                        title="Delete draft"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* STEP 2 */}
        {step === 2 && selectedPreset && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-slate-900">
              Step 2: Review Configured Requirements — {selectedPreset.name}
            </h2>
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <strong>Note:</strong> FormEase validates files strictly against the requirements
              configured in this preset. It does not guarantee acceptance by any external portal.
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="rounded-lg border border-slate-200 p-4">
                <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800">
                  <ImageIcon className="h-4 w-4 text-indigo-600" />
                  Photograph ({selectedPreset.config.photo?.enabled ? 'Required' : 'Optional'})
                </h3>
                {selectedPreset.config.photo ? (
                  <ul className="space-y-1 text-xs text-slate-600">
                    <li>
                      Dimensions: {selectedPreset.config.photo.width} ×{' '}
                      {selectedPreset.config.photo.height} {selectedPreset.config.photo.unit}
                    </li>
                    <li>DPI: {selectedPreset.config.photo.dpi}</li>
                    <li>
                      Size: {selectedPreset.config.photo.minKb}–{selectedPreset.config.photo.maxKb} KB
                    </li>
                    <li>
                      Formats: {selectedPreset.config.photo.formats.join(', ').toUpperCase()}
                    </li>
                  </ul>
                ) : (
                  <p className="text-xs text-slate-500">No photo specification.</p>
                )}
              </div>

              <div className="rounded-lg border border-slate-200 p-4">
                <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800">
                  <PenTool className="h-4 w-4 text-indigo-600" />
                  Signature ({selectedPreset.config.signature?.enabled ? 'Required' : 'Optional'})
                </h3>
                {selectedPreset.config.signature ? (
                  <ul className="space-y-1 text-xs text-slate-600">
                    <li>
                      Dimensions: {selectedPreset.config.signature.width} ×{' '}
                      {selectedPreset.config.signature.height} {selectedPreset.config.signature.unit}
                    </li>
                    <li>
                      Size: {selectedPreset.config.signature.minKb}–
                      {selectedPreset.config.signature.maxKb} KB
                    </li>
                    <li>
                      Formats: {selectedPreset.config.signature.formats.join(', ').toUpperCase()}
                    </li>
                    <li>Background: {selectedPreset.config.signature.backgroundMode}</li>
                  </ul>
                ) : (
                  <p className="text-xs text-slate-500">No signature specification.</p>
                )}
              </div>

              <div className="rounded-lg border border-slate-200 p-4">
                <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800">
                  <FileCheck2 className="h-4 w-4 text-indigo-600" />
                  Documents ({selectedPreset.config.document?.enabled ? 'Required' : 'Optional'})
                </h3>
                {selectedPreset.config.document ? (
                  <ul className="space-y-1 text-xs text-slate-600">
                    <li>Max File Size: {selectedPreset.config.document.maxKb} KB</li>
                    <li>Max Pages: {selectedPreset.config.document.maxPages}</li>
                    <li>
                      Formats: {selectedPreset.config.document.formats.join(', ').toUpperCase()}
                    </li>
                  </ul>
                ) : (
                  <p className="text-xs text-slate-500">No document specification.</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* STEP 3 */}
        {step === 3 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Step 3: Import Photograph</h2>
                <p className="text-sm text-slate-500">
                  Select or drag-and-drop the candidate photograph. Your original file is never modified.
                </p>
              </div>
              <button
                type="button"
                onClick={handlePickPhoto}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
              >
                <RefreshCw className="h-4 w-4" />
                {draft.photo.sourcePath ? 'Replace Photograph' : 'Select Photograph'}
              </button>
            </div>

            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                const file = e.dataTransfer.files[0]
                if (!file) return
                const p = window.api.image.getPathForFile(file)
                if (p) {
                  setDraft((prev) => ({
                    ...prev,
                    photo: {
                      ...prev.photo,
                      sourcePath: p,
                      preparedPath: undefined,
                      previewDataUrl: undefined,
                      actualMetrics: undefined,
                    },
                  }))
                  void loadSourcePreview('photo', p)
                }
              }}
              className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/70 p-6"
            >
              {photoSourcePreview ? (
                <div className="flex flex-col items-center gap-3">
                  <img
                    src={photoSourcePreview}
                    alt="Imported photograph"
                    className="max-h-60 rounded-lg border border-slate-300 bg-white object-contain shadow-sm"
                  />
                  {photoSourceMeta && (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <span className="rounded-full bg-white px-2.5 py-1 border border-slate-200 font-medium">
                        {photoSourceMeta.widthPx}×{photoSourceMeta.heightPx} px
                      </span>
                      <span className="rounded-full bg-white px-2.5 py-1 border border-slate-200 font-medium">
                        {formatBytes(photoSourceMeta.fileSizeBytes)}
                      </span>
                      <span className="rounded-full bg-white px-2.5 py-1 border border-slate-200 font-medium uppercase">
                        {photoSourceMeta.format} · {photoSourceMeta.dpi} DPI
                      </span>
                    </div>
                  )}
                  <span className="text-[11px] text-slate-400">
                    {draft.photo.sourcePath?.split(/[/\\]/).pop()}
                  </span>
                </div>
              ) : (
                <div className="py-8 text-center">
                  <ImageIcon className="mx-auto mb-2 h-10 w-10 text-slate-400" />
                  <p className="text-sm font-medium text-slate-700">
                    Drag & drop photograph here, or click Select Photograph
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Supports JPEG, PNG, WebP, TIFF, BMP
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* STEP 4 */}
        {step === 4 && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-slate-900">Step 4: Prepare Photograph</h2>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-600">Width</label>
                  <input
                    type="number"
                    value={draft.photo.resize.width}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        photo: {
                          ...p.photo,
                          resize: { ...p.photo.resize, width: Number(e.target.value) || 100 },
                        },
                      }))
                    }
                    className="w-full rounded border border-slate-200 px-2 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-600">Height</label>
                  <input
                    type="number"
                    value={draft.photo.resize.height}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        photo: {
                          ...p.photo,
                          resize: { ...p.photo.resize, height: Number(e.target.value) || 100 },
                        },
                      }))
                    }
                    className="w-full rounded border border-slate-200 px-2 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-600">Target KB</label>
                  <input
                    type="number"
                    value={draft.photo.compress.targetKb}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        photo: {
                          ...p.photo,
                          compress: {
                            ...p.photo.compress,
                            targetKb: Number(e.target.value) || 50,
                          },
                        },
                      }))
                    }
                    className="w-full rounded border border-slate-200 px-2 py-1.5 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-600">Unit</label>
                  <select
                    value={draft.photo.resize.unit}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        photo: {
                          ...p.photo,
                          resize: {
                            ...p.photo.resize,
                            unit: e.target.value as 'px' | 'mm' | 'inch',
                          },
                        },
                      }))
                    }
                    className="w-full rounded border border-slate-200 px-2 py-1.5 text-sm"
                  >
                    <option value="px">px</option>
                    <option value="mm">mm</option>
                    <option value="inch">inch</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-600">DPI</label>
                  <select
                    value={draft.photo.resize.dpi}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        photo: {
                          ...p.photo,
                          resize: { ...p.photo.resize, dpi: Number(e.target.value) },
                        },
                      }))
                    }
                    className="w-full rounded border border-slate-200 px-2 py-1.5 text-sm"
                  >
                    <option value={150}>150 DPI</option>
                    <option value={300}>300 DPI</option>
                    <option value={600}>600 DPI</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-600">Format</label>
                  <select
                    value={draft.photo.format}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        photo: {
                          ...p.photo,
                          format: e.target.value as 'jpeg' | 'png' | 'webp',
                        },
                      }))
                    }
                    className="w-full rounded border border-slate-200 px-2 py-1.5 text-sm"
                  >
                    <option value="jpeg">JPEG</option>
                    <option value="png">PNG</option>
                    <option value="webp">WebP</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={draft.photo.resize.maintainAspect}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        photo: {
                          ...p.photo,
                          resize: { ...p.photo.resize, maintainAspect: e.target.checked },
                        },
                      }))
                    }
                  />
                  Lock Aspect Ratio
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={draft.photo.border.enabled}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        photo: {
                          ...p.photo,
                          border: { ...p.photo.border, enabled: e.target.checked },
                        },
                      }))
                    }
                  />
                  Border
                </label>
                {draft.photo.border.enabled && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={draft.photo.border.thicknessPx}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          photo: {
                            ...p.photo,
                            border: {
                              ...p.photo.border,
                              thicknessPx: Number(e.target.value) || 2,
                            },
                          },
                        }))
                      }
                      className="w-14 rounded border border-slate-200 px-1.5 py-0.5 text-xs"
                    />
                    <input
                      type="color"
                      value={draft.photo.border.colour}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          photo: {
                            ...p.photo,
                            border: { ...p.photo.border, colour: e.target.value },
                          },
                        }))
                      }
                      className="h-6 w-8 rounded border border-slate-200 p-0.5"
                    />
                  </div>
                )}
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={draft.photo.nameDob.enabled}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        photo: {
                          ...p.photo,
                          nameDob: { ...p.photo.nameDob, enabled: e.target.checked },
                        },
                      }))
                    }
                  />
                  Include Name & DOB
                </label>
              </div>

              {draft.photo.nameDob.enabled && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={draft.photo.nameDob.name}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        photo: {
                          ...p.photo,
                          nameDob: { ...p.photo.nameDob, name: e.target.value },
                        },
                      }))
                    }
                    placeholder="Candidate Name"
                    className="rounded border border-slate-200 px-2.5 py-1.5 text-sm"
                  />
                  <input
                    type="text"
                    value={draft.photo.nameDob.dob}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        photo: {
                          ...p.photo,
                          nameDob: { ...p.photo.nameDob, dob: e.target.value },
                        },
                      }))
                    }
                    placeholder="DOB (DD/MM/YYYY)"
                    className="rounded border border-slate-200 px-2.5 py-1.5 text-sm"
                  />
                  <select
                    value={draft.photo.nameDob.fontFamily}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        photo: {
                          ...p.photo,
                          nameDob: {
                            ...p.photo.nameDob,
                            fontFamily: e.target.value as 'sans' | 'bengali' | 'hindi',
                          },
                        },
                      }))
                    }
                    className="rounded border border-slate-200 px-2 py-1 text-xs"
                  >
                    <option value="sans">English / Auto Font</option>
                    <option value="hindi">Hindi (Devanagari)</option>
                    <option value="bengali">Bengali (বাংলা)</option>
                  </select>
                  <select
                    value={draft.photo.nameDob.position}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        photo: {
                          ...p.photo,
                          nameDob: {
                            ...p.photo.nameDob,
                            position: e.target.value as
                              | 'below-image'
                              | 'overlay-bottom'
                              | 'overlay-top',
                          },
                        },
                      }))
                    }
                    className="rounded border border-slate-200 px-2 py-1 text-xs"
                  >
                    <option value="below-image">Below Image</option>
                    <option value="overlay-bottom">Overlay Bottom</option>
                    <option value="overlay-top">Overlay Top</option>
                  </select>
                </div>
              )}

              <button
                type="button"
                disabled={busy || !draft.photo.sourcePath}
                onClick={() => void handlePreparePhoto()}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {busy ? 'Processing...' : 'Apply & Preview'}
              </button>
            </div>

            <div className="flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-4">
              {draft.photo.previewDataUrl ? (
                <>
                  <img
                    src={draft.photo.previewDataUrl}
                    alt="Prepared photograph"
                    className="max-h-56 rounded border border-slate-300 object-contain"
                  />
                  {draft.photo.actualMetrics && (
                    <p className="mt-2 text-xs text-slate-600">
                      {draft.photo.actualMetrics.widthPx}×{draft.photo.actualMetrics.heightPx} px ·{' '}
                      {formatBytes(draft.photo.actualMetrics.fileSizeBytes)} ·{' '}
                      {draft.photo.actualMetrics.format.toUpperCase()}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-xs text-slate-500">
                  {draft.photo.sourcePath
                    ? 'Click "Apply & Preview" to process photograph.'
                    : 'Import a photograph in Step 3 first.'}
                </p>
              )}
            </div>
          </div>
        )}

        {/* STEP 5 */}
        {step === 5 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Step 5: Import Signature</h2>
                <p className="text-sm text-slate-500">
                  Select or drag-and-drop the scanned signature image. Your original file is never modified.
                </p>
              </div>
              <button
                type="button"
                onClick={handlePickSignature}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
              >
                <RefreshCw className="h-4 w-4" />
                {draft.signature.sourcePath ? 'Replace Signature' : 'Select Signature'}
              </button>
            </div>

            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                const file = e.dataTransfer.files[0]
                if (!file) return
                const p = window.api.image.getPathForFile(file)
                if (p) {
                  setDraft((prev) => ({
                    ...prev,
                    signature: {
                      ...prev.signature,
                      sourcePath: p,
                      preparedPath: undefined,
                      previewDataUrl: undefined,
                      actualMetrics: undefined,
                    },
                  }))
                  void loadSourcePreview('signature', p)
                }
              }}
              className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/70 p-6"
            >
              {sigSourcePreview ? (
                <div className="flex flex-col items-center gap-3">
                  <img
                    src={sigSourcePreview}
                    alt="Imported signature"
                    className="max-h-44 rounded-lg border border-slate-300 bg-white object-contain p-2 shadow-sm"
                  />
                  {sigSourceMeta && (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <span className="rounded-full bg-white px-2.5 py-1 border border-slate-200 font-medium">
                        {sigSourceMeta.widthPx}×{sigSourceMeta.heightPx} px
                      </span>
                      <span className="rounded-full bg-white px-2.5 py-1 border border-slate-200 font-medium">
                        {formatBytes(sigSourceMeta.fileSizeBytes)}
                      </span>
                      <span className="rounded-full bg-white px-2.5 py-1 border border-slate-200 font-medium uppercase">
                        {sigSourceMeta.format}
                      </span>
                    </div>
                  )}
                  <span className="text-[11px] text-slate-400">
                    {draft.signature.sourcePath?.split(/[/\\]/).pop()}
                  </span>
                </div>
              ) : (
                <div className="py-8 text-center">
                  <PenTool className="mx-auto mb-2 h-10 w-10 text-slate-400" />
                  <p className="text-sm font-medium text-slate-700">
                    Drag & drop signature here, or click Select Signature
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Supports JPEG, PNG, WebP, TIFF, BMP
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* STEP 6 */}
        {step === 6 && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-slate-900">Step 6: Prepare Signature</h2>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-600">Width</label>
                  <input
                    type="number"
                    value={draft.signature.resize.width}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        signature: {
                          ...p.signature,
                          resize: { ...p.signature.resize, width: Number(e.target.value) || 100 },
                        },
                      }))
                    }
                    className="w-full rounded border border-slate-200 px-2 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-600">Height</label>
                  <input
                    type="number"
                    value={draft.signature.resize.height}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        signature: {
                          ...p.signature,
                          resize: { ...p.signature.resize, height: Number(e.target.value) || 50 },
                        },
                      }))
                    }
                    className="w-full rounded border border-slate-200 px-2 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-600">Target KB</label>
                  <input
                    type="number"
                    value={draft.signature.compress.targetKb}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        signature: {
                          ...p.signature,
                          compress: {
                            ...p.signature.compress,
                            targetKb: Number(e.target.value) || 20,
                          },
                        },
                      }))
                    }
                    className="w-full rounded border border-slate-200 px-2 py-1.5 text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={draft.signature.clean.autoTrim}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        signature: {
                          ...p.signature,
                          clean: { ...p.signature.clean, autoTrim: e.target.checked },
                        },
                      }))
                    }
                  />
                  Auto-trim margins
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={draft.signature.clean.grayscale}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        signature: {
                          ...p.signature,
                          clean: { ...p.signature.clean, grayscale: e.target.checked },
                        },
                      }))
                    }
                  />
                  Grayscale
                </label>
                <select
                  value={draft.signature.clean.backgroundMode}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      signature: {
                        ...p.signature,
                        clean: {
                          ...p.signature.clean,
                          backgroundMode: e.target.value as 'white' | 'light-blue' | 'transparent',
                        },
                      },
                    }))
                  }
                  className="rounded border border-slate-200 px-2 py-1 text-xs"
                >
                  <option value="white">White Background</option>
                  <option value="light-blue">Light Blue Background</option>
                  <option value="transparent">Transparent Background</option>
                </select>
                <select
                  value={draft.signature.format}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      signature: {
                        ...p.signature,
                        format: e.target.value as 'jpeg' | 'png',
                      },
                    }))
                  }
                  className="rounded border border-slate-200 px-2 py-1 text-xs"
                >
                  <option value="jpeg">JPEG</option>
                  <option value="png">PNG</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="mb-1 block text-slate-600">
                    Contrast ({draft.signature.clean.contrast.toFixed(1)}×)
                  </label>
                  <input
                    type="range"
                    min={0.6}
                    max={2.4}
                    step={0.1}
                    value={draft.signature.clean.contrast}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        signature: {
                          ...p.signature,
                          clean: { ...p.signature.clean, contrast: Number(e.target.value) },
                        },
                      }))
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-slate-600">
                    Brightness ({draft.signature.clean.brightness.toFixed(1)}×)
                  </label>
                  <input
                    type="range"
                    min={0.5}
                    max={2.0}
                    step={0.1}
                    value={draft.signature.clean.brightness}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        signature: {
                          ...p.signature,
                          clean: { ...p.signature.clean, brightness: Number(e.target.value) },
                        },
                      }))
                    }
                    className="w-full"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={busy || !draft.signature.sourcePath}
                onClick={() => void handlePrepareSignature()}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {busy ? 'Processing...' : 'Apply & Preview'}
              </button>
            </div>

            <div className="flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-4">
              {draft.signature.previewDataUrl ? (
                <>
                  <img
                    src={draft.signature.previewDataUrl}
                    alt="Prepared signature"
                    className="max-h-40 rounded border border-slate-300 bg-white object-contain p-2"
                  />
                  {draft.signature.actualMetrics && (
                    <p className="mt-2 text-xs text-slate-600">
                      {draft.signature.actualMetrics.widthPx}×
                      {draft.signature.actualMetrics.heightPx} px ·{' '}
                      {formatBytes(draft.signature.actualMetrics.fileSizeBytes)} ·{' '}
                      {draft.signature.actualMetrics.format.toUpperCase()}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-xs text-slate-500">
                  {draft.signature.sourcePath
                    ? 'Click "Apply & Preview" to clean signature.'
                    : 'Import a signature in Step 5 first.'}
                </p>
              )}
            </div>
          </div>
        )}

        {/* STEP 7 */}
        {step === 7 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">Step 7: Import Documents</h2>
              <button
                type="button"
                onClick={() => void handleAddDocuments()}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-700"
              >
                <FilePlus2 className="h-4 w-4" />
                Add Documents
              </button>
            </div>

            {draft.documents.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                No documents added yet. Click "Add Documents" to import PDFs or images.
              </p>
            ) : (
              <div className="space-y-2">
                {draft.documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3"
                  >
                    <input
                      type="text"
                      value={doc.label}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          documents: p.documents.map((d) =>
                            d.id === doc.id ? { ...d, label: e.target.value } : d,
                          ),
                        }))
                      }
                      className="min-w-[180px] flex-1 rounded border border-slate-200 px-2.5 py-1 text-sm"
                    />
                    <span className="text-xs text-slate-500">
                      {doc.format.toUpperCase()} · {formatBytes(doc.fileSizeBytes)}
                    </span>
                    <label className="flex items-center gap-1.5 text-xs">
                      <input
                        type="checkbox"
                        checked={doc.required}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            documents: p.documents.map((d) =>
                              d.id === doc.id ? { ...d, required: e.target.checked } : d,
                            ),
                          }))
                        }
                      />
                      Required
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((p) => ({
                          ...p,
                          documents: p.documents.filter((d) => d.id !== doc.id),
                        }))
                      }
                      className="rounded p-1 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* STEP 8 */}
        {step === 8 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">Step 8: Validate Documents</h2>
              <button
                type="button"
                disabled={busy || draft.documents.length === 0}
                onClick={() => void handleValidateAllDocuments()}
                className="rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                Re-validate Documents
              </button>
            </div>
            {draft.documents.length === 0 ? (
              <p className="text-sm text-slate-500">No documents to validate.</p>
            ) : (
              <div className="space-y-2.5">
                {draft.documents.map((doc) => (
                  <div key={doc.id} className="rounded-lg border border-slate-200 p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-slate-800">{doc.label || doc.fileName}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          doc.validation.errors.length
                            ? 'bg-red-100 text-red-700'
                            : doc.validation.warnings.length
                              ? 'bg-amber-100 text-amber-700'
                              : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        {doc.validation.errors.length
                          ? 'Failed'
                          : doc.validation.warnings.length
                            ? 'Warning'
                            : 'Valid'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {doc.format.toUpperCase()} · {formatBytes(doc.fileSizeBytes)}
                      {doc.pageCount ? ` · ${doc.pageCount} page(s)` : ''}
                      {doc.widthPx && doc.heightPx ? ` · ${doc.widthPx}×${doc.heightPx} px` : ''}
                    </p>
                    {doc.validation.errors.map((err, idx) => (
                      <p key={idx} className="mt-1 text-xs text-red-600">
                        • {err}
                      </p>
                    ))}
                    {doc.validation.warnings.map((w, idx) => (
                      <p key={idx} className="mt-1 text-xs text-amber-700">
                        • {w}
                      </p>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* STEP 9 */}
        {step === 9 && (
          <div className="space-y-4">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
              <ClipboardCheck className="h-5 w-5 text-indigo-600" />
              Step 9: Complete Requirements Checklist
            </h2>
            <div className="space-y-2">
              {checklist.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-start justify-between gap-4 rounded-lg border border-slate-200 p-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      {item.status === 'pass' && <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
                      {item.status === 'warning' && <AlertTriangle className="h-4 w-4 text-amber-500" />}
                      {item.status === 'fail' && <XCircle className="h-4 w-4 text-red-600" />}
                      <span className="font-medium text-slate-800">{item.label}</span>
                      <span className="text-xs text-slate-400">
                        ({item.required ? 'Required' : 'Optional'})
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{item.details}</p>
                    {item.warnings.map((w, wIdx) => (
                      <p key={wIdx} className="mt-0.5 text-xs text-amber-700">
                        • {w}
                      </p>
                    ))}
                  </div>
                  <span className="text-xs font-semibold uppercase text-slate-500">
                    {item.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* STEP 10 */}
        {step === 10 && (
          <div className="space-y-4">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
              <FolderArchive className="h-5 w-5 text-indigo-600" />
              Step 10: Export Application Package
            </h2>
            <div className="flex gap-2">
              <input
                type="text"
                value={exportDir}
                onChange={(e) => setExportDir(e.target.value)}
                placeholder="Select destination folder..."
                className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={async () => {
                  const res = await window.api.dialog.openDirectory({
                    title: 'Select Export Folder',
                  })
                  if (res.ok && res.data?.path) setExportDir(res.data.path)
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-sm hover:bg-slate-50"
              >
                <FolderOpen className="h-4 w-4" />
                Browse
              </button>
              <button
                type="button"
                disabled={busy || !exportDir.trim()}
                onClick={() => void handleExportPackage()}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {busy ? 'Exporting...' : 'Export Application Package'}
              </button>
            </div>

            {exportResult && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
                <p className="font-semibold">Package generated at: {exportResult.packageDir}</p>
                <ul className="mt-2 space-y-1">
                  {exportResult.photoPath && <li>Photo/: {exportResult.photoPath}</li>}
                  {exportResult.signaturePath && <li>Signature/: {exportResult.signaturePath}</li>}
                  <li>Documents/: {exportResult.documentPaths.length} file(s)</li>
                  <li>Reports/: {exportResult.reportJsonPath}</li>
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer Navigation */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          disabled={step <= 1}
          onClick={() => setDraft((prev) => ({ ...prev, currentStep: Math.max(1, prev.currentStep - 1) }))}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>

        <span className="text-xs text-slate-500">
          Step {step} of {WIZARD_STEPS.length}
        </span>

        <button
          type="button"
          disabled={step >= 10 || (step === 1 && !draft.presetId)}
          onClick={() => setDraft((prev) => ({ ...prev, currentStep: Math.min(10, prev.currentStep + 1) }))}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-40"
        >
          Next
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}

# FormEase — Architecture Document

> **Version:** 1.0.0  
> **Status:** Draft — Awaiting Approval  
> **Date:** 2026-11-26

---

## 1. Architecture Overview

FormEase uses a **strict three-process Electron architecture** with an additional worker-thread layer for CPU-intensive work. The design enforces the principle that the renderer (UI) has no direct access to Node.js, the filesystem, or native modules.

```
┌─────────────────────────────────────────────────────────────────┐
│                        ELECTRON SHELL                           │
│                                                                 │
│  ┌───────────────┐   contextBridge    ┌──────────────────────┐  │
│  │   RENDERER    │◄──────────────────►│     PRELOAD          │  │
│  │  React + Vite │   typed window.api │   (bridge only)      │  │
│  │  Zustand      │                   │   Zod validation     │  │
│  │  react-router │                   │   No business logic  │  │
│  └───────────────┘                   └──────────┬───────────┘  │
│                                                 │ ipcRenderer  │
│                                                 ▼              │
│                                      ┌──────────────────────┐  │
│                                      │    MAIN PROCESS      │  │
│                                      │  IPC router          │  │
│                                      │  Service layer       │  │
│                                      │  SQLite (via worker) │  │
│                                      │  File system         │  │
│                                      └──────────┬───────────┘  │
│                                                 │              │
│                                 ┌───────────────▼────────────┐ │
│                                 │    WORKER THREAD POOL      │ │
│                                 │  ImageWorker               │ │
│                                 │  PdfWorker                 │ │
│                                 │  OcrWorker                 │ │
│                                 │  BatchWorker               │ │
│                                 └────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────┘
```

---

## 2. Process Responsibilities

### 2.1 Renderer Process (`src/renderer/`)
- **React 19 + TypeScript** UI only.
- Communicates with main exclusively via `window.api` (the preload bridge).
- No `require`, no `fs`, no `path`, no native modules.
- Uses Zustand for global state; React Query for async data fetching via IPC.
- Uses Konva for canvas-based editing (crop handles, signature drawing, border preview).
- Fully sandboxed: `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`.

### 2.2 Preload Script (`src/preload/`)
- Runs in a privileged context, exposed selectively via `contextBridge.exposeInMainWorld`.
- Declares the `window.api` typed interface.
- Validates outgoing arguments with Zod before forwarding to `ipcRenderer.invoke`.
- Validates incoming results with Zod before returning to renderer.
- Contains **zero** business logic.

### 2.3 Main Process (`src/main/`)
- Electron app bootstrap, BrowserWindow lifecycle, menu, tray.
- **IPC Router**: maps channel names to service method calls.
- **Service Layer**: one service class per domain (ImageService, PdfService, OcrService, etc.).
- **Worker Pool Manager**: spawns and manages worker threads; routes heavy tasks to workers.
- **Database Manager**: initialises SQLite, runs migrations, exposes a typed query interface via Drizzle ORM.
- **File Manager**: validated filesystem I/O, path sanitisation, temp-file lifecycle.
- **Preset Manager**: loads built-in presets from JSON seed files; merges with user presets from DB.

### 2.4 Worker Threads (`src/workers/`)
- Isolated Node.js `worker_threads`.
- Each worker handles a single domain (image, PDF, OCR, batch).
- Uses `parentPort.postMessage` for progress events and results.
- Workers are pre-spawned at startup and idle until a task is submitted.
- Workers have access to Sharp, pdf-lib, Tesseract.js; they do NOT have IPC or DB access.

---

## 3. Folder Structure

```
formease/
├── docs/                          # Architecture, PRD, SRS, API docs
│   ├── PRD.md
│   ├── SRS.md
│   ├── ARCHITECTURE.md
│   ├── DATABASE.md
│   ├── IPC_API.md
│   ├── SECURITY.md
│   ├── TESTING.md
│   └── RELEASE.md
│
├── src/
│   ├── main/                      # Electron main process
│   │   ├── index.ts               # Entry point, app bootstrap
│   │   ├── window.ts              # BrowserWindow factory
│   │   ├── menu.ts                # App menu
│   │   ├── ipc/                   # IPC channel registration
│   │   │   ├── router.ts          # Master IPC router
│   │   │   ├── image.ipc.ts
│   │   │   ├── pdf.ipc.ts
│   │   │   ├── ocr.ipc.ts
│   │   │   ├── project.ipc.ts
│   │   │   ├── preset.ipc.ts
│   │   │   ├── batch.ipc.ts
│   │   │   └── settings.ipc.ts
│   │   ├── services/              # Domain services (business logic)
│   │   │   ├── image.service.ts
│   │   │   ├── pdf.service.ts
│   │   │   ├── ocr.service.ts
│   │   │   ├── signature.service.ts
│   │   │   ├── background.service.ts
│   │   │   ├── batch.service.ts
│   │   │   ├── project.service.ts
│   │   │   ├── preset.service.ts
│   │   │   ├── print.service.ts
│   │   │   └── export.service.ts
│   │   ├── workers/               # Worker thread pool management
│   │   │   ├── pool.ts            # Worker pool (spawn, recycle, monitor)
│   │   │   ├── image.worker.ts    # Runs in worker_thread
│   │   │   ├── pdf.worker.ts
│   │   │   ├── ocr.worker.ts
│   │   │   └── batch.worker.ts
│   │   ├── db/                    # Database layer
│   │   │   ├── connection.ts      # SQLite init, WAL mode
│   │   │   ├── schema.ts          # Drizzle table definitions
│   │   │   ├── migrations/        # Drizzle migration files
│   │   │   │   ├── 0001_initial.sql
│   │   │   │   └── ...
│   │   │   └── queries/           # Typed query helpers
│   │   │       ├── project.queries.ts
│   │   │       ├── preset.queries.ts
│   │   │       ├── export.queries.ts
│   │   │       └── settings.queries.ts
│   │   └── utils/
│   │       ├── fs.ts              # Safe filesystem helpers
│   │       ├── path.ts            # Cross-platform path utilities
│   │       ├── logger.ts          # Pino-style logger (file + console)
│   │       └── error.ts           # Typed error classes
│   │
│   ├── preload/                   # Preload scripts
│   │   ├── index.ts               # contextBridge.exposeInMainWorld
│   │   └── api.ts                 # window.api type definitions (re-exported)
│   │
│   ├── renderer/                  # React application
│   │   ├── main.tsx               # React root
│   │   ├── App.tsx                # Router setup
│   │   ├── pages/                 # Route-level components (one per module)
│   │   │   ├── Dashboard.tsx
│   │   │   ├── ImageResize.tsx
│   │   │   ├── ImageCompress.tsx
│   │   │   ├── Crop.tsx
│   │   │   ├── Border.tsx
│   │   │   ├── NameDob.tsx
│   │   │   ├── Signature.tsx
│   │   │   ├── Background.tsx
│   │   │   ├── PdfToolkit.tsx
│   │   │   ├── Ocr.tsx
│   │   │   ├── Presets.tsx
│   │   │   ├── Wizard.tsx
│   │   │   ├── Batch.tsx
│   │   │   ├── A4Sheet.tsx
│   │   │   ├── Print.tsx
│   │   │   ├── Projects.tsx
│   │   │   └── Settings.tsx
│   │   ├── components/            # Shared UI components
│   │   │   ├── ui/                # shadcn/ui primitive wrappers
│   │   │   ├── layout/            # Shell, Sidebar, Topbar
│   │   │   ├── canvas/            # Konva wrappers (CropCanvas, SignatureCanvas)
│   │   │   ├── FileDropZone.tsx
│   │   │   ├── ProgressBar.tsx
│   │   │   ├── PresetCard.tsx
│   │   │   └── ValidationChecklist.tsx
│   │   ├── stores/                # Zustand stores
│   │   │   ├── app.store.ts       # Global: theme, language, active project
│   │   │   ├── image.store.ts     # Active image editing state
│   │   │   ├── pdf.store.ts
│   │   │   ├── batch.store.ts
│   │   │   └── wizard.store.ts
│   │   ├── hooks/                 # Custom React hooks
│   │   │   ├── useIpc.ts          # Typed IPC invoke wrapper
│   │   │   ├── useProject.ts
│   │   │   ├── useBatch.ts
│   │   │   └── usePreset.ts
│   │   └── lib/                   # Pure renderer-side utilities
│   │       ├── previewUtils.ts    # Canvas preview helpers
│   │       ├── unitConvert.ts     # px ↔ mm ↔ inch
│   │       └── validationUtils.ts # Client-side spec checks
│   │
│   └── shared/                    # Shared types (no Node, no Electron imports)
│       ├── ipc.contracts.ts       # All IPC channel names + Zod schemas
│       ├── types/
│       │   ├── image.types.ts
│       │   ├── pdf.types.ts
│       │   ├── preset.types.ts
│       │   ├── project.types.ts
│       │   └── batch.types.ts
│       └── constants.ts           # App-wide constants
│
├── resources/                     # Static assets bundled with the app
│   ├── presets/                   # Built-in preset JSON files
│   │   ├── india-passport.json
│   │   ├── upsc.json
│   │   ├── ssc.json
│   │   └── ...
│   ├── fonts/                     # Bundled fonts (Noto Sans: Latin, Devanagari, Bengali)
│   ├── tesseract/                 # Tesseract WASM + language data (eng, hin, ben)
│   └── icons/                     # App icons (Windows ICO, macOS ICNS)
│
├── locales/                       # i18next translation files
│   ├── en/
│   │   └── translation.json
│   ├── hi/
│   │   └── translation.json
│   └── bn/
│       └── translation.json
│
├── tests/
│   ├── unit/                      # Vitest unit tests
│   │   ├── services/
│   │   ├── workers/
│   │   └── shared/
│   ├── integration/               # Vitest integration tests (main process)
│   │   ├── ipc/
│   │   └── db/
│   └── e2e/                       # Playwright end-to-end tests
│       ├── wizard.spec.ts
│       ├── batch.spec.ts
│       └── settings.spec.ts
│
├── scripts/                       # Build and utility scripts
│   ├── rebuild-native.js          # electron-rebuild wrapper
│   ├── seed-presets.js            # Insert built-in presets into DB
│   └── gen-types.ts               # Generate Drizzle types
│
├── electron.vite.config.ts        # electron-vite configuration
├── vite.config.ts                 # Renderer Vite config (aliased)
├── tsconfig.json                  # Base TypeScript config
├── tsconfig.main.json             # Main process tsconfig
├── tsconfig.preload.json          # Preload tsconfig
├── tsconfig.renderer.json         # Renderer tsconfig
├── drizzle.config.ts              # Drizzle Kit config
├── vitest.config.ts               # Vitest config
├── playwright.config.ts           # Playwright config
├── tailwind.config.ts             # Tailwind config
├── package.json
└── electron-builder.yml           # electron-builder config
```

---

## 4. Data Flow

### 4.1 Single Image Operation (Resize Example)

```
Renderer                 Preload              Main (IPC router)       ImageService          ImageWorker
   │                        │                        │                      │                    │
   │  window.api.image      │                        │                      │                    │
   │  .resize(params)──────►│  Zod.validate(params)  │                      │                    │
   │                        │──ipcRenderer.invoke───►│                      │                    │
   │                        │  'image:resize'        │──imageService        │                    │
   │                        │                        │  .resize(params)────►│                    │
   │                        │                        │                      │──pool.run(task)───►│
   │                        │                        │                      │                    │ Sharp ops
   │                        │                        │                      │◄──result/progress──│
   │                        │                        │◄──────────────────── │                    │
   │                        │  Zod.validate(result)  │                      │                    │
   │◄───────────────────────│                        │                      │                    │
   │  { outputPath, size }  │                        │                      │                    │
```

### 4.2 Progress Streaming (Batch)

```
Renderer                              Main                         BatchWorker
   │                                    │                               │
   │  window.api.batch.start(opts)─────►│──BatchService.start()         │
   │                                    │──pool.run(batchTask)─────────►│
   │                                    │                               │ per-file loop
   │                                    │◄──progress event (file N/M)───│
   │◄──window.api.onBatchProgress───────│                               │
   │  update Zustand store              │                               │
   │  re-render progress UI             │                               │
```

---

## 5. State Architecture

### 5.1 Renderer State (Zustand)

```
AppStore {
  theme: 'light' | 'dark' | 'system'
  language: 'en' | 'hi' | 'bn'
  activeProjectId: string | null
  sidebarCollapsed: boolean
}

ImageEditStore {
  sourceFile: FileInfo | null
  edits: EditLayer[]              // non-destructive stack
  currentPreview: string | null   // object URL
  isDirty: boolean
  processing: boolean
  error: string | null
}

WizardStore {
  currentStep: number
  selectedPresetId: string | null
  uploadedFiles: FileInfo[]
  transformations: TransformationResult[]
  validationResults: ValidationResult[]
}

BatchStore {
  jobs: BatchJob[]
  activeJobId: string | null
  progress: Record<string, FileProgress>
}
```

### 5.2 Server-Side State (SQLite)
- Projects, presets, export history, settings — persisted in SQLite.
- Loaded into main process memory at startup; invalidated on mutation.
- Not synced to renderer Zustand; renderer fetches via IPC.

---

## 6. Non-Destructive Editing Model

Every transformation is modelled as an **edit layer** applied to the original source file:

```typescript
interface EditLayer {
  id: string;
  type: 'resize' | 'crop' | 'compress' | 'border' | 'textOverlay' | 'backgroundReplace';
  params: Record<string, unknown>; // validated by layer-specific Zod schema
  order: number;
}
```

- Source files are **never modified**.
- Each export re-runs the layer stack on the source file via the worker.
- The layer stack is persisted in `project_files.edit_layers` (JSON column).
- Undo = remove last layer from stack.

---

## 7. Worker Pool Design

```typescript
class WorkerPool {
  private workers: Map<WorkerType, Worker[]>;
  private queue: TaskQueue;
  
  async run<T>(type: WorkerType, task: WorkerTask): Promise<T>;
  onProgress(id: string, cb: ProgressCallback): void;
  resize(type: WorkerType, count: number): void;
}
```

- Default pool sizes: Image ×2, PDF ×1, OCR ×1, Batch ×1.
- Pool is capped at `Math.min(os.cpus().length - 1, 4)` total workers.
- Workers are pre-warmed on app start.
- A supervisor checks worker health every 30 s; crashed workers are restarted.

---

## 8. Security Boundaries

| Boundary | Enforcement |
|---|---|
| Renderer → Preload | `contextBridge` only; no `ipcRenderer` access in renderer |
| Preload → Main | `ipcRenderer.invoke` on declared channels only |
| IPC payload | Zod schema on preload side (outbound) + main side (inbound) |
| File paths | `path.resolve` + prefix check against allowed directories |
| Output paths | Must be inside `userData`, `documents`, or user-selected directory |
| Native modules | Only in main process and workers; never in renderer |

---

## 9. Dependency Versions (Locked)

| Package | Version | Notes |
|---|---|---|
| electron | 45.5.0 | Chromium 134, Node 24.x |
| react | 19.3.1 | |
| typescript | 7.0.2 | Strict mode |
| vite | 8.3.8 | |
| electron-vite | 6.0.0 | |
| sharp | 0.35.5 | Must be rebuilt against Electron Node ABI |
| better-sqlite3 | 13.2.0 | Must be rebuilt |
| drizzle-orm | 0.45.4 | |
| drizzle-kit | 0.31.11 | |
| zod | 4.6.7 | |
| zustand | 5.1.0 | |
| i18next | 27.2.9 | |
| react-i18next | 18.0.3 | |
| konva | 10.11.0 | |
| react-konva | 19.3.2 | |
| pdf-lib | 1.17.1 | |
| pdfjs-dist | 6.5.438 | |
| tesseract.js | 7.0.0 | |
| react-router-dom | 7.18.7 | |
| @tanstack/react-query | 5.108.4 | |
| lucide-react | 1.80.0 | |
| react-hook-form | 7.92.0 | |
| @hookform/resolvers | 7.0.9 | |
| electron-builder | 26.18.0 | |
| playwright | 1.65.1 | |
| vitest | 5.1.2 | |

---

## 10. Build Pipeline

```
Development:
  electron-vite dev
  ├── Vite (renderer) → HMR on http://localhost:5173
  ├── esbuild (main) → dist/main/index.js (watch)
  └── esbuild (preload) → dist/preload/index.js (watch)

Production:
  electron-vite build
  ├── Vite (renderer) → dist/renderer/ (bundled, minified)
  ├── esbuild (main) → dist/main/index.js
  └── esbuild (preload) → dist/preload/index.js

Packaging:
  electron-builder
  ├── Windows: NSIS installer (.exe) + portable (.zip)
  │   ├── Target: x64, arm64
  │   └── Code-signed with Authenticode cert
  └── macOS: DMG + .pkg
      ├── Target: x64, arm64 (universal binary via lipo)
      └── Code-signed with Developer ID + Notarized
```

---

## 11. Technical Risks and Mitigations

| Risk | Severity | Mitigation |
|---|---|---|
| **Sharp ARM64 native rebuild** | High | CI matrix tests rebuild on each target arch; fallback to Jimp for non-native environments |
| **Tesseract WASM memory exhaustion** | Medium | 50 MB input cap; Worker memory limit; streaming for large PDFs |
| **Worker crash loop** | Medium | Supervisor with exponential backoff; max 3 restarts then user-visible error |
| **SQLite WAL on network drive** | Low | Detect network path; warn user; offer to disable WAL |
| **PDF/A compliance without qpdf** | Medium | Graceful degradation; warn "PDF/A requires qpdf installed"; provide install guide |
| **Background removal quality** | High | Manual mask brush fallback; clear quality warning for non-studio photos |
| **Konva canvas memory** | Medium | Destroy Konva stage on route unmount; limit max canvas size to 8000×8000 px |
| **Electron v45 API changes** | Low | Pin version in package.json; test on locked version in CI |
| **Large batch blocking UI** | Medium | All batch runs in worker; progress via IPC events; cancel token support |
| **Locale font rendering (Devanagari/Bengali)** | Medium | Bundle Noto Sans for all three scripts; test on clean VM without system fonts |

---

*End of ARCHITECTURE v1.0.0*

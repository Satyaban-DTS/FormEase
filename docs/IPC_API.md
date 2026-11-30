# FormEase — IPC API Contract

> **Version:** 1.0.0  
> **Status:** Draft — Awaiting Approval  
> **Date:** 2026-11-26

---

## 1. Overview

All communication between the renderer and the main process passes through typed IPC channels using Electron's `ipcRenderer.invoke` / `ipcMain.handle` pattern.

**Contract location:** `src/shared/ipc.contracts.ts`  
**Validation:** Zod v4 schemas on both preload (outbound) and main (inbound) sides.  
**Transport:** `contextBridge.exposeInMainWorld('api', ...)` → `window.api` in renderer.

---

## 2. Channel Naming Convention

```
<domain>:<action>
```

Examples: `image:resize`, `pdf:merge`, `project:create`, `batch:start`

---

## 3. Shared Types

```typescript
// src/shared/ipc.contracts.ts

import { z } from 'zod';

// ─── Common ───────────────────────────────────────────────────────────────────

export const FileInfoSchema = z.object({
  path:          z.string().min(1),
  name:          z.string(),
  sizeBytes:     z.number().int().nonnegative(),
  mimeType:      z.string(),
  widthPx:       z.number().int().positive().optional(),
  heightPx:      z.number().int().positive().optional(),
});
export type FileInfo = z.infer<typeof FileInfoSchema>;

export const ProgressEventSchema = z.object({
  jobId:    z.string(),
  current:  z.number().int().nonnegative(),
  total:    z.number().int().positive(),
  fileName: z.string().optional(),
  phase:    z.string().optional(),
});
export type ProgressEvent = z.infer<typeof ProgressEventSchema>;

export const IpcResultSchema = <T extends z.ZodTypeAny>(dataSchema: T) =>
  z.discriminatedUnion('ok', [
    z.object({ ok: z.literal(true),  data: dataSchema }),
    z.object({ ok: z.literal(false), error: z.string(), code: z.string().optional() }),
  ]);

// All IPC calls return IpcResult<T>; errors are never thrown across the bridge.
```

---

## 4. Image Channels

### 4.1 `image:resize`

Resize an image to specified dimensions.

**Request:**
```typescript
export const ImageResizeRequestSchema = z.object({
  sourcePath:        z.string().min(1),
  outputPath:        z.string().min(1),
  widthPx:           z.number().int().positive(),
  heightPx:          z.number().int().positive(),
  dpi:               z.number().int().min(72).max(1200).default(300),
  resampleAlgorithm: z.enum(['lanczos3', 'mitchell', 'bicubic', 'nearest']).default('lanczos3'),
  maintainAspect:    z.boolean().default(false),
});
export type ImageResizeRequest = z.infer<typeof ImageResizeRequestSchema>;
```

**Response:**
```typescript
export const ImageResizeResponseSchema = IpcResultSchema(z.object({
  outputPath:    z.string(),
  widthPx:       z.number().int(),
  heightPx:      z.number().int(),
  fileSizeBytes: z.number().int(),
}));
```

---

### 4.2 `image:compress`

Compress an image with quality or target-size mode.

**Request:**
```typescript
export const ImageCompressRequestSchema = z.object({
  sourcePath:  z.string().min(1),
  outputPath:  z.string().min(1),
  format:      z.enum(['jpeg', 'png', 'webp']),
  quality:     z.number().int().min(1).max(100).optional(),   // jpeg/webp
  zlibLevel:   z.number().int().min(1).max(9).optional(),     // png
  targetKb:    z.number().positive().optional(),              // target-size mode
  minQuality:  z.number().int().min(1).max(100).default(60),  // floor for target-size
});
```

**Response:**
```typescript
export const ImageCompressResponseSchema = IpcResultSchema(z.object({
  outputPath:       z.string(),
  fileSizeBytes:    z.number().int(),
  qualityUsed:      z.number().optional(),
  compressionRatio: z.number(),
}));
```

---

### 4.3 `image:crop`

Crop an image to a rectangle.

**Request:**
```typescript
export const ImageCropRequestSchema = z.object({
  sourcePath: z.string().min(1),
  outputPath: z.string().min(1),
  left:       z.number().int().nonnegative(),
  top:        z.number().int().nonnegative(),
  widthPx:    z.number().int().positive(),
  heightPx:   z.number().int().positive(),
  rotateDeg:  z.number().min(-180).max(180).default(0),
  flipH:      z.boolean().default(false),
  flipV:      z.boolean().default(false),
});
```

**Response:** `IpcResult<FileInfo>`

---

### 4.4 `image:addBorder`

Add a border to an image.

**Request:**
```typescript
export const ImageBorderRequestSchema = z.object({
  sourcePath:  z.string().min(1),
  outputPath:  z.string().min(1),
  topPx:       z.number().int().nonnegative(),
  rightPx:     z.number().int().nonnegative(),
  bottomPx:    z.number().int().nonnegative(),
  leftPx:      z.number().int().nonnegative(),
  colour:      z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  style:       z.enum(['solid', 'dashed', 'dotted']).default('solid'),
});
```

**Response:** `IpcResult<FileInfo>`

---

### 4.5 `image:addTextOverlay`

Add a name/DOB text overlay.

**Request:**
```typescript
export const ImageTextOverlayRequestSchema = z.object({
  sourcePath:  z.string().min(1),
  outputPath:  z.string().min(1),
  text:        z.string().min(1).max(200),
  position:    z.enum(['below', 'inside-bottom', 'inside-top']),
  fontFamily:  z.string().default('NotoSans'),
  fontSize:    z.number().int().min(6).max(72),
  colour:      z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#000000'),
  paddingPx:   z.number().int().nonnegative().default(4),
});
```

**Response:** `IpcResult<FileInfo>`

---

### 4.6 `image:replaceBackground`

Replace image background with a solid colour or transparent.

**Request:**
```typescript
export const ImageBackgroundRequestSchema = z.object({
  sourcePath:    z.string().min(1),
  outputPath:    z.string().min(1),
  mode:          z.enum(['auto', 'manual']),
  fillColour:    z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(), // null = transparent
  maskDataUrl:   z.string().optional(), // base64 PNG mask from manual mode
  edgeRadius:    z.number().int().min(0).max(20).default(2),
});
```

**Response:** `IpcResult<FileInfo>`

---

### 4.7 `image:getMetadata`

Retrieve metadata for an image file.

**Request:** `z.object({ sourcePath: z.string().min(1) })`

**Response:**
```typescript
IpcResult<{
  widthPx: number;
  heightPx: number;
  dpi: number;
  format: string;
  colorSpace: string;
  fileSizeBytes: number;
  hasAlpha: boolean;
}>
```

---

## 5. Signature Channels

### 5.1 `signature:export`

Export a drawn or imported signature.

**Request:**
```typescript
export const SignatureExportRequestSchema = z.object({
  // Either a source file path (imported scan) or base64 canvas PNG (drawn)
  sourcePath:       z.string().optional(),
  canvasDataUrl:    z.string().optional(), // data:image/png;base64,...
  outputPath:       z.string().min(1),
  format:           z.enum(['png', 'jpeg']),
  backgroundColour: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(), // null = transparent
  targetKb:         z.number().positive().optional(),
  removeBackground: z.boolean().default(false),
}).refine(d => d.sourcePath || d.canvasDataUrl, {
  message: 'Either sourcePath or canvasDataUrl is required',
});
```

**Response:** `IpcResult<FileInfo>`

---

## 6. PDF Channels

### 6.1 `pdf:merge`

**Request:**
```typescript
export const PdfMergeRequestSchema = z.object({
  sourcePaths: z.array(z.string().min(1)).min(2).max(50),
  outputPath:  z.string().min(1),
});
```
**Response:** `IpcResult<FileInfo>`

---

### 6.2 `pdf:split`

**Request:**
```typescript
export const PdfSplitRequestSchema = z.object({
  sourcePath: z.string().min(1),
  outputDir:  z.string().min(1),
  ranges:     z.array(z.object({ from: z.number().int().min(1), to: z.number().int().min(1) })).optional(),
  // If ranges is omitted, split into individual pages
});
```
**Response:** `IpcResult<{ outputPaths: string[] }>`

---

### 6.3 `pdf:compress`

**Request:**
```typescript
export const PdfCompressRequestSchema = z.object({
  sourcePath:    z.string().min(1),
  outputPath:    z.string().min(1),
  imageQuality:  z.number().int().min(10).max(100).default(80),
  targetKb:      z.number().positive().optional(),
});
```
**Response:** `IpcResult<FileInfo>`

---

### 6.4 `pdf:imagesToPdf`

**Request:**
```typescript
export const PdfFromImagesRequestSchema = z.object({
  imagePaths: z.array(z.string().min(1)).min(1).max(100),
  outputPath: z.string().min(1),
  pageSize:   z.enum(['A4', 'Letter', 'fit']).default('A4'),
});
```
**Response:** `IpcResult<FileInfo>`

---

### 6.5 `pdf:renderPage`

Render a PDF page to an image.

**Request:**
```typescript
export const PdfRenderPageRequestSchema = z.object({
  sourcePath:  z.string().min(1),
  pageNumber:  z.number().int().min(1),
  dpi:         z.number().int().min(72).max(600).default(150),
  outputPath:  z.string().min(1),
});
```
**Response:** `IpcResult<FileInfo>`

---

### 6.6 `pdf:protect`

**Request:**
```typescript
export const PdfProtectRequestSchema = z.object({
  sourcePath:     z.string().min(1),
  outputPath:     z.string().min(1),
  userPassword:   z.string().min(1).max(128).optional(),
  ownerPassword:  z.string().min(1).max(128).optional(),
  allowPrinting:  z.boolean().default(true),
  allowCopying:   z.boolean().default(false),
});
```
**Response:** `IpcResult<FileInfo>`

> [!CAUTION]
> Passwords are never logged or stored. The IPC handler receives them as transient strings and passes them directly to pdf-lib. The IPC layer must NOT log full request payloads for this channel.

---

### 6.7 `pdf:addWatermark`

**Request:**
```typescript
export const PdfWatermarkRequestSchema = z.object({
  sourcePath:  z.string().min(1),
  outputPath:  z.string().min(1),
  text:        z.string().min(1).max(100).optional(),
  imagePath:   z.string().optional(),
  opacity:     z.number().min(0.1).max(1.0).default(0.3),
  position:    z.enum(['center', 'tiled']).default('center'),
  rotation:    z.number().min(-90).max(90).default(-45),
});
```
**Response:** `IpcResult<FileInfo>`

---

## 7. OCR Channels

### 7.1 `ocr:recognize`

**Request:**
```typescript
export const OcrRecognizeRequestSchema = z.object({
  sourcePath: z.string().min(1),
  languages:  z.array(z.enum(['eng', 'hin', 'ben'])).min(1).max(3),
  outputMode: z.enum(['text', 'json']).default('text'),
});
```

**Response:**
```typescript
IpcResult<{
  text: string;
  confidence: number;       // 0–100
  words?: Array<{
    text: string;
    confidence: number;
    bbox: { x0: number; y0: number; x1: number; y1: number };
  }>;
}>
```

---

## 8. Batch Channels

### 8.1 `batch:start`

Start a batch job and return a job ID. Progress events are streamed separately.

**Request:**
```typescript
export const BatchStartRequestSchema = z.object({
  sourceDir:  z.string().min(1),
  outputDir:  z.string().min(1),
  pipeline:   z.array(z.discriminatedUnion('type', [
    z.object({ type: z.literal('resize'),    params: ImageResizeRequestSchema.omit({ sourcePath: true, outputPath: true }) }),
    z.object({ type: z.literal('compress'),  params: ImageCompressRequestSchema.omit({ sourcePath: true, outputPath: true }) }),
    z.object({ type: z.literal('crop'),      params: ImageCropRequestSchema.omit({ sourcePath: true, outputPath: true }) }),
    z.object({ type: z.literal('border'),    params: ImageBorderRequestSchema.omit({ sourcePath: true, outputPath: true }) }),
  ])).min(1),
  filePattern: z.string().default('*.{jpg,jpeg,png,webp}'),
});
```

**Response:** `IpcResult<{ jobId: string; fileCount: number }>`

---

### 8.2 `batch:cancel`

**Request:** `z.object({ jobId: z.string() })`

**Response:** `IpcResult<{ cancelled: number; completed: number }>`

---

### 8.3 `batch:getStatus`

**Request:** `z.object({ jobId: z.string() })`

**Response:**
```typescript
IpcResult<{
  jobId:     string;
  status:    'running' | 'completed' | 'cancelled' | 'failed';
  total:     number;
  completed: number;
  failed:    number;
  errors:    Array<{ fileName: string; error: string }>;
}>
```

---

## 9. Project Channels

### 9.1 `project:create`

**Request:**
```typescript
export const ProjectCreateRequestSchema = z.object({
  name:        z.string().min(1).max(200),
  description: z.string().max(1000).default(''),
  presetId:    z.string().optional(),
});
```
**Response:** `IpcResult<{ id: string; name: string; createdAt: string }>`

---

### 9.2 `project:list`

**Request:** `z.object({ status: z.enum(['active', 'completed', 'archived', 'all']).default('active'), limit: z.number().int().default(20), offset: z.number().int().default(0) })`

**Response:** `IpcResult<{ projects: ProjectRow[]; total: number }>`

---

### 9.3 `project:get`

**Request:** `z.object({ id: z.string() })`

**Response:** `IpcResult<{ project: ProjectRow; files: ProjectFileRow[]; exports: ExportRecordRow[] }>`

---

### 9.4 `project:update`

**Request:**
```typescript
z.object({
  id:          z.string(),
  name:        z.string().min(1).max(200).optional(),
  description: z.string().max(1000).optional(),
  status:      z.enum(['active', 'completed', 'archived']).optional(),
})
```
**Response:** `IpcResult<ProjectRow>`

---

### 9.5 `project:delete`

Soft-deletes the project.

**Request:** `z.object({ id: z.string() })`  
**Response:** `IpcResult<{ deleted: boolean }>`

---

### 9.6 `project:export`

Export project as ZIP archive.

**Request:** `z.object({ id: z.string(), outputPath: z.string().min(1) })`  
**Response:** `IpcResult<{ archivePath: string; sizeBytes: number }>`

---

### 9.7 `project:import`

Import a ZIP project archive.

**Request:** `z.object({ archivePath: z.string().min(1) })`  
**Response:** `IpcResult<{ id: string; name: string }>`

---

## 10. Preset Channels

### 10.1 `preset:list`

**Request:** `z.object({ category: z.string().optional() })`  
**Response:** `IpcResult<{ presets: PresetRow[] }>`

---

### 10.2 `preset:get`

**Request:** `z.object({ id: z.string() })`  
**Response:** `IpcResult<{ preset: PresetRow; specs: PresetSpecRow[] }>`

---

### 10.3 `preset:create`

**Request:**
```typescript
z.object({
  name:        z.string().min(1).max(200),
  category:    z.string().min(1),
  description: z.string().max(1000).default(''),
  specs:       z.array(z.object({
    specType: z.enum(['photo', 'signature', 'document', 'pdf', 'export']),
    specData: z.record(z.unknown()),
  })).min(1),
})
```
**Response:** `IpcResult<{ id: string }>`

---

### 10.4 `preset:update` / `preset:delete`

**Update request:** `z.object({ id: z.string(), ...partial fields })`  
**Delete request:** `z.object({ id: z.string() })` — built-in presets cannot be deleted (returns error).

---

### 10.5 `preset:exportJson` / `preset:importJson`

Export a preset to a `.fepreset` JSON file, or import one.

---

## 11. File Dialog Channels

### 11.1 `dialog:openFile`

**Request:**
```typescript
z.object({
  title:      z.string().optional(),
  filters:    z.array(z.object({ name: z.string(), extensions: z.array(z.string()) })),
  multiSelect: z.boolean().default(false),
})
```
**Response:** `IpcResult<{ paths: string[] }>`

---

### 11.2 `dialog:openDirectory`

**Request:** `z.object({ title: z.string().optional() })`  
**Response:** `IpcResult<{ path: string }>`

---

### 11.3 `dialog:saveFile`

**Request:** `z.object({ title: z.string().optional(), defaultName: z.string(), filters: z.array(...) })`  
**Response:** `IpcResult<{ path: string }>`

---

## 12. Settings Channels

### 12.1 `settings:get`

**Request:** `z.object({ key: z.string() })`  
**Response:** `IpcResult<{ value: unknown }>`

---

### 12.2 `settings:set`

**Request:** `z.object({ key: z.string(), value: z.unknown() })`  
**Response:** `IpcResult<{ ok: true }>`

---

### 12.3 `settings:getAll`

**Request:** `z.object({})`  
**Response:** `IpcResult<Record<string, unknown>>`

---

## 13. Progress Events (One-Way: Main → Renderer)

Progress events use `BrowserWindow.webContents.send` (not invoke). The renderer subscribes via the preload bridge:

```typescript
// preload: exposed as window.api.onProgress
ipcRenderer.on('progress:update', (_, event: ProgressEvent) => callback(event));
```

**Event channel:** `progress:update`  
**Payload:** `ProgressEventSchema` (see Section 3)

---

## 14. Error Codes

| Code | Meaning |
|---|---|
| `FILE_NOT_FOUND` | Source path does not exist |
| `PERMISSION_DENIED` | Cannot read source or write output |
| `UNSUPPORTED_FORMAT` | File format not supported |
| `FILE_TOO_LARGE` | Input exceeds allowed size limit |
| `VALIDATION_FAILED` | Zod schema validation error |
| `WORKER_TIMEOUT` | Worker did not respond within timeout |
| `WORKER_CRASHED` | Worker thread crashed |
| `DB_ERROR` | SQLite query failed |
| `PDF_CORRUPT` | Source PDF is unreadable |
| `OCR_LANG_NOT_LOADED` | Requested language pack not available |
| `TARGET_SIZE_UNREACHABLE` | Cannot reach target KB at minimum quality |
| `BUILTIN_PRESET_IMMUTABLE` | Attempt to delete a built-in preset |
| `PATH_TRAVERSAL` | Output path is outside allowed directory |

---

## 15. `window.api` Shape (Preload Interface)

```typescript
// src/preload/api.ts
export interface FormEaseApi {
  image: {
    resize:           (req: ImageResizeRequest) => Promise<ImageResizeResponse>;
    compress:         (req: ImageCompressRequest) => Promise<ImageCompressResponse>;
    crop:             (req: ImageCropRequest) => Promise<IpcResult<FileInfo>>;
    addBorder:        (req: ImageBorderRequest) => Promise<IpcResult<FileInfo>>;
    addTextOverlay:   (req: ImageTextOverlayRequest) => Promise<IpcResult<FileInfo>>;
    replaceBackground:(req: ImageBackgroundRequest) => Promise<IpcResult<FileInfo>>;
    getMetadata:      (req: { sourcePath: string }) => Promise<IpcResult<ImageMetadata>>;
  };
  signature: {
    export: (req: SignatureExportRequest) => Promise<IpcResult<FileInfo>>;
  };
  pdf: {
    merge:        (req: PdfMergeRequest) => Promise<IpcResult<FileInfo>>;
    split:        (req: PdfSplitRequest) => Promise<IpcResult<{ outputPaths: string[] }>>;
    compress:     (req: PdfCompressRequest) => Promise<IpcResult<FileInfo>>;
    imagesToPdf:  (req: PdfFromImagesRequest) => Promise<IpcResult<FileInfo>>;
    renderPage:   (req: PdfRenderPageRequest) => Promise<IpcResult<FileInfo>>;
    protect:      (req: PdfProtectRequest) => Promise<IpcResult<FileInfo>>;
    addWatermark: (req: PdfWatermarkRequest) => Promise<IpcResult<FileInfo>>;
  };
  ocr: {
    recognize: (req: OcrRecognizeRequest) => Promise<IpcResult<OcrResult>>;
  };
  batch: {
    start:     (req: BatchStartRequest) => Promise<IpcResult<{ jobId: string; fileCount: number }>>;
    cancel:    (req: { jobId: string }) => Promise<IpcResult<{ cancelled: number; completed: number }>>;
    getStatus: (req: { jobId: string }) => Promise<IpcResult<BatchStatus>>;
  };
  project: {
    create: (req: ProjectCreateRequest) => Promise<IpcResult<{ id: string }>>;
    list:   (req: ProjectListRequest) => Promise<IpcResult<{ projects: ProjectRow[]; total: number }>>;
    get:    (req: { id: string }) => Promise<IpcResult<ProjectDetail>>;
    update: (req: ProjectUpdateRequest) => Promise<IpcResult<ProjectRow>>;
    delete: (req: { id: string }) => Promise<IpcResult<{ deleted: boolean }>>;
    export: (req: { id: string; outputPath: string }) => Promise<IpcResult<{ archivePath: string }>>;
    import: (req: { archivePath: string }) => Promise<IpcResult<{ id: string; name: string }>>;
  };
  preset: {
    list:       (req: { category?: string }) => Promise<IpcResult<{ presets: PresetRow[] }>>;
    get:        (req: { id: string }) => Promise<IpcResult<PresetDetail>>;
    create:     (req: PresetCreateRequest) => Promise<IpcResult<{ id: string }>>;
    update:     (req: PresetUpdateRequest) => Promise<IpcResult<PresetRow>>;
    delete:     (req: { id: string }) => Promise<IpcResult<{ deleted: boolean }>>;
    exportJson: (req: { id: string; outputPath: string }) => Promise<IpcResult<{ path: string }>>;
    importJson: (req: { filePath: string }) => Promise<IpcResult<{ id: string }>>;
  };
  dialog: {
    openFile:      (req: DialogOpenFileRequest) => Promise<IpcResult<{ paths: string[] }>>;
    openDirectory: (req: { title?: string }) => Promise<IpcResult<{ path: string }>>;
    saveFile:      (req: DialogSaveFileRequest) => Promise<IpcResult<{ path: string }>>;
  };
  settings: {
    get:    (req: { key: string }) => Promise<IpcResult<{ value: unknown }>>;
    set:    (req: { key: string; value: unknown }) => Promise<IpcResult<{ ok: true }>>;
    getAll: () => Promise<IpcResult<Record<string, unknown>>>;
  };
  events: {
    onProgress: (cb: (event: ProgressEvent) => void) => () => void; // returns unsubscribe fn
  };
}

declare global {
  interface Window { api: FormEaseApi; }
}
```

---

*End of IPC_API v1.0.0*

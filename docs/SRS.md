# FormEase — Software Requirements Specification (SRS)

> **Version:** 1.0.0  
> **Status:** Draft — Awaiting Approval  
> **Date:** 2026-11-26  
> **Standard:** IEEE 830 / ISO/IEC 25010 (adapted)

---

## 1. Introduction

### 1.1 Purpose
This document formally specifies the functional and non-functional requirements for FormEase v1.0. It serves as the binding contract between product, engineering, and QA.

### 1.2 Scope
FormEase is a local-only desktop application distributed as a signed installer for Windows 10/11 and macOS 12+. It processes images, signatures, and PDF documents to meet the specifications of online application portals. No user data is transmitted to external servers.

### 1.3 Definitions

| Term | Definition |
|---|---|
| **Preset** | A named set of image/PDF/file-size specifications for a specific portal or exam |
| **Pipeline** | An ordered sequence of transformations (resize → crop → compress → export) |
| **Project** | A named workspace containing source files, pipelines, and exported outputs |
| **Non-destructive edit** | A transformation that preserves the original source file |
| **Worker** | A Node.js `worker_threads` thread used for CPU-intensive processing |
| **IPC** | Inter-Process Communication via Electron's `ipcMain`/`ipcRenderer` |
| **Renderer** | The Chromium-based UI process |
| **Main** | The Node.js Electron main process |
| **Preload** | The bridge script exposing a typed API to the renderer |

### 1.4 References
- PRD v1.0.0 (`docs/PRD.md`)
- Electron Security Best Practices (https://www.electronjs.org/docs/latest/tutorial/security)
- Sharp API (https://sharp.pixelplumbing.com/)
- Tesseract.js (https://github.com/naptha/tesseract.js)

---

## 2. Overall Description

### 2.1 Product Perspective
FormEase is a standalone desktop application. It does not depend on external servers, cloud storage, or online identity providers. All computation occurs on the host machine.

### 2.2 Product Functions (Summary)

```
F-01  Image resize with DPI-awareness
F-02  Image compression with file-size targeting
F-03  Crop with aspect-ratio presets
F-04  Photo border overlay
F-05  Name/DOB text overlay
F-06  Signature capture and cleanup
F-07  Background removal and replacement
F-08  PDF merge, split, compress, watermark, password
F-09  Local OCR (en, hi, bn)
F-10  Preset library management
F-11  Form preparation wizard
F-12  Batch processing engine
F-13  A4 photo sheet composition
F-14  Print pipeline
F-15  Project CRUD and ZIP export
F-16  Settings and preferences
F-17  i18n: English, Hindi, Bengali
```

### 2.3 User Classes

| Class | Skill Level | Primary Use |
|---|---|---|
| End applicant | Low | Wizard-driven single document |
| Photographer | Medium | Batch, presets |
| Cyber café operator | Medium | Projects, batch |
| Developer/power user | High | Custom presets, CLI-equivalent |

### 2.4 Operating Environment

| Attribute | Specification |
|---|---|
| OS | Windows 10 (1903+), Windows 11, macOS 12 (Monterey)+ |
| CPU | x64 or ARM64 |
| RAM | Minimum 4 GB, Recommended 8 GB |
| Disk | 500 MB install + 2 GB working space |
| Display | Minimum 1280×720 |
| Electron | v45.x (Chromium 134, Node 24) |

---

## 3. Functional Requirements

### 3.1 Dashboard (MOD-01)

| ID | Requirement |
|---|---|
| FR-01-01 | The dashboard SHALL display the five most recent projects with thumbnail, name, and last-modified date. |
| FR-01-02 | The dashboard SHALL provide quick-action tiles for each core module. |
| FR-01-03 | The dashboard SHALL display current app version and a link to the changelog. |
| FR-01-04 | The dashboard SHALL show free disk space on the output drive. |

### 3.2 Image Resize Studio (MOD-02)

| ID | Requirement |
|---|---|
| FR-02-01 | The system SHALL accept JPEG, PNG, WebP, BMP, and TIFF source images. |
| FR-02-02 | The system SHALL support target dimensions in pixels, millimetres, centimetres, and inches. |
| FR-02-03 | The system SHALL support DPI values: 72, 96, 150, 200, 300, 600, and custom. |
| FR-02-04 | The system SHALL preserve the aspect ratio when only one dimension is specified, unless overridden. |
| FR-02-05 | The system SHALL support resampling algorithms: Lanczos3 (default), Mitchell, bicubic, nearest-neighbour. |
| FR-02-06 | The system SHALL produce output dimensions that exactly match the target ± 0 pixels. |
| FR-02-07 | The system SHALL not modify the source file; output SHALL be written to a designated output folder. |
| FR-02-08 | The system SHALL report the input and output file sizes after processing. |

### 3.3 Image Compression Studio (MOD-03)

| ID | Requirement |
|---|---|
| FR-03-01 | The system SHALL support JPEG quality compression from 1–100. |
| FR-03-02 | The system SHALL support target-size mode where the system iterates quality to reach ≤ N KB. |
| FR-03-03 | The system SHALL support lossless PNG compression (zlib level 1–9). |
| FR-03-04 | The system SHALL support WebP lossy and lossless modes. |
| FR-03-05 | The system SHALL display a live before/after comparison view. |
| FR-03-06 | The system SHALL report the compression ratio and final file size. |
| FR-03-07 | In target-size mode, if the target cannot be achieved without quality < configured minimum (default 60), the system SHALL warn the user and stop. |

### 3.4 Crop and Aspect Ratio Studio (MOD-04)

| ID | Requirement |
|---|---|
| FR-04-01 | The system SHALL support free-form crop. |
| FR-04-02 | The system SHALL support constrained crop with common aspect ratios: 1:1, 4:3, 3:4, 16:9, 3:2, 2:3. |
| FR-04-03 | The system SHALL support custom aspect ratios entered as W:H or exact pixel dimensions. |
| FR-04-04 | The system SHALL support built-in photo presets: 35×45 mm, 51×51 mm, 2×2 inch. |
| FR-04-05 | The system SHALL support rotation by arbitrary degree (−180 to +180). |
| FR-04-06 | The system SHALL support horizontal and vertical flip. |
| FR-04-07 | The system SHALL display a rule-of-thirds grid overlay (togglable). |

### 3.5 Photo Border Studio (MOD-05)

| ID | Requirement |
|---|---|
| FR-05-01 | The system SHALL support adding uniform or per-side borders in pixels or mm. |
| FR-05-02 | The system SHALL support solid, dashed, and dotted border styles. |
| FR-05-03 | The system SHALL support any RGB colour for the border fill. |
| FR-05-04 | The system SHALL update the output dimensions to include the added border. |

### 3.6 Name and DOB Editor (MOD-06)

| ID | Requirement |
|---|---|
| FR-06-01 | The system SHALL support overlaying a text string (name and/or DOB) on the image. |
| FR-06-02 | The user SHALL be able to configure font family (from bundled fonts), size, colour, and position. |
| FR-06-03 | The system SHALL support positioning: below image (extending canvas) or inside image (overlay). |
| FR-06-04 | The system SHALL render Devanagari and Bengali Unicode text correctly. |
| FR-06-05 | The system SHALL preview the overlay at full resolution before export. |

### 3.7 Signature Studio (MOD-07)

| ID | Requirement |
|---|---|
| FR-07-01 | The system SHALL provide a canvas for drawing a signature with a mouse or stylus. |
| FR-07-02 | The system SHALL support importing a signature from an image file. |
| FR-07-03 | The system SHALL support background removal from an imported signature scan. |
| FR-07-04 | The system SHALL support exporting the signature as PNG (transparent background) or JPEG (white background). |
| FR-07-05 | The system SHALL support target-size export (compress to ≤ N KB). |
| FR-07-06 | The user SHALL be able to adjust pen colour and stroke width when drawing. |

### 3.8 Background Editor (MOD-08)

| ID | Requirement |
|---|---|
| FR-08-01 | The system SHALL support replacing the image background with a solid colour. |
| FR-08-02 | The system SHALL support making the background transparent (PNG output only). |
| FR-08-03 | The system SHALL provide automatic background segmentation for studio-quality photos. |
| FR-08-04 | The system SHALL provide a manual brush tool to refine the segmentation mask. |
| FR-08-05 | The system SHALL preview the result before export. |

### 3.9 PDF Toolkit (MOD-09)

| ID | Requirement |
|---|---|
| FR-09-01 | The system SHALL merge multiple PDF files into one, preserving page order. |
| FR-09-02 | The system SHALL split a PDF into individual pages or defined page ranges. |
| FR-09-03 | The system SHALL rotate individual pages or all pages in a PDF. |
| FR-09-04 | The system SHALL compress PDFs by down-sampling embedded images. |
| FR-09-05 | The system SHALL convert one or more images (JPEG/PNG) to a single PDF. |
| FR-09-06 | The system SHALL render PDF pages as images at configurable DPI (72–600). |
| FR-09-07 | The system SHALL add text or image watermarks to PDFs. |
| FR-09-08 | The system SHALL apply user-password and owner-password protection to PDFs. |
| FR-09-09 | The system SHALL attempt PDF/A conversion using qpdf or Ghostscript if installed. |

### 3.10 Local OCR (MOD-10)

| ID | Requirement |
|---|---|
| FR-10-01 | The system SHALL perform OCR using Tesseract.js locally without network access. |
| FR-10-02 | The system SHALL support OCR languages: English, Hindi, Bengali. |
| FR-10-03 | The system SHALL allow the user to select OCR language(s) before processing. |
| FR-10-04 | The system SHALL export OCR results as plain text or structured JSON. |
| FR-10-05 | The system SHALL display bounding boxes for detected words when in review mode. |
| FR-10-06 | The system SHALL process images up to 50 MB; larger files SHALL be rejected with a user-friendly error. |

### 3.11 Application Preset Library (MOD-11)

| ID | Requirement |
|---|---|
| FR-11-01 | The system SHALL ship with a set of built-in presets for common Indian government and educational portals. |
| FR-11-02 | The user SHALL be able to create, edit, and delete custom presets. |
| FR-11-03 | A preset SHALL define: name, category, photo dimensions, photo file size limit, photo format, signature dimensions, signature file size limit, PDF constraints, and notes. |
| FR-11-04 | Presets SHALL be stored in SQLite and SHALL be exportable/importable as JSON. |
| FR-11-05 | Built-in presets SHALL not be deletable but SHALL be overridable by a user copy. |

### 3.12 Form Preparation Wizard (MOD-12)

| ID | Requirement |
|---|---|
| FR-12-01 | The wizard SHALL guide the user through: preset selection → file upload → transformation → validation → export. |
| FR-12-02 | The wizard SHALL validate the output against all preset constraints before export. |
| FR-12-03 | The wizard SHALL display a checklist of passed and failed validations. |
| FR-12-04 | The wizard SHALL block export if any hard constraint is violated. |
| FR-12-05 | The wizard SHALL allow the user to go back and re-adjust any step without losing other step data. |
| FR-12-06 | The wizard SHALL save progress so it can be resumed after app restart. |

### 3.13 Batch Processing (MOD-13)

| ID | Requirement |
|---|---|
| FR-13-01 | The system SHALL apply a saved pipeline to all files in a user-selected folder. |
| FR-13-02 | The system SHALL display per-file progress (pending / processing / done / error). |
| FR-13-03 | The system SHALL continue processing remaining files when one file fails. |
| FR-13-04 | The system SHALL generate a batch summary report (success count, failure count, error list). |
| FR-13-05 | The system SHALL write outputs to a configurable output folder without overwriting source files. |
| FR-13-06 | The user SHALL be able to cancel batch processing; already-processed files SHALL be retained. |

### 3.14 A4 Photo Sheet Maker (MOD-14)

| ID | Requirement |
|---|---|
| FR-14-01 | The system SHALL arrange multiple copies of a photo in a grid on an A4 page. |
| FR-14-02 | The user SHALL be able to configure rows, columns, horizontal spacing, vertical spacing, and page margins. |
| FR-14-03 | The system SHALL support custom page sizes (A4, A5, 4×6 inch, 5×7 inch). |
| FR-14-04 | The system SHALL export the sheet as a high-resolution PDF or PNG. |

### 3.15 Print Manager (MOD-15)

| ID | Requirement |
|---|---|
| FR-15-01 | The system SHALL send images and PDFs to the system print dialog. |
| FR-15-02 | The user SHALL be able to configure paper size, orientation, and margins. |
| FR-15-03 | The system SHALL render a print preview before sending to the printer. |

### 3.16 Project Manager (MOD-16)

| ID | Requirement |
|---|---|
| FR-16-01 | The user SHALL be able to create, rename, and delete projects. |
| FR-16-02 | A project SHALL store references (paths) to source files, pipeline definition, and exported outputs. |
| FR-16-03 | The system SHALL export a project as a ZIP archive containing all source, intermediate, and output files plus a project.json manifest. |
| FR-16-04 | The system SHALL import a project ZIP and restore its state. |
| FR-16-05 | The system SHALL record the export history (file name, date, preset used) for each project. |

### 3.17 Settings (MOD-17)

| ID | Requirement |
|---|---|
| FR-17-01 | The user SHALL be able to switch the application language between English, Hindi, and Bengali without restarting. |
| FR-17-02 | The user SHALL be able to switch between light, dark, and system themes. |
| FR-17-03 | The user SHALL be able to set the default output folder. |
| FR-17-04 | The user SHALL be able to set the default DPI for new sessions. |
| FR-17-05 | The user SHALL be able to configure keyboard shortcuts for common actions. |

---

## 4. Non-Functional Requirements

### 4.1 Performance

| ID | Requirement |
|---|---|
| NFR-P-01 | App cold-start time SHALL be < 3 s on an SSD-equipped machine (8 GB RAM, mid-range CPU). |
| NFR-P-02 | A single image resize/compress operation SHALL complete in < 2 s for files up to 20 MB. |
| NFR-P-03 | A batch of 20 images (each ≤ 5 MB) SHALL complete in < 60 s. |
| NFR-P-04 | The UI SHALL remain responsive (< 100 ms frame time) during background processing. |
| NFR-P-05 | Memory usage SHALL not exceed 1 GB during normal operation; OCR and batch MAY peak at 1.5 GB. |

### 4.2 Security

| ID | Requirement |
|---|---|
| NFR-S-01 | The renderer process SHALL have `nodeIntegration: false` and `contextIsolation: true`. |
| NFR-S-02 | All IPC channels SHALL be validated with Zod schemas on both sides. |
| NFR-S-03 | File path inputs SHALL be sanitized to prevent path traversal. |
| NFR-S-04 | The app SHALL not make outbound network connections during document processing. |
| NFR-S-05 | PDF password operations SHALL not persist passwords in SQLite or logs. |
| NFR-S-06 | The installer SHALL be code-signed (Windows Authenticode, macOS Developer ID). |

### 4.3 Reliability

| ID | Requirement |
|---|---|
| NFR-R-01 | The app SHALL not crash on malformed or corrupt input files; instead it SHALL display an error message. |
| NFR-R-02 | The app SHALL recover from unexpected shutdown by restoring the last project state on next launch. |
| NFR-R-03 | SQLite writes SHALL use WAL mode and transactions to prevent corruption. |
| NFR-R-04 | Worker threads SHALL be supervised; a crashed worker SHALL be restarted transparently. |

### 4.4 Usability

| ID | Requirement |
|---|---|
| NFR-U-01 | All destructive actions (delete project, overwrite file) SHALL require confirmation. |
| NFR-U-02 | All errors SHALL display a user-friendly message in the active language. |
| NFR-U-03 | The wizard SHALL be completable without reading external documentation. |
| NFR-U-04 | Keyboard navigation SHALL be fully functional (WCAG 2.1 AA compliance target). |

### 4.5 Maintainability

| ID | Requirement |
|---|---|
| NFR-M-01 | All TypeScript code SHALL be strictly typed (`strict: true` in tsconfig). |
| NFR-M-02 | All IPC channels SHALL be defined in a shared contract file with Zod schemas. |
| NFR-M-03 | Database schema changes SHALL use numbered migration files managed by Drizzle Kit. |
| NFR-M-04 | Business logic SHALL be isolated from the Electron layer and independently testable. |

### 4.6 Portability

| ID | Requirement |
|---|---|
| NFR-PORT-01 | The app SHALL build and run on Windows 10/11 (x64, ARM64) and macOS 12+ (x64, ARM64). |
| NFR-PORT-02 | All file-system paths SHALL use `path.join`/`path.resolve` to handle OS differences. |
| NFR-PORT-03 | Native modules (sharp, better-sqlite3) SHALL be pre-built for all target platforms via electron-rebuild. |

---

## 5. External Interface Requirements

### 5.1 User Interface
- React 19 + TypeScript rendered by Chromium (Electron v45).
- Tailwind CSS v4 + shadcn/ui component library.
- Konva.js for canvas-based editing (crop, signature, border).
- Responsive layout supporting 1280×720 minimum viewport.

### 5.2 Hardware Interfaces
- Printer: via Electron's `webContents.print()` or `shell.openExternal` for PDF.
- Display: standard 2D rendering; no GPU-specific requirements.
- Input: mouse, keyboard, drawing tablet (pointer events).

### 5.3 Software Interfaces

| Dependency | Version | Purpose |
|---|---|---|
| Electron | 45.x | App shell |
| React | 19.3.x | UI framework |
| TypeScript | 7.0.x | Type safety |
| Vite + electron-vite | 8.x / 6.x | Build tooling |
| Sharp | 0.35.x | Image processing (main process) |
| Tesseract.js | 7.x | Local OCR |
| pdf-lib | 1.17.x | PDF manipulation |
| pdfjs-dist | 6.5.x | PDF rendering/viewing |
| better-sqlite3 | 13.x | SQLite driver |
| Drizzle ORM | 0.45.x | Type-safe SQL |
| Zod | 4.x | Schema validation |
| Zustand | 5.x | Client-side state |
| i18next + react-i18next | 27.x / 18.x | Localization |
| Konva + react-konva | 10.x / 19.x | Canvas editing |
| Tailwind CSS | 4.x | Styling |
| shadcn/ui | latest | Component library |
| electron-builder | 26.x | Packaging |

### 5.4 Communication Interfaces
- No network interfaces are used during document processing.
- An optional update-check endpoint (HTTPS GET, no data uploaded) MAY be implemented in Phase 2.

---

## 6. Constraints and Assumptions

| ID | Type | Statement |
|---|---|---|
| CON-01 | Technical | sharp must be rebuilt against the Electron Node ABI. |
| CON-02 | Technical | Tesseract WASM binary is bundled; no external download at runtime. |
| CON-03 | Legal | Built-in presets document publicly available government specifications; no scraping of live portals. |
| CON-04 | Business | No internet connection required after installation. |
| ASM-01 | Assumption | The user has write permission to the output directory. |
| ASM-02 | Assumption | qpdf/Ghostscript, if required for PDF/A, must be installed separately by the user. |
| ASM-03 | Assumption | System fonts include fallbacks for Devanagari and Bengali; bundled fonts are supplementary. |

---

*End of SRS v1.0.0*

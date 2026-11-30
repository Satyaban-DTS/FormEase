# FormEase — Product Requirements Document (PRD)

> **Version:** 1.0.0  
> **Status:** Draft — Awaiting Approval  
> **Date:** 2026-11-26  
> **Authors:** Architecture Team

---

## 1. Executive Summary

FormEase is a professional, cross-platform desktop application designed to help individuals, professionals, and businesses prepare photographs, signatures, and documents for submission to online application forms (government portals, visa applications, university admissions, job portals, etc.).

**Tagline:** *Prepare. Optimize. Apply.*

FormEase solves the pervasive problem of format rejection caused by incorrect image dimensions, file size violations, unsupported colour profiles, missing document metadata, and non-compliant PDF structures — all without sending user data to the cloud.

---

## 2. Problem Statement

Online application portals routinely reject submissions due to:

| Pain Point | Example |
|---|---|
| Wrong image dimensions | Passport photo must be 35×45 mm at 300 DPI |
| Oversized files | Signature must be < 20 KB |
| Unsupported colour space | CMYK rejected; sRGB required |
| Non-compliant PDF | Portal requires PDF/A, single page, < 500 KB |
| Background colour violation | Photo must have white background |
| Missing text layer in scan | OCR required for form pre-fill |
| Manual, error-prone repetition | 10 applicants, same passport specification |

Existing tools are web-based (privacy risk), fragmented across multiple apps, or require technical knowledge users do not have.

---

## 3. Target Users

### Primary

| Persona | Description |
|---|---|
| **Government applicant** | Preparing visa/passport/exam documents |
| **Admission applicant** | University, school, scholarship forms |
| **Job seeker** | HR portal submissions with strict specs |
| **Professional photographer** | Processes documents for clients in bulk |

### Secondary

| Persona | Description |
|---|---|
| **Business HR** | Onboarding packs for many employees |
| **Cyber café operator** | Provides document preparation as a service |
| **Assisted-filing agent** | Files forms on behalf of clients |

### Supported Locales (Phase 1)

- English (en)
- Hindi (hi)
- Bengali (bn)

---

## 4. Product Goals

| # | Goal | Metric |
|---|---|---|
| G1 | Zero rejected submissions due to spec mismatch | < 2% rejection rate in user surveys |
| G2 | Complete a standard passport photo in < 2 min | Usability benchmark |
| G3 | Process a 10-document batch in < 5 min | Performance benchmark |
| G4 | Zero data leaves the user's machine | No network egress by design |
| G5 | Localized experience for 3 languages | Full UI + error strings translated |

---

## 5. Non-Goals (Phase 1)

- Cloud sync or backup
- Mobile companion app
- AI-based facial retouching or enhancement
- Online template marketplace
- SaaS licensing or accounts
- Real-time collaboration

---

## 6. Core Modules

### 6.1 Dashboard
Entry point. Displays recent projects, quick-action tiles for each module, news/tips panel, and system resource indicator.

### 6.2 Image Resize Studio
Resize images to precise pixel, millimetre, centimetre, or inch dimensions with configurable DPI. Supports aspect-ratio lock, resampling algorithm selection (Lanczos, Mitchell, bicubic), and batch mode.

### 6.3 Image Compression Studio
Lossy and lossless compression for JPEG, PNG, WebP. Target file-size mode (compress until ≤ N KB). Quality slider with live preview. Side-by-side before/after comparison.

### 6.4 Crop and Aspect Ratio Studio
Free, constrained, and preset-driven cropping (1:1, 3:4, 4:3, 35×45 mm, etc.). Rule-of-thirds grid. Rotation, flip, and straighten. Face-detection hint for centering.

### 6.5 Photo Border Studio
Add coloured, patterned, or transparent borders/margins. Configure per-side widths in pixels or mm. Supports dashed, dotted, and solid styles.

### 6.6 Name and DOB Editor
Overlay a name and/or date of birth string below or inside a photo, as required by exam portals. Font, size, colour, and position control. Live preview.

### 6.7 Signature Studio
Capture a signature by drawing on a canvas, importing a scan, or importing an image. Remove background, clean noise, adjust thickness. Export as PNG/JPEG at specified KB target.

### 6.8 Background Editor
Replace or remove image backgrounds. Solid colour fill (white, blue, red, grey) or transparent PNG. Edge-refinement slider. Supports both automatic and manual mask modes.

### 6.9 PDF Toolkit
Merge, split, reorder, rotate pages. Compress PDF. Convert images to PDF and PDF pages to images. Apply watermark. Protect with password. Convert to/from PDF/A.

### 6.10 Local OCR
Run Tesseract.js locally on scanned documents to extract text. Language packs: English, Hindi, Bengali. Export to plain text or JSON. Use extracted fields to pre-fill project metadata.

### 6.11 Application Preset Library
Built-in and user-defined presets for common portals (UPSC, SSC, Passport, Visa, University XYZ). Each preset defines image specs, PDF specs, file size limits, and allowed formats.

### 6.12 Form Preparation Wizard
Step-by-step guided workflow. User selects a preset → uploads raw files → wizard applies transformations → validates against spec → exports ready-to-upload package.

### 6.13 Batch Processing
Apply a saved pipeline (resize + compress + background replace + border) to a folder of images. Progress reporting. Partial failure handling with per-file error log.

### 6.14 A4 Photo Sheet Maker
Arrange multiple passport/document photos on an A4 (or custom) page for printing. Configure rows, columns, spacing, margin. Export as PDF or high-res image.

### 6.15 Print Manager
Print single images, photo sheets, or PDFs directly from the app. Page setup, margins, colour profile selection (sRGB). Preview before print.

### 6.16 Project Manager
Organise work into named projects. Each project stores source files, edited outputs, applied pipeline, and export history. Import/export projects as ZIP archives.

### 6.17 Settings
App theme (light/dark/system), language, default directories, DPI defaults, backup preferences, keyboard shortcuts, proxy (if needed for update check only).

### 6.18 Localization
Full UI strings in English, Hindi, and Bengali. Right-to-left is not required in Phase 1. Font fallbacks for Devanagari and Bengali scripts.

---

## 7. Feature Priority Matrix

| Module | Priority | Phase |
|---|---|---|
| Dashboard | P0 | 1 |
| Image Resize Studio | P0 | 1 |
| Image Compression Studio | P0 | 1 |
| Crop and Aspect Ratio Studio | P0 | 1 |
| Photo Border Studio | P1 | 1 |
| Name and DOB Editor | P1 | 1 |
| Signature Studio | P1 | 1 |
| Background Editor | P1 | 2 |
| PDF Toolkit | P1 | 2 |
| Local OCR | P2 | 2 |
| Application Preset Library | P0 | 1 |
| Form Preparation Wizard | P1 | 2 |
| Batch Processing | P1 | 2 |
| A4 Photo Sheet Maker | P2 | 2 |
| Print Manager | P2 | 2 |
| Project Manager | P1 | 1 |
| Settings | P0 | 1 |
| Localization (en/hi/bn) | P1 | 1 |

---

## 8. User Stories (Selected)

```
US-001: As an applicant, I want to resize my photo to 3.5×4.5 cm at 300 DPI
        so that it meets passport specification without manual calculation.

US-002: As an applicant, I want to compress my photo to under 50 KB
        so that the portal accepts the file size.

US-003: As a photographer, I want to batch-process 20 client photos
        against a single preset so I save time.

US-004: As a privacy-conscious user, I want all processing to happen locally
        so that my documents never leave my device.

US-005: As a Hindi-speaking user, I want the full UI in Hindi
        so that I can use the app without English proficiency.

US-006: As a form filler, I want the wizard to guide me step by step
        so that I do not miss any specification.

US-007: As an operator, I want to export a project as a ZIP
        so that I can deliver a complete ready-to-upload package to my client.
```

---

## 9. Acceptance Criteria (High-Level)

| ID | Criterion |
|---|---|
| AC-001 | Resized image matches target dimensions ± 0 pixels |
| AC-002 | Compressed file is ≤ target KB without visible artefacts at ≥ 80% quality |
| AC-003 | Background replacement produces clean edge within 2 px error on studio photos |
| AC-004 | Batch job processes 20 images in < 60 s on a mid-range machine |
| AC-005 | OCR returns > 90% character accuracy on clean printed text |
| AC-006 | App starts in < 3 s on cold launch (Windows/macOS, SSD) |
| AC-007 | Zero unhandled exceptions during happy-path wizard flow |
| AC-008 | No network request is made during document processing |

---

## 10. Constraints

| Constraint | Detail |
|---|---|
| Platforms | Windows 10 (1903+) / Windows 11 / macOS 12+ |
| Architecture | x64 and ARM64 (Apple Silicon) |
| Node requirement | Bundled; user does not install Node separately |
| Internet | Required only for initial download and optional update check |
| File system | Must handle paths with Unicode characters |
| Privacy | No telemetry, no analytics, no cloud |

---

## 11. Success Metrics

| Metric | Target |
|---|---|
| User task completion rate (wizard) | ≥ 95% |
| Processing error rate | < 1% |
| Crash-free sessions | ≥ 99.5% |
| Cold start time | < 3 s |
| Batch throughput (20 images) | < 60 s |

---

## 12. Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Sharp native build failure on ARM | Medium | High | Pre-built binaries, electron-rebuild CI |
| Tesseract WASM memory on large scans | Medium | Medium | Stream processing, 50 MB limit |
| PDF.js compatibility with unusual PDFs | Low | Medium | qpdf/Ghostscript fallback |
| Background removal quality on complex images | High | Medium | Manual mask mode fallback |
| SQLite WAL-mode on network drives | Low | Low | Warn user, disable WAL |

---

## 13. Release Strategy

| Phase | Scope | Target |
|---|---|---|
| Phase 1 (MVP) | P0 + P1 modules, en/hi/bn, Windows | Q1 2027 |
| Phase 2 | P2 modules, macOS, full wizard | Q2 2027 |
| Phase 3 | Background removal V2, Print Manager, A4 Sheet | Q3 2027 |

---

*End of PRD v1.0.0*

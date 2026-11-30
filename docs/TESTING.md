# FormEase — Testing Strategy

> **Version:** 1.0.0  
> **Status:** Draft — Awaiting Approval  
> **Date:** 2026-11-26

> [!IMPORTANT]
> This document defines **planned** tests only. No tests have been executed yet. All test cases below are specifications to be implemented during development. Executed test results will be reported separately in `docs/TEST_RESULTS.md` as development proceeds.

---

## 1. Testing Philosophy

| Principle | Application |
|---|---|
| **Test the contract, not the implementation** | IPC channels are tested via their public API, not internal methods |
| **Distinguish planned from executed** | This document lists planned tests; never mark a test as "passing" here |
| **Test at the right level** | Unit → integration → E2E; don't duplicate coverage |
| **Deterministic tests** | No random data, no reliance on system time; fixed seeds and mocks |
| **Fail fast** | Tests that cannot run (missing native module) fail with a clear skip message |

---

## 2. Tool Stack

| Tool | Version | Role |
|---|---|---|
| Vitest | 5.1.2 | Unit and integration tests (Node/renderer) |
| Playwright | 1.65.1 | End-to-end (full Electron app) |
| @playwright/test | 1.65.1 | E2E test runner |
| vitest-electron | — | Planned: Vitest plugin for Electron main-process tests |

---

## 3. Test Layers

```
┌──────────────────────────────────────────────────────────────┐
│  E2E Tests (Playwright)                                      │
│  Full Electron app, real OS, real file system                │
│  Slow (minutes), few, high confidence                        │
├──────────────────────────────────────────────────────────────┤
│  Integration Tests (Vitest)                                  │
│  IPC router + services + DB (in-memory SQLite)               │
│  Medium speed, many, service-level confidence                │
├──────────────────────────────────────────────────────────────┤
│  Unit Tests (Vitest)                                         │
│  Pure functions: Zod schemas, utils, type conversions        │
│  Fast (milliseconds), many, fine-grained confidence          │
└──────────────────────────────────────────────────────────────┘
```

---

## 4. Unit Tests (Planned)

### 4.1 Shared / IPC Contracts (`tests/unit/shared/`)

| Test ID | Description | Status |
|---|---|---|
| UT-IPC-01 | `ImageResizeRequestSchema` accepts valid input | 🔲 Planned |
| UT-IPC-02 | `ImageResizeRequestSchema` rejects negative dimensions | 🔲 Planned |
| UT-IPC-03 | `ImageCompressRequestSchema` requires at least one of quality/zlibLevel/targetKb | 🔲 Planned |
| UT-IPC-04 | `PdfProtectRequestSchema` accepts empty passwords (no-op) | 🔲 Planned |
| UT-IPC-05 | `BatchStartRequestSchema` rejects empty pipeline | 🔲 Planned |
| UT-IPC-06 | `IpcResultSchema` discriminates `ok: true` vs `ok: false` correctly | 🔲 Planned |
| UT-IPC-07 | Error code enum values are stable | 🔲 Planned |

### 4.2 Path Utilities (`tests/unit/utils/path.test.ts`)

| Test ID | Description | Status |
|---|---|---|
| UT-PATH-01 | `sanitizePath` resolves relative paths correctly | 🔲 Planned |
| UT-PATH-02 | `sanitizePath` throws `PATH_TRAVERSAL` for `../../etc/passwd` input | 🔲 Planned |
| UT-PATH-03 | `sanitizePath` throws for paths with null bytes | 🔲 Planned |
| UT-PATH-04 | Windows UNC paths are handled without crash | 🔲 Planned |
| UT-PATH-05 | `sanitizePath` accepts a valid `userData` subdirectory | 🔲 Planned |

### 4.3 Unit Conversion (`tests/unit/renderer/unitConvert.test.ts`)

| Test ID | Description | Status |
|---|---|---|
| UT-CONV-01 | `mmToPx(35, 300)` returns exactly `413` | 🔲 Planned |
| UT-CONV-02 | `inchToPx(2, 300)` returns exactly `600` | 🔲 Planned |
| UT-CONV-03 | Round-trip mm → px → mm is accurate within 0.01 mm | 🔲 Planned |
| UT-CONV-04 | `cmToPx` delegates correctly to `mmToPx` | 🔲 Planned |

### 4.4 Edit Layer Stack (`tests/unit/services/editLayers.test.ts`)

| Test ID | Description | Status |
|---|---|---|
| UT-LAYER-01 | Adding a layer increments order correctly | 🔲 Planned |
| UT-LAYER-02 | Removing the last layer by ID leaves stack intact | 🔲 Planned |
| UT-LAYER-03 | Layers serialise and deserialise from JSON without data loss | 🔲 Planned |
| UT-LAYER-04 | Duplicate layer IDs are rejected | 🔲 Planned |

### 4.5 Preset Validation (`tests/unit/services/preset.test.ts`)

| Test ID | Description | Status |
|---|---|---|
| UT-PRESET-01 | Valid `PhotoSpec` JSON parses without error | 🔲 Planned |
| UT-PRESET-02 | `PhotoSpec` with missing `dpi` field is rejected | 🔲 Planned |
| UT-PRESET-03 | Built-in preset JSON files for all bundled presets pass validation | 🔲 Planned |

---

## 5. Integration Tests (Planned)

> Integration tests use **in-memory SQLite** (`:memory:`) and **temp directories**. They do NOT require Electron to be running.

### 5.1 Database Layer (`tests/integration/db/`)

| Test ID | Description | Status |
|---|---|---|
| IT-DB-01 | Migrations run without error on a fresh database | 🔲 Planned |
| IT-DB-02 | `projects` table enforces unique non-deleted names | 🔲 Planned |
| IT-DB-03 | Soft-deleted project does not appear in `getRecentProjects` | 🔲 Planned |
| IT-DB-04 | `project_files` cascade-deletes on project delete | 🔲 Planned |
| IT-DB-05 | `export_records` insert inside a transaction rolls back on error | 🔲 Planned |
| IT-DB-06 | `presets.isBuiltin` rows cannot be hard-deleted | 🔲 Planned |
| IT-DB-07 | Settings round-trip: set → get returns same value | 🔲 Planned |

### 5.2 Image Service (`tests/integration/services/image.service.test.ts`)

> Uses real Sharp against sample images in `tests/fixtures/images/`.

| Test ID | Description | Status |
|---|---|---|
| IT-IMG-01 | Resize 100×100 JPEG to 35×45 produces exactly 35×45 output | 🔲 Planned |
| IT-IMG-02 | Resize does not modify source file | 🔲 Planned |
| IT-IMG-03 | Compress to target 20 KB produces file ≤ 20 KB | 🔲 Planned |
| IT-IMG-04 | Compress with unreachable target returns `TARGET_SIZE_UNREACHABLE` error | 🔲 Planned |
| IT-IMG-05 | Add border increases output dimensions by specified pixels | 🔲 Planned |
| IT-IMG-06 | Text overlay with Unicode Devanagari string produces readable image | 🔲 Planned |
| IT-IMG-07 | `getMetadata` returns correct width, height, and DPI for a 300-DPI TIFF | 🔲 Planned |
| IT-IMG-08 | Corrupt JPEG input returns `FILE_NOT_FOUND` or format error, no crash | 🔲 Planned |

### 5.3 PDF Service (`tests/integration/services/pdf.service.test.ts`)

| Test ID | Description | Status |
|---|---|---|
| IT-PDF-01 | Merge two 1-page PDFs produces a 2-page PDF | 🔲 Planned |
| IT-PDF-02 | Split a 3-page PDF produces 3 single-page files | 🔲 Planned |
| IT-PDF-03 | Split with range [2–3] produces 1 file with pages 2 and 3 | 🔲 Planned |
| IT-PDF-04 | Image-to-PDF produces a PDF with correct page count | 🔲 Planned |
| IT-PDF-05 | PDF rotate 90° changes page dimensions accordingly | 🔲 Planned |
| IT-PDF-06 | Password-protect produces a PDF that opens with correct password | 🔲 Planned |
| IT-PDF-07 | Password protect: password is NOT written to any log file | 🔲 Planned |
| IT-PDF-08 | Corrupt PDF input returns `PDF_CORRUPT` error, no unhandled exception | 🔲 Planned |

### 5.4 OCR Service (`tests/integration/services/ocr.service.test.ts`)

| Test ID | Description | Status |
|---|---|---|
| IT-OCR-01 | English OCR on a clean printed test image returns > 90% character accuracy | 🔲 Planned |
| IT-OCR-02 | Hindi OCR returns non-empty text for a Devanagari sample image | 🔲 Planned |
| IT-OCR-03 | Input > 50 MB returns `FILE_TOO_LARGE` without attempting OCR | 🔲 Planned |
| IT-OCR-04 | Requesting unavailable language returns `OCR_LANG_NOT_LOADED` | 🔲 Planned |

### 5.5 Batch Service (`tests/integration/services/batch.service.test.ts`)

| Test ID | Description | Status |
|---|---|---|
| IT-BATCH-01 | Batch processes all 5 fixture images; output directory contains 5 files | 🔲 Planned |
| IT-BATCH-02 | One corrupt file in batch causes that file's status to be 'error'; others succeed | 🔲 Planned |
| IT-BATCH-03 | Cancel mid-batch stops processing; previously completed files are retained | 🔲 Planned |
| IT-BATCH-04 | Batch does not overwrite source files | 🔲 Planned |
| IT-BATCH-05 | Progress events are emitted for each file | 🔲 Planned |

### 5.6 IPC Router (`tests/integration/ipc/`)

| Test ID | Description | Status |
|---|---|---|
| IT-IPC-01 | Valid `image:resize` payload is routed to `ImageService.resize` | 🔲 Planned |
| IT-IPC-02 | Invalid payload returns `VALIDATION_FAILED` without calling service | 🔲 Planned |
| IT-IPC-03 | Unknown channel returns `UNKNOWN_CHANNEL` error | 🔲 Planned |
| IT-IPC-04 | `pdf:protect` channel does not appear in log output | 🔲 Planned |

---

## 6. End-to-End Tests (Planned)

> E2E tests use Playwright with `@electron/playwright` to launch the full Electron app against a real (temp) database and filesystem.

### 6.1 App Launch (`tests/e2e/launch.spec.ts`)

| Test ID | Description | Status |
|---|---|---|
| E2E-LAUNCH-01 | App opens to Dashboard within 5 s | 🔲 Planned |
| E2E-LAUNCH-02 | "Recent Projects" section is visible and shows empty state on first run | 🔲 Planned |
| E2E-LAUNCH-03 | All navigation items in sidebar are visible | 🔲 Planned |

### 6.2 Image Resize Workflow (`tests/e2e/image-resize.spec.ts`)

| Test ID | Description | Status |
|---|---|---|
| E2E-RESIZE-01 | User opens Image Resize Studio, drops a JPEG, sets 400×500, clicks Process | 🔲 Planned |
| E2E-RESIZE-02 | Output file on disk is exactly 400×500 px | 🔲 Planned |
| E2E-RESIZE-03 | Source file is unchanged after export | 🔲 Planned |
| E2E-RESIZE-04 | Error banner appears when an invalid file is dropped | 🔲 Planned |

### 6.3 Form Preparation Wizard (`tests/e2e/wizard.spec.ts`)

| Test ID | Description | Status |
|---|---|---|
| E2E-WIZ-01 | Select "India Passport" preset → upload photo → process → validation shows all green → export succeeds | 🔲 Planned |
| E2E-WIZ-02 | Uploading a photo that is too small shows a validation failure (red) | 🔲 Planned |
| E2E-WIZ-03 | Going back from step 3 to step 1 preserves the preset selection | 🔲 Planned |
| E2E-WIZ-04 | Closing and reopening the app restores the wizard to its last step | 🔲 Planned |

### 6.4 Batch Processing (`tests/e2e/batch.spec.ts`)

| Test ID | Description | Status |
|---|---|---|
| E2E-BATCH-01 | Select folder with 5 images, apply resize pipeline, all 5 complete | 🔲 Planned |
| E2E-BATCH-02 | Progress bar advances per file | 🔲 Planned |
| E2E-BATCH-03 | Cancel button stops batch after current file | 🔲 Planned |

### 6.5 Project Manager (`tests/e2e/projects.spec.ts`)

| Test ID | Description | Status |
|---|---|---|
| E2E-PROJ-01 | Create new project → appears in Recent Projects list | 🔲 Planned |
| E2E-PROJ-02 | Rename project → new name persists after app restart | 🔲 Planned |
| E2E-PROJ-03 | Export project as ZIP → ZIP contains source, output, and manifest | 🔲 Planned |
| E2E-PROJ-04 | Delete project → no longer in list; output files remain on disk | 🔲 Planned |

### 6.6 Settings and Localisation (`tests/e2e/settings.spec.ts`)

| Test ID | Description | Status |
|---|---|---|
| E2E-SET-01 | Switch language to Hindi → sidebar and titles render in Hindi | 🔲 Planned |
| E2E-SET-02 | Switch language to Bengali → sidebar and titles render in Bengali | 🔲 Planned |
| E2E-SET-03 | Switch theme to dark → app background is dark | 🔲 Planned |
| E2E-SET-04 | Settings persist after app restart | 🔲 Planned |

### 6.7 Security Checks (`tests/e2e/security.spec.ts`)

| Test ID | Description | Status |
|---|---|---|
| E2E-SEC-01 | `window.require` is undefined in renderer | 🔲 Planned |
| E2E-SEC-02 | `window.process` is undefined in renderer | 🔲 Planned |
| E2E-SEC-03 | `fetch('https://example.com')` is blocked (CSP) | 🔲 Planned |
| E2E-SEC-04 | Navigating to an external URL is blocked | 🔲 Planned |

---

## 7. Performance Benchmarks (Planned)

> These are **not automated tests** in Phase 1. They are manual benchmarks to be run before each release on the reference machine (Core i5-13th gen, 16 GB RAM, SSD, Windows 11).

| Benchmark ID | Scenario | Target | Status |
|---|---|---|---|
| PB-01 | Cold app start (no DB data) | < 3 s | 🔲 Planned |
| PB-02 | Warm app start (5 recent projects) | < 2 s | 🔲 Planned |
| PB-03 | Resize 10 MB TIFF to 35×45 mm 300 DPI | < 2 s | 🔲 Planned |
| PB-04 | Compress 5 MB JPEG to 50 KB | < 1 s | 🔲 Planned |
| PB-05 | Batch 20 × 3 MB JPEGs (resize + compress) | < 60 s | 🔲 Planned |
| PB-06 | OCR 300-DPI A4 English scan | < 15 s | 🔲 Planned |
| PB-07 | Merge 10-page PDF | < 3 s | 🔲 Planned |
| PB-08 | UI frame time during batch | < 100 ms | 🔲 Planned |

---

## 8. Test Infrastructure

### 8.1 Vitest Configuration

```typescript
// vitest.config.ts
import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      thresholds: {
        lines: 80, functions: 80, branches: 70, statements: 80,
      },
      exclude: ['src/renderer/**', 'tests/**', 'scripts/**'],
    },
    globals: true,
    setupFiles: ['tests/setup.ts'],
  },
});
```

### 8.2 Playwright Configuration

```typescript
// playwright.config.ts
import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  retries: 1,
  reporter: [['html', { open: 'never' }], ['list']],
  use: {
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    { name: 'windows', use: { /* electron app path */ } },
  ],
});
```

### 8.3 Test Fixtures

All test fixture files live in `tests/fixtures/`:

```
tests/fixtures/
  images/
    sample-portrait-300dpi.jpg       # 3.5×4.5 cm, 300 DPI, clean
    sample-large.tiff                # 10 MB, 600 DPI
    sample-corrupt.jpg               # Intentionally corrupt JPEG
    sample-transparent.png           # PNG with alpha channel
    sample-devanagari.png            # Printed Hindi text for OCR
  pdfs/
    sample-1page.pdf
    sample-3page.pdf
    sample-corrupt.pdf
  presets/
    valid-preset.json
    invalid-preset-missing-dpi.json
```

### 8.4 CI Pipeline (Planned)

```yaml
# .github/workflows/ci.yml (planned)
jobs:
  test:
    strategy:
      matrix:
        os: [windows-2025, macos-14]
    steps:
      - checkout
      - setup-node (Node 24)
      - npm ci
      - electron-rebuild (native modules for Electron ABI)
      - npm run test:unit        # Vitest unit tests
      - npm run test:integration # Vitest integration tests
      - npm run test:e2e         # Playwright E2E (headless)
      - upload coverage to Codecov
```

---

## 9. Coverage Targets

| Layer | Lines | Branches | Notes |
|---|---|---|---|
| `src/main/services/` | ≥ 85% | ≥ 75% | Business logic must be well covered |
| `src/main/db/` | ≥ 90% | ≥ 80% | Query correctness critical |
| `src/shared/` | ≥ 95% | ≥ 90% | Contracts and types |
| `src/main/utils/` | ≥ 90% | ≥ 85% | Security-critical |
| `src/renderer/` | ≥ 60% | ≥ 50% | UI logic; E2E covers the rest |

---

## 10. What Is NOT Tested Here

- Actual visual rendering quality (assessed manually).
- Background removal segmentation accuracy (assessed with a held-out image set, not automated).
- Print output fidelity (requires physical printer; tested manually).
- OCR accuracy beyond basic threshold (requires labelled dataset; out of scope for Phase 1).
- Cross-language UI rendering correctness (Hindi/Bengali) — manual review by native speakers.

---

*End of TESTING v1.0.0*

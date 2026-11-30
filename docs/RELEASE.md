# FormEase — Release & Deployment Guide

> **Version:** 1.0.0  
> **Status:** Draft — Awaiting Approval  
> **Date:** 2026-11-26

---

## 1. Release Overview

| Phase | Scope | Target Quarter |
|---|---|---|
| **Phase 1 — MVP** | P0+P1 modules, en/hi/bn, Windows 10/11 (x64) | Q1 2027 |
| **Phase 2 — Full** | P2 modules, macOS 12+ (x64 + ARM64), Form Wizard | Q2 2027 |
| **Phase 3 — Polish** | Background removal V2, Print Manager, A4 Sheet, Windows ARM64 | Q3 2027 |

---

## 2. Development Roadmap

### Sprint 0 — Foundation (Weeks 1–2)

**Goal:** Scaffolding, build pipeline, and architecture skeleton are in place.

| Task | Owner | Status |
|---|---|---|
| electron-vite project scaffold | Arch | 🔲 Planned |
| TypeScript strict mode configured for all 3 tsconfigs | Arch | 🔲 Planned |
| Tailwind CSS + shadcn/ui installed and themed | Frontend | 🔲 Planned |
| React Router v7 routes defined (all pages as stubs) | Frontend | 🔲 Planned |
| Preload bridge (`window.api`) typed and wired | Arch | 🔲 Planned |
| IPC router skeleton with channel allowlist | Arch | 🔲 Planned |
| SQLite + Drizzle ORM connected; migration 0001 | Backend | 🔲 Planned |
| Worker pool manager (spawn, idle, recycle) | Backend | 🔲 Planned |
| Logger (Pino or electron-log) configured | Backend | 🔲 Planned |
| electron-rebuild script for sharp + better-sqlite3 | DevOps | 🔲 Planned |
| electron-builder.yml (Windows NSIS) | DevOps | 🔲 Planned |
| Vitest + Playwright configured | QA | 🔲 Planned |
| All 8 docs reviewed and approved | Arch/PM | 🔲 Planned |
| Folder structure created on disk | Arch | 🔲 Planned |
| i18next configured; en/hi/bn translation files stubbed | Frontend | 🔲 Planned |

---

### Sprint 1 — Core Image Processing (Weeks 3–5)

**Goal:** Image Resize, Compress, Crop, Border studios are functional.

| Task | Owner | Status |
|---|---|---|
| `ImageWorker` with Sharp (resize, compress, crop, border) | Backend | 🔲 Planned |
| `ImageService` delegating to worker pool | Backend | 🔲 Planned |
| IPC channels: `image:resize`, `image:compress`, `image:crop`, `image:addBorder` | Backend | 🔲 Planned |
| Zod schemas for all image channels | Backend | 🔲 Planned |
| Image Resize Studio UI (file drop, dimension inputs, process, preview) | Frontend | 🔲 Planned |
| Image Compress Studio UI (quality slider, target-size mode, before/after) | Frontend | 🔲 Planned |
| Crop Studio UI with Konva canvas (drag handles, aspect lock, rotation) | Frontend | 🔲 Planned |
| Border Studio UI | Frontend | 🔲 Planned |
| Unit tests: Zod schemas, path utils | QA | 🔲 Planned |
| Integration tests: `ImageService` (IT-IMG-01 through IT-IMG-08) | QA | 🔲 Planned |
| DB: `project_files` CRUD queries | Backend | 🔲 Planned |

---

### Sprint 2 — Signature, Name/DOB, Preset Library (Weeks 6–8)

**Goal:** Signature Studio, Name/DOB Editor, and Preset Library are functional.

| Task | Owner | Status |
|---|---|---|
| Signature canvas (Konva) — draw, clear, undo | Frontend | 🔲 Planned |
| `signature:export` IPC + service | Backend | 🔲 Planned |
| Background removal for imported signature (Sharp threshold) | Backend | 🔲 Planned |
| Name/DOB text overlay (Sharp + bundled Noto fonts) | Backend | 🔲 Planned |
| `image:addTextOverlay` IPC | Backend | 🔲 Planned |
| Name/DOB Editor UI | Frontend | 🔲 Planned |
| Built-in preset JSON files authored (India Passport, UPSC, SSC, Visa, etc.) | PM/Content | 🔲 Planned |
| Preset seed migration (`0002_seed_presets.sql`) | Backend | 🔲 Planned |
| Preset Library UI (grid, search, filter by category) | Frontend | 🔲 Planned |
| `preset:*` IPC channels + queries | Backend | 🔲 Planned |
| Integration tests: `PresetService`, DB preset queries | QA | 🔲 Planned |

---

### Sprint 3 — Project Manager, Settings, Localization (Weeks 9–11)

**Goal:** Project persistence, settings, and 3-language UI are complete.

| Task | Owner | Status |
|---|---|---|
| Project CRUD + ZIP export/import | Backend | 🔲 Planned |
| `project:*` IPC channels | Backend | 🔲 Planned |
| Project Manager UI (list, create, rename, delete, export) | Frontend | 🔲 Planned |
| Dashboard with recent projects + quick actions | Frontend | 🔲 Planned |
| Settings UI + `settings:*` IPC | Frontend/Backend | 🔲 Planned |
| Hindi translation file (all keys from Sprint 0–3) | Translator | 🔲 Planned |
| Bengali translation file (all keys from Sprint 0–3) | Translator | 🔲 Planned |
| Font fallback testing (Noto Sans Devanagari, Bengali) | QA | 🔲 Planned |
| E2E tests: launch, settings, project (E2E-LAUNCH, E2E-SET, E2E-PROJ) | QA | 🔲 Planned |
| Integration tests: `ProjectService`, DB | QA | 🔲 Planned |

---

### Sprint 4 — Batch Processing, PDF Toolkit (Weeks 12–14)

**Goal:** Batch engine and core PDF operations are functional.

| Task | Owner | Status |
|---|---|---|
| `BatchWorker` (pipeline executor, progress events) | Backend | 🔲 Planned |
| `BatchService` with cancel support | Backend | 🔲 Planned |
| `batch:*` IPC channels | Backend | 🔲 Planned |
| Batch Processing UI (folder picker, pipeline builder, progress, error log) | Frontend | 🔲 Planned |
| `PdfWorker` (merge, split, compress, rotate) using pdf-lib | Backend | 🔲 Planned |
| `pdf:imagesToPdf` using pdf-lib | Backend | 🔲 Planned |
| `pdf:renderPage` using PDF.js | Backend | 🔲 Planned |
| PDF Toolkit UI | Frontend | 🔲 Planned |
| Integration tests: BatchService, PdfService | QA | 🔲 Planned |
| E2E tests: batch workflow | QA | 🔲 Planned |

---

### Sprint 5 — Wizard, OCR, Polish (Weeks 15–17)

**Goal:** Form Preparation Wizard and Local OCR are functional. MVP feature-complete.

| Task | Owner | Status |
|---|---|---|
| `OcrWorker` (Tesseract.js; eng + hin + ben) | Backend | 🔲 Planned |
| `ocr:recognize` IPC | Backend | 🔲 Planned |
| OCR Studio UI (language picker, bounding box view, text export) | Frontend | 🔲 Planned |
| Form Preparation Wizard — 5-step flow | Frontend | 🔲 Planned |
| Wizard state persistence (resume after restart) | Backend | 🔲 Planned |
| Validation engine (output vs. preset spec) | Backend | 🔲 Planned |
| E2E tests: wizard (E2E-WIZ-01 through E2E-WIZ-04) | QA | 🔲 Planned |
| Security E2E tests (E2E-SEC-01 through E2E-SEC-04) | QA | 🔲 Planned |
| Performance benchmarks PB-01 through PB-08 (manual) | QA/Arch | 🔲 Planned |
| All translation files completed and reviewed | Translator | 🔲 Planned |

---

### Sprint 6 — Release Engineering (Weeks 18–19)

**Goal:** Signed, notarized Windows installer ready for Phase 1 release.

| Task | Owner | Status |
|---|---|---|
| electron-builder NSIS config finalized | DevOps | 🔲 Planned |
| Code signing (Authenticode certificate) | DevOps | 🔲 Planned |
| CI matrix: Windows x64 build + test | DevOps | 🔲 Planned |
| Installer smoke test on clean Windows 10 VM | QA | 🔲 Planned |
| Final audit: `npm audit --audit-level=high` | Security | 🔲 Planned |
| CHANGELOG.md authored for v1.0.0 | PM | 🔲 Planned |
| Release notes written | PM | 🔲 Planned |
| Phase 1 release tag: `v1.0.0` | DevOps | 🔲 Planned |

---

## 3. Version Scheme

FormEase follows **Semantic Versioning** (SemVer):

```
MAJOR.MINOR.PATCH[-prerelease]

v0.x.y   — Pre-release / internal dev builds
v1.0.0   — Phase 1 MVP release
v1.1.0   — Bug fixes + minor features (no new modules)
v2.0.0   — Phase 2 (macOS, Form Wizard)
```

Pre-release labels: `alpha.N`, `beta.N`, `rc.N`  
Example: `v1.0.0-beta.2`

---

## 4. Build Instructions

### 4.1 Prerequisites

```bash
# Required tools
node --version    # Must be 24.x (matches Electron 45 internal Node)
npm --version     # 10.x+
python --version  # 3.11+ (for native module compilation)

# Windows: Visual Studio Build Tools 2022
# macOS: Xcode Command Line Tools
```

### 4.2 Development Build

```powershell
# Install dependencies
npm install

# Rebuild native modules against Electron ABI
node scripts/rebuild-native.js

# Start development server
npm run dev
# → Launches Electron with Vite HMR
```

### 4.3 Production Build

```powershell
# Build all processes
npm run build

# Package (Windows)
npm run dist:win

# Package (macOS — run on macOS only)
npm run dist:mac

# Universal macOS (x64 + ARM64)
npm run dist:mac:universal
```

### 4.4 Expected Build Outputs

```
dist/
  win-unpacked/          # Unpacked app for testing
  FormEase-1.0.0-setup.exe     # NSIS installer (x64)
  FormEase-1.0.0-portable.zip  # Portable build
  
  mac/                   # macOS app bundle
  FormEase-1.0.0.dmg     # macOS disk image
```

---

## 5. electron-builder Configuration

```yaml
# electron-builder.yml
appId: com.formease.app
productName: FormEase
copyright: Copyright © 2027 FormEase

directories:
  output: dist
  buildResources: resources

files:
  - dist/main/**
  - dist/preload/**
  - dist/renderer/**
  - resources/presets/**
  - resources/fonts/**
  - resources/tesseract/**
  - locales/**
  - package.json

extraResources:
  - from: resources/
    to: resources/
    filter: ["**/*"]

win:
  target:
    - target: nsis
      arch: [x64]
    - target: zip
      arch: [x64]
  icon: resources/icons/icon.ico
  signingHashAlgorithms: [sha256]
  certificateFile: ${env.WIN_CERT_PATH}
  certificatePassword: ${env.WIN_CERT_PASSWORD}

nsis:
  oneClick: false
  allowToChangeInstallationDirectory: true
  createDesktopShortcut: true
  createStartMenuShortcut: true
  installerIcon: resources/icons/icon.ico

mac:
  target:
    - target: dmg
      arch: [x64, arm64]
    - target: zip
      arch: [x64, arm64]
  icon: resources/icons/icon.icns
  hardenedRuntime: true
  gatekeeperAssess: false
  entitlements: resources/entitlements.mac.plist
  entitlementsInherit: resources/entitlements.mac.plist

afterSign: scripts/notarize.js

publish: null  # No auto-update in Phase 1
```

---

## 6. Code Signing Setup

### 6.1 Windows (Authenticode)

| Step | Command / Location |
|---|---|
| Obtain EV or OV certificate | From DigiCert, Sectigo, or similar CA |
| Store `.pfx` in CI secrets | `WIN_CERT_PATH`, `WIN_CERT_PASSWORD` |
| electron-builder signs automatically | Via `signtool.exe` bundled with Windows SDK |
| Verify signature | `signtool verify /pa FormEase-setup.exe` |

### 6.2 macOS (Developer ID + Notarization)

```bash
# notarize.js (called by electron-builder afterSign)
const { notarize } = require('@electron/notarize');

module.exports = async function(context) {
  if (process.platform !== 'darwin') return;
  await notarize({
    tool:         'notarytool',
    appPath:      context.appOutDir + '/FormEase.app',
    appleId:      process.env.APPLE_ID,
    appleIdPassword: process.env.APPLE_APP_SPECIFIC_PASSWORD,
    teamId:       process.env.APPLE_TEAM_ID,
  });
};
```

Required CI secrets: `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`, `CSC_LINK`, `CSC_KEY_PASSWORD`.

---

## 7. Dependency Licensing Summary

| Package | License | Distribution Notes |
|---|---|---|
| Electron | MIT | ✅ Permitted |
| React | MIT | ✅ Permitted |
| TypeScript | Apache-2.0 | ✅ Permitted |
| Vite | MIT | ✅ Permitted |
| Sharp | Apache-2.0 | ✅ Permitted; bundles libvips (LGPL) |
| libvips (via sharp) | LGPL-2.1 | ✅ Dynamic link; LGPL satisfied |
| better-sqlite3 | MIT | ✅ Permitted |
| Drizzle ORM | Apache-2.0 | ✅ Permitted |
| Zod | MIT | ✅ Permitted |
| Zustand | MIT | ✅ Permitted |
| i18next | MIT | ✅ Permitted |
| react-i18next | MIT | ✅ Permitted |
| Konva | MIT | ✅ Permitted |
| pdf-lib | MIT | ✅ Permitted |
| pdfjs-dist | Apache-2.0 | ✅ Permitted |
| Tesseract.js | Apache-2.0 | ✅ Permitted |
| Tesseract lang data (eng, hin, ben) | Apache-2.0 | ✅ Permitted |
| Noto Sans fonts | SIL OFL 1.1 | ✅ Permitted; must include OFL license text |
| react-router-dom | MIT | ✅ Permitted |
| @tanstack/react-query | MIT | ✅ Permitted |
| react-hook-form | MIT | ✅ Permitted |
| Tailwind CSS | MIT | ✅ Permitted |
| shadcn/ui | MIT | ✅ Permitted |
| lucide-react | ISC | ✅ Permitted |
| electron-builder | MIT | ✅ Permitted (dev only) |
| Playwright | Apache-2.0 | ✅ Permitted (dev only) |
| Vitest | MIT | ✅ Permitted (dev only) |
| qpdf (optional, system) | Apache-2.0 | ✅ Not bundled; user installs |
| Ghostscript (optional, system) | AGPL-3.0 | ⚠️ Not bundled; user installs; AGPL does not affect FormEase |

> [!NOTE]
> libvips is linked dynamically by Sharp and satisfies the LGPL requirement. A NOTICE file and copy of the LGPL must be included in the installer.

> [!WARNING]
> Ghostscript (AGPL-3.0) is never bundled. If PDF/A functionality is needed without Ghostscript, guide the user to install it separately. Bundling Ghostscript would impose AGPL obligations on FormEase.

---

## 8. Release Checklist

### Pre-Release

```
[ ] All planned unit tests for the release scope are implemented
[ ] All planned integration tests pass (green)
[ ] E2E happy-path tests pass on clean Windows 10 VM
[ ] npm audit --audit-level=high returns 0 findings
[ ] Version bumped in package.json + CHANGELOG.md updated
[ ] All i18n strings present for en, hi, bn (no missing keys)
[ ] Performance benchmarks run; targets met
[ ] Code-signed installer built on clean CI
[ ] Installer tested on Windows 10 (1903) and Windows 11
[ ] App starts without errors; dashboard loads; recent projects empty
[ ] Wizard: India Passport preset → passport photo → export works
[ ] Batch: 5 images processed successfully
[ ] No network egress observed in Wireshark during processing
[ ] NOTICES.txt included in installer
```

### Post-Release

```
[ ] Release tag v1.0.0 pushed to git
[ ] GitHub Release created with installer attached
[ ] SHA256 checksums published alongside installer
[ ] Release notes published
[ ] Bug tracker opened for Phase 2 items
```

---

## 9. Hotfix Policy

| Severity | SLA | Branch |
|---|---|---|
| Critical (data loss, crash on start) | 48 h | `hotfix/vX.Y.Z` → `main` |
| High (feature broken, no workaround) | 1 week | `hotfix/vX.Y.Z` → `main` |
| Medium (feature broken, workaround exists) | Next minor | `fix/*` → `develop` |
| Low (cosmetic, minor UX) | Next minor | `fix/*` → `develop` |

Hotfix releases are versioned as PATCH increments: `v1.0.1`, `v1.0.2`, etc.

---

## 10. Branching Strategy

```
main          ← production-ready tagged releases only
  ↑ merge PR
develop       ← integration branch
  ↑ merge PR
feature/*     ← one branch per sprint task
fix/*         ← bug fixes targeting develop
hotfix/*      ← urgent fixes targeting main (cherry-picked to develop)
```

---

*End of RELEASE v1.0.0*

# FormEase

> **Prepare. Optimize. Apply.** — Professional offline-first desktop application for preparing, optimizing, and validating photos, signatures, and documents for online application forms.

![Version](https://img.shields.io/badge/version-1.0.0-blue.svg)
![Electron](https://img.shields.io/badge/Electron-45-47848F.svg)
![React](https://img.shields.io/badge/React-19-61DAFB.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6.svg)
![License](https://img.shields.io/badge/license-MIT-green.svg)

---

## Overview

**FormEase** is a 100% offline desktop application built by **Das Tech Solution** for students, job seekers, cyber cafés, and document centers. It eliminates the hassle of meeting strict government, exam, and portal upload requirements (exact pixel/mm dimensions, DPI, KB file-size limits, Name/DOB photo strips, clean signatures, and PDF formatting) without uploading sensitive personal documents to any cloud server.

- **100% Offline & Private**: All image processing, PDF manipulation, and OCR run locally on your machine.
- **Non-Destructive**: Original files are never overwritten.
- **Multi-Language Support**: Full UI, Name/DOB strip rendering, and offline OCR in **English**, **Hindi (हिन्दी)**, and **Bengali (বাংলা)**.

---

## Key Features & Modules

| Module | Description |
| :--- | :--- |
| **Form Preparation Wizard** | Guided step-by-step workflow to pick an exam/portal preset, prepare photo & signature, validate documents, and export a structured submission folder. |
| **Resize Studio** | Resize images by pixels (`px`), millimetres (`mm`), inches (`in`), or percentage with DPI control, rotation, flip, and format conversion. |
| **Compression** | Compress JPEG, PNG, and WebP images to exact or maximum KB targets with live file-size measurement. |
| **Crop Studio** | Interactive Konva-based crop box with preset aspect ratios, rule-of-thirds grid, rotation, and flip. |
| **Photo Studio** | Add borders, padding, and Name/Date-of-Birth (DOB) strips with bundled Noto Sans fonts in English, Hindi, or Bengali. |
| **Signature Studio** | Auto-trim margins, adjust threshold/contrast, and export signatures on white, light-blue, or transparent backgrounds. |
| **PDF Toolkit** | Preview, merge, split, extract, delete, reorder, rotate pages, and convert between images and PDFs. |
| **OCR Studio** | Offline text extraction from images and PDFs using Tesseract.js (`eng`, `hin`, `ben`). |
| **Batch Processing** | Process hundreds of images in parallel with per-file overrides, pause/resume/cancel controls, and JSON/CSV reports. |
| **Photo Sheet Maker** | Arrange passport photos on A4, A3, 4×6, or custom sheets at exact physical `mm` dimensions with counters/labels, PDF export, and direct printing. |
| **Preset Library** | Browse, create, edit, duplicate, favourite, and import/export JSON presets for exams and portals. |
| **Projects** | Manage application workspaces, reopen drafts, and recover unsaved work after unexpected shutdowns. |
| **Settings** | Light/Dark/System themes, language switcher (English/Hindi/Bengali), default export preferences, temp cache cleanup, and SQLite database backup/restore. |

---

## Tech Stack

- **Desktop Shell**: [Electron](https://www.electronjs.org/) 45 + [electron-vite](https://electron-vite.org/) + [electron-builder](https://www.electron.build/)
- **Frontend**: React 19, TypeScript, React Router v7, Zustand, TanStack React Query, React Hook Form
- **UI & Canvas**: Tailwind CSS v4, Radix UI, Lucide Icons, Konva / React-Konva, Sonner
- **Image, PDF & OCR Processing**: `sharp`, `pdf-lib`, `pdfjs-dist`, `tesseract.js`
- **Database & Validation**: SQLite (`better-sqlite3`) + Drizzle ORM, Zod
- **Internationalization**: `i18next` + `react-i18next` (`en`, `hi`, `bn`)
- **Testing**: Vitest (unit & integration), Playwright (E2E)

---

## Architecture

FormEase enforces a **strict three-process Electron architecture** with a dedicated worker-thread pool for CPU-intensive operations:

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
│                                      │  SQLite (Drizzle)    │  │
│                                      │  File system         │  │
│                                      └──────────┬───────────┘  │
│                                                 │              │
│                                 ┌───────────────▼────────────┐ │
│                                 │    WORKER THREAD POOL      │ │
│                                 │  Image / Compress / Studio │ │
│                                 │  PDF / OCR / Batch         │ │
│                                 └────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────┘
```

- **Sandboxed Renderer** (`src/renderer/`): `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`. Communicates exclusively through `window.api`.
- **Preload Bridge** (`src/preload/`): Exposes typed `window.api` methods with Zod validation on arguments and results.
- **Main Process** (`src/main/`): IPC router, services, Drizzle/SQLite repositories, and worker threads.
- **Shared Contracts** (`src/shared/`): IPC channel contracts and shared TypeScript types.

---

## Project Structure

```
FormEase/
├── build/                    # macOS entitlements & build config
├── docs/                     # Architecture, DB, IPC, PRD, SRS, Security, Testing, Release docs
├── resources/                # App icons, Noto Sans fonts, Tesseract traineddata (eng/hin/ben)
├── src/
│   ├── main/
│   │   ├── db/               # SQLite connection, Drizzle schema, migrations, repositories
│   │   ├── ipc/              # IPC handlers and router
│   │   ├── services/         # Business logic services
│   │   └── workers/          # Worker threads & processors (image, pdf, ocr, batch, etc.)
│   ├── preload/              # contextBridge API definition
│   ├── renderer/             # React 19 UI (pages, components, stores, hooks, i18n)
│   └── shared/               # Shared IPC contracts and TypeScript types
├── tests/
│   ├── unit/                 # Unit tests
│   ├── integration/          # Service, DB, and processor integration tests
│   └── e2e/                  # Playwright end-to-end tests
├── electron-builder.yml      # Windows (NSIS + Portable) & macOS (DMG + ZIP) packaging config
├── electron.vite.config.ts   # Electron-Vite build configuration
├── drizzle.config.ts         # Drizzle ORM configuration
└── vitest.config.ts          # Vitest configuration
```

---

## Getting Started

### Prerequisites

- **Node.js** (v20+ recommended) & **npm**
- **Git**
- Windows 10/11 (x64) or macOS (arm64 / x64)

### Installation

```bash
git clone https://github.com/Satyaban-DTS/FormEase.git
cd FormEase
npm install
```

### Development

Start the Electron app with hot-reload:

```bash
npm run dev
```

### Building & Packaging

Build the application bundles:

```bash
npm run build
```

Package installers (output is generated in `release/<version>/`):

```bash
# Windows (NSIS Installer + Portable x64)
npm run dist:win

# macOS (DMG + ZIP for arm64 & x64)
npm run dist:mac
```

### Testing & Quality Checks

```bash
# TypeScript typecheck (main + renderer)
npm run typecheck

# ESLint
npm run lint

# Unit & integration tests (Vitest)
npm test

# End-to-end tests (Playwright)
npm run test:e2e
```

---

## Documentation

Additional documentation is included in the repository:

- [User Guide](USER_GUIDE.md)
- [Release Notes](RELEASE_NOTES.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Database Schema](docs/DATABASE.md)
- [IPC API](docs/IPC_API.md)
- [Security](docs/SECURITY.md)
- [Testing](docs/TESTING.md)
- [Release Process](docs/RELEASE.md)

---

## License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.

Copyright © 2026 **Das Tech Solution**

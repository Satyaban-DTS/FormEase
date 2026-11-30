# FormEase v1.0.0 — Release Notes

**Release Date:** 2026-11-26

## Highlights
- **100% Offline & Private:** Zero cloud uploads, zero telemetry, strict Content Security Policy (`connect-src 'none'` in production), and isolated renderer (`contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`).
- **Guided 10-Step Form Preparation Wizard:** Select an application preset, prepare photographs (crop, resize, compress, border, Name/DOB), clean signatures, validate documents, review the checklist, and export a structured `Application_Name/` folder with JSON/TXT preparation reports.
- **Image Studios:** Resize Studio (px/mm/inch/percent/DPI), Intelligent Compression (quality/max-size/exact-size), Crop & Aspect Ratio Studio (interactive crop + rule-of-thirds), Photo Studio (multilingual Name/DOB with Indic shaping), and Signature Studio (auto-trim + background cleanup).
- **PDF Toolkit & Offline OCR:** Merge, split, extract, reorder, rotate, image-to-PDF, PDF-to-image, and offline Tesseract OCR for English, Hindi, and Bengali.
- **Batch Processing:** Worker-thread queue with memory-aware concurrency, pause/resume/cancel, retry failed items, collision-free filenames, and JSON/CSV reports.
- **Photo Sheet Maker & Printing:** A4/A3/A5/B5/Letter/Legal/Tabloid/4×6/5×7/6×8/8×10/Custom sheets with exact physical millimeter PDF export, 300 DPI PNG export, photo rotation, movable/rotatable sheet counter + text overlay, and native printing with print history.
- **Projects, Settings & Localization:** Local SQLite projects with autosave and unexpected-shutdown recovery, database backup/restore, cache cleanup, and full English, Hindi, and Bengali UI.

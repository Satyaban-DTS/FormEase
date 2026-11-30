# FormEase — Security Specification

> **Version:** 1.0.0  
> **Status:** Draft — Awaiting Approval  
> **Date:** 2026-11-26

---

## 1. Security Philosophy

FormEase is a **local-only, privacy-first** application. The user's documents and personal data never leave the host machine. Security architecture is designed to:

1. **Minimise attack surface** — disable all Electron features not needed.
2. **Enforce least privilege** — the renderer has zero Node.js access.
3. **Validate all inputs** — Zod schemas at every trust boundary.
4. **Prevent file-system abuse** — strict path validation for all I/O.
5. **Never log sensitive data** — PDF passwords, file contents, and personal photos are never written to logs.

---

## 2. Electron Security Configuration

### 2.1 BrowserWindow Settings

```typescript
// src/main/window.ts
new BrowserWindow({
  webPreferences: {
    preload:          path.join(__dirname, '../preload/index.js'),
    nodeIntegration:  false,   // MUST remain false
    contextIsolation: true,    // MUST remain true
    sandbox:          true,    // Restricts preload to safe subset
    webSecurity:      true,    // Block mixed content
    allowRunningInsecureContent: false,
    experimentalFeatures:        false,
  },
});
```

> [!IMPORTANT]
> `nodeIntegration: false` and `contextIsolation: true` are **non-negotiable security requirements**. Any code review that changes these values must be escalated to the architecture lead.

### 2.2 Content Security Policy

Applied via `session.defaultSession.webRequest.onHeadersReceived`:

```
Content-Security-Policy:
  default-src 'self';
  script-src  'self';
  style-src   'self' 'unsafe-inline';
  img-src     'self' data: blob:;
  font-src    'self' data:;
  connect-src 'none';
  object-src  'none';
  frame-src   'none';
```

- `connect-src 'none'` — prevents any `fetch()` or `XMLHttpRequest` from the renderer.
- `object-src 'none'` — prevents Flash and plugin embeds.
- `'unsafe-inline'` for styles is required by Tailwind's JIT runtime; evaluate eliminating in Phase 2.

### 2.3 Protocol Handlers

```typescript
// Block all external navigation
mainWindow.webContents.on('will-navigate', (event, url) => {
  if (!url.startsWith('file://') && !url.startsWith('app://')) {
    event.preventDefault();
  }
});

// Block new windows / popups
mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
```

### 2.4 Remote Module

The `@electron/remote` module is **not used** and **not installed**.

---

## 3. IPC Security

### 3.1 Channel Allowlist

Only explicitly registered channels are handled. Unknown channels return an error:

```typescript
// src/main/ipc/router.ts
const ALLOWED_CHANNELS = new Set([
  'image:resize', 'image:compress', 'image:crop',
  'image:addBorder', 'image:addTextOverlay', 'image:replaceBackground',
  'image:getMetadata', 'signature:export',
  'pdf:merge', 'pdf:split', 'pdf:compress', 'pdf:imagesToPdf',
  'pdf:renderPage', 'pdf:protect', 'pdf:addWatermark',
  'ocr:recognize', 'batch:start', 'batch:cancel', 'batch:getStatus',
  'project:create', 'project:list', 'project:get', 'project:update',
  'project:delete', 'project:export', 'project:import',
  'preset:list', 'preset:get', 'preset:create', 'preset:update',
  'preset:delete', 'preset:exportJson', 'preset:importJson',
  'dialog:openFile', 'dialog:openDirectory', 'dialog:saveFile',
  'settings:get', 'settings:set', 'settings:getAll',
]);

ipcMain.handle('*', (event, ...args) => {
  // Fallback — log unknown channel attempt
  logger.warn({ channel: event.channel }, 'Unknown IPC channel called');
  return { ok: false, error: 'Unknown channel', code: 'UNKNOWN_CHANNEL' };
});
```

### 3.2 Double Validation

Every IPC call is validated **twice**: once in the preload (before sending) and once in the main process (before execution):

```
Renderer → [Preload Zod validate] → ipcRenderer.invoke → [Main Zod validate] → Service
```

If main-side validation fails, the error is returned (not thrown) with code `VALIDATION_FAILED`.

### 3.3 Sender Verification

```typescript
ipcMain.handle('image:resize', (event, rawPayload) => {
  // Verify sender is our BrowserWindow, not a rogue webview
  if (event.senderFrame.url !== mainWindowUrl) {
    logger.error('IPC from unexpected sender frame');
    return { ok: false, error: 'Forbidden', code: 'FORBIDDEN' };
  }
  // proceed...
});
```

---

## 4. File System Security

### 4.1 Path Sanitisation

All incoming file paths are sanitised before use:

```typescript
// src/main/utils/fs.ts
import path from 'path';
import { app } from 'electron';

const ALLOWED_READ_ROOTS = [
  app.getPath('home'),
  app.getPath('documents'),
  app.getPath('pictures'),
  app.getPath('downloads'),
  app.getPath('userData'),
  // Windows: C:\Users\..., macOS: /Users/...
];

const ALLOWED_WRITE_ROOTS = [
  app.getPath('userData'),
  app.getPath('documents'),
  app.getPath('pictures'),
  app.getPath('downloads'),
  app.getPath('temp'),
];

export function sanitizePath(inputPath: string, mode: 'read' | 'write'): string {
  const resolved = path.resolve(inputPath);
  const roots = mode === 'read' ? ALLOWED_READ_ROOTS : ALLOWED_WRITE_ROOTS;
  
  if (!roots.some(root => resolved.startsWith(root))) {
    throw new SecurityError(`PATH_TRAVERSAL: ${resolved} is outside allowed directories`);
  }
  
  // Reject null bytes
  if (resolved.includes('\0')) {
    throw new SecurityError('PATH_TRAVERSAL: Null byte in path');
  }
  
  return resolved;
}
```

Additionally, user-selected paths from `dialog.openFile` and `dialog.openDirectory` are inherently safe as they come from the OS file picker, but are still resolved and checked.

### 4.2 Output Directory Isolation

By default, all outputs are written to a project-specific subdirectory under `userData/projects/<projectId>/output/`. The user may change the output root to `Documents` or another standard directory.

No output is ever written to the same directory as the source file unless the user explicitly selects `sourcePath` as the output directory through the dialog.

### 4.3 Temporary Files

All temp files are written to `app.getPath('temp')/formease-<uuid>/`. They are cleaned up:
- On job completion.
- On app quit (registered via `app.on('before-quit')`).
- On next startup if stale temp dirs older than 24 h are found.

---

## 5. Sensitive Data Handling

### 5.1 PDF Passwords

| Rule | Implementation |
|---|---|
| Never stored in DB | `pdf:protect` handler uses password in-memory only |
| Never logged | `pdf:protect` channel excluded from request-logging middleware |
| Memory cleared | Buffer zeroed after pdf-lib operation (best-effort in JS) |
| Transport | Passed through contextBridge as a string; not persisted anywhere |

### 5.2 Personal Photos and Documents

- Source files are referenced by path only; contents are not read by the main process until a job is submitted.
- The app does not generate thumbnails stored outside the project folder.
- No image data is copied to `app.getPath('logs')` or crash reports.

### 5.3 Logging Policy

The logger (Pino or equivalent) is configured with a **channel deny-list**:

```typescript
const SENSITIVE_CHANNELS = new Set(['pdf:protect', 'settings:set']);

// In the IPC router middleware:
if (!SENSITIVE_CHANNELS.has(channel)) {
  logger.debug({ channel, payload: redactPaths(payload) }, 'IPC call');
}
```

`redactPaths` replaces actual file content with `<file_path>` and strips base64 data URLs from logs.

---

## 6. Update Security (Phase 2)

> [!NOTE]
> Phase 1 ships without auto-update. Phase 2 will add an optional update check.

Requirements for Phase 2 update mechanism:

| Requirement | Detail |
|---|---|
| HTTPS only | Update manifest fetched over TLS; certificate pinned |
| No data uploaded | Only a GET request with current version; no machine ID or user data |
| Signature verification | Installer/update delta verified against Ed25519 public key bundled in app |
| User consent | Updates are never applied silently; user must approve |
| Opt-out | Update check can be disabled in Settings |

---

## 7. Code Signing

| Platform | Method | Requirement |
|---|---|---|
| Windows | Authenticode (EV or OV certificate) | Required for SmartScreen trust |
| macOS | Apple Developer ID Application | Required for Gatekeeper |
| macOS | Notarization (xcrun notarytool) | Required for macOS 10.15+ |

Signing is performed in CI only; private keys are stored in a secrets manager (GitHub Actions secrets or equivalent), never in the repository.

---

## 8. Dependency Security

### 8.1 Audit Policy

```bash
# Run before every release
npm audit --audit-level=high
```

- **Critical/High** vulnerabilities: block release.
- **Moderate**: must be triaged; fix or accept-risk with documented justification.
- **Low**: logged; addressed in next minor release.

### 8.2 Supply Chain

- `package-lock.json` is committed and must pass integrity check in CI.
- No `postinstall` scripts from third-party packages that run arbitrary code (audit with `npm-scripts-audit`).
- Dependencies are pinned to minor versions (`^x.y.z`) in `package.json`; actual version locked by `package-lock.json`.

### 8.3 Native Module Security

`sharp` and `better-sqlite3` are native Node.js addons. They are:
- Rebuilt from source against the Electron Node ABI (via `electron-rebuild`).
- Downloaded from official npm registry with integrity hash verification.
- Not dynamically loaded at runtime; bundled at build time.

---

## 9. Privacy Guarantees

| Claim | Enforcement |
|---|---|
| No telemetry | No analytics SDK installed; no `fetch`/`axios` to external hosts |
| No crash reporting | No Sentry/Bugsnag; crash logs are local only (`userData/logs/`) |
| No network egress during processing | CSP `connect-src: 'none'` + no network calls in services |
| No account required | No authentication flow, no user ID, no session tokens |
| Local-only OCR | Tesseract WASM bundled; language data bundled; no cloud OCR API |

---

## 10. Threat Model Summary

| Threat | Actor | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| Malicious PDF triggers renderer exploit | Malicious file | Low | High | PDF rendered via PDF.js sandbox; no PDF plugin |
| Path traversal via IPC payload | Rogue web content | Low | High | Path allowlist + Zod validation |
| Renderer escapes sandbox via node | Bug / attack | Very Low | Critical | `nodeIntegration: false`, `sandbox: true` |
| Stolen PDF password from logs | Malware on host | Low | Medium | Sensitive channels excluded from logging |
| Tampered update package | Supply-chain | Low | High | Phase 2: Ed25519 signature verification |
| Corrupt SQLite due to crash | System crash | Medium | Medium | WAL mode + on-startup backup |
| XSS via user-provided text overlay | Malicious input | Low | Low | Text rendered via Sharp/canvas, not innerHTML |

---

*End of SECURITY v1.0.0*

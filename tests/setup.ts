// Vitest test setup
// Mock window.api for renderer unit tests
global.window = global.window ?? {}

const mockApi = {
  settings: {
    get: vi.fn().mockResolvedValue({ ok: true, data: { value: null } }),
    set: vi.fn().mockResolvedValue({ ok: true, data: { ok: true } }),
    getAll: vi.fn().mockResolvedValue({ ok: true, data: {} }),
  },
  system: {
    getVersion: vi.fn().mockResolvedValue({
      ok: true,
      data: {
        appVersion: '1.0.0',
        electronVersion: '45.0.0',
        nodeVersion: '24.0.0',
        chromeVersion: '134.0.0',
        platform: 'win32',
        arch: 'x64',
        osRelease: '10.0.19045',
      },
    }),
    getInfo: vi.fn().mockResolvedValue({ ok: true, data: {} }),
  },
  project: {
    list: vi.fn().mockResolvedValue({ ok: true, data: { projects: [], total: 0 } }),
    create: vi.fn().mockResolvedValue({ ok: true, data: { project: { id: '1', name: 'Test' } } }),
    delete: vi.fn().mockResolvedValue({ ok: true, data: { deleted: true } }),
  },
  dialog: {
    openFile: vi.fn().mockResolvedValue({ ok: true, data: { paths: [] } }),
    openDirectory: vi.fn().mockResolvedValue({ ok: true, data: { path: null } }),
    saveFile: vi.fn().mockResolvedValue({ ok: true, data: { path: null } }),
  },
}

Object.defineProperty(window, 'api', {
  value: mockApi,
  writable: true,
})

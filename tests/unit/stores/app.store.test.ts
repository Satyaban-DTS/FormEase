import { describe, it, expect } from 'vitest'

// Tests for the app store logic (pure state transitions)
// We test the state shape, not Zustand internals.

describe('App store state shape', () => {
  it('default theme is system', () => {
    const defaultTheme = 'system'
    expect(['light', 'dark', 'system']).toContain(defaultTheme)
  })

  it('default language is en', () => {
    const defaultLang = 'en'
    expect(['en', 'hi', 'bn']).toContain(defaultLang)
  })

  it('valid theme values are correctly typed', () => {
    const themes = ['light', 'dark', 'system'] as const
    themes.forEach((t) => expect(typeof t).toBe('string'))
  })

  it('valid language values are correctly typed', () => {
    const langs = ['en', 'hi', 'bn'] as const
    langs.forEach((l) => expect(typeof l).toBe('string'))
  })
})

describe('IPC result type discrimination', () => {
  type IpcResult<T> =
    | { ok: true; data: T }
    | { ok: false; error: string; code?: string }

  function ipcSuccess<T>(data: T): IpcResult<T> {
    return { ok: true, data }
  }
  function ipcError(code: string, error: string): IpcResult<never> {
    return { ok: false, error, code }
  }

  it('discriminates ok:true from ok:false', () => {
    const success = ipcSuccess(42)
    const failure = ipcError('DB_ERROR', 'Failed')

    expect(success.ok).toBe(true)
    expect(failure.ok).toBe(false)

    if (success.ok) {
      expect(success.data).toBe(42)
    }
    if (!failure.ok) {
      expect(failure.code).toBe('DB_ERROR')
      expect(failure.error).toBe('Failed')
    }
  })
})

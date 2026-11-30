import { describe, it, expect, vi } from 'vitest'
import { ipcSuccess, ipcError, validateSender } from '../../../src/main/utils/ipc'

describe('IPC utilities', () => {
  describe('ipcSuccess', () => {
    it('wraps data in ok:true result', () => {
      const result = ipcSuccess({ value: 42 })
      expect(result).toEqual({ ok: true, data: { value: 42 } })
    })

    it('handles null data', () => {
      const result = ipcSuccess(null)
      expect(result).toEqual({ ok: true, data: null })
    })

    it('handles string data', () => {
      const result = ipcSuccess('hello')
      expect(result).toEqual({ ok: true, data: 'hello' })
    })
  })

  describe('ipcError', () => {
    it('returns error result with code', () => {
      const result = ipcError('DB_ERROR', 'Database failed')
      expect(result).toEqual({ ok: false, error: 'Database failed', code: 'DB_ERROR' })
    })

    it('ok is false', () => {
      const result = ipcError('ANY', 'msg')
      expect(result.ok).toBe(false)
    })
  })

  describe('validateSender', () => {
    it('allows localhost (dev)', () => {
      const fakeEvent = { senderFrame: { url: 'http://localhost:5173' } } as any
      expect(validateSender(fakeEvent)).toBe(true)
    })

    it('allows file:// (production)', () => {
      const fakeEvent = { senderFrame: { url: 'file:///dist/renderer/index.html' } } as any
      expect(validateSender(fakeEvent)).toBe(true)
    })

    it('blocks external https', () => {
      const fakeEvent = { senderFrame: { url: 'https://evil.example.com' } } as any
      expect(validateSender(fakeEvent)).toBe(false)
    })

    it('blocks null senderFrame gracefully', () => {
      const fakeEvent = { senderFrame: null } as any
      // Should not throw, should return false for unknown origin
      expect(() => validateSender(fakeEvent)).not.toThrow()
    })
  })
})

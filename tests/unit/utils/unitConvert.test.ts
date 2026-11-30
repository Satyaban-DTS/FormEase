import { describe, it, expect } from 'vitest'

// Pure utility — no Electron imports
function mmToPx(mm: number, dpi: number): number {
  return Math.round((mm / 25.4) * dpi)
}

function inchToPx(inch: number, dpi: number): number {
  return Math.round(inch * dpi)
}

function pxToMm(px: number, dpi: number): number {
  return (px / dpi) * 25.4
}

describe('Unit conversions', () => {
  describe('mmToPx', () => {
    it('35mm at 300dpi = 413px', () => {
      expect(mmToPx(35, 300)).toBe(413)
    })

    it('45mm at 300dpi = 531px', () => {
      expect(mmToPx(45, 300)).toBe(531)
    })

    it('25.4mm at 96dpi = 96px (1 inch)', () => {
      expect(mmToPx(25.4, 96)).toBe(96)
    })
  })

  describe('inchToPx', () => {
    it('2 inches at 300dpi = 600px', () => {
      expect(inchToPx(2, 300)).toBe(600)
    })

    it('1 inch at 72dpi = 72px', () => {
      expect(inchToPx(1, 72)).toBe(72)
    })
  })

  describe('round-trip mm -> px -> mm', () => {
    it('35mm round-trip at 300dpi is accurate within 0.1mm', () => {
      const px = mmToPx(35, 300)
      const backMm = pxToMm(px, 300)
      expect(Math.abs(backMm - 35)).toBeLessThan(0.1)
    })
  })
})

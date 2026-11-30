import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdirSync, rmSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { randomUUID } from 'crypto'
import { initDatabase, closeDatabase } from '../../../src/main/db/connection'
import { OnlineEnhancementService } from '../../../src/main/services/onlineEnhancement.service'

describe('OnlineEnhancementService (Connectivity & Local Fallback)', () => {
  const testRoot = join(tmpdir(), `formease-net-test-${randomUUID()}`)
  const dataDir = join(testRoot, 'appdata')

  beforeAll(() => {
    mkdirSync(dataDir, { recursive: true })
    initDatabase(dataDir)
  })

  afterAll(() => {
    closeDatabase()
    rmSync(testRoot, { recursive: true, force: true })
  })

  it('enforces HTTPS-only endpoint URLs and persists config in SQLite', () => {
    const service = new OnlineEnhancementService()
    expect(() =>
      service.saveConfig({ enabled: true, ocrEndpointUrl: 'http://insecure.example.com' }),
    ).toThrow(/HTTPS/i)

    const saved = service.saveConfig({
      enabled: true,
      ocrEndpointUrl: 'https://api.example.com/v1/chat/completions',
      model: 'gpt-4o-mini',
    })
    expect(saved.enabled).toBe(true)
    expect(service.getConfig().ocrEndpointUrl).toBe('https://api.example.com/v1/chat/completions')
  })

  it('automatically falls back to local OCR output when disabled or unconfigured', async () => {
    const service = new OnlineEnhancementService()
    service.saveConfig({ enabled: false, ocrEndpointUrl: '', apiKey: '' })

    const res = await service.enhanceOcrText('Local OCR Text 123', ['eng'])
    expect(res.usedOnline).toBe(false)
    expect(res.text).toBe('Local OCR Text 123')
  })
})

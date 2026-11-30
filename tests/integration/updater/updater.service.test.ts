import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdirSync, rmSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { randomUUID } from 'crypto'
import { initDatabase, closeDatabase } from '../../../src/main/db/connection'
import { PresetService } from '../../../src/main/services/preset.service'
import { UpdaterService } from '../../../src/main/services/updater.service'

describe('UpdaterService (App & Feature Preset Pack Updates)', () => {
  const testRoot = join(tmpdir(), `formease-updater-test-${randomUUID()}`)
  const dataDir = join(testRoot, 'appdata')

  beforeAll(() => {
    mkdirSync(dataDir, { recursive: true })
    initDatabase(dataDir)
  })

  afterAll(() => {
    closeDatabase()
    rmSync(testRoot, { recursive: true, force: true })
  })

  it('enforces HTTPS-only preset pack feed URLs', () => {
    expect(() => UpdaterService.validateHttpsFeedUrl('http://example.com/pack.json')).toThrow(
      /HTTPS/i,
    )
    expect(() => UpdaterService.validateHttpsFeedUrl('file:///C:/pack.json')).toThrow(/HTTPS/i)
    expect(
      UpdaterService.validateHttpsFeedUrl('https://example.com/preset-pack.json'),
    ).toBe('https://example.com/preset-pack.json')
  })

  it('validates remote preset pack manifest, filters duplicates, and installs new presets', () => {
    const presetService = new PresetService()
    presetService.create({
      name: 'Existing Exam',
      category: 'competitive-examinations',
      config: {
        schemaVersion: 1,
        verificationStatus: 'example',
        isFavorite: false,
      },
    })

    const rawManifest = {
      schemaVersion: 1,
      packVersion: '2026.11',
      updatedAt: '2026-11-30T10:00:00Z',
      presets: [
        {
          name: 'Existing Exam',
          category: 'competitive-examinations',
          config: { schemaVersion: 1, verificationStatus: 'example', isFavorite: false },
        },
        {
          name: 'GATE 2027 Photo',
          category: 'competitive-examinations',
          config: {
            schemaVersion: 1,
            verificationStatus: 'example',
            isFavorite: false,
            photo: {
              enabled: true,
              width: 480,
              height: 640,
              unit: 'px',
              dpi: 300,
              minKb: 20,
              maxKb: 200,
              formats: ['jpeg'],
              backgroundColour: '#FFFFFF',
              borderThicknessPx: 0,
              borderColour: '#000000',
              requireNameDob: false,
              nameDobPosition: 'below-image',
            },
          },
        },
      ],
    }

    const parsed = UpdaterService.parseAndFilterPresetPack(
      'https://example.com/pack.json',
      rawManifest,
      new Set(['existing exam']),
    )
    expect(parsed.totalInPack).toBe(2)
    expect(parsed.newPresets).toHaveLength(1)
    expect(parsed.newPresets[0].name).toBe('GATE 2027 Photo')

    const updater = new UpdaterService()
    const applied = updater.applyPresetPackUpdates(parsed.newPresets)
    expect(applied.installedCount).toBe(1)

    // Re-applying is idempotent
    const appliedAgain = updater.applyPresetPackUpdates(parsed.newPresets)
    expect(appliedAgain.installedCount).toBe(0)
  })
})

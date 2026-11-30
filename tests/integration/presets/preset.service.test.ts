import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { initDatabase, closeDatabase } from '../../../src/main/db/connection'
import { seedBuiltinPresets } from '../../../src/main/db/seedPresets'
import { PresetService, migratePresetConfig } from '../../../src/main/services/preset.service'

describe('Phase 9: Application Preset Library', () => {
  let tempDir: string
  let dbPath: string

  beforeEach(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'formease-preset-test-'))
    dbPath = join(tempDir, 'data', 'formease.db')
    await initDatabase({
      dbPath,
      backupDir: join(tempDir, 'backups'),
      migrationsFolder: join(process.cwd(), 'src/main/db/migrations'),
    })
  })

  afterEach(() => {
    closeDatabase()
    try {
      rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    } catch {
      // Ignore transient Windows temp cleanup lock
    }
  })

  it('seeds built-in example presets idempotently and marks them as example templates', () => {
    seedBuiltinPresets()
    seedBuiltinPresets() // idempotent

    const service = new PresetService()
    const all = service.list()
    expect(all.length).toBeGreaterThanOrEqual(5)
    expect(all.every((p) => p.config.verificationStatus === 'example')).toBe(true)
    expect(all.every((p) => p.isBuiltin)).toBe(true)
  })

  it('supports create, read, update, duplicate, favourite, search, filter, and delete', () => {
    seedBuiltinPresets()
    const service = new PresetService()

    // Create custom preset
    const created = service.create({
      name: 'My Scholarship Form',
      category: 'scholarships',
      config: {
        schemaVersion: 1,
        verificationStatus: 'verified',
        referenceUrl: 'https://scholarships.example.org/guidelines',
        lastVerifiedDate: '2026-11-26',
        isFavorite: false,
        photo: {
          enabled: true,
          width: 35,
          height: 45,
          unit: 'mm',
          dpi: 300,
          minKb: 20,
          maxKb: 80,
          formats: ['jpeg'],
          backgroundColour: '#FFFFFF',
          borderThicknessPx: 2,
          borderColour: '#000000',
          requireNameDob: true,
          nameDobPosition: 'below-image',
        },
      },
    })

    expect(created.config.verificationStatus).toBe('verified')
    expect(created.config.referenceUrl).toBe('https://scholarships.example.org/guidelines')

    // Favourite + filter
    service.toggleFavorite(created.id)
    expect(service.list({ favoritesOnly: true }).some((p) => p.id === created.id)).toBe(true)
    expect(service.list({ category: 'scholarships', search: 'My Scholarship' })).toHaveLength(1)

    // Update
    const updated = service.update({
      id: created.id,
      name: 'My Scholarship Form 2027',
    })
    expect(updated.name).toBe('My Scholarship Form 2027')

    // Duplicate
    const copy = service.duplicate(created.id)
    expect(copy.name).toBe('My Scholarship Form 2027 (Copy)')
    expect(copy.isBuiltin).toBe(false)

    // Delete custom
    expect(service.delete(copy.id)).toBe(true)
    expect(service.get(copy.id)).toBeNull()

    // Built-in cannot be deleted
    const builtin = service.list({ verificationStatus: 'example' })[0]
    expect(() => service.delete(builtin.id)).toThrow(/BUILTIN_PRESET_IMMUTABLE/)
  })

  it('exports and imports versioned JSON presets and preserves config across DB restart', async () => {
    const service = new PresetService()
    const created = service.create({
      name: 'Banking Form',
      category: 'banking',
      config: {
        schemaVersion: 1,
        verificationStatus: 'user-defined',
        isFavorite: true,
        photo: {
          enabled: true,
          width: 200,
          height: 230,
          unit: 'px',
          dpi: 200,
          minKb: 20,
          maxKb: 50,
          formats: ['jpeg'],
          backgroundColour: '#FFFFFF',
          borderThicknessPx: 0,
          borderColour: '#000000',
          requireNameDob: false,
          nameDobPosition: 'below-image',
        },
      },
    })

    const jsonPath = join(tempDir, 'banking-preset.json')
    service.exportToFile(created.id, jsonPath)
    expect(existsSync(jsonPath)).toBe(true)

    const imported = service.importFromFile(jsonPath)
    expect(imported.name).toBe('Banking Form')
    expect(imported.config.photo?.maxKb).toBe(50)

    // Restart simulation
    closeDatabase()
    await initDatabase({
      dbPath,
      backupDir: join(tempDir, 'backups'),
      migrationsFolder: join(process.cwd(), 'src/main/db/migrations'),
    })

    const reopened = new PresetService().get(imported.id)
    expect(reopened?.config.photo?.width).toBe(200)
    expect(reopened?.config.isFavorite).toBe(true)
  })

  it('migrates legacy v0 presets cleanly and rejects invalid specs', () => {
    const legacyV0 = {
      name: 'Legacy Exam',
      category: 'competitive-examinations',
      widthPx: 300,
      heightPx: 400,
      dpi: 300,
      maxKb: 60,
    }

    const migrated = migratePresetConfig(legacyV0)
    expect(migrated.schemaVersion).toBe(1)
    expect(migrated.photo?.width).toBe(300)
    expect(migrated.photo?.maxKb).toBe(60)

    const service = new PresetService()
    const legacyFile = join(tempDir, 'legacy.json')
    writeFileSync(legacyFile, JSON.stringify(legacyV0))
    const importedLegacy = service.importFromFile(legacyFile)
    expect(importedLegacy.config.schemaVersion).toBe(1)

    // Validation rejects minKb > maxKb
    const invalid = service.validate({
      schemaVersion: 1,
      photo: { enabled: true, width: 100, height: 100, minKb: 100, maxKb: 20 },
    })
    expect(invalid.valid).toBe(false)
    expect(invalid.errors.length).toBeGreaterThan(0)
  })
})

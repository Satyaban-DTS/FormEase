import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdirSync, readFileSync, rmSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { randomUUID } from 'crypto'
import { initDatabase, closeDatabase } from '../../../src/main/db/connection'
import { ProjectService } from '../../../src/main/services/project.service'
import { formatLocalizedDate, formatLocalizedNumber } from '../../../src/renderer/src/i18n/formatters'

function collectKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = []
  for (const [k, v] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...collectKeys(v as Record<string, unknown>, full))
    } else {
      keys.push(full)
    }
  }
  return keys.sort()
}

describe('Phase 13: Projects, Settings & Localization', () => {
  const testRoot = join(tmpdir(), `formease-proj-test-${randomUUID()}`)
  const dataDir = join(testRoot, 'appdata')
  const recoveryDir = join(testRoot, 'recovery')

  beforeAll(() => {
    mkdirSync(dataDir, { recursive: true })
    mkdirSync(recoveryDir, { recursive: true })
    initDatabase(dataDir)
  })

  afterAll(() => {
    closeDatabase()
    rmSync(testRoot, { recursive: true, force: true })
  })

  it('supports create, rename, duplicate, save, reopen, delete, autosave, and shutdown recovery', () => {
    const service = new ProjectService(recoveryDir)

    const created = service.create({
      name: 'SSC CGL Application',
      description: 'Initial draft',
    })
    expect(created.name).toBe('SSC CGL Application')

    const renamed = service.rename(created.id, 'SSC CGL 2026')
    expect(renamed.name).toBe('SSC CGL 2026')

    const dup = service.duplicate(created.id)
    expect(dup.project.name).toBe('SSC CGL 2026 (Copy)')

    // Simulate autosave before unexpected shutdown
    service.autosave({
      projectId: created.id,
      name: 'SSC CGL 2026 (Autosaved)',
      description: 'Unsaved work',
    })

    // Simulate restart
    closeDatabase()
    initDatabase(dataDir)

    const serviceAfterRestart = new ProjectService(recoveryDir)
    const recoverable = serviceAfterRestart.listRecoverable()
    expect(recoverable.some((s) => s.projectId === created.id)).toBe(true)

    const recovered = serviceAfterRestart.recoverProject(created.id)
    expect(recovered.name).toBe('SSC CGL 2026 (Autosaved)')
    expect(serviceAfterRestart.listRecoverable()).toHaveLength(0)

    const reopened = serviceAfterRestart.get(created.id)
    expect(reopened?.project.name).toBe('SSC CGL 2026 (Autosaved)')

    expect(serviceAfterRestart.delete(dup.project.id)).toBe(true)
    expect(serviceAfterRestart.get(dup.project.id)).toBeNull()
  })

  it('has complete translation key parity across English, Hindi, and Bengali and formats dates/numbers', () => {
    const localesDir = join(process.cwd(), 'src/renderer/src/i18n/locales')
    const en = JSON.parse(readFileSync(join(localesDir, 'en.json'), 'utf-8'))
    const hi = JSON.parse(readFileSync(join(localesDir, 'hi.json'), 'utf-8'))
    const bn = JSON.parse(readFileSync(join(localesDir, 'bn.json'), 'utf-8'))

    const enKeys = collectKeys(en)
    const hiKeys = collectKeys(hi)
    const bnKeys = collectKeys(bn)

    expect(hiKeys).toEqual(enKeys)
    expect(bnKeys).toEqual(enKeys)

    expect(formatLocalizedNumber(1234, 'en')).toBeTruthy()
    expect(formatLocalizedNumber(1234, 'hi')).toBeTruthy()
    expect(formatLocalizedNumber(1234, 'bn')).toBeTruthy()
    expect(formatLocalizedDate('2026-11-26T10:00:00Z', 'bn')).toBeTruthy()
  })
})

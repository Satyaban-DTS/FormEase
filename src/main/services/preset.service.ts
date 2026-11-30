import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { randomUUID } from 'crypto'
import { PresetRepository, type PresetRow } from '../db/repositories'
import {
  PresetCategorySchema,
  PresetConfigV1Schema,
} from '@shared/ipc.contracts'
import type {
  PresetCategory,
  PresetConfigV1,
  PresetExportPayload,
  PresetItem,
} from '@shared/types/preset.types'

/**
 * Migrates legacy unversioned (v0) or partial preset specs into validated v1 format.
 */
export function migratePresetConfig(raw: unknown): PresetConfigV1 {
  const obj = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>

  // Already v1
  if (obj.schemaVersion === 1) {
    return PresetConfigV1Schema.parse(obj)
  }

  // Legacy v0: flat { widthPx, heightPx, dpi, maxKb, format, ... } or { photoSpec, signatureSpec }
  const photoSource = (obj.photo ?? obj.photoSpec ?? (obj.widthPx || obj.width ? obj : undefined)) as
    | Record<string, unknown>
    | undefined

  const migrated: Record<string, unknown> = {
    schemaVersion: 1,
    verificationStatus: obj.verificationStatus ?? 'user-defined',
    referenceUrl: obj.referenceUrl,
    lastVerifiedDate: obj.lastVerifiedDate,
    isFavorite: Boolean(obj.isFavorite),
    notes: typeof obj.notes === 'string' ? obj.notes : undefined,
  }

  if (photoSource) {
    migrated.photo = {
      enabled: true,
      width: Number(photoSource.width ?? photoSource.widthPx ?? 200),
      height: Number(photoSource.height ?? photoSource.heightPx ?? 230),
      unit: photoSource.unit ?? 'px',
      dpi: Number(photoSource.dpi ?? 300),
      minKb: Number(photoSource.minKb ?? 10),
      maxKb: Number(photoSource.maxKb ?? 100),
      formats: Array.isArray(photoSource.formats) ? photoSource.formats : ['jpeg'],
      backgroundColour: (photoSource.backgroundColour as string) ?? '#FFFFFF',
      borderThicknessPx: Number(photoSource.borderThicknessPx ?? 0),
      borderColour: (photoSource.borderColour as string) ?? '#000000',
      requireNameDob: Boolean(photoSource.requireNameDob),
      nameDobPosition: photoSource.nameDobPosition ?? 'below-image',
    }
  }

  if (obj.signature || obj.signatureSpec) {
    migrated.signature = obj.signature ?? obj.signatureSpec
  }
  if (obj.document || obj.pdfSpec) {
    migrated.document = obj.document ?? obj.pdfSpec
  }

  return PresetConfigV1Schema.parse(migrated)
}

function rowToItem(row: PresetRow): PresetItem {
  const rawSpec = JSON.parse(row.specJson)
  const catParsed = PresetCategorySchema.safeParse(row.category)
  return {
    id: row.id,
    name: row.name,
    category: catParsed.success ? catParsed.data : 'custom-applications',
    isBuiltin: row.isBuiltin,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    config: migratePresetConfig(rawSpec),
  }
}

export class PresetService {
  constructor(private readonly repo: PresetRepository = new PresetRepository()) {}

  list(filters?: {
    category?: PresetCategory
    search?: string
    favoritesOnly?: boolean
    verificationStatus?: PresetConfigV1['verificationStatus']
  }): PresetItem[] {
    let items = this.repo.list(filters?.category).map(rowToItem)

    if (filters?.favoritesOnly) {
      items = items.filter((i) => i.config.isFavorite)
    }
    if (filters?.verificationStatus) {
      items = items.filter((i) => i.config.verificationStatus === filters.verificationStatus)
    }
    if (filters?.search?.trim()) {
      const q = filters.search.trim().toLowerCase()
      items = items.filter(
        (i) =>
          i.name.toLowerCase().includes(q) ||
          i.category.toLowerCase().includes(q) ||
          (i.config.notes ?? '').toLowerCase().includes(q),
      )
    }
    return items
  }

  get(id: string): PresetItem | null {
    const row = this.repo.findById(id)
    if (!row || row.deletedAt) return null
    return rowToItem(row)
  }

  create(input: { name: string; category: PresetCategory; config: PresetConfigV1 }): PresetItem {
    const validatedConfig = PresetConfigV1Schema.parse(input.config)
    const row = this.repo.create({
      name: input.name,
      category: input.category,
      spec: validatedConfig as unknown as Record<string, unknown>,
      isBuiltin: false,
    })
    return rowToItem(row)
  }

  update(input: {
    id: string
    name?: string
    category?: PresetCategory
    config?: PresetConfigV1
  }): PresetItem {
    const existing = this.get(input.id)
    if (!existing) {
      throw new Error(`NOT_FOUND: Preset not found: ${input.id}`)
    }
    const validatedConfig = input.config
      ? PresetConfigV1Schema.parse(input.config)
      : existing.config

    const updated = this.repo.update(input.id, {
      name: input.name ?? existing.name,
      category: input.category ?? existing.category,
      spec: validatedConfig as unknown as Record<string, unknown>,
    })
    if (!updated) throw new Error(`DB_ERROR: Failed to update preset ${input.id}`)
    return rowToItem(updated)
  }

  duplicate(id: string): PresetItem {
    const existing = this.get(id)
    if (!existing) {
      throw new Error(`NOT_FOUND: Preset not found: ${id}`)
    }
    return this.create({
      name: `${existing.name} (Copy)`,
      category: existing.category,
      config: {
        ...existing.config,
        verificationStatus: 'user-defined',
        isFavorite: false,
      },
    })
  }

  delete(id: string): boolean {
    const existing = this.get(id)
    if (!existing) return false
    if (existing.isBuiltin) {
      throw new Error('BUILTIN_PRESET_IMMUTABLE: Built-in example presets cannot be deleted')
    }
    return this.repo.softDelete(id)
  }

  toggleFavorite(id: string): PresetItem {
    const existing = this.get(id)
    if (!existing) {
      throw new Error(`NOT_FOUND: Preset not found: ${id}`)
    }
    return this.update({
      id,
      config: {
        ...existing.config,
        isFavorite: !existing.config.isFavorite,
      },
    })
  }

  validate(rawConfig: unknown): { valid: boolean; errors: string[]; config?: PresetConfigV1 } {
    const res = PresetConfigV1Schema.safeParse(rawConfig)
    if (!res.success) {
      return {
        valid: false,
        errors: res.error.issues.map((i) => `${i.path.join('.') || 'config'}: ${i.message}`),
      }
    }
    return { valid: true, errors: [], config: res.data }
  }

  exportToJson(id: string): PresetExportPayload {
    const item = this.get(id)
    if (!item) {
      throw new Error(`NOT_FOUND: Preset not found: ${id}`)
    }
    return {
      format: 'formease-preset',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      preset: {
        name: item.name,
        category: item.category,
        config: item.config,
      },
    }
  }

  exportToFile(id: string, outputPath: string): { outputPath: string } {
    const payload = this.exportToJson(id)
    const dir = dirname(outputPath)
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
    const tempPath = join(dir, `.formease-preset-${randomUUID()}.json`)
    writeFileSync(tempPath, JSON.stringify(payload, null, 2), 'utf-8')
    renameSync(tempPath, outputPath)
    return { outputPath }
  }

  importFromJsonObject(raw: unknown): PresetItem {
    const obj = raw as Record<string, unknown>
    if (obj && obj.format === 'formease-preset' && typeof obj.preset === 'object' && obj.preset !== null) {
      const p = obj.preset as Record<string, unknown>
      const catParsed = PresetCategorySchema.safeParse(p.category)
      const config = migratePresetConfig(p.config)
      return this.create({
        name: String(p.name ?? 'Imported Preset'),
        category: catParsed.success ? catParsed.data : 'custom-applications',
        config,
      })
    }

    // Legacy v0 or flat JSON import
    const catParsed = PresetCategorySchema.safeParse(obj?.category)
    const config = migratePresetConfig(obj?.config ?? obj)
    return this.create({
      name: String(obj?.name ?? 'Imported Legacy Preset'),
      category: catParsed.success ? catParsed.data : 'custom-applications',
      config,
    })
  }

  importFromFile(filePath: string): PresetItem {
    if (!existsSync(filePath)) {
      throw new Error(`FILE_NOT_FOUND: Preset file not found: ${filePath}`)
    }
    const raw = JSON.parse(readFileSync(filePath, 'utf-8'))
    return this.importFromJsonObject(raw)
  }
}

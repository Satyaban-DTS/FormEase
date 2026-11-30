import { eq, isNull, desc } from 'drizzle-orm'
import { getDatabase, type AppDatabase } from '../connection'
import { presets } from '../schema'

export type PresetRow = typeof presets.$inferSelect
export type NewPresetInput = {
  applicationId?: string | null
  name: string
  category?: string
  spec: Record<string, unknown>
  isBuiltin?: boolean
}

export class PresetRepository {
  constructor(private readonly db: AppDatabase = getDatabase()) {}

  create(input: NewPresetInput): PresetRow {
    const now = new Date().toISOString()
    return this.db
      .insert(presets)
      .values({
        applicationId: input.applicationId ?? null,
        name: input.name,
        category: input.category ?? 'photo',
        specJson: JSON.stringify(input.spec),
        isBuiltin: input.isBuiltin ?? false,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .get()
  }

  findById(id: string): PresetRow | undefined {
    return this.db.select().from(presets).where(eq(presets.id, id)).get()
  }

  list(category?: string): PresetRow[] {
    const rows = this.db
      .select()
      .from(presets)
      .where(isNull(presets.deletedAt))
      .orderBy(desc(presets.updatedAt))
      .all()
    return category ? rows.filter((r) => r.category === category) : rows
  }

  update(
    id: string,
    patch: Partial<{ name: string; category: string; spec: Record<string, unknown>; applicationId: string | null }>,
  ): PresetRow | undefined {
    const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() }
    if (patch.name !== undefined) updates.name = patch.name
    if (patch.category !== undefined) updates.category = patch.category
    if (patch.applicationId !== undefined) updates.applicationId = patch.applicationId
    if (patch.spec !== undefined) updates.specJson = JSON.stringify(patch.spec)

    return this.db.update(presets).set(updates).where(eq(presets.id, id)).returning().get()
  }

  softDelete(id: string): boolean {
    const existing = this.findById(id)
    if (!existing || existing.isBuiltin) return false
    this.db
      .update(presets)
      .set({ deletedAt: new Date().toISOString() })
      .where(eq(presets.id, id))
      .run()
    return true
  }

  hardDelete(id: string): boolean {
    const res = this.db.delete(presets).where(eq(presets.id, id)).run()
    return res.changes > 0
  }
}

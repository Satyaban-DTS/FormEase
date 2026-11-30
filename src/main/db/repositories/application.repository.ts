import { eq, isNull, desc } from 'drizzle-orm'
import { getDatabase, type AppDatabase } from '../connection'
import { applications } from '../schema'

export type ApplicationRow = typeof applications.$inferSelect
export type NewApplicationInput = {
  name: string
  authority?: string
  category?: string
  country?: string
  description?: string
  isBuiltin?: boolean
}

export class ApplicationRepository {
  constructor(private readonly db: AppDatabase = getDatabase()) {}

  create(input: NewApplicationInput): ApplicationRow {
    const now = new Date().toISOString()
    return this.db
      .insert(applications)
      .values({
        name: input.name,
        authority: input.authority ?? '',
        category: input.category ?? 'general',
        country: input.country ?? 'IN',
        description: input.description ?? '',
        isBuiltin: input.isBuiltin ?? false,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .get()
  }

  findById(id: string): ApplicationRow | undefined {
    return this.db.select().from(applications).where(eq(applications.id, id)).get()
  }

  list(category?: string): ApplicationRow[] {
    const rows = this.db
      .select()
      .from(applications)
      .where(isNull(applications.deletedAt))
      .orderBy(desc(applications.updatedAt))
      .all()
    return category ? rows.filter((r) => r.category === category) : rows
  }

  update(
    id: string,
    patch: Partial<Pick<NewApplicationInput, 'name' | 'authority' | 'category' | 'country' | 'description'>>,
  ): ApplicationRow | undefined {
    return this.db
      .update(applications)
      .set({ ...patch, updatedAt: new Date().toISOString() })
      .where(eq(applications.id, id))
      .returning()
      .get()
  }

  softDelete(id: string): boolean {
    const existing = this.findById(id)
    if (!existing || existing.isBuiltin) return false
    this.db
      .update(applications)
      .set({ deletedAt: new Date().toISOString() })
      .where(eq(applications.id, id))
      .run()
    return true
  }

  hardDelete(id: string): boolean {
    const res = this.db.delete(applications).where(eq(applications.id, id)).run()
    return res.changes > 0
  }
}

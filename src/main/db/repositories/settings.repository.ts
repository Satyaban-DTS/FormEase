import { eq } from 'drizzle-orm'
import { getDatabase, type AppDatabase } from '../connection'
import { settings } from '../schema'

export class SettingsRepository {
  constructor(private readonly db: AppDatabase = getDatabase()) {}

  get<T = unknown>(key: string): T | null {
    const row = this.db.select().from(settings).where(eq(settings.key, key)).get()
    if (!row) return null
    return JSON.parse(row.value) as T
  }

  set(key: string, value: unknown): void {
    const serialized = JSON.stringify(value)
    const now = new Date().toISOString()
    this.db
      .insert(settings)
      .values({ key, value: serialized, updatedAt: now })
      .onConflictDoUpdate({
        target: settings.key,
        set: { value: serialized, updatedAt: now },
      })
      .run()
  }

  getAll(): Record<string, unknown> {
    const rows = this.db.select().from(settings).all()
    const result: Record<string, unknown> = {}
    for (const row of rows) {
      result[row.key] = JSON.parse(row.value)
    }
    return result
  }

  delete(key: string): boolean {
    const res = this.db.delete(settings).where(eq(settings.key, key)).run()
    return res.changes > 0
  }
}

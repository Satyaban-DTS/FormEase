import { eq, desc } from 'drizzle-orm'
import { getDatabase, type AppDatabase } from '../connection'
import { recentFiles } from '../schema'

export type RecentFileRow = typeof recentFiles.$inferSelect
export type UpsertRecentFileInput = {
  filePath: string
  fileName: string
  mimeType?: string | null
  module?: string
}

export class RecentFilesRepository {
  constructor(private readonly db: AppDatabase = getDatabase()) {}

  upsert(input: UpsertRecentFileInput): RecentFileRow {
    const now = new Date().toISOString()
    return this.db
      .insert(recentFiles)
      .values({
        filePath: input.filePath,
        fileName: input.fileName,
        mimeType: input.mimeType ?? null,
        module: input.module ?? 'general',
        lastOpenedAt: now,
      })
      .onConflictDoUpdate({
        target: recentFiles.filePath,
        set: {
          fileName: input.fileName,
          mimeType: input.mimeType ?? null,
          module: input.module ?? 'general',
          lastOpenedAt: now,
        },
      })
      .returning()
      .get()
  }

  list(limit = 20): RecentFileRow[] {
    return this.db
      .select()
      .from(recentFiles)
      .orderBy(desc(recentFiles.lastOpenedAt))
      .limit(limit)
      .all()
  }

  remove(id: string): boolean {
    const res = this.db.delete(recentFiles).where(eq(recentFiles.id, id)).run()
    return res.changes > 0
  }

  clearAll(): number {
    const res = this.db.delete(recentFiles).run()
    return res.changes
  }
}

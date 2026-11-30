import { eq, desc } from 'drizzle-orm'
import { getDatabase, type AppDatabase } from '../connection'
import { printHistory } from '../schema'

export type PrintHistoryRow = typeof printHistory.$inferSelect
export type NewPrintHistoryInput = {
  projectId?: string | null
  filePath: string
  paperSize?: string
  orientation?: 'portrait' | 'landscape'
  copies?: number
  status?: 'sent' | 'failed' | 'cancelled'
}

export class PrintHistoryRepository {
  constructor(private readonly db: AppDatabase = getDatabase()) {}

  record(input: NewPrintHistoryInput): PrintHistoryRow {
    return this.db
      .insert(printHistory)
      .values({
        projectId: input.projectId ?? null,
        filePath: input.filePath,
        paperSize: input.paperSize ?? 'A4',
        orientation: input.orientation ?? 'portrait',
        copies: input.copies ?? 1,
        status: input.status ?? 'sent',
        printedAt: new Date().toISOString(),
      })
      .returning()
      .get()
  }

  list(limit = 50): PrintHistoryRow[] {
    return this.db
      .select()
      .from(printHistory)
      .orderBy(desc(printHistory.printedAt))
      .limit(limit)
      .all()
  }

  listByProject(projectId: string): PrintHistoryRow[] {
    return this.db
      .select()
      .from(printHistory)
      .where(eq(printHistory.projectId, projectId))
      .orderBy(desc(printHistory.printedAt))
      .all()
  }

  delete(id: string): boolean {
    const res = this.db.delete(printHistory).where(eq(printHistory.id, id)).run()
    return res.changes > 0
  }

  clearAll(): number {
    const res = this.db.delete(printHistory).run()
    return res.changes
  }
}

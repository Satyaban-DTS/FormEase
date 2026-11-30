import { eq, desc } from 'drizzle-orm'
import { getDatabase, type AppDatabase } from '../connection'
import { photoSheets } from '../schema'

export type PhotoSheetRow = typeof photoSheets.$inferSelect
export type NewPhotoSheetInput = {
  projectId?: string | null
  assetId?: string | null
  name: string
  pageSize?: string
  rows?: number
  columns?: number
  spacingMm?: number
  marginMm?: number
  dpi?: number
  outputPath?: string | null
}

export class PhotoSheetRepository {
  constructor(private readonly db: AppDatabase = getDatabase()) {}

  create(input: NewPhotoSheetInput): PhotoSheetRow {
    const now = new Date().toISOString()
    return this.db
      .insert(photoSheets)
      .values({
        projectId: input.projectId ?? null,
        assetId: input.assetId ?? null,
        name: input.name,
        pageSize: input.pageSize ?? 'A4',
        rows: input.rows ?? 4,
        columns: input.columns ?? 3,
        spacingMm: input.spacingMm ?? 2,
        marginMm: input.marginMm ?? 10,
        dpi: input.dpi ?? 300,
        outputPath: input.outputPath ?? null,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .get()
  }

  findById(id: string): PhotoSheetRow | undefined {
    return this.db.select().from(photoSheets).where(eq(photoSheets.id, id)).get()
  }

  listByProject(projectId: string): PhotoSheetRow[] {
    return this.db
      .select()
      .from(photoSheets)
      .where(eq(photoSheets.projectId, projectId))
      .orderBy(desc(photoSheets.updatedAt))
      .all()
  }

  update(
    id: string,
    patch: Partial<Omit<NewPhotoSheetInput, 'projectId'>>,
  ): PhotoSheetRow | undefined {
    return this.db
      .update(photoSheets)
      .set({ ...patch, updatedAt: new Date().toISOString() })
      .where(eq(photoSheets.id, id))
      .returning()
      .get()
  }

  delete(id: string): boolean {
    const res = this.db.delete(photoSheets).where(eq(photoSheets.id, id)).run()
    return res.changes > 0
  }
}

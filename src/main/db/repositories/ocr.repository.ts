import { eq, desc, lt, isNotNull, and } from 'drizzle-orm'
import { getDatabase, type AppDatabase } from '../connection'
import { ocrResults } from '../schema'

export type OcrResultRow = typeof ocrResults.$inferSelect
export type NewOcrResultInput = {
  projectId?: string | null
  sourcePath: string
  languages?: string
  characterCount?: number
  confidence?: number
  outputPath?: string | null
  /** Privacy: omitted (null) unless user explicitly opts to retain extracted text */
  extractedText?: string | null
  /** Optional ISO timestamp after which the record is auto-purged */
  expiresAt?: string | null
}

export class OcrResultRepository {
  constructor(private readonly db: AppDatabase = getDatabase()) {}

  create(input: NewOcrResultInput): OcrResultRow {
    return this.db
      .insert(ocrResults)
      .values({
        projectId: input.projectId ?? null,
        sourcePath: input.sourcePath,
        languages: input.languages ?? 'eng',
        characterCount: input.characterCount ?? 0,
        confidence: input.confidence ?? 0,
        outputPath: input.outputPath ?? null,
        extractedText: input.extractedText ?? null,
        expiresAt: input.expiresAt ?? null,
        createdAt: new Date().toISOString(),
      })
      .returning()
      .get()
  }

  findById(id: string): OcrResultRow | undefined {
    return this.db.select().from(ocrResults).where(eq(ocrResults.id, id)).get()
  }

  listByProject(projectId: string): OcrResultRow[] {
    return this.db
      .select()
      .from(ocrResults)
      .where(eq(ocrResults.projectId, projectId))
      .orderBy(desc(ocrResults.createdAt))
      .all()
  }

  purgeExpired(referenceIso = new Date().toISOString()): number {
    const res = this.db
      .delete(ocrResults)
      .where(and(isNotNull(ocrResults.expiresAt), lt(ocrResults.expiresAt, referenceIso)))
      .run()
    return res.changes
  }

  clearTextContent(id: string): boolean {
    const res = this.db
      .update(ocrResults)
      .set({ extractedText: null })
      .where(eq(ocrResults.id, id))
      .run()
    return res.changes > 0
  }

  delete(id: string): boolean {
    const res = this.db.delete(ocrResults).where(eq(ocrResults.id, id)).run()
    return res.changes > 0
  }

  clearAll(): number {
    const res = this.db.delete(ocrResults).run()
    return res.changes
  }
}

import { eq, desc } from 'drizzle-orm'
import { getDatabase, type AppDatabase } from '../connection'
import { processingJobs } from '../schema'

export type ProcessingJobRow = typeof processingJobs.$inferSelect
export type JobType = ProcessingJobRow['jobType']
export type JobStatus = ProcessingJobRow['status']

export type NewProcessingJobInput = {
  projectId?: string | null
  jobType: JobType
  totalItems?: number
  params?: Record<string, unknown>
}

export class ProcessingJobRepository {
  constructor(private readonly db: AppDatabase = getDatabase()) {}

  create(input: NewProcessingJobInput): ProcessingJobRow {
    return this.db
      .insert(processingJobs)
      .values({
        projectId: input.projectId ?? null,
        jobType: input.jobType,
        status: 'pending',
        totalItems: input.totalItems ?? 1,
        completedItems: 0,
        failedItems: 0,
        paramsJson: JSON.stringify(input.params ?? {}),
        createdAt: new Date().toISOString(),
      })
      .returning()
      .get()
  }

  findById(id: string): ProcessingJobRow | undefined {
    return this.db.select().from(processingJobs).where(eq(processingJobs.id, id)).get()
  }

  listByProject(projectId: string, limit = 50): ProcessingJobRow[] {
    return this.db
      .select()
      .from(processingJobs)
      .where(eq(processingJobs.projectId, projectId))
      .orderBy(desc(processingJobs.createdAt))
      .limit(limit)
      .all()
  }

  updateProgress(
    id: string,
    patch: {
      status?: JobStatus
      completedItems?: number
      failedItems?: number
      errorMessage?: string | null
    },
  ): ProcessingJobRow | undefined {
    const now = new Date().toISOString()
    const updates: Record<string, unknown> = { ...patch }
    if (patch.status === 'running') updates.startedAt = now
    if (patch.status === 'completed' || patch.status === 'failed' || patch.status === 'cancelled') {
      updates.completedAt = now
    }
    return this.db
      .update(processingJobs)
      .set(updates)
      .where(eq(processingJobs.id, id))
      .returning()
      .get()
  }

  delete(id: string): boolean {
    const res = this.db.delete(processingJobs).where(eq(processingJobs.id, id)).run()
    return res.changes > 0
  }
}

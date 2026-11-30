import { eq, isNull, desc, and } from 'drizzle-orm'
import { getDatabase, type AppDatabase } from '../connection'
import { projects, projectAssets } from '../schema'

export type ProjectRow = typeof projects.$inferSelect
export type ProjectAssetRow = typeof projectAssets.$inferSelect

export type NewProjectInput = {
  name: string
  description?: string
  applicationId?: string | null
  presetId?: string | null
  status?: 'active' | 'completed' | 'archived'
  outputDir?: string | null
}

export type NewProjectAssetInput = {
  projectId: string
  role: 'photo' | 'signature' | 'document' | 'output'
  sourcePath: string
  outputPath?: string | null
  editLayers?: unknown[]
  widthPx?: number | null
  heightPx?: number | null
  fileSizeBytes?: number | null
  mimeType?: string | null
}

export class ProjectRepository {
  constructor(private readonly db: AppDatabase = getDatabase()) {}

  create(input: NewProjectInput): ProjectRow {
    const now = new Date().toISOString()
    return this.db
      .insert(projects)
      .values({
        name: input.name.trim(),
        description: input.description ?? '',
        applicationId: input.applicationId ?? null,
        presetId: input.presetId ?? null,
        status: input.status ?? 'active',
        outputDir: input.outputDir ?? null,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .get()
  }

  createWithAssets(
    input: NewProjectInput,
    assets: Omit<NewProjectAssetInput, 'projectId'>[],
  ): { project: ProjectRow; assets: ProjectAssetRow[] } {
    return this.db.transaction((tx) => {
      const now = new Date().toISOString()
      const project = tx
        .insert(projects)
        .values({
          name: input.name.trim(),
          description: input.description ?? '',
          applicationId: input.applicationId ?? null,
          presetId: input.presetId ?? null,
          status: input.status ?? 'active',
          outputDir: input.outputDir ?? null,
          createdAt: now,
          updatedAt: now,
        })
        .returning()
        .get()

      const insertedAssets: ProjectAssetRow[] = assets.map((asset) =>
        tx
          .insert(projectAssets)
          .values({
            projectId: project.id,
            role: asset.role,
            sourcePath: asset.sourcePath,
            outputPath: asset.outputPath ?? null,
            editLayersJson: JSON.stringify(asset.editLayers ?? []),
            widthPx: asset.widthPx ?? null,
            heightPx: asset.heightPx ?? null,
            fileSizeBytes: asset.fileSizeBytes ?? null,
            mimeType: asset.mimeType ?? null,
            createdAt: now,
            updatedAt: now,
          })
          .returning()
          .get(),
      )

      return { project, assets: insertedAssets }
    })
  }

  findById(id: string): ProjectRow | undefined {
    return this.db
      .select()
      .from(projects)
      .where(and(eq(projects.id, id), isNull(projects.deletedAt)))
      .get()
  }

  list(options: { status?: 'active' | 'completed' | 'archived'; limit?: number; offset?: number } = {}): {
    projects: ProjectRow[]
    total: number
  } {
    const { status, limit = 20, offset = 0 } = options
    const whereClause = status
      ? and(isNull(projects.deletedAt), eq(projects.status, status))
      : isNull(projects.deletedAt)

    const all = this.db.select().from(projects).where(whereClause).orderBy(desc(projects.updatedAt)).all()
    return {
      projects: all.slice(offset, offset + limit),
      total: all.length,
    }
  }

  update(
    id: string,
    patch: Partial<Pick<NewProjectInput, 'name' | 'description' | 'status' | 'presetId' | 'applicationId' | 'outputDir'>>,
  ): ProjectRow | undefined {
    return this.db
      .update(projects)
      .set({ ...patch, updatedAt: new Date().toISOString() })
      .where(eq(projects.id, id))
      .returning()
      .get()
  }

  softDelete(id: string): boolean {
    const res = this.db
      .update(projects)
      .set({ deletedAt: new Date().toISOString() })
      .where(eq(projects.id, id))
      .run()
    return res.changes > 0
  }

  hardDelete(id: string): boolean {
    const res = this.db.delete(projects).where(eq(projects.id, id)).run()
    return res.changes > 0
  }

  // Project Assets (paths & non-destructive edit layers only — never binary image data)
  addAsset(input: NewProjectAssetInput): ProjectAssetRow {
    const now = new Date().toISOString()
    return this.db
      .insert(projectAssets)
      .values({
        projectId: input.projectId,
        role: input.role,
        sourcePath: input.sourcePath,
        outputPath: input.outputPath ?? null,
        editLayersJson: JSON.stringify(input.editLayers ?? []),
        widthPx: input.widthPx ?? null,
        heightPx: input.heightPx ?? null,
        fileSizeBytes: input.fileSizeBytes ?? null,
        mimeType: input.mimeType ?? null,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .get()
  }

  listAssets(projectId: string): ProjectAssetRow[] {
    return this.db
      .select()
      .from(projectAssets)
      .where(eq(projectAssets.projectId, projectId))
      .orderBy(desc(projectAssets.updatedAt))
      .all()
  }

  updateAsset(
    assetId: string,
    patch: Partial<{ outputPath: string | null; editLayers: unknown[]; widthPx: number; heightPx: number; fileSizeBytes: number }>,
  ): ProjectAssetRow | undefined {
    const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() }
    if (patch.outputPath !== undefined) updates.outputPath = patch.outputPath
    if (patch.editLayers !== undefined) updates.editLayersJson = JSON.stringify(patch.editLayers)
    if (patch.widthPx !== undefined) updates.widthPx = patch.widthPx
    if (patch.heightPx !== undefined) updates.heightPx = patch.heightPx
    if (patch.fileSizeBytes !== undefined) updates.fileSizeBytes = patch.fileSizeBytes

    return this.db.update(projectAssets).set(updates).where(eq(projectAssets.id, assetId)).returning().get()
  }

  removeAsset(assetId: string): boolean {
    const res = this.db.delete(projectAssets).where(eq(projectAssets.id, assetId)).run()
    return res.changes > 0
  }
}

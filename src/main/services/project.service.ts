import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { randomUUID } from 'crypto'
import {
  ProjectRepository,
  type ProjectAssetRow,
  type ProjectRow,
} from '../db/repositories/project.repository'

export interface ProjectRecoverySnapshot {
  projectId: string
  name: string
  description: string
  presetId?: string | null
  outputDir?: string | null
  dirty: boolean
  savedAt: string
}

export class ProjectService {
  private readonly recoveryDir: string

  constructor(recoveryBaseDir?: string) {
    this.recoveryDir = recoveryBaseDir ?? join(tmpdir(), 'formease-project-recovery')
    mkdirSync(this.recoveryDir, { recursive: true })
  }

  private getSnapshotPath(projectId: string): string {
    const safeId = projectId.replace(/[^a-zA-Z0-9_-]/g, '_')
    return join(this.recoveryDir, `${safeId}.recovery.json`)
  }

  private writeSnapshot(snapshot: ProjectRecoverySnapshot): void {
    mkdirSync(this.recoveryDir, { recursive: true })
    const target = this.getSnapshotPath(snapshot.projectId)
    const tmp = `${target}.tmp-${randomUUID()}`
    writeFileSync(tmp, JSON.stringify(snapshot, null, 2), 'utf-8')
    renameSync(tmp, target)
  }

  create(input: {
    name: string
    description?: string
    presetId?: string | null
    outputDir?: string | null
  }): ProjectRow {
    const repo = new ProjectRepository()
    return repo.create(input)
  }

  list(options: {
    status?: 'active' | 'completed' | 'archived'
    search?: string
    limit?: number
    offset?: number
  } = {}): { projects: ProjectRow[]; total: number } {
    const repo = new ProjectRepository()
    const res = repo.list({
      status: options.status,
      limit: options.limit ?? 100,
      offset: options.offset ?? 0,
    })
    if (options.search?.trim()) {
      const q = options.search.trim().toLowerCase()
      const filtered = res.projects.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q),
      )
      return { projects: filtered, total: filtered.length }
    }
    return res
  }

  get(id: string): { project: ProjectRow; assets: ProjectAssetRow[] } | null {
    const repo = new ProjectRepository()
    const project = repo.findById(id)
    if (!project) return null
    const assets = repo.listAssets(id)
    return { project, assets }
  }

  rename(id: string, name: string): ProjectRow {
    const trimmed = name.trim()
    if (!trimmed) throw new Error('Project name cannot be empty')
    const repo = new ProjectRepository()
    const updated = repo.update(id, { name: trimmed })
    if (!updated) throw new Error(`Project not found: ${id}`)
    return updated
  }

  save(
    id: string,
    patch: Partial<{
      name: string
      description: string
      status: 'active' | 'completed' | 'archived'
      presetId: string | null
      outputDir: string | null
    }>,
  ): ProjectRow {
    const repo = new ProjectRepository()
    const updated = repo.update(id, patch)
    if (!updated) throw new Error(`Project not found: ${id}`)
    this.markCleanClose(id)
    return updated
  }

  duplicate(id: string): { project: ProjectRow; assets: ProjectAssetRow[] } {
    const repo = new ProjectRepository()
    const source = repo.findById(id)
    if (!source) throw new Error(`Project not found: ${id}`)
    const assets = repo.listAssets(id)
    return repo.createWithAssets(
      {
        name: `${source.name} (Copy)`,
        description: source.description,
        applicationId: source.applicationId,
        presetId: source.presetId,
        status: 'active',
        outputDir: source.outputDir,
      },
      assets.map((a) => ({
        role: a.role,
        sourcePath: a.sourcePath,
        outputPath: a.outputPath,
        widthPx: a.widthPx,
        heightPx: a.heightPx,
        fileSizeBytes: a.fileSizeBytes,
        mimeType: a.mimeType,
      })),
    )
  }

  delete(id: string): boolean {
    const repo = new ProjectRepository()
    this.markCleanClose(id)
    return repo.softDelete(id)
  }

  autosave(input: {
    projectId: string
    name: string
    description?: string
    presetId?: string | null
    outputDir?: string | null
  }): ProjectRecoverySnapshot {
    const repo = new ProjectRepository()
    const existing = repo.findById(input.projectId)
    if (existing) {
      repo.update(input.projectId, {
        name: input.name.trim() || existing.name,
        description: input.description ?? existing.description,
        presetId: input.presetId ?? existing.presetId,
        outputDir: input.outputDir ?? existing.outputDir,
      })
    }
    const snapshot: ProjectRecoverySnapshot = {
      projectId: input.projectId,
      name: input.name.trim() || existing?.name || 'Untitled Project',
      description: input.description ?? existing?.description ?? '',
      presetId: input.presetId ?? existing?.presetId ?? null,
      outputDir: input.outputDir ?? existing?.outputDir ?? null,
      dirty: true,
      savedAt: new Date().toISOString(),
    }
    this.writeSnapshot(snapshot)
    return snapshot
  }

  markCleanClose(projectId: string): void {
    const path = this.getSnapshotPath(projectId)
    if (existsSync(path)) {
      try {
        unlinkSync(path)
      } catch {
        // Ignore
      }
    }
  }

  listRecoverable(): ProjectRecoverySnapshot[] {
    if (!existsSync(this.recoveryDir)) return []
    const files = readdirSync(this.recoveryDir).filter((f) => f.endsWith('.recovery.json'))
    const result: ProjectRecoverySnapshot[] = []
    for (const f of files) {
      try {
        const parsed = JSON.parse(
          readFileSync(join(this.recoveryDir, f), 'utf-8'),
        ) as ProjectRecoverySnapshot
        if (parsed.dirty) {
          result.push(parsed)
        }
      } catch {
        // Ignore corrupt recovery file
      }
    }
    return result
  }

  recoverProject(projectId: string): ProjectRow {
    const snapPath = this.getSnapshotPath(projectId)
    if (!existsSync(snapPath)) {
      throw new Error(`No recovery snapshot found for ${projectId}`)
    }
    const snap = JSON.parse(readFileSync(snapPath, 'utf-8')) as ProjectRecoverySnapshot
    const repo = new ProjectRepository()
    const existing = repo.findById(projectId)
    let project: ProjectRow
    if (existing) {
      project = repo.update(projectId, {
        name: snap.name,
        description: snap.description,
        presetId: snap.presetId ?? null,
        outputDir: snap.outputDir ?? null,
      })!
    } else {
      project = repo.create({
        name: snap.name,
        description: snap.description,
        presetId: snap.presetId ?? null,
        outputDir: snap.outputDir ?? null,
      })
    }
    this.markCleanClose(projectId)
    return project
  }

  discardRecovery(projectId: string): void {
    this.markCleanClose(projectId)
  }

  static clearTempCache(): { removedCount: number; freedBytes: number } {
    const tmp = tmpdir()
    let removedCount = 0
    let freedBytes = 0
    try {
      const entries = readdirSync(tmp, { withFileTypes: true })
      for (const entry of entries) {
        if (
          entry.name.startsWith('formease-') &&
          entry.name !== 'formease-project-recovery'
        ) {
          const full = join(tmp, entry.name)
          try {
            rmSync(full, { recursive: true, force: true })
            removedCount++
          } catch {
            // Ignore locked temp files
          }
        }
      }
    } catch {
      // Ignore
    }
    return { removedCount, freedBytes }
  }
}

export const projectService = new ProjectService()

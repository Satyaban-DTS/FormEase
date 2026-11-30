import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import {
  initDatabase,
  closeDatabase,
  getSqlite,
  backupDatabase,
  restoreDatabase,
} from '../../../src/main/db/connection'
import {
  ApplicationRepository,
  PresetRepository,
  ProjectRepository,
  ProcessingJobRepository,
  PhotoSheetRepository,
  OcrResultRepository,
  PrintHistoryRepository,
  SettingsRepository,
  RecentFilesRepository,
  PrivacyCleanupRepository,
} from '../../../src/main/db/repositories'

describe('Phase 2: SQLite + Drizzle Database & Repositories', () => {
  let tempDir: string
  let dbPath: string
  let backupDir: string

  beforeEach(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'formease-db-test-'))
    dbPath = join(tempDir, 'data', 'formease.db')
    backupDir = join(tempDir, 'backups')
    await initDatabase({
      dbPath,
      backupDir,
      migrationsFolder: join(process.cwd(), 'src/main/db/migrations'),
    })
  })

  afterEach(() => {
    closeDatabase()
    try {
      rmSync(tempDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
    } catch {
      // Ignore transient Windows Defender / OS lock on temp directory cleanup
    }
  })

  it('creates all 10 tables via Drizzle migrations and enforces foreign keys & WAL', () => {
    const sqlite = getSqlite()
    const tables = sqlite
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '__drizzle%' AND name NOT LIKE 'sqlite_%'`)
      .all() as { name: string }[]
    const tableNames = tables.map((t) => t.name).sort()

    expect(tableNames).toEqual([
      'applications',
      'ocr_results',
      'photo_sheets',
      'presets',
      'print_history',
      'processing_jobs',
      'project_assets',
      'projects',
      'recent_files',
      'settings',
    ])

    const fk = sqlite.pragma('foreign_keys', { simple: true })
    expect(fk).toBe(1)

    const journal = sqlite.pragma('journal_mode', { simple: true })
    expect(journal).toBe('wal')
  })

  it('supports CRUD for applications and presets with foreign-key linking', () => {
    const appRepo = new ApplicationRepository()
    const presetRepo = new PresetRepository()

    const app = appRepo.create({ name: 'India Passport', authority: 'MEA', category: 'passport' })
    expect(app.id).toBeTruthy()

    const preset = presetRepo.create({
      applicationId: app.id,
      name: 'Passport Photo 35x45mm',
      category: 'photo',
      spec: { widthMm: 35, heightMm: 45, dpi: 300, maxKb: 50 },
    })
    expect(preset.applicationId).toBe(app.id)
    expect(JSON.parse(preset.specJson)).toEqual({ widthMm: 35, heightMm: 45, dpi: 300, maxKb: 50 })

    const updated = presetRepo.update(preset.id, { name: 'Passport Photo 2x2in' })
    expect(updated?.name).toBe('Passport Photo 2x2in')

    expect(presetRepo.softDelete(preset.id)).toBe(true)
    expect(presetRepo.list()).toHaveLength(0)
  })

  it('supports projects & project_assets CRUD, transactions, and cascade delete', () => {
    const projectRepo = new ProjectRepository()

    const { project, assets } = projectRepo.createWithAssets(
      { name: 'UPSC 2027 Application', description: 'Photo and signature' },
      [
        { role: 'photo', sourcePath: 'C:/photos/me.jpg', widthPx: 413, heightPx: 531 },
        { role: 'signature', sourcePath: 'C:/photos/sig.png', widthPx: 300, heightPx: 100 },
      ],
    )

    expect(assets).toHaveLength(2)
    expect(projectRepo.listAssets(project.id)).toHaveLength(2)

    const updatedProject = projectRepo.update(project.id, { status: 'completed' })
    expect(updatedProject?.status).toBe('completed')

    // Hard delete should cascade to project_assets
    expect(projectRepo.hardDelete(project.id)).toBe(true)
    expect(projectRepo.listAssets(project.id)).toHaveLength(0)
  })

  it('rolls back transactions on foreign-key violation', () => {
    const projectRepo = new ProjectRepository()
    expect(() =>
      projectRepo.addAsset({
        projectId: 'non-existent-project-id',
        role: 'photo',
        sourcePath: 'C:/photos/a.jpg',
      }),
    ).toThrow()
  })

  it('supports processing_jobs, photo_sheets, print_history, settings, and recent_files', () => {
    const projectRepo = new ProjectRepository()
    const jobRepo = new ProcessingJobRepository()
    const sheetRepo = new PhotoSheetRepository()
    const printRepo = new PrintHistoryRepository()
    const settingsRepo = new SettingsRepository()
    const recentRepo = new RecentFilesRepository()

    const project = projectRepo.create({ name: 'Test Project' })

    // processing_jobs
    const job = jobRepo.create({ projectId: project.id, jobType: 'batch', totalItems: 10 })
    const running = jobRepo.updateProgress(job.id, { status: 'running', completedItems: 5 })
    expect(running?.status).toBe('running')
    expect(running?.completedItems).toBe(5)

    // photo_sheets
    const sheet = sheetRepo.create({ projectId: project.id, name: 'A4 Sheet 1', rows: 4, columns: 3 })
    expect(sheet.pageSize).toBe('A4')
    expect(sheetRepo.update(sheet.id, { rows: 5 })?.rows).toBe(5)

    // print_history
    const printEntry = printRepo.record({ projectId: project.id, filePath: 'C:/out/sheet.pdf', copies: 2 })
    expect(printEntry.copies).toBe(2)
    expect(printRepo.list()).toHaveLength(1)

    // settings
    settingsRepo.set('app.theme', 'dark')
    settingsRepo.set('app.defaultDpi', 300)
    expect(settingsRepo.get('app.theme')).toBe('dark')
    expect(settingsRepo.getAll()).toEqual({ 'app.theme': 'dark', 'app.defaultDpi': 300 })

    // recent_files upsert (unique filePath)
    recentRepo.upsert({ filePath: 'C:/img/a.jpg', fileName: 'a.jpg', module: 'resize' })
    recentRepo.upsert({ filePath: 'C:/img/a.jpg', fileName: 'a.jpg', module: 'compress' })
    const recents = recentRepo.list()
    expect(recents).toHaveLength(1)
    expect(recents[0].module).toBe('compress')
  })

  it('enforces OCR privacy defaults and cleans up local history atomically', () => {
    const ocrRepo = new OcrResultRepository()
    const recentRepo = new RecentFilesRepository()
    const printRepo = new PrintHistoryRepository()
    const jobRepo = new ProcessingJobRepository()
    const privacyRepo = new PrivacyCleanupRepository()

    // Default OCR record does NOT persist extractedText
    const ocr = ocrRepo.create({
      sourcePath: 'C:/scans/doc.png',
      languages: 'eng+hin',
      characterCount: 120,
      confidence: 94.5,
    })
    expect(ocr.extractedText).toBeNull()

    // Expired OCR record is purged
    ocrRepo.create({
      sourcePath: 'C:/scans/old.png',
      expiresAt: '2000-01-01T00:00:00.000Z',
    })
    expect(ocrRepo.purgeExpired()).toBe(1)

    recentRepo.upsert({ filePath: 'C:/a.jpg', fileName: 'a.jpg' })
    printRepo.record({ filePath: 'C:/a.pdf' })
    jobRepo.create({ jobType: 'ocr' })

    const cleaned = privacyRepo.cleanupLocalHistory({
      recentFiles: true,
      printHistory: true,
      ocrResults: true,
      processingJobs: true,
    })

    expect(cleaned).toEqual({
      recentFilesRemoved: 1,
      printHistoryRemoved: 1,
      ocrResultsRemoved: 1,
      processingJobsRemoved: 1,
    })
  })

  it('survives close and reopen (persistence across application restart)', async () => {
    const projectRepo = new ProjectRepository()
    const settingsRepo = new SettingsRepository()

    const created = projectRepo.create({ name: 'Persistent Project' })
    settingsRepo.set('app.language', 'hi')

    // Simulate app quit & restart
    closeDatabase()
    await initDatabase({
      dbPath,
      backupDir,
      migrationsFolder: join(process.cwd(), 'src/main/db/migrations'),
    })

    const projectRepoAfter = new ProjectRepository()
    const settingsRepoAfter = new SettingsRepository()

    expect(projectRepoAfter.findById(created.id)?.name).toBe('Persistent Project')
    expect(settingsRepoAfter.get('app.language')).toBe('hi')
  })

  it('backs up and restores database cleanly', async () => {
    const projectRepo = new ProjectRepository()
    const p1 = projectRepo.create({ name: 'Before Backup' })

    const { backupPath, sizeBytes } = await backupDatabase()
    expect(existsSync(backupPath)).toBe(true)
    expect(sizeBytes).toBeGreaterThan(0)

    // Mutate after backup
    const p2 = projectRepo.create({ name: 'After Backup' })
    expect(projectRepo.list().total).toBe(2)

    // Restore to backup state
    await restoreDatabase(backupPath)

    const repoAfterRestore = new ProjectRepository()
    expect(repoAfterRestore.findById(p1.id)?.name).toBe('Before Backup')
    expect(repoAfterRestore.findById(p2.id)).toBeUndefined()
  })

  it('recovers from a corrupt database file using the latest valid backup', async () => {
    const projectRepo = new ProjectRepository()
    const p1 = projectRepo.create({ name: 'Recovered Project' })
    await backupDatabase()

    // Simulate corruption
    closeDatabase()
    writeFileSync(dbPath, 'NOT A VALID SQLITE DATABASE')

    await initDatabase({
      dbPath,
      backupDir,
      migrationsFolder: join(process.cwd(), 'src/main/db/migrations'),
    })

    const recoveredRepo = new ProjectRepository()
    expect(recoveredRepo.findById(p1.id)?.name).toBe('Recovered Project')
  })
})

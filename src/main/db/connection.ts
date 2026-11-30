import Database from 'better-sqlite3'
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { existsSync, mkdirSync, copyFileSync, unlinkSync, readdirSync, statSync } from 'fs'
import { join, dirname } from 'path'
import * as schema from './schema'

export type AppDatabase = BetterSQLite3Database<typeof schema>

export interface DbInitOptions {
  dbPath?: string
  migrationsFolder?: string
  backupDir?: string
  enableWal?: boolean
  logger?: {
    info: (msg: string, ...args: unknown[]) => void
    warn: (msg: string, ...args: unknown[]) => void
    error: (msg: string, ...args: unknown[]) => void
  }
}

const defaultLogger = {
  info: (msg: string, ...args: unknown[]) => console.info(`[db] ${msg}`, ...args),
  warn: (msg: string, ...args: unknown[]) => console.warn(`[db] ${msg}`, ...args),
  error: (msg: string, ...args: unknown[]) => console.error(`[db] ${msg}`, ...args),
}

let sqliteInstance: Database.Database | null = null
let drizzleInstance: AppDatabase | null = null
let currentDbPath: string | null = null
let currentMigrationsFolder: string | null = null
let currentBackupDir: string | null = null
let currentLogger = defaultLogger

function resolveDefaultPaths(): { dbPath: string; backupDir: string } {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { app } = require('electron') as typeof import('electron')
    const userData = app.getPath('userData')
    return {
      dbPath: join(userData, 'data', 'formease.db'),
      backupDir: join(userData, 'backups'),
    }
  } catch {
    return {
      dbPath: join(process.cwd(), 'data', 'formease.db'),
      backupDir: join(process.cwd(), 'backups'),
    }
  }
}

function resolveMigrationsFolder(explicit?: string): string {
  if (explicit && existsSync(explicit)) return explicit
  const candidates = [
    join(__dirname, 'migrations'),
    join(__dirname, '../db/migrations'),
    join(process.cwd(), 'src/main/db/migrations'),
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  throw new Error(`Migrations folder not found. Checked: ${candidates.join(', ')}`)
}

function isNetworkPath(filePath: string): boolean {
  return filePath.startsWith('\\\\') || filePath.startsWith('//')
}

function removeWalFiles(dbPath: string): void {
  for (const suffix of ['-wal', '-shm']) {
    const walFile = `${dbPath}${suffix}`
    if (existsSync(walFile)) {
      try {
        unlinkSync(walFile)
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

function verifyIntegrity(db: Database.Database): boolean {
  try {
    const row = db.pragma('integrity_check', { simple: true }) as string
    return row === 'ok'
  } catch {
    return false
  }
}

function findLatestValidBackup(backupDir: string): string | null {
  if (!existsSync(backupDir)) return null
  const files = readdirSync(backupDir)
    .filter((f) => f.endsWith('.db'))
    .map((f) => ({
      path: join(backupDir, f),
      mtime: statSync(join(backupDir, f)).mtimeMs,
    }))
    .sort((a, b) => b.mtime - a.mtime)

  for (const file of files) {
    let testDb: Database.Database | null = null
    try {
      testDb = new Database(file.path, { readonly: true })
      if (verifyIntegrity(testDb)) {
        return file.path
      }
    } catch {
      // Skip invalid backup
    } finally {
      testDb?.close()
    }
  }
  return null
}

function configurePragmas(db: Database.Database, dbPath: string, enableWal: boolean): void {
  db.pragma('foreign_keys = ON')
  db.pragma('synchronous = NORMAL')
  db.pragma('cache_size = -16000')

  const shouldUseWal = enableWal && dbPath !== ':memory:' && !isNetworkPath(dbPath)
  if (shouldUseWal) {
    try {
      db.pragma('journal_mode = WAL')
    } catch (err) {
      currentLogger.warn('Failed to enable WAL mode, falling back to default journal mode', err)
    }
  }
}

export async function initDatabase(options: DbInitOptions = {}): Promise<AppDatabase> {
  if (drizzleInstance && sqliteInstance) {
    return drizzleInstance
  }

  const defaults = resolveDefaultPaths()
  const dbPath = options.dbPath ?? defaults.dbPath
  const backupDir = options.backupDir ?? defaults.backupDir
  const migrationsFolder = resolveMigrationsFolder(options.migrationsFolder)
  const enableWal = options.enableWal ?? true
  currentLogger = options.logger ?? defaultLogger

  if (dbPath !== ':memory:') {
    const dataDir = dirname(dbPath)
    if (!existsSync(dataDir)) {
      mkdirSync(dataDir, { recursive: true })
    }
    if (!existsSync(backupDir)) {
      mkdirSync(backupDir, { recursive: true })
    }
  }

  currentDbPath = dbPath
  currentMigrationsFolder = migrationsFolder
  currentBackupDir = backupDir

  let sqlite: Database.Database
  try {
    sqlite = new Database(dbPath)
    if (dbPath !== ':memory:' && !verifyIntegrity(sqlite)) {
      throw new Error('SQLite integrity_check failed')
    }
  } catch (err) {
    currentLogger.error('Database open or integrity check failed, attempting recovery', err)
    if (dbPath !== ':memory:' && existsSync(dbPath)) {
      const corruptCopy = `${dbPath}.corrupt-${Date.now()}`
      try {
        copyFileSync(dbPath, corruptCopy)
        removeWalFiles(dbPath)
        try {
          unlinkSync(dbPath)
        } catch {
          // On Windows, if unlink is transiently EBUSY, copyFileSync below will overwrite in place
        }
      } catch (moveErr) {
        currentLogger.error('Failed to quarantine corrupt database', moveErr)
      }

      const backup = findLatestValidBackup(backupDir)
      if (backup) {
        currentLogger.warn(`Recovering database from backup: ${backup}`)
        copyFileSync(backup, dbPath)
      }
    }
    sqlite = new Database(dbPath)
  }

  configurePragmas(sqlite, dbPath, enableWal)

  // Upgrade guard: if a pre-Drizzle Phase 1 DB (or partial migration without presets) exists, reset cleanly after backing it up
  try {
    const hasPresetsTable = sqlite
      .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='presets'`)
      .get()
    const hasLegacyProjects = sqlite
      .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='projects'`)
      .get()
    if (!hasPresetsTable && hasLegacyProjects && dbPath !== ':memory:') {
      currentLogger.warn('Detected legacy pre-migration database; backing up and recreating for Drizzle migrations')
      const legacyBackup = `${dbPath}.legacy-${Date.now()}`
      sqlite.close()
      copyFileSync(dbPath, legacyBackup)
      try {
        unlinkSync(dbPath)
      } catch {
        // Ignore transient lock
      }
      removeWalFiles(dbPath)
      sqlite = new Database(dbPath)
      configurePragmas(sqlite, dbPath, enableWal)
    }
  } catch (err) {
    currentLogger.warn('Legacy DB check warning', err)
  }

  const db = drizzle(sqlite, { schema })
  migrate(db, { migrationsFolder })

  // Privacy: purge expired ephemeral OCR records on startup
  try {
    sqlite
      .prepare(`DELETE FROM ocr_results WHERE expires_at IS NOT NULL AND expires_at < datetime('now')`)
      .run()
  } catch {
    // Ignore if table empty or not yet populated
  }

  sqliteInstance = sqlite
  drizzleInstance = db
  currentLogger.info(`Database initialized at ${dbPath}`)
  return db
}

export function getDatabase(): AppDatabase {
  if (!drizzleInstance) {
    throw new Error('Database not initialized. Call initDatabase() first.')
  }
  return drizzleInstance
}

export function getSqlite(): Database.Database {
  if (!sqliteInstance) {
    throw new Error('SQLite instance not initialized. Call initDatabase() first.')
  }
  return sqliteInstance
}

export function closeDatabase(): void {
  if (sqliteInstance) {
    try {
      sqliteInstance.close()
    } catch (err) {
      currentLogger.error('Error closing database', err)
    }
    sqliteInstance = null
    drizzleInstance = null
  }
}

export async function backupDatabase(
  destPath?: string,
): Promise<{ backupPath: string; sizeBytes: number }> {
  const sqlite = getSqlite()
  const backupDir = currentBackupDir ?? resolveDefaultPaths().backupDir

  if (!existsSync(backupDir)) {
    mkdirSync(backupDir, { recursive: true })
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
  const targetPath = destPath ?? join(backupDir, `formease-backup-${timestamp}.db`)
  const targetDir = dirname(targetPath)
  if (!existsSync(targetDir)) {
    mkdirSync(targetDir, { recursive: true })
  }

  await sqlite.backup(targetPath)

  const verifyDb = new Database(targetPath, { readonly: true })
  try {
    if (!verifyIntegrity(verifyDb)) {
      throw new Error('Backup integrity check failed')
    }
  } finally {
    verifyDb.close()
  }

  if (!destPath && existsSync(backupDir)) {
    const backups = readdirSync(backupDir)
      .filter((f) => f.startsWith('formease-backup-') && f.endsWith('.db'))
      .map((f) => ({
        path: join(backupDir, f),
        mtime: statSync(join(backupDir, f)).mtimeMs,
      }))
      .sort((a, b) => b.mtime - a.mtime)

    for (const old of backups.slice(7)) {
      try {
        unlinkSync(old.path)
      } catch {
        // Ignore rotation cleanup error
      }
    }
  }

  const sizeBytes = statSync(targetPath).size
  currentLogger.info(`Database backed up to ${targetPath} (${sizeBytes} bytes)`)
  return { backupPath: targetPath, sizeBytes }
}

export async function restoreDatabase(backupPath: string): Promise<AppDatabase> {
  if (!existsSync(backupPath)) {
    throw new Error(`Backup file not found: ${backupPath}`)
  }
  if (!currentDbPath || currentDbPath === ':memory:') {
    throw new Error('Cannot restore into an in-memory database')
  }

  const checkDb = new Database(backupPath, { readonly: true })
  try {
    if (!verifyIntegrity(checkDb)) {
      throw new Error('Backup file failed SQLite integrity check')
    }
  } finally {
    checkDb.close()
  }

  if (sqliteInstance) {
    try {
      const backupDir = currentBackupDir ?? resolveDefaultPaths().backupDir
      if (!existsSync(backupDir)) mkdirSync(backupDir, { recursive: true })
      await sqliteInstance.backup(join(backupDir, `pre-restore-${Date.now()}.db`))
    } catch (err) {
      currentLogger.warn('Could not create pre-restore safety backup', err)
    }
  }

  const targetDbPath = currentDbPath
  const migrationsFolder = currentMigrationsFolder ?? resolveMigrationsFolder()
  const backupDir = currentBackupDir ?? resolveDefaultPaths().backupDir

  closeDatabase()
  removeWalFiles(targetDbPath)
  copyFileSync(backupPath, targetDbPath)

  return initDatabase({
    dbPath: targetDbPath,
    migrationsFolder,
    backupDir,
    logger: currentLogger,
  })
}

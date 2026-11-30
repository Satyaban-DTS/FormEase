import { getDatabase, type AppDatabase } from '../connection'

export function withTransaction<T>(
  fn: (tx: Parameters<Parameters<AppDatabase['transaction']>[0]>[0]) => T,
  db: AppDatabase = getDatabase(),
): T {
  return db.transaction(fn)
}

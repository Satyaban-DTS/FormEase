import { lt } from 'drizzle-orm'
import { getDatabase, type AppDatabase } from '../connection'
import { recentFiles, printHistory, ocrResults, processingJobs } from '../schema'

export interface HistoryCleanupOptions {
  recentFiles?: boolean
  printHistory?: boolean
  ocrResults?: boolean
  processingJobs?: boolean
  /** If provided, only delete records older than N days; otherwise delete all selected */
  olderThanDays?: number
}

export interface HistoryCleanupResult {
  recentFilesRemoved: number
  printHistoryRemoved: number
  ocrResultsRemoved: number
  processingJobsRemoved: number
}

export class PrivacyCleanupRepository {
  constructor(private readonly db: AppDatabase = getDatabase()) {}

  cleanupLocalHistory(options: HistoryCleanupOptions): HistoryCleanupResult {
    const cutoff =
      options.olderThanDays !== undefined
        ? new Date(Date.now() - options.olderThanDays * 86_400_000).toISOString()
        : null

    return this.db.transaction((tx) => {
      let recentFilesRemoved = 0
      let printHistoryRemoved = 0
      let ocrResultsRemoved = 0
      let processingJobsRemoved = 0

      if (options.recentFiles) {
        const res = cutoff
          ? tx.delete(recentFiles).where(lt(recentFiles.lastOpenedAt, cutoff)).run()
          : tx.delete(recentFiles).run()
        recentFilesRemoved = res.changes
      }

      if (options.printHistory) {
        const res = cutoff
          ? tx.delete(printHistory).where(lt(printHistory.printedAt, cutoff)).run()
          : tx.delete(printHistory).run()
        printHistoryRemoved = res.changes
      }

      if (options.ocrResults) {
        const res = cutoff
          ? tx.delete(ocrResults).where(lt(ocrResults.createdAt, cutoff)).run()
          : tx.delete(ocrResults).run()
        ocrResultsRemoved = res.changes
      }

      if (options.processingJobs) {
        const res = cutoff
          ? tx.delete(processingJobs).where(lt(processingJobs.createdAt, cutoff)).run()
          : tx.delete(processingJobs).run()
        processingJobsRemoved = res.changes
      }

      return {
        recentFilesRemoved,
        printHistoryRemoved,
        ocrResultsRemoved,
        processingJobsRemoved,
      }
    })
  }
}

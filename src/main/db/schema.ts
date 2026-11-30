import { sqliteTable, text, integer, real, index } from 'drizzle-orm/sqlite-core'
import { randomUUID } from 'crypto'

const nowIso = () => new Date().toISOString()

// 1. applications — Target portals / forms (e.g. India Passport, UPSC, SSC)
export const applications = sqliteTable(
  'applications',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    name: text('name').notNull(),
    authority: text('authority').notNull().default(''),
    category: text('category').notNull().default('general'),
    country: text('country').notNull().default('IN'),
    description: text('description').notNull().default(''),
    isBuiltin: integer('is_builtin', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull().$defaultFn(nowIso),
    updatedAt: text('updated_at').notNull().$defaultFn(nowIso),
    deletedAt: text('deleted_at'),
  },
  (table) => [
    index('idx_applications_category').on(table.category),
  ],
)

// 2. presets — Document/photo specification presets linked to an application
export const presets = sqliteTable(
  'presets',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    applicationId: text('application_id').references(() => applications.id, {
      onDelete: 'set null',
    }),
    name: text('name').notNull(),
    category: text('category').notNull().default('photo'), // photo | signature | document | pdf | sheet
    specJson: text('spec_json').notNull(), // JSON specification (dimensions, DPI, maxKb, format)
    isBuiltin: integer('is_builtin', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull().$defaultFn(nowIso),
    updatedAt: text('updated_at').notNull().$defaultFn(nowIso),
    deletedAt: text('deleted_at'),
  },
  (table) => [
    index('idx_presets_app').on(table.applicationId),
    index('idx_presets_category').on(table.category),
  ],
)

// 3. projects — User workspaces for preparing a form submission
export const projects = sqliteTable(
  'projects',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    applicationId: text('application_id').references(() => applications.id, {
      onDelete: 'set null',
    }),
    presetId: text('preset_id').references(() => presets.id, {
      onDelete: 'set null',
    }),
    status: text('status', { enum: ['active', 'completed', 'archived'] })
      .notNull()
      .default('active'),
    outputDir: text('output_dir'),
    createdAt: text('created_at').notNull().$defaultFn(nowIso),
    updatedAt: text('updated_at').notNull().$defaultFn(nowIso),
    deletedAt: text('deleted_at'),
  },
  (table) => [
    index('idx_projects_status').on(table.status),
    index('idx_projects_updated').on(table.updatedAt),
  ],
)

// 4. project_assets — File path references & non-destructive edit stacks (NO image binaries)
export const projectAssets = sqliteTable(
  'project_assets',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    role: text('role', { enum: ['photo', 'signature', 'document', 'output'] }).notNull(),
    sourcePath: text('source_path').notNull(),
    outputPath: text('output_path'),
    editLayersJson: text('edit_layers_json').notNull().default('[]'),
    widthPx: integer('width_px'),
    heightPx: integer('height_px'),
    fileSizeBytes: integer('file_size_bytes'),
    mimeType: text('mime_type'),
    createdAt: text('created_at').notNull().$defaultFn(nowIso),
    updatedAt: text('updated_at').notNull().$defaultFn(nowIso),
  },
  (table) => [
    index('idx_project_assets_project').on(table.projectId),
  ],
)

// 5. processing_jobs — Background/batch processing job records
export const processingJobs = sqliteTable(
  'processing_jobs',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    projectId: text('project_id').references(() => projects.id, { onDelete: 'set null' }),
    jobType: text('job_type', {
      enum: ['resize', 'compress', 'crop', 'border', 'signature', 'pdf', 'ocr', 'batch', 'sheet'],
    }).notNull(),
    status: text('status', {
      enum: ['pending', 'running', 'completed', 'failed', 'cancelled'],
    })
      .notNull()
      .default('pending'),
    totalItems: integer('total_items').notNull().default(1),
    completedItems: integer('completed_items').notNull().default(0),
    failedItems: integer('failed_items').notNull().default(0),
    paramsJson: text('params_json').notNull().default('{}'),
    errorMessage: text('error_message'),
    startedAt: text('started_at'),
    completedAt: text('completed_at'),
    createdAt: text('created_at').notNull().$defaultFn(nowIso),
  },
  (table) => [
    index('idx_processing_jobs_project').on(table.projectId),
    index('idx_processing_jobs_status').on(table.status),
  ],
)

// 6. photo_sheets — A4 / custom photo sheet layouts
export const photoSheets = sqliteTable(
  'photo_sheets',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    projectId: text('project_id').references(() => projects.id, { onDelete: 'set null' }),
    assetId: text('asset_id').references(() => projectAssets.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    pageSize: text('page_size').notNull().default('A4'),
    rows: integer('rows').notNull().default(4),
    columns: integer('columns').notNull().default(3),
    spacingMm: real('spacing_mm').notNull().default(2),
    marginMm: real('margin_mm').notNull().default(10),
    dpi: integer('dpi').notNull().default(300),
    outputPath: text('output_path'),
    createdAt: text('created_at').notNull().$defaultFn(nowIso),
    updatedAt: text('updated_at').notNull().$defaultFn(nowIso),
  },
  (table) => [
    index('idx_photo_sheets_project').on(table.projectId),
  ],
)

// 7. ocr_results — Privacy-conscious OCR metadata (text not persisted unless explicitly opted in)
export const ocrResults = sqliteTable(
  'ocr_results',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    projectId: text('project_id').references(() => projects.id, { onDelete: 'set null' }),
    sourcePath: text('source_path').notNull(),
    languages: text('languages').notNull().default('eng'),
    characterCount: integer('character_count').notNull().default(0),
    confidence: real('confidence').notNull().default(0),
    outputPath: text('output_path'),
    // Privacy: extractedText is null by default; only stored if user explicitly saves
    extractedText: text('extracted_text'),
    expiresAt: text('expires_at'),
    createdAt: text('created_at').notNull().$defaultFn(nowIso),
  },
  (table) => [
    index('idx_ocr_results_project').on(table.projectId),
    index('idx_ocr_results_expires').on(table.expiresAt),
  ],
)

// 8. print_history — Local print job log
export const printHistory = sqliteTable(
  'print_history',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    projectId: text('project_id').references(() => projects.id, { onDelete: 'set null' }),
    filePath: text('file_path').notNull(),
    paperSize: text('paper_size').notNull().default('A4'),
    orientation: text('orientation', { enum: ['portrait', 'landscape'] })
      .notNull()
      .default('portrait'),
    copies: integer('copies').notNull().default(1),
    status: text('status', { enum: ['sent', 'failed', 'cancelled'] })
      .notNull()
      .default('sent'),
    printedAt: text('printed_at').notNull().$defaultFn(nowIso),
  },
  (table) => [
    index('idx_print_history_project').on(table.projectId),
    index('idx_print_history_printed').on(table.printedAt),
  ],
)

// 9. settings — Key-value preferences
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: text('updated_at').notNull().$defaultFn(nowIso),
})

// 10. recent_files — Recently opened local file paths
export const recentFiles = sqliteTable(
  'recent_files',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    filePath: text('file_path').notNull().unique(),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type'),
    module: text('module').notNull().default('general'),
    lastOpenedAt: text('last_opened_at').notNull().$defaultFn(nowIso),
  },
  (table) => [
    index('idx_recent_files_opened').on(table.lastOpenedAt),
  ],
)

# FormEase — Database Schema

> **Version:** 1.0.0  
> **Status:** Draft — Awaiting Approval  
> **Date:** 2026-11-26  
> **Engine:** SQLite (better-sqlite3 v13.x) + Drizzle ORM v0.45.x

---

## 1. Design Principles

1. **Local-only**: The database lives in `app.getPath('userData')/formease.db`. It is never synced or transmitted.
2. **Non-destructive**: Source file paths are stored as references; source files are never modified.
3. **Migrations**: All schema changes via numbered Drizzle migration files. No `CREATE TABLE IF NOT EXISTS` in application code.
4. **WAL mode**: `PRAGMA journal_mode = WAL` for concurrent reads and crash safety.
5. **Foreign keys**: `PRAGMA foreign_keys = ON` enforced at connection init.
6. **Soft deletes**: Most records use `deleted_at` rather than hard DELETE, allowing undo/restore.
7. **JSON columns**: Complex, variable-schema data (edit layers, pipeline definitions, preset specs) stored as `TEXT` with `JSON.stringify/parse` and Zod validation on read.

---

## 2. Entity-Relationship Diagram

```mermaid
erDiagram
    projects ||--o{ project_files : "contains"
    projects ||--o{ export_records : "generates"
    projects }o--o| presets : "uses"

    presets ||--o{ preset_specs : "defines"

    project_files ||--o{ export_records : "exported as"

    settings {
        TEXT key PK
        TEXT value
        TEXT updated_at
    }

    projects {
        TEXT id PK
        TEXT name
        TEXT description
        TEXT preset_id FK
        TEXT status
        TEXT created_at
        TEXT updated_at
        TEXT deleted_at
    }

    project_files {
        TEXT id PK
        TEXT project_id FK
        TEXT file_role
        TEXT source_path
        TEXT output_path
        TEXT edit_layers
        INTEGER width_px
        INTEGER height_px
        INTEGER file_size_bytes
        TEXT mime_type
        TEXT created_at
        TEXT updated_at
    }

    presets {
        TEXT id PK
        TEXT name
        TEXT category
        TEXT description
        INTEGER is_builtin
        TEXT created_at
        TEXT updated_at
        TEXT deleted_at
    }

    preset_specs {
        TEXT id PK
        TEXT preset_id FK
        TEXT spec_type
        TEXT spec_data
    }

    export_records {
        TEXT id PK
        TEXT project_id FK
        TEXT file_id FK
        TEXT output_path
        TEXT preset_id FK
        TEXT export_format
        INTEGER output_size_bytes
        TEXT exported_at
    }
```

---

## 3. Table Definitions (Drizzle Schema)

### 3.1 `settings`

Stores application-level key/value preferences.

```typescript
export const settings = sqliteTable('settings', {
  key:        text('key').primaryKey(),
  value:      text('value').notNull(),
  updatedAt:  text('updated_at').notNull().$defaultFn(() => new Date().toISOString()),
});
```

**Sample rows:**

| key | value |
|---|---|
| `app.theme` | `"dark"` |
| `app.language` | `"hi"` |
| `app.defaultOutputDir` | `"C:\\Users\\User\\Documents\\FormEase"` |
| `app.defaultDpi` | `300` |
| `image.minQuality` | `60` |

---

### 3.2 `projects`

Top-level project workspace.

```typescript
export const projects = sqliteTable('projects', {
  id:          text('id').primaryKey().$defaultFn(() => createId()),
  name:        text('name').notNull(),
  description: text('description').default(''),
  presetId:    text('preset_id').references(() => presets.id, { onDelete: 'set null' }),
  status:      text('status', { enum: ['active', 'completed', 'archived'] }).default('active').notNull(),
  createdAt:   text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
  updatedAt:   text('updated_at').notNull().$defaultFn(() => new Date().toISOString()),
  deletedAt:   text('deleted_at'),  // soft delete
});
```

**Indexes:**
```sql
CREATE INDEX idx_projects_status ON projects(status) WHERE deleted_at IS NULL;
CREATE INDEX idx_projects_updated ON projects(updated_at DESC) WHERE deleted_at IS NULL;
```

---

### 3.3 `project_files`

Individual files within a project (source photo, signature, documents).

```typescript
export const projectFiles = sqliteTable('project_files', {
  id:            text('id').primaryKey().$defaultFn(() => createId()),
  projectId:     text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  fileRole:      text('file_role', {
                   enum: ['photo', 'signature', 'document', 'output', 'thumbnail']
                 }).notNull(),
  sourcePath:    text('source_path').notNull(),   // absolute path to original file
  outputPath:    text('output_path'),              // null until exported
  editLayers:    text('edit_layers').default('[]'), // JSON: EditLayer[]
  widthPx:       integer('width_px'),
  heightPx:      integer('height_px'),
  fileSizeBytes: integer('file_size_bytes'),
  mimeType:      text('mime_type'),
  createdAt:     text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
  updatedAt:     text('updated_at').notNull().$defaultFn(() => new Date().toISOString()),
});
```

**`edit_layers` JSON Schema:**

```typescript
// Stored as JSON string in edit_layers column
type EditLayer =
  | { type: 'resize';    order: number; params: ResizeParams }
  | { type: 'crop';      order: number; params: CropParams }
  | { type: 'compress';  order: number; params: CompressParams }
  | { type: 'border';    order: number; params: BorderParams }
  | { type: 'textOverlay'; order: number; params: TextOverlayParams }
  | { type: 'backgroundReplace'; order: number; params: BackgroundParams };

type ResizeParams = {
  widthPx: number;
  heightPx: number;
  resampleAlgorithm: 'lanczos3' | 'mitchell' | 'bicubic' | 'nearest';
  dpi: number;
};

type CropParams = {
  left: number; top: number; width: number; height: number; // pixels
};

type CompressParams = {
  format: 'jpeg' | 'png' | 'webp';
  quality?: number;         // jpeg/webp
  zlibLevel?: number;       // png
  targetKb?: number;        // target-size mode
};
```

**Indexes:**
```sql
CREATE INDEX idx_project_files_project ON project_files(project_id);
CREATE INDEX idx_project_files_role ON project_files(project_id, file_role);
```

---

### 3.4 `presets`

Named specification bundles for application portals.

```typescript
export const presets = sqliteTable('presets', {
  id:          text('id').primaryKey().$defaultFn(() => createId()),
  name:        text('name').notNull(),
  category:    text('category').notNull(), // 'passport', 'exam', 'visa', 'university', 'custom'
  description: text('description').default(''),
  isBuiltin:   integer('is_builtin', { mode: 'boolean' }).default(false).notNull(),
  createdAt:   text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
  updatedAt:   text('updated_at').notNull().$defaultFn(() => new Date().toISOString()),
  deletedAt:   text('deleted_at'), // soft delete; built-in presets use this for "overridden"
});
```

**Indexes:**
```sql
CREATE INDEX idx_presets_category ON presets(category) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX idx_presets_name ON presets(name) WHERE deleted_at IS NULL;
```

---

### 3.5 `preset_specs`

Typed specification items for a preset (one row per spec type).

```typescript
export const presetSpecs = sqliteTable('preset_specs', {
  id:        text('id').primaryKey().$defaultFn(() => createId()),
  presetId:  text('preset_id').notNull().references(() => presets.id, { onDelete: 'cascade' }),
  specType:  text('spec_type', {
               enum: ['photo', 'signature', 'document', 'pdf', 'export']
             }).notNull(),
  specData:  text('spec_data').notNull(), // JSON: spec-type-specific object
});
```

**`specData` JSON Shapes:**

```typescript
// specType: 'photo'
type PhotoSpec = {
  widthMm?: number;    heightMm?: number;
  widthPx?: number;    heightPx?: number;
  dpi: number;
  maxKb: number;
  minKb?: number;
  format: ('jpeg' | 'png' | 'webp')[];
  backgroundColour?: string; // hex e.g. '#FFFFFF'
  aspectRatio?: string;      // e.g. '35:45'
};

// specType: 'signature'
type SignatureSpec = {
  widthPx: number;  heightPx: number;
  maxKb: number;
  format: ('jpeg' | 'png')[];
  backgroundColour?: string;
};

// specType: 'pdf'
type PdfSpec = {
  maxKb: number;
  maxPages?: number;
  pdfA?: boolean;
  passwordAllowed?: boolean;
};
```

**Indexes:**
```sql
CREATE INDEX idx_preset_specs_preset ON preset_specs(preset_id);
```

---

### 3.6 `export_records`

Audit trail of every file export.

```typescript
export const exportRecords = sqliteTable('export_records', {
  id:              text('id').primaryKey().$defaultFn(() => createId()),
  projectId:       text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  fileId:          text('file_id').references(() => projectFiles.id, { onDelete: 'set null' }),
  outputPath:      text('output_path').notNull(),
  presetId:        text('preset_id').references(() => presets.id, { onDelete: 'set null' }),
  exportFormat:    text('export_format').notNull(), // 'jpeg', 'png', 'webp', 'pdf'
  outputSizeBytes: integer('output_size_bytes'),
  exportedAt:      text('exported_at').notNull().$defaultFn(() => new Date().toISOString()),
});
```

**Indexes:**
```sql
CREATE INDEX idx_export_records_project ON export_records(project_id);
CREATE INDEX idx_export_records_exported ON export_records(exported_at DESC);
```

---

## 4. Migrations Strategy

### 4.1 Migration File Naming
```
src/main/db/migrations/
  0001_initial_schema.sql
  0002_add_export_records.sql
  0003_add_preset_description.sql
  ...
```

### 4.2 Migration Runner

```typescript
// src/main/db/connection.ts
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import Database from 'better-sqlite3';
import path from 'path';
import { app } from 'electron';

export function initDatabase(): ReturnType<typeof drizzle> {
  const dbPath = path.join(app.getPath('userData'), 'formease.db');
  const sqlite = new Database(dbPath);
  
  // Safety pragmas
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('synchronous = NORMAL');
  sqlite.pragma('cache_size = -32000');  // 32 MB page cache
  
  const db = drizzle(sqlite);
  
  migrate(db, {
    migrationsFolder: path.join(__dirname, 'migrations'),
  });
  
  return db;
}
```

### 4.3 Drizzle Kit Config

```typescript
// drizzle.config.ts
import { defineConfig } from 'drizzle-kit';
export default defineConfig({
  schema: './src/main/db/schema.ts',
  out: './src/main/db/migrations',
  dialect: 'sqlite',
  dbCredentials: { url: './dev.db' },
});
```

---

## 5. Query Patterns

### 5.1 Recent Projects

```typescript
// src/main/db/queries/project.queries.ts
export function getRecentProjects(db: DB, limit = 5) {
  return db
    .select()
    .from(projects)
    .where(isNull(projects.deletedAt))
    .orderBy(desc(projects.updatedAt))
    .limit(limit)
    .all();
}
```

### 5.2 Preset with Specs

```typescript
export function getPresetWithSpecs(db: DB, presetId: string) {
  const preset = db
    .select()
    .from(presets)
    .where(eq(presets.id, presetId))
    .get();
    
  const specs = db
    .select()
    .from(presetSpecs)
    .where(eq(presetSpecs.presetId, presetId))
    .all();
    
  return { preset, specs };
}
```

### 5.3 Export Record Insert (Transaction)

```typescript
export function recordExport(db: DB, data: NewExportRecord) {
  return db.transaction((tx) => {
    const record = tx.insert(exportRecords).values(data).returning().get();
    tx.update(projectFiles)
      .set({ outputPath: data.outputPath, updatedAt: new Date().toISOString() })
      .where(eq(projectFiles.id, data.fileId!))
      .run();
    return record;
  });
}
```

---

## 6. Data Lifecycle

| Event | Action |
|---|---|
| New project created | Insert `projects` row; create output directory |
| File added to project | Insert `project_files` row; copy source to project folder |
| Edit applied | Update `edit_layers` JSON column in `project_files` |
| Export | Re-run layer stack in worker; insert `export_records` row |
| Project deleted | Soft-delete (`deleted_at = NOW()`); files remain until purge |
| Purge | Hard-delete projects with `deleted_at` older than 30 days; delete output files |
| App uninstall | SQLite file and userData remain (user data preservation) |

---

## 7. Security Notes

- PDF passwords are **never** stored in the database. They are passed as transient in-memory strings during the PDF operation and immediately discarded.
- Source file paths are stored as absolute paths. If the user moves a file, the app detects the missing path and prompts to re-link.
- The database file has no encryption in Phase 1. Phase 2 may add SQLCipher if sensitive use-cases emerge.

---

## 8. Backup and Recovery

- WAL mode ensures that a crash mid-write does not corrupt the database.
- The app creates a `.db-backup` copy of the database on each startup if the last-backup age > 24 h.
- The backup is stored alongside the main DB in `userData`.
- Maximum 7 backup files are retained (rotating).

---

*End of DATABASE v1.0.0*

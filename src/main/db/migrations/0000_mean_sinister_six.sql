CREATE TABLE `applications` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`authority` text DEFAULT '' NOT NULL,
	`category` text DEFAULT 'general' NOT NULL,
	`country` text DEFAULT 'IN' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`is_builtin` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text
);
--> statement-breakpoint
CREATE INDEX `idx_applications_category` ON `applications` (`category`);--> statement-breakpoint
CREATE TABLE `ocr_results` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text,
	`source_path` text NOT NULL,
	`languages` text DEFAULT 'eng' NOT NULL,
	`character_count` integer DEFAULT 0 NOT NULL,
	`confidence` real DEFAULT 0 NOT NULL,
	`output_path` text,
	`extracted_text` text,
	`expires_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_ocr_results_project` ON `ocr_results` (`project_id`);--> statement-breakpoint
CREATE INDEX `idx_ocr_results_expires` ON `ocr_results` (`expires_at`);--> statement-breakpoint
CREATE TABLE `photo_sheets` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text,
	`asset_id` text,
	`name` text NOT NULL,
	`page_size` text DEFAULT 'A4' NOT NULL,
	`rows` integer DEFAULT 4 NOT NULL,
	`columns` integer DEFAULT 3 NOT NULL,
	`spacing_mm` real DEFAULT 2 NOT NULL,
	`margin_mm` real DEFAULT 10 NOT NULL,
	`dpi` integer DEFAULT 300 NOT NULL,
	`output_path` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`asset_id`) REFERENCES `project_assets`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_photo_sheets_project` ON `photo_sheets` (`project_id`);--> statement-breakpoint
CREATE TABLE `presets` (
	`id` text PRIMARY KEY NOT NULL,
	`application_id` text,
	`name` text NOT NULL,
	`category` text DEFAULT 'photo' NOT NULL,
	`spec_json` text NOT NULL,
	`is_builtin` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_presets_app` ON `presets` (`application_id`);--> statement-breakpoint
CREATE INDEX `idx_presets_category` ON `presets` (`category`);--> statement-breakpoint
CREATE TABLE `print_history` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text,
	`file_path` text NOT NULL,
	`paper_size` text DEFAULT 'A4' NOT NULL,
	`orientation` text DEFAULT 'portrait' NOT NULL,
	`copies` integer DEFAULT 1 NOT NULL,
	`status` text DEFAULT 'sent' NOT NULL,
	`printed_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_print_history_project` ON `print_history` (`project_id`);--> statement-breakpoint
CREATE INDEX `idx_print_history_printed` ON `print_history` (`printed_at`);--> statement-breakpoint
CREATE TABLE `processing_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text,
	`job_type` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`total_items` integer DEFAULT 1 NOT NULL,
	`completed_items` integer DEFAULT 0 NOT NULL,
	`failed_items` integer DEFAULT 0 NOT NULL,
	`params_json` text DEFAULT '{}' NOT NULL,
	`error_message` text,
	`started_at` text,
	`completed_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_processing_jobs_project` ON `processing_jobs` (`project_id`);--> statement-breakpoint
CREATE INDEX `idx_processing_jobs_status` ON `processing_jobs` (`status`);--> statement-breakpoint
CREATE TABLE `project_assets` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`role` text NOT NULL,
	`source_path` text NOT NULL,
	`output_path` text,
	`edit_layers_json` text DEFAULT '[]' NOT NULL,
	`width_px` integer,
	`height_px` integer,
	`file_size_bytes` integer,
	`mime_type` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_project_assets_project` ON `project_assets` (`project_id`);--> statement-breakpoint
CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`application_id` text,
	`preset_id` text,
	`status` text DEFAULT 'active' NOT NULL,
	`output_dir` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`preset_id`) REFERENCES `presets`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_projects_status` ON `projects` (`status`);--> statement-breakpoint
CREATE INDEX `idx_projects_updated` ON `projects` (`updated_at`);--> statement-breakpoint
CREATE TABLE `recent_files` (
	`id` text PRIMARY KEY NOT NULL,
	`file_path` text NOT NULL,
	`file_name` text NOT NULL,
	`mime_type` text,
	`module` text DEFAULT 'general' NOT NULL,
	`last_opened_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `recent_files_file_path_unique` ON `recent_files` (`file_path`);--> statement-breakpoint
CREATE INDEX `idx_recent_files_opened` ON `recent_files` (`last_opened_at`);--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` text NOT NULL
);

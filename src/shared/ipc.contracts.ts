import { z } from 'zod'

export const SettingsGetRequestSchema = z.object({
  key: z.string().min(1),
})

export const SettingsSetRequestSchema = z.object({
  key: z.string().min(1),
  value: z.unknown(),
})

export const ProjectListRequestSchema = z.object({
  limit: z.number().int().min(1).max(100).optional().default(20),
  offset: z.number().int().min(0).optional().default(0),
})

export const ProjectCreateRequestSchema = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().max(1000).optional().default(''),
})

export const ProjectDeleteRequestSchema = z.object({
  id: z.string().min(1),
})

export const FileFilterSchema = z.object({
  name: z.string(),
  extensions: z.array(z.string()),
})

export const DialogOpenFileRequestSchema = z.object({
  title: z.string().optional(),
  filters: z.array(FileFilterSchema).optional().default([]),
  multiSelect: z.boolean().optional().default(false),
})

export const DialogOpenDirectoryRequestSchema = z.object({
  title: z.string().optional(),
})

export const DialogSaveFileRequestSchema = z.object({
  title: z.string().optional(),
  defaultName: z.string().optional(),
  filters: z.array(FileFilterSchema).optional().default([]),
})

// ─── Image Engine (Phase 3) ───────────────────────────────────────────────────

export const ImageFormatSchema = z.enum(['jpeg', 'jpg', 'png', 'webp', 'tiff', 'bmp'])
export const ImageUnitSchema = z.enum(['px', 'mm', 'inch', 'percent'])
export const ResampleKernelSchema = z.enum(['lanczos3', 'lanczos2', 'mitchell', 'cubic', 'nearest'])

export const ImageInspectRequestSchema = z.object({
  sourcePath: z.string().min(1),
})

export const ImageCropSchema = z.object({
  left: z.number().int().min(0),
  top: z.number().int().min(0),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
})

export const ImageResizeSchema = z.object({
  mode: ImageUnitSchema,
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
  percent: z.number().positive().max(1000).optional(),
  dpi: z.number().int().min(72).max(1200).default(300),
  maintainAspect: z.boolean().default(true),
  kernel: ResampleKernelSchema.default('lanczos3'),
  fit: z.enum(['fill', 'contain', 'cover', 'inside']).default('fill'),
})

export const ImageProcessRequestSchema = z
  .object({
    jobId: z.string().min(1).optional(),
    sourcePath: z.string().min(1),
    outputPath: z.string().min(1).optional(),
    autoOrient: z.boolean().default(true),
    crop: ImageCropSchema.optional(),
    rotateDeg: z.number().min(-360).max(360).default(0),
    flipH: z.boolean().default(false),
    flipV: z.boolean().default(false),
    grayscale: z.boolean().default(false),
    resize: ImageResizeSchema.optional(),
    dpi: z.number().int().min(72).max(1200).optional(),
    format: ImageFormatSchema.default('jpeg'),
    quality: z.number().int().min(1).max(100).default(90),
    previewOnly: z.boolean().default(false),
  })
  .refine((d) => d.previewOnly || Boolean(d.outputPath), {
    message: 'outputPath is required unless previewOnly is true',
  })

export type ImageProcessRequest = z.infer<typeof ImageProcessRequestSchema>

export const ImageCancelRequestSchema = z.object({
  jobId: z.string().min(1),
})

// ─── Compression Engine (Phase 4) ─────────────────────────────────────────────

export const CompressionModeSchema = z.enum(['quality', 'exact', 'maxSize'])
export const CompressionFormatSchema = z.enum(['jpeg', 'png', 'webp'])

export const ImageCompressRequestSchema = z
  .object({
    jobId: z.string().min(1).optional(),
    sourcePath: z.string().min(1),
    outputPath: z.string().min(1).optional(),
    mode: CompressionModeSchema.default('maxSize'),
    format: CompressionFormatSchema.default('jpeg'),
    quality: z.number().int().min(1).max(100).default(85),
    minQuality: z.number().int().min(1).max(100).default(60),
    targetKb: z.number().positive().max(102400).optional(),
    maxWidthPx: z.number().int().positive().optional(),
    maxHeightPx: z.number().int().positive().optional(),
    allowDimensionReduction: z.boolean().default(false),
    autoOrient: z.boolean().default(true),
    previewOnly: z.boolean().default(false),
  })
  .refine((d) => d.previewOnly || Boolean(d.outputPath), {
    message: 'outputPath is required unless previewOnly is true',
  })
  .refine((d) => d.mode === 'quality' || (d.targetKb !== undefined && d.targetKb > 0), {
    message: 'targetKb is required for exact and maxSize compression modes',
  })

export type ImageCompressRequest = z.infer<typeof ImageCompressRequestSchema>

// ─── Photo Studio (Phase 5) ───────────────────────────────────────────────────

const HexColourSchema = z.string().regex(/^#[0-9A-Fa-f]{6}$/)

export const PhotoBorderConfigSchema = z.object({
  outerThicknessPx: z.number().int().min(0).max(100).default(0),
  outerColour: HexColourSchema.default('#000000'),
  innerThicknessPx: z.number().int().min(0).max(100).default(0),
  innerColour: HexColourSchema.default('#FFFFFF'),
  paddingTopPx: z.number().int().min(0).max(200).default(0),
  paddingRightPx: z.number().int().min(0).max(200).default(0),
  paddingBottomPx: z.number().int().min(0).max(200).default(0),
  paddingLeftPx: z.number().int().min(0).max(200).default(0),
  backgroundColour: HexColourSchema.default('#FFFFFF'),
})

export const PhotoNameDobConfigSchema = z.object({
  enabled: z.boolean().default(false),
  candidateName: z.string().max(150).default(''),
  dob: z.string().max(60).default(''),
  fontFamily: z.enum(['auto', 'Noto Sans', 'Noto Sans Bengali', 'Noto Sans Devanagari']).default('auto'),
  fontSizePt: z.number().min(5).max(72).default(12),
  fontWeight: z.enum(['normal', 'bold']).default('bold'),
  textColour: HexColourSchema.default('#000000'),
  align: z.enum(['left', 'center', 'right']).default('center'),
  position: z.enum(['below-image', 'overlay-bottom', 'overlay-top']).default('below-image'),
  stripEnabled: z.boolean().default(true),
  stripColour: HexColourSchema.default('#FFFFFF'),
  stripOpacity: z.number().min(0.1).max(1).default(1),
  lineSpacing: z.number().min(0.8).max(2.5).default(1.2),
  paddingPx: z.number().int().min(0).max(60).default(8),
  autoFit: z.boolean().default(true),
})

export const PhotoStudioRenderRequestSchema = z
  .object({
    jobId: z.string().min(1).optional(),
    sourcePath: z.string().min(1),
    outputPath: z.string().min(1).optional(),
    autoOrient: z.boolean().default(true),
    rotateDeg: z.number().min(-180).max(180).default(0),
    crop: ImageCropSchema.optional(),
    targetWidthPx: z.number().int().positive().max(8000).optional(),
    targetHeightPx: z.number().int().positive().max(8000).optional(),
    exactFinalDimensions: z.boolean().default(false),
    backgroundColour: HexColourSchema.default('#FFFFFF'),
    border: PhotoBorderConfigSchema.default({
      outerThicknessPx: 0,
      outerColour: '#000000',
      innerThicknessPx: 0,
      innerColour: '#FFFFFF',
      paddingTopPx: 0,
      paddingRightPx: 0,
      paddingBottomPx: 0,
      paddingLeftPx: 0,
      backgroundColour: '#FFFFFF',
    }),
    nameDob: PhotoNameDobConfigSchema.default({
      enabled: false,
      candidateName: '',
      dob: '',
      fontFamily: 'auto',
      fontSizePt: 12,
      fontWeight: 'bold',
      textColour: '#000000',
      align: 'center',
      position: 'below-image',
      stripEnabled: true,
      stripColour: '#FFFFFF',
      stripOpacity: 1,
      lineSpacing: 1.2,
      paddingPx: 8,
      autoFit: true,
    }),
    format: z.enum(['jpeg', 'png']).default('jpeg'),
    quality: z.number().int().min(1).max(100).default(92),
    dpi: z.number().int().min(72).max(1200).default(300),
    previewOnly: z.boolean().default(false),
  })
  .refine((d) => d.previewOnly || Boolean(d.outputPath), {
    message: 'outputPath is required unless previewOnly is true',
  })

export type PhotoStudioRenderRequest = z.infer<typeof PhotoStudioRenderRequestSchema>

// ─── Signature & Background Processing (Phase 6) ──────────────────────────────

export const SignatureProcessRequestSchema = z
  .object({
    jobId: z.string().min(1).optional(),
    sourcePath: z.string().min(1),
    outputPath: z.string().min(1).optional(),
    autoOrient: z.boolean().default(true),
    crop: ImageCropSchema.optional(),
    autoTrim: z.boolean().default(true),
    trimMarginPx: z.number().int().min(0).max(100).default(8),
    grayscale: z.boolean().default(true),
    brightness: z.number().min(0.4).max(2.5).default(1),
    contrast: z.number().min(0.4).max(3.0).default(1.2),
    threshold: z.number().int().min(0).max(255).nullable().default(null), // null = auto Otsu
    noiseReduction: z.boolean().default(true),
    inkThickness: z.number().int().min(-2).max(3).default(0), // negative = thin, positive = thicken
    inkColour: HexColourSchema.default('#111111'),
    backgroundMode: z.enum(['white', 'transparent', 'light-blue', 'custom']).default('white'),
    customBackgroundColour: HexColourSchema.default('#FFFFFF'),
    offlineSegmentation: z.boolean().default(false),
    manualMaskDataUrl: z.string().optional(),
    widthPx: z.number().int().positive().max(4000).optional(),
    heightPx: z.number().int().positive().max(4000).optional(),
    maintainAspect: z.boolean().default(true),
    format: z.enum(['png', 'jpeg']).default('png'),
    quality: z.number().int().min(1).max(100).default(90),
    targetKb: z.number().positive().max(10240).optional(),
    dpi: z.number().int().min(72).max(1200).default(300),
    previewOnly: z.boolean().default(false),
  })
  .refine((d) => d.previewOnly || Boolean(d.outputPath), {
    message: 'outputPath is required unless previewOnly is true',
  })

export type SignatureProcessRequest = z.infer<typeof SignatureProcessRequestSchema>

// ─── PDF Toolkit (Phase 7) ────────────────────────────────────────────────────

export const PdfInspectRequestSchema = z.object({
  sourcePath: z.string().min(1),
})

export const PdfMergeRequestSchema = z.object({
  sourcePaths: z.array(z.string().min(1)).min(2).max(50),
  outputPath: z.string().min(1),
})

export const PdfSplitRequestSchema = z.object({
  sourcePath: z.string().min(1),
  outputDir: z.string().min(1),
  ranges: z
    .array(
      z.object({
        from: z.number().int().min(1),
        to: z.number().int().min(1),
      }),
    )
    .optional(),
})

export const PdfExtractPagesRequestSchema = z.object({
  sourcePath: z.string().min(1),
  outputPath: z.string().min(1),
  pages: z.array(z.number().int().min(1)).min(1),
})

export const PdfDeletePagesRequestSchema = z.object({
  sourcePath: z.string().min(1),
  outputPath: z.string().min(1),
  pages: z.array(z.number().int().min(1)).min(1),
})

export const PdfReorderPagesRequestSchema = z.object({
  sourcePath: z.string().min(1),
  outputPath: z.string().min(1),
  pageOrder: z.array(z.number().int().min(1)).min(1),
})

export const PdfRotateRequestSchema = z.object({
  sourcePath: z.string().min(1),
  outputPath: z.string().min(1),
  angleDeg: z.union([z.literal(90), z.literal(180), z.literal(270), z.literal(-90)]),
  pages: z.array(z.number().int().min(1)).optional(), // omitted = all pages
})

export const PdfImagesToPdfRequestSchema = z.object({
  imagePaths: z.array(z.string().min(1)).min(1).max(100),
  outputPath: z.string().min(1),
  pageSize: z.enum(['A4', 'Letter', 'fit', 'custom']).default('A4'),
  customWidthMm: z.number().positive().max(2000).optional(),
  customHeightMm: z.number().positive().max(2000).optional(),
  marginMm: z.number().min(0).max(100).default(10),
})

export const PdfConvertPageSizeRequestSchema = z.object({
  sourcePath: z.string().min(1),
  outputPath: z.string().min(1),
  pageSize: z.enum(['A4', 'Letter', 'custom']).default('A4'),
  customWidthMm: z.number().positive().max(2000).optional(),
  customHeightMm: z.number().positive().max(2000).optional(),
  preserveOrientation: z.boolean().default(true),
})

export const PdfCompressRequestSchema = z.object({
  sourcePath: z.string().min(1),
  outputPath: z.string().min(1),
  preset: z.enum(['ebook', 'screen', 'printer']).default('ebook'),
})

export const PdfSaveRenderedPageRequestSchema = z.object({
  dataUrl: z.string().min(1),
  outputPath: z.string().min(1),
  format: z.enum(['png', 'jpeg']).default('png'),
  quality: z.number().int().min(1).max(100).default(92),
  dpi: z.number().int().min(72).max(600).default(150),
})

// ─── Offline OCR Engine (Phase 8) ─────────────────────────────────────────────

export const OcrLanguageSchema = z.enum(['eng', 'hin', 'ben'])

export const OcrRecognizeRequestSchema = z
  .object({
    jobId: z.string().min(1).optional(),
    sourcePath: z.string().min(1).optional(),
    imageDataUrl: z.string().min(1).optional(),
    languages: z.array(OcrLanguageSchema).min(1).max(3).default(['eng']),
    region: ImageCropSchema.optional(),
    enhanceLowRes: z.boolean().default(true),
  })
  .refine((d) => Boolean(d.sourcePath) || Boolean(d.imageDataUrl), {
    message: 'Either sourcePath or imageDataUrl is required',
  })

export type OcrRecognizeRequest = z.infer<typeof OcrRecognizeRequestSchema>

export const OcrBatchRequestSchema = z.object({
  jobId: z.string().min(1).optional(),
  sourcePaths: z.array(z.string().min(1)).min(1).max(100),
  languages: z.array(OcrLanguageSchema).min(1).max(3).default(['eng']),
  enhanceLowRes: z.boolean().default(true),
})

export type OcrBatchRequest = z.infer<typeof OcrBatchRequestSchema>

export const OcrSaveTextRequestSchema = z.object({
  outputPath: z.string().min(1),
  text: z.string(),
})

export const OcrCancelRequestSchema = z.object({
  jobId: z.string().min(1),
})

// ─── Application Preset Library (Phase 9) ─────────────────────────────────────

export const PresetCategorySchema = z.enum([
  'government-recruitment',
  'competitive-examinations',
  'school-admission',
  'college-admission',
  'university-admission',
  'scholarships',
  'banking',
  'passport-and-visa',
  'private-employment',
  'custom-applications',
])

export const PresetPhotoSpecSchema = z
  .object({
    enabled: z.boolean().default(true),
    width: z.number().positive(),
    height: z.number().positive(),
    unit: z.enum(['px', 'mm', 'inch']).default('px'),
    dpi: z.number().int().min(72).max(1200).default(300),
    minKb: z.number().min(0).default(10),
    maxKb: z.number().positive().default(100),
    formats: z.array(z.enum(['jpeg', 'png', 'webp'])).min(1).default(['jpeg']),
    backgroundColour: HexColourSchema.default('#FFFFFF'),
    borderThicknessPx: z.number().int().min(0).max(50).default(0),
    borderColour: HexColourSchema.default('#000000'),
    requireNameDob: z.boolean().default(false),
    nameDobPosition: z.enum(['below-image', 'overlay-bottom', 'overlay-top']).default('below-image'),
  })
  .refine((d) => d.minKb <= d.maxKb, {
    message: 'Photo minKb cannot exceed maxKb',
  })

export const PresetSignatureSpecSchema = z
  .object({
    enabled: z.boolean().default(true),
    width: z.number().positive(),
    height: z.number().positive(),
    unit: z.enum(['px', 'mm', 'inch']).default('px'),
    dpi: z.number().int().min(72).max(1200).default(300),
    minKb: z.number().min(0).default(5),
    maxKb: z.number().positive().default(50),
    formats: z.array(z.enum(['jpeg', 'png'])).min(1).default(['jpeg', 'png']),
    backgroundMode: z.enum(['white', 'transparent']).default('white'),
  })
  .refine((d) => d.minKb <= d.maxKb, {
    message: 'Signature minKb cannot exceed maxKb',
  })

export const PresetDocumentSpecSchema = z.object({
  enabled: z.boolean().default(true),
  maxKb: z.number().positive().default(500),
  maxPages: z.number().int().positive().default(10),
  formats: z.array(z.enum(['pdf', 'jpeg', 'png'])).min(1).default(['pdf']),
  pageSize: z.enum(['A4', 'Letter', 'custom']).default('A4'),
  pdfA: z.boolean().default(false),
})

export const PresetConfigV1Schema = z.object({
  schemaVersion: z.literal(1).default(1),
  verificationStatus: z.enum(['example', 'verified', 'user-defined']).default('user-defined'),
  referenceUrl: z
    .string()
    .url()
    .optional()
    .or(z.literal('').transform(() => undefined)),
  lastVerifiedDate: z.string().optional(),
  isFavorite: z.boolean().default(false),
  notes: z.string().max(2000).optional(),
  photo: PresetPhotoSpecSchema.optional(),
  signature: PresetSignatureSpecSchema.optional(),
  document: PresetDocumentSpecSchema.optional(),
})

export const PresetCreateRequestSchema = z.object({
  name: z.string().trim().min(1).max(200),
  category: PresetCategorySchema,
  config: PresetConfigV1Schema,
})

export const PresetUpdateRequestSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(200).optional(),
  category: PresetCategorySchema.optional(),
  config: PresetConfigV1Schema.optional(),
})

export const PresetIdRequestSchema = z.object({
  id: z.string().min(1),
})

// ─── Batch Processing (Phase 10) ──────────────────────────────────────────────

export const BatchPerFileOverrideSchema = z.object({
  targetKb: z.number().positive().optional(),
  format: ImageFormatSchema.optional(),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
  customName: z.string().max(150).optional(),
})

export const BatchPipelineConfigSchema = z.object({
  resize: z.object({
    enabled: z.boolean().default(false),
    mode: ImageUnitSchema.default('px'),
    width: z.number().positive().optional(),
    height: z.number().positive().optional(),
    percent: z.number().positive().max(1000).optional(),
    dpi: z.number().int().min(72).max(1200).default(300),
    maintainAspect: z.boolean().default(true),
  }),
  compress: z.object({
    enabled: z.boolean().default(false),
    mode: CompressionModeSchema.default('maxSize'),
    quality: z.number().int().min(1).max(100).default(85),
    minQuality: z.number().int().min(1).max(100).default(60),
    targetKb: z.number().positive().optional(),
    allowDimensionReduction: z.boolean().default(false),
  }),
  border: z.object({
    enabled: z.boolean().default(false),
    thicknessPx: z.number().int().min(0).max(100).default(0),
    colour: HexColourSchema.default('#000000'),
  }),
  format: ImageFormatSchema.default('jpeg'),
  rename: z.object({
    mode: z.enum(['keep', 'prefix', 'suffix', 'sequence']).default('keep'),
    prefix: z.string().max(50).default(''),
    suffix: z.string().max(50).default(''),
    baseName: z.string().max(50).default('image'),
    startIndex: z.number().int().min(0).default(1),
  }),
})

export const BatchStartRequestSchema = z.object({
  jobId: z.string().min(1).optional(),
  outputDir: z.string().min(1),
  concurrency: z.number().int().min(1).max(4).default(2),
  pipeline: BatchPipelineConfigSchema,
  items: z
    .array(
      z.object({
        id: z.string().min(1),
        sourcePath: z.string().min(1),
        overrides: BatchPerFileOverrideSchema.optional(),
      }),
    )
    .min(1)
    .max(1000),
})

export type BatchStartRequest = z.infer<typeof BatchStartRequestSchema>

export const BatchJobIdSchema = z.object({
  jobId: z.string().min(1),
})

export const BatchExportReportSchema = z.object({
  jobId: z.string().min(1),
  outputPath: z.string().min(1),
  format: z.enum(['json', 'csv']).default('json'),
})

// ─── Form Preparation Wizard (Phase 11) ───────────────────────────────────────

export const WizardProjectIdSchema = z.object({
  projectId: z.string().min(1),
})

export const WizardValidateDocumentSchema = z.object({
  id: z.string().optional(),
  sourcePath: z.string().min(1),
  label: z.string().default(''),
  required: z.boolean().default(true),
  presetId: z.string().min(1),
})

export const WizardExportPackageSchema = z.object({
  draft: z.any(),
  presetId: z.string().min(1),
  baseOutputDir: z.string().min(1),
})

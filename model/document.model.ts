import mongoose, { Schema, Document as MongooseDocument } from 'mongoose';

export type DocumentStatus =
  | 'uploaded'
  | 'queued'
  | 'processing'
  | 'completed'
  | 'failed';

export interface IDocument extends MongooseDocument {
  documentId: string;
  organisationId: string;
  /** Null = organisation Drive / common library (no project) */
  projectId?: string | null;
  originalFilename: string;
  /** Human-readable title inferred after extraction (falls back to originalFilename) */
  displayTitle?: string | null;
  mimeType: string;
  size: number;
  /** Blob object key (preferred) or legacy absolute local path */
  storagePath: string;
  /** Full HTTPS blob URI (no SAS) when using Azure Blob */
  storageUri?: string | null;
  storageProvider?: 'azure-blob' | 'local' | null;
  contentHash?: string;
  isEncrypted: boolean;
  encryption?: {
    iv: string;
    authTag: string;
    encryptedDEK: string;
    dekIv: string;
    dekAuthTag: string;
  } | null;
  status: DocumentStatus;
  uploadedBy: string;
  /** When false, only the uploader (within the org) can see this document */
  sharedWithOrganisation: boolean;
  consentGivenAt?: Date | null;
  /** Soft-removed from Drive/project lists; extraction + RAG context retained */
  deletedAt?: Date | null;
  /** When the original binary was purged from object storage */
  filePurgedAt?: Date | null;
  /**
   * Days to keep the original file after upload (min 15).
   * Null when keepForever is true.
   */
  retentionDays?: number | null;
  /** If true, original file is kept until the user manually deletes it */
  keepForever?: boolean;
  /** When the original file is scheduled to be purged (null if forever) */
  fileExpiresAt?: Date | null;
  /** Comprehensive metadata extracted from the file (PDF info, EXIF, hashes, etc.) */
  fileMetadata?: Record<string, unknown> | null;
  /** When fileMetadata was extracted */
  fileMetadataExtractedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const DocumentSchema: Schema = new Schema(
  {
    documentId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    organisationId: {
      type: String,
      required: true,
      index: true,
    },
    projectId: {
      type: String,
      default: null,
      index: true,
    },
    originalFilename: {
      type: String,
      required: true,
    },
    displayTitle: {
      type: String,
      default: null,
    },
    mimeType: {
      type: String,
      required: true,
    },
    size: {
      type: Number,
      required: true,
    },
    storagePath: {
      type: String,
      default: '',
    },
    storageUri: {
      type: String,
      default: null,
    },
    storageProvider: {
      type: String,
      enum: ['azure-blob', 'local'],
      default: null,
    },
    contentHash: {
      type: String,
      default: null,
    },
    isEncrypted: {
      type: Boolean,
      default: false,
    },
    encryption: {
      type: {
        iv: String,
        authTag: String,
        encryptedDEK: String,
        dekIv: String,
        dekAuthTag: String,
      },
      default: null,
    },
    status: {
      type: String,
      enum: ['uploaded', 'queued', 'processing', 'completed', 'failed'],
      default: 'uploaded',
      index: true,
    },
    uploadedBy: {
      type: String,
      required: true,
      index: true,
    },
    sharedWithOrganisation: {
      type: Boolean,
      default: false,
      index: true,
    },
    consentGivenAt: {
      type: Date,
      default: null,
    },
    deletedAt: {
      type: Date,
      default: null,
      index: true,
    },
    filePurgedAt: {
      type: Date,
      default: null,
      index: true,
    },
    retentionDays: {
      type: Number,
      default: 15,
      min: 15,
    },
    keepForever: {
      type: Boolean,
      default: false,
      index: true,
    },
    fileExpiresAt: {
      type: Date,
      default: null,
      index: true,
    },
    fileMetadata: {
      type: Schema.Types.Mixed,
      default: null,
    },
    fileMetadataExtractedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'documents',
  }
);

DocumentSchema.index({
  fileExpiresAt: 1,
  filePurgedAt: 1,
  keepForever: 1,
  deletedAt: 1,
});

DocumentSchema.index({ organisationId: 1, projectId: 1, deletedAt: 1 });
DocumentSchema.index({ projectId: 1, status: 1, deletedAt: 1 });
DocumentSchema.index({
  organisationId: 1,
  sharedWithOrganisation: 1,
  uploadedBy: 1,
  deletedAt: 1,
});

const Document = mongoose.model<IDocument>('Document', DocumentSchema);

export default Document;
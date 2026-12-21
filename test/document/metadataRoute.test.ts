import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify, { FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';

vi.mock('../../middleware/user.auth', () => ({
  default: async (request: any, reply: any) => {
    const userId = request.headers['x-test-user'];
    if (!userId) {
      return reply.status(401).send({ success: false, message: 'Authentication required.' });
    }
    request.user = { userId };
  },
}));

const SAMPLE_TEXT = Buffer.from('Invoice total 42\nPaid in full\n');

vi.mock('../../utils/blob-storage.util', () => ({
  getEncryptedObject: vi.fn(async () => SAMPLE_TEXT),
  putEncryptedObject: vi.fn(),
  deleteEncryptedObject: vi.fn(),
  buildObjectKey: (...parts: string[]) => parts.join('/'),
}));

import errorHandler from '../../middleware/error.middleware';
import documentRouter from '../../routes/document.route';
import Organisation from '../../model/organisation.model';
import Membership from '../../model/membership.model';
import User from '../../model/user.model';
import Document from '../../model/document.model';

const USER_ID = 'user-metadata';
const ORG_ID = 'org_metadata';
const CACHED_DOCUMENT_ID = '3f1c2a44-9b0e-4d7a-8c21-6e5b0a1d2f90';
const BACKFILL_DOCUMENT_ID = '8a6e1c20-4b55-4e1a-9d33-0c7f2b8e4a11';

const CACHED_METADATA = {
  file: {
    filename: 'cached-notes.txt',
    extension: 'txt',
    declaredMimeType: 'text/plain',
    detectedMimeType: 'text/plain',
    sizeBytes: 12,
    sizeFormatted: '12 B',
  },
  hashes: {
    sha256: 'a'.repeat(64),
    sha1: 'b'.repeat(40),
    md5: 'c'.repeat(32),
  },
  text: {
    encoding: 'utf-8',
    lineCount: 1,
    wordCount: 2,
    charCount: 12,
    hasBom: false,
  },
  securitySignals: [],
  warnings: [],
  extractedAt: '2026-01-01T00:00:00.000Z',
  extractorVersion: '1.0.0',
};

let app: FastifyInstance;

beforeAll(async () => {
  app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler(errorHandler);
  app.register(documentRouter, { prefix: '/api/v1.0.0/documents' });
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  const organisation = await Organisation.create({
    name: 'Metadata Org',
    slug: 'metadata-org',
    publicId: ORG_ID,
  });
  await User.create({
    userId: USER_ID,
    name: 'Metadata User',
    email: 'metadata@example.com',
  });
  await Membership.create({
    userId: USER_ID,
    organisationId: organisation._id,
    role: 'member',
  });

  await Document.create({
    documentId: CACHED_DOCUMENT_ID,
    organisationId: ORG_ID,
    originalFilename: 'cached-notes.txt',
    mimeType: 'text/plain',
    size: 12,
    storagePath: 'org/cached/notes.txt.enc',
    storageProvider: 'local',
    isEncrypted: false,
    status: 'completed',
    uploadedBy: USER_ID,
    sharedWithOrganisation: true,
    fileMetadata: CACHED_METADATA,
    fileMetadataExtractedAt: new Date('2026-01-01T00:00:00.000Z'),
  });

  await Document.create({
    documentId: BACKFILL_DOCUMENT_ID,
    organisationId: ORG_ID,
    originalFilename: 'legacy-notes.txt',
    mimeType: 'text/plain',
    size: SAMPLE_TEXT.length,
    storagePath: 'org/legacy/notes.txt.enc',
    storageProvider: 'local',
    isEncrypted: false,
    status: 'completed',
    uploadedBy: USER_ID,
    sharedWithOrganisation: true,
    fileMetadata: null,
    fileMetadataExtractedAt: null,
  });
});

function getMetadata(documentId: string, query = '') {
  return app.inject({
    method: 'GET',
    url: `/api/v1.0.0/documents/${documentId}/metadata${query}`,
    headers: {
      'x-test-user': USER_ID,
      'x-organisation-id': ORG_ID,
    },
  });
}

function expectFileMetadataPayload(body: any, cached: boolean) {
  expect(body.success).toBe(true);
  expect(body.message).not.toBe('Schema Validation Failure');
  expect(body.data).toEqual(
    expect.objectContaining({
      cached,
      extractedAt: expect.any(String),
      fileMetadata: expect.objectContaining({
        file: expect.objectContaining({
          filename: expect.any(String),
          declaredMimeType: expect.any(String),
        }),
        hashes: expect.objectContaining({
          sha256: expect.any(String),
          sha1: expect.any(String),
          md5: expect.any(String),
        }),
        securitySignals: expect.any(Array),
        warnings: expect.any(Array),
        extractedAt: expect.any(String),
        extractorVersion: expect.any(String),
      }),
    })
  );
  expect(body.data.fileMetadata.hashes.sha256.length).toBeGreaterThan(0);
}

describe('GET /api/v1.0.0/documents/:documentId/metadata', () => {
  it('returns cached file metadata for a valid document UUID', async () => {
    const res = await getMetadata(CACHED_DOCUMENT_ID);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expectFileMetadataPayload(body, true);
    expect(body.data.fileMetadata).toEqual(CACHED_METADATA);
    expect(body.data.extractedAt).toBe('2026-01-01T00:00:00.000Z');
  });

  it('re-extracts file metadata when refresh=true', async () => {
    const res = await getMetadata(CACHED_DOCUMENT_ID, '?refresh=true');
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expectFileMetadataPayload(body, false);
    expect(body.data.fileMetadata.file.filename).toBe('cached-notes.txt');
    expect(body.data.fileMetadata.text).toEqual(
      expect.objectContaining({
        encoding: expect.any(String),
        lineCount: expect.any(Number),
      })
    );
    expect(body.data.fileMetadata.hashes.sha256).not.toBe(CACHED_METADATA.hashes.sha256);

    const saved = await Document.findOne({ documentId: CACHED_DOCUMENT_ID }).lean();
    expect(saved?.fileMetadata).toBeTruthy();
    expect((saved?.fileMetadata as { hashes?: { sha256?: string } })?.hashes?.sha256).toBe(
      body.data.fileMetadata.hashes.sha256
    );
  });

  it('lazy-backfills metadata for a document that has none stored', async () => {
    const res = await getMetadata(BACKFILL_DOCUMENT_ID);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expectFileMetadataPayload(body, false);
    expect(body.data.fileMetadata.file.filename).toBe('legacy-notes.txt');

    const saved = await Document.findOne({ documentId: BACKFILL_DOCUMENT_ID }).lean();
    expect(saved?.fileMetadataExtractedAt).toBeInstanceOf(Date);
    expect((saved?.fileMetadata as { file?: { filename?: string } })?.file?.filename).toBe(
      'legacy-notes.txt'
    );
  });
});

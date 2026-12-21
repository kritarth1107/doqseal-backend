import { FastifyInstance, FastifyPluginAsync } from 'fastify';
import documentController from '../controller/document.controller';
import userAuth from '../middleware/user.auth';
import {
  ApiSuccessSchema,
  DocumentIdParams,
  DocumentListQuery,
  bearerSecurity,
  errorResponses,
} from '../openapi/schemas';

export const documentRouter: FastifyPluginAsync = async (
  fastify: FastifyInstance
) => {
  fastify.addHook('preHandler', userAuth);

  fastify.post(
    '/upload',
    {
      schema: {
        tags: ['Documents'],
        summary: 'Upload document (multipart)',
        description:
          'multipart/form-data with file field plus project metadata. Use a multipart client.',
        security: bearerSecurity,
        response: { 200: ApiSuccessSchema, ...errorResponses },
      },
    },
    documentController.upload
  );

  fastify.get(
    '/',
    {
      schema: {
        tags: ['Documents'],
        summary: 'List documents',
        security: bearerSecurity,
        querystring: DocumentListQuery,
        response: { 200: ApiSuccessSchema, ...errorResponses },
      },
    },
    documentController.list
  );

  fastify.get(
    '/:documentId/file',
    {
      schema: {
        tags: ['Documents'],
        summary: 'Download document file',
        security: bearerSecurity,
        params: DocumentIdParams,
        response: { 200: ApiSuccessSchema, ...errorResponses },
      },
    },
    documentController.downloadFile
  );

  fastify.delete(
    '/:documentId',
    {
      schema: {
        tags: ['Documents'],
        summary: 'Delete document',
        security: bearerSecurity,
        params: DocumentIdParams,
        response: { 200: ApiSuccessSchema, ...errorResponses },
      },
    },
    documentController.deleteOne
  );

  fastify.post(
    '/:documentId/reprocess',
    {
      schema: {
        tags: ['Documents'],
        summary: 'Re-run extraction for a document',
        security: bearerSecurity,
        params: DocumentIdParams,
        response: { 200: ApiSuccessSchema, ...errorResponses },
      },
    },
    documentController.reprocess
  );

  fastify.patch(
    '/:documentId/extraction',
    {
      schema: {
        tags: ['Documents'],
        summary: 'Correct extracted fields (saved for model tuning)',
        security: bearerSecurity,
        params: DocumentIdParams,
        response: { 200: ApiSuccessSchema, ...errorResponses },
      },
    },
    documentController.updateExtraction
  );

  fastify.get(
    '/:documentId/timeline',
    {
      schema: {
        tags: ['Documents'],
        summary: 'Get document activity timeline',
        security: bearerSecurity,
        params: DocumentIdParams,
        response: { 200: ApiSuccessSchema, ...errorResponses },
      },
    },
    documentController.getTimeline.bind(documentController)
  );

  fastify.get(
    '/:documentId/metadata',
    {
      schema: {
        tags: ['Documents'],
        summary: 'Get comprehensive file metadata (PDF info, EXIF, hashes, etc.)',
        description:
          'Returns extracted file metadata including hashes, PDF info, image EXIF, Office properties, and security signals. ' +
          'Performs lazy extraction for documents uploaded before this feature. ' +
          'Pass ?refresh=true to force re-extraction.',
        security: bearerSecurity,
        params: DocumentIdParams,
        querystring: {
          type: 'object',
          properties: {
            refresh: { type: 'string', enum: ['true', 'false'], description: 'Force re-extraction of metadata' },
          },
        },
        response: { 200: ApiSuccessSchema, ...errorResponses },
      },
    },
    documentController.getMetadata
  );

  fastify.get(
    '/:documentId',
    {
      schema: {
        tags: ['Documents'],
        summary: 'Get document metadata',
        security: bearerSecurity,
        params: DocumentIdParams,
        response: { 200: ApiSuccessSchema, ...errorResponses },
      },
    },
    documentController.getOne
  );
};

export default documentRouter;

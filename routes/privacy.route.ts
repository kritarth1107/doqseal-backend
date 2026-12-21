import { FastifyInstance, FastifyPluginAsync } from 'fastify';
import privacyController from '../controller/privacy.controller';
import userAuth from '../middleware/user.auth';
import {
  ApiSuccessSchema,
  OrganisationIdParams,
  bearerSecurity,
  errorResponses,
} from '../openapi/schemas';
import { z } from 'zod';

export const UpdatePrivacySettingsBody = z.object({
  defaultRetentionDays: z.number().int().min(15).max(3650).nullable().optional(),
  defaultKeepForever: z.boolean().optional(),
});

export const privacyRouter: FastifyPluginAsync = async (
  fastify: FastifyInstance
) => {
  fastify.addHook('preHandler', userAuth);

  fastify.get(
    '/:organisationId/privacy',
    {
      schema: {
        tags: ['Privacy'],
        summary: 'Get organisation privacy settings and stats',
        security: bearerSecurity,
        params: OrganisationIdParams,
        response: { 200: ApiSuccessSchema, ...errorResponses },
      },
    },
    privacyController.getPrivacySettings.bind(privacyController)
  );

  fastify.patch(
    '/:organisationId/privacy',
    {
      schema: {
        tags: ['Privacy'],
        summary: 'Update organisation privacy settings (admin/owner)',
        security: bearerSecurity,
        params: OrganisationIdParams,
        body: UpdatePrivacySettingsBody,
        response: { 200: ApiSuccessSchema, ...errorResponses },
      },
    },
    privacyController.updatePrivacySettings.bind(privacyController)
  );

  fastify.post(
    '/:organisationId/privacy/purge-expired',
    {
      schema: {
        tags: ['Privacy'],
        summary: 'Purge expired files for organisation (admin/owner)',
        security: bearerSecurity,
        params: OrganisationIdParams,
        response: { 200: ApiSuccessSchema, ...errorResponses },
      },
    },
    privacyController.purgeExpiredFiles.bind(privacyController)
  );

  fastify.get(
    '/:organisationId/privacy/export',
    {
      schema: {
        tags: ['Privacy'],
        summary: 'Export organisation data (DPDP compliance)',
        security: bearerSecurity,
        params: OrganisationIdParams,
        response: { 200: ApiSuccessSchema, ...errorResponses },
      },
    },
    privacyController.exportOrgData.bind(privacyController)
  );
};

export default privacyRouter;

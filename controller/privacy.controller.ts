import { FastifyRequest, FastifyReply } from 'fastify';
import privacyService from '../service/privacy.service';
import responseUtil from '../utils/response.util';

/**
 * Privacy Controller - Handles organisation privacy settings and DPDP compliance.
 */
export class PrivacyController {
  public getPrivacySettings = async (
    request: FastifyRequest,
    reply: FastifyReply
  ) => {
    const { organisationId } = request.params as { organisationId: string };
    const sessionUser = (request as any).user;

    try {
      const settings = await privacyService.getPrivacySettings(
        sessionUser.userId,
        organisationId
      );
      return responseUtil.success(
        reply,
        'Privacy settings retrieved successfully',
        settings
      );
    } catch (error: any) {
      const status = error.message?.includes('access')
        ? 403
        : error.message?.includes('Requires')
          ? 403
          : error.message === 'Organisation not found'
            ? 404
            : 500;
      return responseUtil.error(
        reply,
        error.message || 'Failed to retrieve privacy settings',
        status
      );
    }
  };

  public updatePrivacySettings = async (
    request: FastifyRequest,
    reply: FastifyReply
  ) => {
    const { organisationId } = request.params as { organisationId: string };
    const sessionUser = (request as any).user;
    const body = (request.body || {}) as {
      defaultRetentionDays?: number | null;
      defaultKeepForever?: boolean;
    };

    try {
      const result = await privacyService.updatePrivacySettings(
        sessionUser.userId,
        organisationId,
        body
      );
      return responseUtil.success(
        reply,
        'Privacy settings updated successfully',
        result
      );
    } catch (error: any) {
      const status = error.message?.includes('Requires')
        ? 403
        : error.message === 'Organisation not found'
          ? 404
          : /must be at least|cannot exceed|No changes/i.test(error.message || '')
            ? 400
            : 500;
      return responseUtil.error(
        reply,
        error.message || 'Failed to update privacy settings',
        status
      );
    }
  };

  public purgeExpiredFiles = async (
    request: FastifyRequest,
    reply: FastifyReply
  ) => {
    const { organisationId } = request.params as { organisationId: string };
    const sessionUser = (request as any).user;

    try {
      const result = await privacyService.purgeExpiredFiles(
        sessionUser.userId,
        organisationId
      );
      return responseUtil.success(
        reply,
        'Expired files purged successfully',
        result
      );
    } catch (error: any) {
      const status = error.message?.includes('Requires')
        ? 403
        : error.message === 'Organisation not found'
          ? 404
          : 500;
      return responseUtil.error(
        reply,
        error.message || 'Failed to purge expired files',
        status
      );
    }
  };

  public exportOrgData = async (
    request: FastifyRequest,
    reply: FastifyReply
  ) => {
    const { organisationId } = request.params as { organisationId: string };
    const sessionUser = (request as any).user;

    try {
      const exportData = await privacyService.exportOrgData(
        sessionUser.userId,
        organisationId
      );

      const orgIdentifier =
        exportData.organisation.orgNumber || organisationId;
      const filename = `doqseal-org-${orgIdentifier}-export.json`;

      reply.header('Content-Type', 'application/json; charset=utf-8');
      reply.header(
        'Content-Disposition',
        `attachment; filename="${filename}"`
      );

      return reply.send(exportData);
    } catch (error: any) {
      const status = error.message?.includes('Requires')
        ? 403
        : error.message === 'Organisation not found'
          ? 404
          : 500;
      return responseUtil.error(
        reply,
        error.message || 'Failed to export organisation data',
        status
      );
    }
  };
}

export default new PrivacyController();

import Organisation from '../model/organisation.model';
import Document from '../model/document.model';
import Membership from '../model/membership.model';
import Project from '../model/project.model';
import AuditEvent from '../model/auditEvent.model';
import User from '../model/user.model';
import { assertOrgRole, OrgRole } from '../utils/org-access.util';
import {
  DEFAULT_RETENTION_DAYS,
  MIN_RETENTION_DAYS,
} from '../constants/plans';
import retentionService from './retention.service';
import auditService from './audit.service';

export interface PrivacySettings {
  orgNumber: number | null;
  role: OrgRole;
  retention: {
    defaultRetentionDays: number;
    defaultKeepForever: boolean;
    minRetentionDays: number;
  };
  stats: {
    documents: number;
    originalsStored: number;
    originalsPurged: number;
    expiringIn30Days: number;
    keepForever: number;
  };
  lastPurgeAt: Date | null;
}

export interface UpdatePrivacyParams {
  defaultRetentionDays?: number | null;
  defaultKeepForever?: boolean;
}

export class PrivacyService {
  /**
   * Get privacy settings and document stats for an organisation.
   */
  public async getPrivacySettings(
    userId: string,
    organisationId: string
  ): Promise<PrivacySettings> {
    const { role } = await assertOrgRole(userId, organisationId, 'member');

    const org = await Organisation.findOne({
      publicId: organisationId,
      deletedAt: null,
    }).lean();

    if (!org) {
      throw new Error('Organisation not found');
    }

    const privacy = (org as any).privacy || {};
    const now = new Date();
    const thirtyDaysFromNow = new Date();
    thirtyDaysFromNow.setUTCDate(now.getUTCDate() + 30);

    const [
      totalDocs,
      originalsStored,
      originalsPurged,
      expiringIn30Days,
      keepForeverCount,
    ] = await Promise.all([
      Document.countDocuments({
        organisationId,
        deletedAt: null,
      }),
      Document.countDocuments({
        organisationId,
        deletedAt: null,
        filePurgedAt: null,
        storagePath: { $nin: [null, ''] },
      }),
      Document.countDocuments({
        organisationId,
        deletedAt: null,
        filePurgedAt: { $ne: null },
      }),
      Document.countDocuments({
        organisationId,
        deletedAt: null,
        keepForever: { $ne: true },
        filePurgedAt: null,
        fileExpiresAt: { $lte: thirtyDaysFromNow, $gt: now },
      }),
      Document.countDocuments({
        organisationId,
        deletedAt: null,
        keepForever: true,
      }),
    ]);

    return {
      orgNumber: (org as any).orgNumber || null,
      role,
      retention: {
        defaultRetentionDays: privacy.defaultRetentionDays ?? DEFAULT_RETENTION_DAYS,
        defaultKeepForever: Boolean(privacy.defaultKeepForever),
        minRetentionDays: MIN_RETENTION_DAYS,
      },
      stats: {
        documents: totalDocs,
        originalsStored,
        originalsPurged,
        expiringIn30Days,
        keepForever: keepForeverCount,
      },
      lastPurgeAt: privacy.lastPurgeAt || null,
    };
  }

  /**
   * Update privacy settings for an organisation.
   * Requires admin or owner role.
   */
  public async updatePrivacySettings(
    userId: string,
    organisationId: string,
    params: UpdatePrivacyParams
  ): Promise<{ retention: { defaultRetentionDays: number | null; defaultKeepForever: boolean; minRetentionDays: number } }> {
    await assertOrgRole(userId, organisationId, 'admin');

    const org = await Organisation.findOne({
      publicId: organisationId,
      deletedAt: null,
    });

    if (!org) {
      throw new Error('Organisation not found');
    }

    const privacy = (org as any).privacy || {};
    const update: Record<string, unknown> = {};

    if (params.defaultKeepForever !== undefined) {
      update['privacy.defaultKeepForever'] = Boolean(params.defaultKeepForever);
    }

    if (params.defaultRetentionDays !== undefined) {
      if (params.defaultRetentionDays === null) {
        update['privacy.defaultRetentionDays'] = null;
      } else {
        const days = Math.floor(params.defaultRetentionDays);
        if (!params.defaultKeepForever) {
          if (days < MIN_RETENTION_DAYS) {
            throw new Error(`defaultRetentionDays must be at least ${MIN_RETENTION_DAYS} days`);
          }
          if (days > 3650) {
            throw new Error('defaultRetentionDays cannot exceed 3650 days (10 years)');
          }
        }
        update['privacy.defaultRetentionDays'] = days;
      }
    }

    if (Object.keys(update).length === 0) {
      throw new Error('No changes to save');
    }

    await Organisation.updateOne({ publicId: organisationId }, { $set: update });

    await auditService.logEvent({
      actorId: userId,
      organisationId,
      action: 'organisation.privacy_updated',
      resourceType: 'organisation',
      resourceId: organisationId,
      metadata: {
        changes: params,
      },
    });

    const updatedOrg = await Organisation.findOne({ publicId: organisationId }).lean();
    const updatedPrivacy = (updatedOrg as any)?.privacy || {};

    return {
      retention: {
        defaultRetentionDays: updatedPrivacy.defaultRetentionDays ?? DEFAULT_RETENTION_DAYS,
        defaultKeepForever: Boolean(updatedPrivacy.defaultKeepForever),
        minRetentionDays: MIN_RETENTION_DAYS,
      },
    };
  }

  /**
   * Purge expired files for an organisation.
   * Requires admin or owner role.
   */
  public async purgeExpiredFiles(
    userId: string,
    organisationId: string
  ): Promise<{ purgedCount: number; lastPurgeAt: Date }> {
    await assertOrgRole(userId, organisationId, 'admin');

    const org = await Organisation.findOne({
      publicId: organisationId,
      deletedAt: null,
    });

    if (!org) {
      throw new Error('Organisation not found');
    }

    const result = await retentionService.purgeExpiredFiles(organisationId);
    const lastPurgeAt = new Date();

    await Organisation.updateOne(
      { publicId: organisationId },
      { $set: { 'privacy.lastPurgeAt': lastPurgeAt } }
    );

    await auditService.logEvent({
      actorId: userId,
      organisationId,
      action: 'organisation.privacy_purge',
      resourceType: 'organisation',
      resourceId: organisationId,
      metadata: {
        purgedCount: result.purgedCount,
        lastPurgeAt,
      },
    });

    return {
      purgedCount: result.purgedCount,
      lastPurgeAt,
    };
  }

  /**
   * Export org-scoped data for DPDP compliance.
   * Requires admin or owner role.
   */
  public async exportOrgData(userId: string, organisationId: string): Promise<{
    exportedAt: string;
    organisation: Record<string, unknown>;
    members: Array<Record<string, unknown>>;
    projects: Array<Record<string, unknown>>;
    documents: Array<Record<string, unknown>>;
    auditEvents: Array<Record<string, unknown>>;
  }> {
    await assertOrgRole(userId, organisationId, 'admin');

    const org = await Organisation.findOne({
      publicId: organisationId,
      deletedAt: null,
    }).lean();

    if (!org) {
      throw new Error('Organisation not found');
    }

    const [memberships, projects, documents, auditEvents] = await Promise.all([
      Membership.find({
        organisationId: (org as any)._id,
        deletedAt: null,
      }).lean(),
      Project.find({
        organisationId,
        deletedAt: null,
      }).lean(),
      Document.find({
        organisationId,
        deletedAt: null,
      }).lean(),
      AuditEvent.find({ organisationId })
        .sort({ timestamp: -1 })
        .limit(500)
        .lean(),
    ]);

    const userIds = memberships.map((m) => m.userId);
    const users = userIds.length
      ? await User.find({ userId: { $in: userIds }, deletedAt: null })
          .select('userId name email')
          .lean()
      : [];
    const userById = new Map(users.map((u) => [u.userId, u]));

    const members = memberships.map((m) => {
      const user = userById.get(m.userId);
      return {
        name: user?.name || 'Unknown',
        email: user?.email || null,
        role: m.role,
        joinedAt: (m as any).createdAt,
      };
    });

    const extractionModel = await import('../model/extraction.model').then((m) => m.default);
    const docIds = documents.map((d) => d.documentId);
    const extractions = docIds.length
      ? await extractionModel
          .find({ documentId: { $in: docIds } })
          .sort({ documentId: 1, version: -1 })
          .lean()
      : [];
    const extractionByDoc = new Map<string, (typeof extractions)[number]>();
    for (const e of extractions) {
      if (!extractionByDoc.has(e.documentId)) {
        extractionByDoc.set(e.documentId, e);
      }
    }

    const exportedDocuments = documents.map((doc) => {
      const extraction = extractionByDoc.get(doc.documentId);
      return {
        documentId: doc.documentId,
        projectId: doc.projectId || null,
        originalFilename: doc.originalFilename,
        displayTitle: doc.displayTitle || null,
        mimeType: doc.mimeType,
        size: doc.size,
        status: doc.status,
        uploadedBy: doc.uploadedBy,
        retentionDays: doc.retentionDays,
        keepForever: doc.keepForever,
        fileExpiresAt: doc.fileExpiresAt,
        filePurgedAt: doc.filePurgedAt,
        createdAt: doc.createdAt,
        updatedAt: doc.updatedAt,
        extractedData: extraction?.data || null,
        fieldConfidence: extraction?.fieldConfidence || null,
      };
    });

    const exportedProjects = projects.map((p) => ({
      projectId: p.projectId,
      name: p.name,
      description: p.description || null,
      extractionHint: p.extractionHint || null,
      status: p.status,
      createdBy: p.createdBy,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    }));

    const exportedAuditEvents = auditEvents.map((e) => ({
      actorId: e.actorId,
      action: e.action,
      resourceType: e.resourceType,
      resourceId: e.resourceId,
      metadata: e.metadata,
      timestamp: e.timestamp,
    }));

    return {
      exportedAt: new Date().toISOString(),
      organisation: {
        organisationId: org.publicId,
        orgNumber: (org as any).orgNumber || null,
        name: org.name,
        slug: org.slug,
        website: org.website || null,
        logoUrl: org.logoUrl || null,
        gstNumber: (org as any).gstNumber || null,
        address: (org as any).address || null,
        verifiedDomain: (org as any).verifiedDomain || null,
        isDomainVerified: Boolean((org as any).isDomainVerified),
        memberCount: org.memberCount,
        privacy: (org as any).privacy || null,
        createdAt: (org as any).createdAt,
      },
      members,
      projects: exportedProjects,
      documents: exportedDocuments,
      auditEvents: exportedAuditEvents,
    };
  }
}

export default new PrivacyService();

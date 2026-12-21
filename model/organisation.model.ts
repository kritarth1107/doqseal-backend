import mongoose, { Schema, Document } from 'mongoose';
import crypto from 'crypto';

/**
 * Organisation Interface for TypeScript
 */
export interface IOrganisation extends Document {
  publicId?: string;
  orgNumber?: number;
  name: string;
  slug: string;
  planDetails?: any;
  memberCount: number;
  logoUrl?: string;
  /** GSTIN for Indian B2B invoicing */
  gstNumber?: string | null;
  address?: {
    line1?: string | null;
    line2?: string | null;
    city?: string | null;
    state?: string | null;
    postalCode?: string | null;
    country?: string | null;
  };
  /** Blob object key for organisation logo (profiles/orgs/...) */
  logoStorageKey?: string | null;
  website?: string | null;
  /** Verified email domain for auto-join (e.g. acme.com) */
  verifiedDomain?: string | null;
  /** Domain awaiting DNS verification */
  pendingDomain?: string | null;
  /** TXT verification token — proves domain ownership */
  domainVerificationToken?: string | null;
  domainVerifiedAt?: Date | null;
  isDomainVerified: boolean;
  /** When true, users with matching verified email domain auto-join on login */
  autoJoinDomain: boolean;
  isActive: boolean;
  /** Demo workspace — shared prospect account (real AI, no canned content) */
  isDemo?: boolean;
  /** One-time cleanup marker for demo showcase content */
  demoMeta?: {
    contentClearedAt?: Date;
  };
  /** Organisation-wide webhook endpoint(s) — configured in API management */
  webhooks?: {
    url: string;
    events: string[];
    enabled?: boolean;
  }[];
  /** Custom hostnames for collect.doqseal.com white-label */
  collectDomains?: {
    hostname: string;
    verified: boolean;
    verificationToken: string;
    verifiedAt?: Date | null;
  }[];

  /** Feature flags for progressive rollout */
  features?: {
    /** Legacy flag, no longer read for case packs (see utils/orgFeatures.util.ts) */
    bundles?: boolean;
    /** Per-organisation kill switch for case packs, which are on by default */
    bundlesDisabled?: boolean;
    esign?: boolean;
  };

  privacy?: {
    defaultRetentionDays?: number | null;
    defaultKeepForever?: boolean;
    lastPurgeAt?: Date | null;
  };

  deletedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Organisation Schema optimized for scalability
 */
const OrganisationSchema: Schema = new Schema(
  {
    publicId: {
      type: String,
      unique: true,
      sparse: true,
      index: true,
      comment: 'Public ID for external references',
    },
    orgNumber: {
      type: Number,
      unique: true,
      sparse: true,
      index: true,
      comment: 'Unique 8-digit organisation identifier',
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    slug: {
      type: String,
      unique: true,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    planDetails: {
      type: Schema.Types.Mixed,
      default: {},
    },
    memberCount: {
      type: Number,
      default: 0,
    },
    logoUrl: {
      type: String,
      default: null,
    },
    gstNumber: {
      type: String,
      default: null,
      trim: true,
      uppercase: true,
    },
    address: {
      line1: { type: String, default: null },
      line2: { type: String, default: null },
      city: { type: String, default: null },
      state: { type: String, default: null },
      postalCode: { type: String, default: null },
      country: { type: String, default: 'IN' },
    },
    logoStorageKey: {
      type: String,
      default: null,
    },
    website: {
      type: String,
      default: null,
    },
    verifiedDomain: {
      type: String,
      default: null,
      index: true,
      sparse: true,
    },
    pendingDomain: {
      type: String,
      default: null,
    },
    domainVerificationToken: {
      type: String,
      default: null,
    },
    domainVerifiedAt: {
      type: Date,
      default: null,
    },
    isDomainVerified: {
      type: Boolean,
      default: false,
    },
    autoJoinDomain: {
      type: Boolean,
      default: false,
    },

    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    isDemo: {
      type: Boolean,
      default: false,
      index: true,
    },
    demoMeta: {
      type: Schema.Types.Mixed,
      default: {},
    },
    webhooks: {
      type: [
        {
          url: { type: String, required: true },
          events: { type: [String], default: ['document.processed'] },
          enabled: { type: Boolean, default: true },
        },
      ],
      default: [],
    },
    collectDomains: {
      type: [
        {
          hostname: { type: String, required: true, lowercase: true, trim: true },
          verified: { type: Boolean, default: false },
          verificationToken: { type: String, required: true },
          verifiedAt: { type: Date, default: null },
        },
      ],
      default: [],
    },
    features: {
      type: {
        bundles: { type: Boolean, default: true },
        bundlesDisabled: { type: Boolean },
        esign: { type: Boolean, default: false },
      },
      default: { bundles: true, esign: false },
    },
    privacy: {
      type: {
        defaultRetentionDays: { type: Number, default: null },
        defaultKeepForever: { type: Boolean, default: false },
        lastPurgeAt: { type: Date, default: null },
      },
      default: {},
    },
    deletedAt: {
      type: Date,
      default: null,
      index: true,
    },
  },
  {
    timestamps: true,
    collection: 'organisations',
    toJSON: {
      transform: (_, ret: any) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

// ===== INDEXES =====
OrganisationSchema.index({ slug: 1, deletedAt: 1 });
OrganisationSchema.index({ isActive: 1, deletedAt: 1 });
OrganisationSchema.index(
  { verifiedDomain: 1, isDomainVerified: 1 },
  {
    unique: true,
    partialFilterExpression: {
      isDomainVerified: true,
      verifiedDomain: { $type: 'string' },
      deletedAt: null,
    },
  }
);

/**
 * Generate a unique 8-digit organisation number.
 * Uses crypto.randomInt for cryptographic randomness.
 * Checks for uniqueness and retries if the number exists.
 */
export async function generateUniqueOrgNumber(): Promise<number> {
  const MAX_ATTEMPTS = 10;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const candidate = crypto.randomInt(10000000, 100000000);
    const existing = await Organisation.findOne({ orgNumber: candidate }).lean();
    if (!existing) {
      return candidate;
    }
  }
  throw new Error('Failed to generate unique organisation number after maximum attempts');
}

OrganisationSchema.pre('save', async function (next) {
  if (this.isNew && !this.orgNumber) {
    try {
      this.orgNumber = await generateUniqueOrgNumber();
    } catch (err) {
      return next(err as Error);
    }
  }
  next();
});

/**
 * Organisation Model
 */
const Organisation = mongoose.model<IOrganisation>('Organisation', OrganisationSchema);

export default Organisation;

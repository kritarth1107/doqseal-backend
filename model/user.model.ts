import mongoose, { Schema, Document } from 'mongoose';
import crypto from 'crypto';

/**
 * User Interface for TypeScript
 */
export interface IUser extends Document {
  userId: string;
  userNumber?: number;
  name: string;
  email: string;
  avatar?: string;
  /** Blob object key for profile image */
  avatarStorageKey?: string | null;
  /** Razorpay customer id for this user's checkouts */
  razorpayCustomerId?: string | null;
  organisations?: {
    organisationId: string;
    role: string;
  }[];
  onboardingCompleted: boolean;
  onboarding?: {
    usageIntent?: 'individual' | 'team';
    jobRole?: string;
    useCases?: string[];
    completedAt?: Date;
  };
  lastLoginAt?: Date;
  lastLoginData?: any;
  connectSocials?: any;
  deletedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * User Schema optimized for high-performance and scalability
 * Handles millions of records with strategic indexing
 */
const UserSchema: Schema = new Schema(
  {
    userId: {
      type: String,
      unique: true,
      required: true,
      index: true,
      comment: 'Unique business ID for the user (e.g., UUID)',
    },
    userNumber: {
      type: Number,
      unique: true,
      sparse: true,
      index: true,
      comment: 'Unique 12-digit user identifier',
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      unique: true,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    avatar: {
      type: String,
      default: null,
    },
    avatarStorageKey: {
      type: String,
      default: null,
    },
    razorpayCustomerId: {
      type: String,
      default: null,
    },
    organisations: [
      {
        organisationId: { type: String, required: true },
        role: { type: String, required: true },
      },
    ],
    onboardingCompleted: {
      type: Boolean,
      default: false,
      index: true,
    },
    onboarding: {
      usageIntent: {
        type: String,
        enum: ['individual', 'team'],
        default: undefined,
      },
      jobRole: { type: String, default: null },
      useCases: { type: [String], default: [] },
      completedAt: { type: Date, default: null },
    },

    lastLoginAt: {
      type: Date,
      index: true,
    },
    lastLoginData: {
      type: Schema.Types.Mixed,
      default: {},
    },
    connectSocials: {
      type: Schema.Types.Mixed,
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
    collection: 'users',
    toJSON: {
      transform: (_, ret: any) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

// ===== INDEXES FOR MILLIONS OF DATA =====
// Compound indexes for common queries
UserSchema.index({ organisationId: 1, deletedAt: 1 });
UserSchema.index({ email: 1, deletedAt: 1 });
UserSchema.index({ userId: 1, deletedAt: 1 });

/**
 * Generate a unique 12-digit user number.
 * Uses crypto.randomInt for cryptographic randomness.
 * Checks for uniqueness and retries if the number exists.
 */
export async function generateUniqueUserNumber(): Promise<number> {
  const MAX_ATTEMPTS = 10;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const candidate = crypto.randomInt(100_000_000_000, 1_000_000_000_000);
    const existing = await User.findOne({ userNumber: candidate }).lean();
    if (!existing) {
      return candidate;
    }
  }
  throw new Error('Failed to generate unique user number after maximum attempts');
}

UserSchema.pre('save', async function (next) {
  if (this.isNew && !this.userNumber) {
    try {
      this.userNumber = await generateUniqueUserNumber();
    } catch (err) {
      return next(err as Error);
    }
  }
  next();
});

/**
 * User Model
 */
const User = mongoose.model<IUser>('User', UserSchema);

export default User;

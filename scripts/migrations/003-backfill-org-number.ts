/**
 * Migration: Backfill organisation.orgNumber with unique 8-digit numbers.
 * Ensures all existing organisations have a unique orgNumber field.
 */
import crypto from 'crypto';
import Organisation from '../../model/organisation.model';
import { MigrationContext } from './runner';

export const name = '003-backfill-org-number';
export const version = '1.0.0';

async function generateUniqueOrgNumber(): Promise<number> {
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

export async function up(ctx: MigrationContext): Promise<void> {
  const filter = {
    $or: [
      { orgNumber: { $exists: false } },
      { orgNumber: null },
    ],
    deletedAt: null,
  };

  if (ctx.dryRun) {
    const count = await Organisation.countDocuments(filter);
    console.log(`[migration] Would backfill orgNumber for ${count} organisations`);
    return;
  }

  const orgs = await Organisation.find(filter);
  let backfilledCount = 0;
  let failedCount = 0;

  for (const org of orgs) {
    let attempts = 0;
    const maxAttempts = 5;

    while (attempts < maxAttempts) {
      try {
        const newNumber = await generateUniqueOrgNumber();
        org.orgNumber = newNumber;
        await org.save();
        backfilledCount++;
        break;
      } catch (err: unknown) {
        const error = err as { code?: number };
        if (error.code === 11000) {
          attempts++;
          if (attempts >= maxAttempts) {
            console.error(`[migration] Failed to assign orgNumber to org ${org.publicId} after ${maxAttempts} attempts`);
            failedCount++;
          }
        } else {
          console.error(`[migration] Error assigning orgNumber to org ${org.publicId}:`, err);
          failedCount++;
          break;
        }
      }
    }
  }

  console.log(`[migration] Backfilled orgNumber for ${backfilledCount} organisations (${failedCount} failed)`);
}

/**
 * Migration: Backfill user.userNumber with unique 12-digit numbers.
 * Ensures all existing users have a unique userNumber field.
 */
import crypto from 'crypto';
import User from '../../model/user.model';
import { MigrationContext } from './runner';

export const name = '004-backfill-user-number';
export const version = '1.0.0';

async function generateUniqueUserNumber(): Promise<number> {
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

export async function up(ctx: MigrationContext): Promise<void> {
  const filter = {
    $or: [
      { userNumber: { $exists: false } },
      { userNumber: null },
    ],
    deletedAt: null,
  };

  if (ctx.dryRun) {
    const count = await User.countDocuments(filter);
    console.log(`[migration] Would backfill userNumber for ${count} users`);
    return;
  }

  const users = await User.find(filter);
  let backfilledCount = 0;
  let failedCount = 0;

  for (const user of users) {
    let attempts = 0;
    const maxAttempts = 5;

    while (attempts < maxAttempts) {
      try {
        const newNumber = await generateUniqueUserNumber();
        user.userNumber = newNumber;
        await user.save();
        backfilledCount++;
        break;
      } catch (err: unknown) {
        const error = err as { code?: number };
        if (error.code === 11000) {
          attempts++;
          if (attempts >= maxAttempts) {
            console.error(`[migration] Failed to assign userNumber to user ${user.userId} after ${maxAttempts} attempts`);
            failedCount++;
          }
        } else {
          console.error(`[migration] Error assigning userNumber to user ${user.userId}:`, err);
          failedCount++;
          break;
        }
      }
    }
  }

  console.log(`[migration] Backfilled userNumber for ${backfilledCount} users (${failedCount} failed)`);
}

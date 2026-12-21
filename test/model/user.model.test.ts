import { describe, it, expect } from 'vitest';
import User, { generateUniqueUserNumber } from '../../model/user.model';

describe('generateUniqueUserNumber', () => {
  it('generates a 12-digit number', async () => {
    const userNumber = await generateUniqueUserNumber();
    expect(userNumber).toBeGreaterThanOrEqual(100_000_000_000);
    expect(userNumber).toBeLessThan(1_000_000_000_000);
    const str = String(userNumber);
    expect(str).toMatch(/^\d{12}$/);
  });

  it('generates unique numbers on successive calls', async () => {
    const numbers = new Set<number>();
    for (let i = 0; i < 10; i++) {
      const num = await generateUniqueUserNumber();
      expect(numbers.has(num)).toBe(false);
      numbers.add(num);
    }
    expect(numbers.size).toBe(10);
  });
});

describe('User model pre-save hook', () => {
  it('auto-generates userNumber for new users', async () => {
    const user = new User({
      userId: `test-${Date.now()}-${Math.random()}`,
      name: 'Test User',
      email: `test-${Date.now()}@example.com`,
    });

    await user.save();

    expect(user.userNumber).toBeDefined();
    expect(user.userNumber).toBeGreaterThanOrEqual(100_000_000_000);
    expect(user.userNumber).toBeLessThan(1_000_000_000_000);
    const str = String(user.userNumber);
    expect(str).toMatch(/^\d{12}$/);
  });

  it('does not overwrite existing userNumber on update', async () => {
    const user = new User({
      userId: `test-${Date.now()}-${Math.random()}`,
      name: 'Test User',
      email: `test-${Date.now()}@example.com`,
    });

    await user.save();
    const originalNumber = user.userNumber;

    user.name = 'Updated Name';
    await user.save();

    expect(user.userNumber).toBe(originalNumber);
  });

  it('preserves manually set userNumber', async () => {
    const manualNumber = 123456789012;
    const user = new User({
      userId: `test-${Date.now()}-${Math.random()}`,
      name: 'Test User',
      email: `test-${Date.now()}@example.com`,
      userNumber: manualNumber,
    });

    await user.save();

    expect(user.userNumber).toBe(manualNumber);
  });
});

describe('userNumber uniqueness', () => {
  it('enforces unique index on userNumber', async () => {
    const sharedNumber = 999888777666;

    const user1 = new User({
      userId: `test-${Date.now()}-1-${Math.random()}`,
      name: 'User 1',
      email: `user1-${Date.now()}@example.com`,
      userNumber: sharedNumber,
    });
    await user1.save();

    const user2 = new User({
      userId: `test-${Date.now()}-2-${Math.random()}`,
      name: 'User 2',
      email: `user2-${Date.now()}@example.com`,
      userNumber: sharedNumber,
    });

    await expect(user2.save()).rejects.toThrow();
  });
});

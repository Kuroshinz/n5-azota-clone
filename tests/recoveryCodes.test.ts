import { NextRequest } from 'next/server';
import { POST } from '../src/app/api/auth/forgot-password/route';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { issueRecoveryCode, recoverPassword, validRecoveryCode } from '../src/server/recoveryCodes';

const fake = vi.hoisted(() => ({
  storedDigest: '',
  passwordHash: 'old-hash',
  writes: 0,
  rejected: false,
  tail: Promise.resolve(),
}));

vi.mock('../src/server/authService', () => ({
  authService: {
    comparePassword: async (password: string, hash: string) => password === 'original' && hash === 'old-hash',
    hashPassword: async (password: string) => 'hashed:' + password,
  },
}));

vi.mock('../src/server/prisma', () => {
  const tx = {
    $queryRaw: async (query: TemplateStringsArray) => query[0].includes('passwordHash')
      ? [{ passwordHash: fake.passwordHash }] : [{ id: 'account-id' }],
    $executeRaw: async (query: TemplateStringsArray, _id: string, digest: string) => {
      if (query[0].includes('INSERT INTO')) {
        fake.storedDigest = digest;
        return 1;
      }
      if (fake.storedDigest !== digest) return 0;
      fake.storedDigest = '';
      return 1;
    },
    user: { update: async ({ data }: { data: { passwordHash: string } }) => {
      if (fake.rejected) throw new Error('Database write refused');
      fake.writes++;
      fake.passwordHash = data.passwordHash;
    } },
  };
  return {
    isDatabaseConfigured: true,
    prisma: {
      user: { findUnique: async () => ({ passwordHash: fake.passwordHash }) },
      $queryRaw: async (_query: TemplateStringsArray, digest: string, phone: string) =>
        digest === fake.storedDigest && phone === '0912345678' ? [{ user_id: 'account-id' }] : [],
      $transaction: (run: (transaction: typeof tx) => Promise<unknown>) => {
        const result = fake.tail.then(async () => {
          const previous = fake.storedDigest;
          try { return await run(tx); } catch (error) { fake.storedDigest = previous; throw error; }
        });
        fake.tail = result.then(() => undefined, () => undefined);
        return result;
      },
    },
  };
});

beforeEach(() => {
  fake.storedDigest = '';
  fake.passwordHash = 'old-hash';
  fake.writes = 0;
  fake.rejected = false;
  fake.tail = Promise.resolve();
});

describe('One-time password recovery', () => {
  it('requires the current password and replaces the previous code with a digest', async () => {
    expect(await issueRecoveryCode('account-id', 'wrong')).toBeNull();
    const original = (await issueRecoveryCode('account-id', 'original'))!;
    const next = (await issueRecoveryCode('account-id', 'original'))!;
    expect(validRecoveryCode(next)).toBe(true);
    expect(fake.storedDigest).toHaveLength(64);
    expect(fake.storedDigest).not.toContain(next.replace(/-/g, ''));
    expect(await recoverPassword('0912345678', original, 'new-password')).toBe(false);
    expect(await recoverPassword('0912345678', next, 'new-password')).toBe(true);
  });

  it('accepts only one recovery when two requests use the same code', async () => {
    const code = (await issueRecoveryCode('account-id', 'original'))!;
    const results = await Promise.all([
      recoverPassword('0912345678', code, 'password-one'),
      recoverPassword('0912345678', code, 'password-two'),
    ]);
    expect(results.sort()).toEqual([false, true]);
    expect(fake.writes).toBe(1);
    expect(await recoverPassword('0912345678', code, 'password-three')).toBe(false);
  });

  it('requires the registered phone without consuming a code for an email or different phone', async () => {
    const recoveryCode = (await issueRecoveryCode('account-id', 'original'))!;
    const request = (phone: string) => POST(new NextRequest('http://localhost/api/auth/forgot-password', {
      method: 'POST', body: JSON.stringify({ phone, recoveryCode, newPassword: 'new-password' }),
    }));
    expect((await request('student@example.test')).status).toBe(400);
    expect((await request('0912345679')).status).toBe(400);
    expect((await request('0912345678')).status).toBe(200);
    expect((await request('0912345678')).status).toBe(400);
    expect(fake.writes).toBe(1);
  });

  it('preserves the code when writing a new password fails', async () => {
    const code = (await issueRecoveryCode('account-id', 'original'))!;
    fake.rejected = true;
    await expect(recoverPassword('0912345678', code, 'new-password')).rejects.toThrow();
    fake.rejected = false;
    expect(await recoverPassword('0912345678', code, 'new-password')).toBe(true);
  });
});

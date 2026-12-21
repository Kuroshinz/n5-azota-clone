import {rememberCredential} from '@/server/sessionAuthority';
import { NextRequest } from 'next/server';
import { POST } from '../src/app/api/auth/forgot-password/route';
import { POST as ownerIssue } from '../src/app/api/admin/recovery-code/route';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { issueRecoveryCode, recoverPassword, validRecoveryCode } from '../src/server/recoveryCodes';

const fake = vi.hoisted(() => ({
  storedDigest: '',
  expiresAt: null as Date | null,
  ownerRole: 'OWNER',
  targetRole: 'USER',
  jwtRole: 'OWNER',
  passwordHash: 'old-hash',
  writes: 0,
  rejected: false,
  tail: Promise.resolve(),
}));

vi.mock('../src/server/authService', () => ({
  getAuthUser: () => rememberCredential({ userId: 'owner-id', role: fake.jwtRole },'old-hash'),
  isOwner: (user: { role: string }) => user.role === 'OWNER',
  resolveEffectiveRole: (_phone: string, role: string) => role,
  authService: {
    comparePassword: async (password: string, hash: string) => password === 'original' && hash === 'old-hash',
    hashPassword: async (password: string) => 'hashed:' + password,
  },
}));

vi.mock('../src/server/prisma', () => {
  const available = () => !fake.expiresAt || fake.expiresAt.getTime() > Date.now();
  const owner = () => ({ id: 'owner-id', phone: '0912345670', role: fake.ownerRole, passwordHash: 'old-hash' });
  const target = () => ({ id: 'account-id', phone: '0912345678', role: fake.targetRole, passwordHash: fake.passwordHash });
  const tx = {
    $queryRaw: async (query: TemplateStringsArray) => query[0].includes('SELECT id, phone, role')
      ? [owner(), target()] : [target()],
    $executeRaw: async (query: TemplateStringsArray, _id: string, digest: string, expiresAt: Date | null) => {
      if (query[0].includes('INSERT INTO')) {
        fake.storedDigest = digest;
        fake.expiresAt = expiresAt;
        return 1;
      }
      if (fake.storedDigest !== digest || !available()) return 0;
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
      user: { findUnique: async ({ where }: { where: { id: string } }) =>
        where.id === 'owner-id' ? owner() : target() },
      $queryRaw: async (_query: TemplateStringsArray, digest: string, phone: string) =>
        digest === fake.storedDigest && phone === '0912345678' && available() ? [{ user_id: 'account-id' }] : [],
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
  fake.expiresAt = null;
  fake.ownerRole = 'OWNER';
  fake.targetRole = 'USER';
  fake.jwtRole = 'OWNER';
  fake.passwordHash = 'old-hash';
  fake.writes = 0;
  fake.rejected = false;
  fake.tail = Promise.resolve();
});

function requestOwnerCode(currentPassword = 'original') {
  return ownerIssue(new NextRequest('http://localhost/api/admin/recovery-code', {
    method: 'POST', body: JSON.stringify({ targetId: 'account-id', currentPassword }),
  }));
}

describe('Owner-assisted recovery', () => {
  it('rejects Admin sessions, revoked Owner roles, an incorrect password, and other Owner accounts', async () => {
    fake.jwtRole = 'ADMIN';
    expect((await requestOwnerCode()).status).toBe(403);
    fake.jwtRole = 'OWNER';
    fake.ownerRole = 'ADMIN';
    expect((await requestOwnerCode()).status).toBe(403);
    fake.ownerRole = 'OWNER';
    expect((await requestOwnerCode('wrong')).status).toBe(403);
    fake.targetRole = 'OWNER';
    expect((await requestOwnerCode()).status).toBe(403);
    expect(fake.storedDigest).toBe('');
  });

  it('replaces the old code and accepts the Owner-issued code only once', async () => {
    const oldCode = (await issueRecoveryCode('account-id', 'original'))!;
    const response = await requestOwnerCode();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const { code, expiresAt } = await response.json();
    expect(Date.parse(expiresAt) - Date.now()).toBeGreaterThan(29 * 60_000);
    expect(await recoverPassword('0912345678', oldCode, 'new-password')).toBe(false);
    expect(await recoverPassword('0912345678', code, 'new-password')).toBe(true);
    expect(await recoverPassword('0912345678', code, 'another-password')).toBe(false);
  });

  it('rejects an expired Owner-issued code', async () => {
    const { code } = await (await requestOwnerCode()).json();
    fake.expiresAt = new Date(Date.now() - 1);
    expect(await recoverPassword('0912345678', code, 'new-password')).toBe(false);
    expect(fake.writes).toBe(0);
  });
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

import { createHash, randomBytes } from 'node:crypto';
import { authService } from './authService';
import { isDatabaseConfigured, prisma } from './prisma';

const CODE_PATTERN = /^[a-f0-9]{32}$/i;

export const recoveryHeaders = { 'Cache-Control': 'no-store' };

export function passwordIsSupported(password: unknown): password is string {
  return typeof password === 'string' && password.length >= 8 &&
    new TextEncoder().encode(password).length <= 72;
}

function digestCode(code: string) {
  return createHash('sha256').update(code.toLowerCase()).digest('hex');
}

export function normalizeRecoveryCode(code: string) {
  return code.trim().replace(/-/g, '');
}

export function validRecoveryCode(code: string) {
  return CODE_PATTERN.test(normalizeRecoveryCode(code));
}

export async function getRecoveryStatus(userId: string) {
  if (!isDatabaseConfigured) throw new Error('Recovery database unavailable');
  const [record] = await prisma.$queryRaw<Array<{ created_at: Date }>>`
    SELECT created_at FROM public.account_recovery_codes WHERE user_id = ${userId}
  `;
  return record?.created_at.toISOString() ?? null;
}

export async function issueRecoveryCode(userId: string, currentPassword: string) {
  if (!isDatabaseConfigured) throw new Error('Recovery database unavailable');
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  if (!user || !(await authService.comparePassword(currentPassword, user.passwordHash))) return null;

  const code = randomBytes(16).toString('hex');
  const saved = await prisma.$transaction(async (tx) => {
    const [locked] = await tx.$queryRaw<Array<{ passwordHash: string }>>`
      SELECT "passwordHash" FROM public.users WHERE id = ${userId} FOR UPDATE
    `;
    if (locked?.passwordHash !== user.passwordHash) return false;
    await tx.$executeRaw`
      INSERT INTO public.account_recovery_codes (user_id, digest)
      VALUES (${userId}, ${digestCode(code)})
      ON CONFLICT (user_id) DO UPDATE SET digest = EXCLUDED.digest, created_at = now()
    `;
    return true;
  });

  return saved ? code.match(/.{4}/g)!.join('-') : null;
}

export async function recoverPassword(identifier: string, recoveryCode: string, newPassword: string) {
  if (!isDatabaseConfigured) throw new Error('Recovery database unavailable');
  const value = identifier.trim();
  const digest = digestCode(normalizeRecoveryCode(recoveryCode));
  // Check the random code before hashing a new password, including for unknown accounts.
  const [match] = await prisma.$queryRaw<Array<{ user_id: string }>>`
    SELECT c.user_id FROM public.account_recovery_codes c
    JOIN public.users u ON u.id = c.user_id
    WHERE c.digest = ${digest} AND (u.phone = ${value} OR lower(u.email) = lower(${value}))
  `;
  if (!match) return false;
  const passwordHash = await authService.hashPassword(newPassword);

  return prisma.$transaction(async (tx) => {
    const [user] = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM public.users WHERE id = ${match.user_id} FOR UPDATE
    `;
    if (!user) return false;
    const consumed = await tx.$executeRaw`
      DELETE FROM public.account_recovery_codes WHERE user_id = ${user.id} AND digest = ${digest}
    `;
    if (consumed !== 1) return false;
    await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
    return true;
  });
}

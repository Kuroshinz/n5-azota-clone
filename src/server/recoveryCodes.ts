import {requireLockedCredential,type SessionIdentity} from './sessionAuthority';
import { createHash, randomBytes } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { authService, resolveEffectiveRole } from './authService';
import { isDatabaseConfigured, prisma } from './prisma';

const CODE_PATTERN = /^[a-f0-9]{32}$/i;
const OWNER_CODE_LIFETIME_MS = 30 * 60 * 1_000;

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

function displayCode(code: string) {
  return code.match(/.{4}/g)!.join('-');
}

async function storeCode(tx: Prisma.TransactionClient, userId: string, code: string, expiresAt: Date | null) {
  await tx.$executeRaw`
    INSERT INTO public.account_recovery_codes (user_id, digest, expires_at)
    VALUES (${userId}, ${digestCode(code)}, ${expiresAt})
    ON CONFLICT (user_id) DO UPDATE SET digest = EXCLUDED.digest, expires_at = EXCLUDED.expires_at, created_at = now()
  `;
}

export async function getRecoveryStatus(userId: string,db:Prisma.TransactionClient=prisma) {
  if (!isDatabaseConfigured) throw new Error('Recovery database unavailable');
  const [record] = await db.$queryRaw<Array<{ created_at: Date }>>`
    SELECT created_at FROM public.account_recovery_codes WHERE user_id = ${userId}
      AND (expires_at IS NULL OR expires_at > now())
  `;
  return record?.created_at.toISOString() ?? null;
}

export async function issueRecoveryCode(userId: string, currentPassword: string,session?:SessionIdentity) {
  if (!isDatabaseConfigured) throw new Error('Recovery database unavailable');
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  if(!user)return null;
  requireLockedCredential(session,{id:userId,passwordHash:user.passwordHash});
  if(!(await authService.comparePassword(currentPassword,user.passwordHash)))return null;

  const code = randomBytes(16).toString('hex');
  const saved = await prisma.$transaction(async (tx) => {
    const [locked] = await tx.$queryRaw<Array<{ passwordHash: string }>>`
      SELECT "passwordHash" FROM public.users WHERE id = ${userId} FOR UPDATE
    `;
    requireLockedCredential(session,locked?{id:userId,passwordHash:locked.passwordHash}:undefined);
    if (locked?.passwordHash !== user.passwordHash) return false;
    await storeCode(tx, userId, code, null);
    return true;
  });

  return saved ? displayCode(code) : null;
}

type RecoveryPrincipal = { id: string; phone: string; role: string; passwordHash: string };

export async function issueOwnerRecoveryCode(ownerId: string, targetId: string, currentPassword: string,session?:SessionIdentity) {
  if (!isDatabaseConfigured) throw new Error('Recovery database unavailable');
  if (ownerId === targetId) return null;
  const owner = await prisma.user.findUnique({
    where: { id: ownerId },
    select: { id: true, phone: true, role: true, passwordHash: true },
  });
  if (!owner || resolveEffectiveRole(owner.phone, owner.role) !== 'OWNER') return null;
  requireLockedCredential(session,owner);
  if(!(await authService.comparePassword(currentPassword,owner.passwordHash)))return null;

  const code = randomBytes(16).toString('hex');
  const expiresAt = new Date(Date.now() + OWNER_CODE_LIFETIME_MS);
  const saved = await prisma.$transaction(async (tx) => {
    const users = await tx.$queryRaw<RecoveryPrincipal[]>`
      SELECT id, phone, role, "passwordHash" FROM public.users
      WHERE id IN (${ownerId}, ${targetId}) ORDER BY id FOR UPDATE
    `;
    const lockedOwner = users.find(user => user.id === ownerId);
    const target = users.find(user => user.id === targetId);
    requireLockedCredential(session,lockedOwner);
    if (!lockedOwner || resolveEffectiveRole(lockedOwner.phone, lockedOwner.role) !== 'OWNER' ||
        lockedOwner.passwordHash !== owner.passwordHash ||
        !target || resolveEffectiveRole(target.phone, target.role) === 'OWNER') return false;
    await storeCode(tx, target.id, code, expiresAt);
    return true;
  });

  return saved ? { code: displayCode(code), expiresAt } : null;
}

export async function recoverPassword(phone: string, recoveryCode: string, newPassword: string) {
  if (!isDatabaseConfigured) throw new Error('Recovery database unavailable');
  const digest = digestCode(normalizeRecoveryCode(recoveryCode));
  // Check the random code before hashing a new password, including for unknown accounts.
  const [match] = await prisma.$queryRaw<Array<{ user_id: string }>>`
    SELECT c.user_id FROM public.account_recovery_codes c
    JOIN public.users u ON u.id = c.user_id
    WHERE c.digest = ${digest} AND u.phone = ${phone}
      AND (c.expires_at IS NULL OR c.expires_at > now())
  `;
  if (!match) return false;
  const passwordHash = await authService.hashPassword(newPassword);

  return prisma.$transaction(async (tx) => {
    const [user] = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM public.users WHERE id = ${match.user_id} AND phone = ${phone} FOR UPDATE
    `;
    if (!user) return false;
    const consumed = await tx.$executeRaw`
      DELETE FROM public.account_recovery_codes WHERE user_id = ${user.id} AND digest = ${digest}
        AND (expires_at IS NULL OR expires_at > now())
    `;
    if (consumed !== 1) return false;
    await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
    return true;
  });
}

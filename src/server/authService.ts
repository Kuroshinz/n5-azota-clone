import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type {Prisma} from '@prisma/client';
import {denied} from './accessBans';
import jwt from 'jsonwebtoken';
import { prisma, isDatabaseConfigured } from './prisma';
import {rememberCredential,lockSessionActor,requireLockedCredential,type SessionIdentity} from './sessionAuthority';
import { AuthPersistenceError, InvalidAuthSession, PasswordChangeConflict } from './authErrors';

const JWT_SECRET = process.env.JWT_SECRET || (process.env.DATABASE_URL
  ? createHmac('sha256',process.env.DATABASE_URL).update('zenox-session-v2').digest('hex')
  : randomBytes(48).toString('hex'));
const TOKEN_EXPIRY = '7d';

// Dedicated Super Admin Credentials (works consistently on both Localhost & Production)
export const SUPER_ADMIN_CONFIG: {
  id: string;
  phone: string;
  email: string | null;
  fullName: string;
  role: string;
} = {
  id: 'admin-master-root',
  phone: '0999999999',
  email: 'admin@azota.vn',
  fullName: 'Chủ Sở Hữu Hệ Thống (Owner Master)',
  role: 'OWNER',
};

/**
 * Sovereign owner phone numbers.
 *
 * Every phone listed here always receives OWNER authority, even if the stored
 * account row says USER/ADMIN. This keeps co-owners independent of DB role drift
 * while SUPER_ADMIN_CONFIG keeps its reserved identity.
 */
export const SOVEREIGN_OWNER_PHONES: readonly string[] = [
  SUPER_ADMIN_CONFIG.phone,
  '0375644195',
];

/** True when the given phone number belongs to a sovereign owner. */
export function isSovereignOwnerPhone(phone?: string | null): boolean {
  if (!phone) return false;
  const normalized = phone.trim();
  return SOVEREIGN_OWNER_PHONES.includes(normalized);
}

/** Resolves the effective role, promoting sovereign owner phones to OWNER. */
export function resolveEffectiveRole(phone: string | null | undefined, storedRole: string): string {
  return isSovereignOwnerPhone(phone) ? 'OWNER' : storedRole;
}

/**
 * Parses a caller-supplied role string into a known role.
 * Unknown values fall back to USER instead of silently producing a weird role.
 */
export function normalizeRoleInput(role: unknown): 'USER' | 'TEACHER' | 'ADMIN' | 'OWNER' {
  const value = typeof role === 'string' ? role.trim().toUpperCase() : '';
  if (value === 'OWNER' || value === 'ADMIN' || value === 'TEACHER' || value === 'USER') {
    return value;
  }
  return 'USER';
}

export interface UserTokenPayload {
  userId: string;
  role: string;
  fullName: string;
  phone?: string;
  credentialVersion?: string;
  issuedMs?: number;
  iat?: number;
}

export interface SanitizedUser {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  role: string;
  createdAt: Date;
}

export interface RegisterInput {
  fullName: string;
  phone: string;
  email?: string;
  password: string;
  classroomRole?: 'teacher'|'student';
}

// In-memory fallback user database when PostgreSQL is not configured locally (stored on globalThis for Next.js webpack consistency)
const globalForAuth = globalThis as unknown as {
  __memoryUsers?: Map<string, {
    id: string;
    fullName: string;
    phone: string;
    email: string | null;
    passwordHash: string;
    role: string;
    createdAt: Date;
  }>;
};
const memoryUsers = globalForAuth.__memoryUsers || new Map<string, {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  passwordHash: string;
  role: string;
  createdAt: Date;
}>();
globalForAuth.__memoryUsers = memoryUsers;

export function getLocalUsers(): SanitizedUser[] {
  const list: SanitizedUser[] = [
    {
      id: SUPER_ADMIN_CONFIG.id,
      fullName: SUPER_ADMIN_CONFIG.fullName,
      phone: SUPER_ADMIN_CONFIG.phone,
      email: SUPER_ADMIN_CONFIG.email,
      role: 'OWNER',
      createdAt: new Date('2026-01-01T00:00:00Z'),
    }
  ];
  for (const u of memoryUsers.values()) {
    list.push({
      id: u.id,
      fullName: u.fullName,
      phone: u.phone,
      email: u.email,
      role: resolveEffectiveRole(u.phone, u.role),
      createdAt: u.createdAt,
    });
  }
  return list;
}

export function updateLocalUserRole(userId: string, newRole: string): SanitizedUser | null {
  const u = memoryUsers.get(userId);
  if (u) {
    u.role = newRole;
    return {
      id: u.id,
      fullName: u.fullName,
      phone: u.phone,
      email: u.email,
      role: resolveEffectiveRole(u.phone, u.role),
      createdAt: u.createdAt,
    };
  }
  return null;
}

export function deleteLocalUser(userId: string): boolean {
  return memoryUsers.delete(userId);
}


// Password recovery OTP store (in-memory with 15 minutes TTL)
interface PasswordResetOtpEntry {
  otp: string;
  identifier: string;
  expiresAt: number;
}
const passwordResetStore = new Map<string, PasswordResetOtpEntry>();

export function createPasswordResetOtp(identifier: string): { otp: string; expiresAt: number } {
  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  const expiresAt = Date.now() + 15 * 60 * 1000; // 15 mins
  const cleanId = identifier.trim().toLowerCase();
  passwordResetStore.set(cleanId, { otp, identifier: cleanId, expiresAt });
  return { otp, expiresAt };
}

export function verifyPasswordResetOtp(identifier: string, inputOtp: string): boolean {
  const cleanId = identifier.trim().toLowerCase();
  const entry = passwordResetStore.get(cleanId);
  if (!entry) return false;
  if (Date.now() > entry.expiresAt) {
    passwordResetStore.delete(cleanId);
    return false;
  }
  return entry.otp === inputOtp.trim();
}

export function clearPasswordResetOtp(identifier: string): void {
  const cleanId = identifier.trim().toLowerCase();
  passwordResetStore.delete(cleanId);
}

// Opaque, domain-separated fingerprint. The password hash itself never leaves
// the server. Existing (pre-binding) tokens retain their original expiry.
function credentialVersion(userId: string, passwordHash: string): string {
  return createHmac('sha256',JWT_SECRET).update(JSON.stringify(['zenox-credential-v1',userId,passwordHash])).digest('hex');
}

function matchesCredential(claims: UserTokenPayload, passwordHash: string): boolean {
  if (claims.credentialVersion === undefined) return true;
  if (typeof claims.credentialVersion !== 'string' || !/^[a-f0-9]{64}$/.test(claims.credentialVersion)
      || typeof passwordHash !== 'string') return false;
  return timingSafeEqual(Buffer.from(claims.credentialVersion,'hex'),
    Buffer.from(credentialVersion(claims.userId,passwordHash),'hex'));
}

export class AuthService {
  async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, 12);
  }

  async comparePassword(password: string, hash: string): Promise<boolean> {
    return bcrypt.compare(password, hash);
  }

  createToken(payload: UserTokenPayload, passwordHash?: string): string {
    return jwt.sign({...payload,issuedMs:Date.now(),...(passwordHash === undefined ? {} : {credentialVersion:credentialVersion(payload.userId,passwordHash)})}, JWT_SECRET, { expiresIn: TOKEN_EXPIRY });
  }

  verifyToken(token: string): UserTokenPayload | null {
    try {
      const decoded = jwt.verify(token, JWT_SECRET) as UserTokenPayload;
      return decoded;
    } catch {
      return null;
    }
  }

  async registerUser(input: RegisterInput): Promise<SanitizedUser> {
    return (await this.registerSession(input)).user;
  }

  async registerSession(input: RegisterInput): Promise<{user: SanitizedUser; token: string}> {
    const cleanPhone = input.phone.trim();
    const cleanEmail = input.email ? input.email.trim().toLowerCase() : null;

    // Prevent registering with reserved Super Admin credentials
    if ((isDatabaseConfigured && isSovereignOwnerPhone(cleanPhone)) || cleanPhone === SUPER_ADMIN_CONFIG.phone || (cleanEmail && cleanEmail === SUPER_ADMIN_CONFIG.email)) {
      throw new Error('Số điện thoại hoặc Email này được bảo lưu cho Quản trị viên');
    }

    // 1. Try PostgreSQL via Prisma if configured
    if (isDatabaseConfigured) {
      try {
        const existingByPhone = await prisma.user.findUnique({
          where: { phone: cleanPhone }
        });
        if (existingByPhone) {
          throw new Error('Số điện thoại đã được đăng ký');
        }

        if (cleanEmail) {
          const existingByEmail = await prisma.user.findUnique({
            where: { email: cleanEmail }
          });
          if (existingByEmail) {
            throw new Error('Email đã được đăng ký');
          }
        }

        const passwordHash = await this.hashPassword(input.password);

        // Normal users registered via UI will strictly receive USER role
        const effectiveRole = resolveEffectiveRole(cleanPhone, 'USER');
        const data = {
          fullName: input.fullName.trim(), phone: cleanPhone, email: cleanEmail,
          passwordHash, role: effectiveRole,
        };
        const user = input.classroomRole ? await prisma.$transaction(async tx=>{
          const created=await tx.user.create({data});
          await tx.$executeRaw`INSERT INTO zenox_classroom_profiles(user_id,role) VALUES(${created.id},${input.classroomRole})`;
          return created;
        }) : await prisma.user.create({data});

        const sanitized = {
          id: user.id,
          fullName: user.fullName,
          phone: user.phone,
          email: user.email,
          role: resolveEffectiveRole(user.phone, user.role),
          createdAt: user.createdAt
        };
        return {user:sanitized,token:this.createToken({
          userId:user.id,fullName:user.fullName,phone:user.phone,role:sanitized.role
        },passwordHash)};
      } catch (err: any) {
        if (
          err.message === 'Số điện thoại đã được đăng ký' ||
          err.message === 'Email đã được đăng ký' ||
          err.message.includes('được bảo lưu')
        ) {
          throw err;
        }
        if (err?.code === 'P2002') throw new Error('Số điện thoại hoặc Email đã được đăng ký');
        throw new AuthPersistenceError();
      }
    }

    if (process.env.NODE_ENV === 'production') throw new AuthPersistenceError();
    // In-memory fallback
    for (const u of memoryUsers.values()) {
      if (u.phone === cleanPhone) {
        throw new Error('Số điện thoại đã được đăng ký');
      }
      if (cleanEmail && u.email === cleanEmail) {
        throw new Error('Email đã được đăng ký');
      }
    }

    const passwordHash = await this.hashPassword(input.password);
    const newId = `user-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

    const effectiveRole = resolveEffectiveRole(cleanPhone, 'USER');
    const userRecord = {
      id: newId,
      fullName: input.fullName.trim(),
      phone: cleanPhone,
      email: cleanEmail,
      passwordHash,
      role: effectiveRole,
      createdAt: new Date(),
    };

    memoryUsers.set(newId, userRecord);

    const sanitized = {
      id: userRecord.id,
      fullName: userRecord.fullName,
      phone: userRecord.phone,
      email: userRecord.email,
      role: resolveEffectiveRole(userRecord.phone, userRecord.role),
      createdAt: userRecord.createdAt
    };
    return {user:sanitized,token:this.createToken({
      userId:userRecord.id,role:sanitized.role,fullName:userRecord.fullName,phone:userRecord.phone
    },passwordHash)};
  }

  async loginUser(identifier: string, password: string): Promise<{ user: SanitizedUser; token: string }> {
    const cleanId = identifier.trim().toLowerCase() === 'admin' ? SUPER_ADMIN_CONFIG.phone : identifier.trim();

    // 1. Try PostgreSQL via Prisma for regular users if configured
    if (isDatabaseConfigured) {
      try {
        const user = await prisma.user.findFirst({
          where: {
            OR: [
              { phone: cleanId },
              { email: cleanId.toLowerCase() }
            ]
          }
        });

        if (user) {
          const isMatch = await this.comparePassword(password, user.passwordHash);
          if (!isMatch) {
            throw new Error('Mật khẩu không chính xác');
          }

          const effectiveRole = resolveEffectiveRole(user.phone, user.role);

          if (isSovereignOwnerPhone(user.phone) && user.role !== 'OWNER') {
            try {
              await prisma.user.update({
                where: { id: user.id },
                data: { role: 'OWNER' }
              });
            } catch {}
          }

          const sanitized: SanitizedUser = {
            id: user.id,
            fullName: user.fullName,
            phone: user.phone,
            email: user.email,
            role: effectiveRole,
            createdAt: user.createdAt
          };

          const token = this.createToken({
            userId: user.id,
            role: sanitized.role,
            fullName: user.fullName,
            phone: user.phone
          },user.passwordHash);

          return { user: sanitized, token };
        }
      } catch (err: any) {
        if (err.message === 'Mật khẩu không chính xác') {
          throw err;
        }
        throw new AuthPersistenceError();
      }
      throw new Error('Thông tin đăng nhập không hợp lệ');
    }

    if (process.env.NODE_ENV === 'production') throw new AuthPersistenceError();
    // 2. Check in-memory store
    for (const memUser of memoryUsers.values()) {
      if (memUser.phone === cleanId || (memUser.email && memUser.email.toLowerCase() === cleanId.toLowerCase())) {
        const verifiedHash=memUser.passwordHash;
        const isMatch = await this.comparePassword(password, verifiedHash);
        if (!isMatch) {
          throw new Error('Mật khẩu không chính xác');
        }

        const sanitized: SanitizedUser = {
          id: memUser.id,
          fullName: memUser.fullName,
          phone: memUser.phone,
          email: memUser.email,
          role: resolveEffectiveRole(memUser.phone, memUser.role),
          createdAt: memUser.createdAt
        };

        const token = this.createToken({
          userId: memUser.id,
          role: sanitized.role,
          fullName: memUser.fullName,
          phone: memUser.phone
        },verifiedHash);

        return { user: sanitized, token };
      }
    }

    throw new Error('Tài khoản không tồn tại');
  }

  async updateProfile(userId: string, data: { fullName?: string; email?: string },session?:SessionIdentity): Promise<SanitizedUser> {
    if((data.fullName!==undefined&&typeof data.fullName!=='string')||(data.email!==undefined&&typeof data.email!=='string'))throw new Error('Thông tin hồ sơ không hợp lệ');
    const cleanName = data.fullName?.trim();
    if (cleanName !== undefined && (cleanName.length < 2||cleanName.length>200)) {
      throw new Error('Họ và tên phải từ 2 đến 200 ký tự');
    }

    const cleanEmail = data.email !== undefined ? (data.email.trim().toLowerCase() || null) : undefined;
    if (cleanEmail) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(cleanEmail)||cleanEmail.length>254) {
        throw new Error('Định dạng email không hợp lệ');
      }
    }


    const reservedEmail=Boolean(cleanEmail&&cleanEmail===SUPER_ADMIN_CONFIG.email);
    const reservedError=new Error('Email này được bảo lưu.');
    if(reservedEmail&&!session&&userId!==SUPER_ADMIN_CONFIG.id)throw reservedError;

    // 2. Database update
    if (isDatabaseConfigured) {
      try {
        const update = {where:{id:userId},data:{fullName:cleanName,email:cleanEmail}};
        const updated = session?await prisma.$transaction(async tx=>{
          if(session.userId!==userId)throw new InvalidAuthSession();
          const actor=await lockSessionActor(tx,session,'update');
          if(reservedEmail&&actor.id!==SUPER_ADMIN_CONFIG.id&&!isSovereignOwnerPhone(actor.phone))throw reservedError;
          return tx.user.update(update);
        }):await prisma.user.update(update);
        return {
          id: updated.id,
          fullName: updated.fullName,
          phone: updated.phone,
          email: updated.email,
          role: resolveEffectiveRole(updated.phone, updated.role),
          createdAt: updated.createdAt,
        };
      } catch (e: any) {
        if(e instanceof InvalidAuthSession||e===reservedError)throw e;
        if (e?.code === 'P2002') throw new Error('Email đã được đăng ký');
        throw new AuthPersistenceError();
      }
    }

    if (process.env.NODE_ENV === 'production') throw new AuthPersistenceError();
    // 3. In-memory update
    const memUser = memoryUsers.get(userId);
    if(reservedEmail&&userId!==SUPER_ADMIN_CONFIG.id)throw reservedError;
    if (!memUser) {
      throw new Error('Người dùng không tồn tại');
    }
    if (cleanName) memUser.fullName = cleanName;
    if (cleanEmail !== undefined) memUser.email = cleanEmail;

    return {
      id: memUser.id,
      fullName: memUser.fullName,
      phone: memUser.phone,
      email: memUser.email,
      role: memUser.role,
      createdAt: memUser.createdAt,
    };
  }

  async changePassword(userId: string, input: { oldPassword: string; newPassword: string },session?:SessionIdentity): Promise<{token:string}> {
    if (!input.oldPassword) {
      throw new Error('Vui lòng nhập mật khẩu hiện tại');
    }
    if (!input.newPassword || input.newPassword.length < 6) {
      throw new Error('Mật khẩu mới phải có ít nhất 6 ký tự');
    }


    // 2. Database User Password change
    if (isDatabaseConfigured) {
      try {
        const user = await prisma.user.findUnique({ where: { id: userId } });
        if (user) {
          requireLockedCredential(session,user);
          const isMatch = await this.comparePassword(input.oldPassword, user.passwordHash);
          if (!isMatch) {
            throw new Error('Mật khẩu hiện tại không chính xác');
          }
          const hash = await this.hashPassword(input.newPassword);
          const updated=await prisma.user.updateMany({
            where: { id: userId, passwordHash: user.passwordHash },
            data: { passwordHash: hash }
          });
          if(updated.count!==1)throw new PasswordChangeConflict();
          return {token:this.createToken({userId,role:resolveEffectiveRole(user.phone,user.role),
            fullName:user.fullName,phone:user.phone},hash)};
        }
      } catch (e: any) {
        if (e instanceof InvalidAuthSession || e instanceof PasswordChangeConflict || e.message === 'Mật khẩu hiện tại không chính xác') throw e;
        throw new AuthPersistenceError();
      }
      throw new InvalidAuthSession();
    }
    if (process.env.NODE_ENV === 'production') throw new AuthPersistenceError();

    // 3. In-memory User Password change
    const memUser = memoryUsers.get(userId);
    if (!memUser) {
      throw new Error('Người dùng không tồn tại');
    }
    const verifiedHash=memUser.passwordHash;
    const isMatch = await this.comparePassword(input.oldPassword, verifiedHash);
    if (!isMatch) {
      throw new Error('Mật khẩu hiện tại không chính xác');
    }
    const hash=await this.hashPassword(input.newPassword);
    if(memoryUsers.get(userId)?.passwordHash!==verifiedHash)throw new PasswordChangeConflict();
    memUser.passwordHash=hash;
    return {token:this.createToken({userId,role:resolveEffectiveRole(memUser.phone,memUser.role),
      fullName:memUser.fullName,phone:memUser.phone},hash)};
  }

  async getUserById(id: string,db:Pick<Prisma.TransactionClient,'user'>=prisma): Promise<SanitizedUser | null> {

    if (isDatabaseConfigured) {
      try {
        const user = await db.user.findUnique({
          where: { id },
          select:{id:true,fullName:true,phone:true,email:true,role:true,createdAt:true}
        });
        if (user) {
          return {
            id: user.id,
            fullName: user.fullName,
            phone: user.phone,
            email: user.email,
            role: resolveEffectiveRole(user.phone, user.role),
            createdAt: user.createdAt
          };
        }
      } catch { throw new AuthPersistenceError(); }
      return null;
    }

    if (process.env.NODE_ENV === 'production') throw new AuthPersistenceError();
    const mem = memoryUsers.get(id);
    if (mem) {
      return {
        id: mem.id,
        fullName: mem.fullName,
        phone: mem.phone,
        email: mem.email,
        role: resolveEffectiveRole(mem.phone, mem.role),
        createdAt: mem.createdAt
      };
    }

    return null;
  }

  async adminCreateUser(input: {
    fullName: string;
    phone: string;
    email?: string;
    password?: string;
    role?: string;
  }): Promise<SanitizedUser> {
    const cleanPhone = input.phone.trim();
    const cleanEmail = input.email ? input.email.trim().toLowerCase() : null;
    const cleanRole = normalizeRoleInput(input.role);
    if (!input.password || input.password.length < 8) throw new Error('Mật khẩu quá ngắn');
    const plainPassword = input.password;

    // Prevent duplicate phone/email with super admin
    if ((isDatabaseConfigured && isSovereignOwnerPhone(cleanPhone)) || cleanPhone === SUPER_ADMIN_CONFIG.phone || (cleanEmail && cleanEmail === SUPER_ADMIN_CONFIG.email)) {
      throw new Error('Số điện thoại hoặc Email này được bảo lưu cho Super Admin');
    }

    if (isDatabaseConfigured) {
      try {
        const existingByPhone = await prisma.user.findUnique({ where: { phone: cleanPhone } });
        if (existingByPhone) throw new Error('Số điện thoại đã tồn tại trên hệ thống');

        if (cleanEmail) {
          const existingByEmail = await prisma.user.findUnique({ where: { email: cleanEmail } });
          if (existingByEmail) throw new Error('Email đã tồn tại trên hệ thống');
        }

        const passwordHash = await this.hashPassword(plainPassword);
        const user = await prisma.user.create({
          data: {
            fullName: input.fullName.trim(),
            phone: cleanPhone,
            email: cleanEmail,
            passwordHash,
            role: cleanRole,
          }
        });

        return {
          id: user.id,
          fullName: user.fullName,
          phone: user.phone,
          email: user.email,
          role: resolveEffectiveRole(user.phone, user.role),
          createdAt: user.createdAt,
        };
      } catch (e: any) {
        if (e.message.includes('tồn tại') || e.message.includes('bảo lưu')) throw e;
        if (e?.code === 'P2002') throw new Error('Số điện thoại hoặc Email đã tồn tại trên hệ thống');
        throw new AuthPersistenceError();
      }
    }
    if (process.env.NODE_ENV === 'production') throw new AuthPersistenceError();

    // Fallback in-memory
    for (const u of memoryUsers.values()) {
      if (u.phone === cleanPhone) throw new Error('Số điện thoại đã tồn tại trên hệ thống');
      if (cleanEmail && u.email === cleanEmail) throw new Error('Email đã tồn tại trên hệ thống');
    }

    const passwordHash = await this.hashPassword(plainPassword);
    const newId = `user-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const userRecord = {
      id: newId,
      fullName: input.fullName.trim(),
      phone: cleanPhone,
      email: cleanEmail,
      passwordHash,
      role: cleanRole,
      createdAt: new Date(),
    };
    memoryUsers.set(newId, userRecord);

    return {
      id: userRecord.id,
      fullName: userRecord.fullName,
      phone: userRecord.phone,
      email: userRecord.email,
      role: resolveEffectiveRole(userRecord.phone, userRecord.role),
      createdAt: userRecord.createdAt,
    };
  }

    async requestPasswordReset(identifier: string): Promise<{ success: boolean; otp?: string; expiresAt?: number; error?: string }> {
    const cleanId = identifier.trim().toLowerCase();
    if (!cleanId) {
      return { success: false, error: 'Vui lòng nhập số điện thoại hoặc email đã đăng ký' };
    }

    // 1. Check Super Admin
    let userFound = cleanId === SUPER_ADMIN_CONFIG.phone || (SUPER_ADMIN_CONFIG.email && cleanId === SUPER_ADMIN_CONFIG.email.toLowerCase());

    // 2. Check Database
    if (!userFound && isDatabaseConfigured) {
      try {
        const dbUser = await prisma.user.findFirst({
          where: {
            OR: [
              { phone: cleanId },
              { email: cleanId }
            ]
          }
        });
        if (dbUser) userFound = true;
      } catch (err: any) {
        console.warn('Prisma check user for reset failed:', err.message);
      }
    }

    // 3. Check memory store
    if (!userFound) {
      for (const mem of memoryUsers.values()) {
        if (mem.phone.toLowerCase() === cleanId || (mem.email && mem.email.toLowerCase() === cleanId)) {
          userFound = true;
          break;
        }
      }
    }

    if (!userFound) {
      return { success: false, error: 'Không tìm thấy tài khoản với số điện thoại hoặc email này' };
    }

    const { otp, expiresAt } = createPasswordResetOtp(cleanId);
    return { success: true, otp, expiresAt };
  }

  async resetPasswordWithOtp(identifier: string, inputOtp: string, newPassword: string): Promise<{ success: boolean; error?: string }> {
    const cleanId = identifier.trim().toLowerCase();
    if (!cleanId) return { success: false, error: 'Số điện thoại hoặc email không hợp lệ' };

    if (!verifyPasswordResetOtp(cleanId, inputOtp)) {
      return { success: false, error: 'Mã xác nhận (OTP) không chính xác hoặc đã hết hạn' };
    }

    if (!newPassword || newPassword.length < 6) {
      return { success: false, error: 'Mật khẩu mới phải có tối thiểu 6 ký tự' };
    }

    const newHash = await this.hashPassword(newPassword);


    // 2. Database
    if (isDatabaseConfigured) {
      try {
        const dbUser = await prisma.user.findFirst({
          where: {
            OR: [
              { phone: cleanId },
              { email: cleanId }
            ]
          }
        });
        if (dbUser) {
          await prisma.user.update({
            where: { id: dbUser.id },
            data: { passwordHash: newHash }
          });
          clearPasswordResetOtp(cleanId);
          return { success: true };
        }
      } catch (err: any) {
        console.warn('Prisma reset password error:', err.message);
      }
    }

    // 3. Memory
    for (const mem of memoryUsers.values()) {
      if (mem.phone.toLowerCase() === cleanId || (mem.email && mem.email.toLowerCase() === cleanId)) {
        mem.passwordHash = newHash;
        clearPasswordResetOtp(cleanId);
        return { success: true };
      }
    }

    return { success: false, error: 'Không thể cập nhật mật khẩu cho tài khoản' };
  }

  async adminResetPassword(userId: string, newPassword: string): Promise<boolean> {
    if (!newPassword || newPassword.length < 6) {
      throw new Error('Mật khẩu mới phải có tối thiểu 6 ký tự');
    }

    if (isDatabaseConfigured) {
      try {
        const hash = await this.hashPassword(newPassword);
        await prisma.user.update({
          where: { id: userId },
          data: { passwordHash: hash }
        });
        return true;
      } catch { throw new AuthPersistenceError(); }
    }
    if (process.env.NODE_ENV === 'production') throw new AuthPersistenceError();

    const memUser = memoryUsers.get(userId);
    if (!memUser) throw new Error('Người dùng không tồn tại');
    memUser.passwordHash = await this.hashPassword(newPassword);
    return true;
  }

  async adminUpdateUser(userId: string, data: {
    fullName?: string;
    phone?: string;
    email?: string;
    role?: string;
  }): Promise<SanitizedUser> {
    const cleanName = data.fullName?.trim();
    const cleanPhone = data.phone?.trim();
    const cleanEmail = data.email !== undefined ? (data.email.trim() ? data.email.trim().toLowerCase() : null) : undefined;
    const cleanRole = data.role !== undefined ? normalizeRoleInput(data.role) : undefined;

    if (!isDatabaseConfigured && process.env.NODE_ENV !== 'production' && userId === SUPER_ADMIN_CONFIG.id) {
      if (cleanName) SUPER_ADMIN_CONFIG.fullName = cleanName;
      if (cleanEmail !== undefined) SUPER_ADMIN_CONFIG.email = cleanEmail;
      return {
        id: SUPER_ADMIN_CONFIG.id,
        fullName: SUPER_ADMIN_CONFIG.fullName,
        phone: SUPER_ADMIN_CONFIG.phone,
        email: SUPER_ADMIN_CONFIG.email,
        role: SUPER_ADMIN_CONFIG.role,
        createdAt: new Date('2026-01-01T00:00:00Z'),
      };
    }

    if (isDatabaseConfigured) {
      try {
        const updated = await prisma.user.update({
          where: { id: userId },
          data: {
            fullName: cleanName,
            phone: cleanPhone,
            email: cleanEmail,
            role: cleanRole,
          }
        });
        return {
          id: updated.id,
          fullName: updated.fullName,
          phone: updated.phone,
          email: updated.email,
          role: resolveEffectiveRole(updated.phone, updated.role),
          createdAt: updated.createdAt,
        };
      } catch { throw new AuthPersistenceError(); }
    }
    if (process.env.NODE_ENV === 'production') throw new AuthPersistenceError();

    const memUser = memoryUsers.get(userId);
    if (!memUser) throw new Error('Người dùng không tồn tại');
    if (cleanName) memUser.fullName = cleanName;
    if (cleanPhone) memUser.phone = cleanPhone;
    if (cleanEmail !== undefined) memUser.email = cleanEmail;
    if (cleanRole) memUser.role = cleanRole;

    return {
      id: memUser.id,
      fullName: memUser.fullName,
      phone: memUser.phone,
      email: memUser.email,
      role: resolveEffectiveRole(memUser.phone, memUser.role),
      createdAt: memUser.createdAt,
    };
  }
}

export const authService = new AuthService();

export async function getAuthUser(req: any, options: { rejectInvalid?: boolean } = {}): Promise<UserTokenPayload | null> {
  let token: string | null = null;
  if (req?.cookies && typeof req.cookies.get === 'function') {
    token = req.cookies.get('azota_token')?.value || null;
  }
  if (!token && req?.headers) {
    const authHeader = req.headers.get ? req.headers.get('authorization') : req.headers['authorization'];
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.substring(7);
    } else {
      const cookieHeader = req.headers.get ? req.headers.get('cookie') : req.headers['cookie'];
      if (cookieHeader && cookieHeader.includes('azota_token=')) {
        const m = cookieHeader.match(/azota_token=([^;]+)/);
        if (m) token = m[1];
      }
    }
  }
  if (!token) return null;
  const invalid = () => {
    if (options.rejectInvalid) throw new InvalidAuthSession();
    return null;
  };
  const claims = authService.verifyToken(token);
  if (!claims || typeof claims.userId !== 'string' || !claims.userId) return invalid();
  if (isDatabaseConfigured) {
    let account;
    try {
      account = await prisma.user.findUnique({
        where: { id: claims.userId },
        select: { id: true, phone: true, role: true, fullName: true, passwordHash: true },
      });
    } catch {
      throw new AuthPersistenceError();
    }
    if (!account || !matchesCredential(claims,account.passwordHash)) return invalid();
    if (resolveEffectiveRole(account.phone,account.role)!=='OWNER' &&
        await denied(req,{id:account.id,issued:claims.issuedMs??(claims.iat??0)*1000})) return invalid();
    return rememberCredential({ userId: account.id, phone: account.phone, fullName: account.fullName,
      role: resolveEffectiveRole(account.phone, account.role) },account.passwordHash);
  }
  if (process.env.NODE_ENV === 'production') throw new AuthPersistenceError();
  // Isolated development/test mode retains synthetic fixture tokens.
  const local = memoryUsers.get(claims.userId);
  if (local && !matchesCredential(claims,local.passwordHash)) return invalid();
  if (local) return { userId: local.id, phone: local.phone, fullName: local.fullName,
    role: resolveEffectiveRole(local.phone, local.role) };
  return claims.credentialVersion === undefined ? claims : invalid();
}

export function clearMemoryUsers() { memoryUsers.clear(); }

(globalThis as any).__clearMemoryStores = () => { memoryUsers.clear(); };

export function isOwner(user: any): boolean {
  if (!user) return false;
  const role = user.role;
  const id = user.userId || user.id;
  const phone = user.phone;
  return (
    role === 'OWNER' ||
    id === SUPER_ADMIN_CONFIG.id ||
    isSovereignOwnerPhone(phone)
  );
}

export function isAdminOrOwner(user: any): boolean {
  if (!user) return false;
  const role = user.role;
  const id = user.userId || user.id;
  const phone = user.phone;
  return (
    role === 'ADMIN' ||
    role === 'OWNER' ||
    id === SUPER_ADMIN_CONFIG.id ||
    isSovereignOwnerPhone(phone)
  );
}

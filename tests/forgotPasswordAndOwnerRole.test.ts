import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { authService, SUPER_ADMIN_CONFIG, isOwner, isAdminOrOwner } from '../src/server/authService';
import { POST as forgotPasswordHandler } from '../src/app/api/auth/forgot-password/route';
import { POST as systemHandler } from '../src/app/api/admin/system/route';
import { PATCH as userRolePatchHandler, POST as userPostHandler } from '../src/app/api/admin/users/route';

describe('Forgot Password Flow & OWNER Sovereign Role Enforcement', () => {
  const studentPhone = '0912345678';
  const normalAdminPhone = '0922334455';

  beforeEach(async () => {
    // 1. Create a regular student
    try {
      await authService.registerUser({
        fullName: 'Học Sinh Quên Mật Khẩu',
        phone: studentPhone,
        password: 'initialPassword123',
      });
    } catch {}

    // 2. Create a regular ADMIN
    try {
      await authService.adminCreateUser({
        fullName: 'Quản Trị Viên Phụ',
        phone: normalAdminPhone,
        password: 'adminSubPassword123',
        role: 'ADMIN',
      });
    } catch {}
  });

  describe('Part 1: Forgot Password & Account Recovery', () => {
    it('retires OTP without revealing a code or distinguishing existing accounts', async () => {
      for (const identifier of [studentPhone, '0900000000']) {
        const response = await forgotPasswordHandler(new NextRequest('http://localhost/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ action: 'request_otp', identifier }),
        }));
        expect(response.status).toBe(410);
        expect(response.headers.get('cache-control')).toBe('no-store');
        expect(await response.json()).not.toHaveProperty('otp');
      }
    });
  });

  describe('Part 2: OWNER Sovereign Authority Protection', () => {
    it('should forbid normal ADMIN from executing system restore, while allowing OWNER', async () => {
      const normalAdminToken = authService.createToken({
        userId: 'normal-admin-id',
        role: 'ADMIN',
        fullName: 'Admin Phụ',
      });

      const ownerToken = authService.createToken({
        userId: SUPER_ADMIN_CONFIG.id,
        role: 'OWNER',
        fullName: SUPER_ADMIN_CONFIG.fullName,
      });

      // 1. Normal Admin tries to call system restore -> 403 Forbidden
      const reqDenied = new NextRequest('http://localhost:3000/api/admin/system', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${normalAdminToken}`,
        },
        body: JSON.stringify({ action: 'restore', exams: [] }),
      });
      const resDenied = await systemHandler(reqDenied);
      expect(resDenied.status).toBe(403);
      const dataDenied = await resDenied.json();
      expect(dataDenied.error).toContain('Chủ sở hữu (OWNER)');

      // 2. OWNER calls system restore -> 200 OK
      const reqAllowed = new NextRequest('http://localhost:3000/api/admin/system', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`,
        },
        body: JSON.stringify({ action: 'restore', exams: [] }),
      });
      const resAllowed = await systemHandler(reqAllowed);
      expect(resAllowed.status).toBe(200);
    });

    it('should forbid normal ADMIN from delegating or altering ADMIN role, while allowing OWNER', async () => {
      const normalAdminToken = authService.createToken({
        userId: 'normal-admin-id',
        role: 'ADMIN',
        fullName: 'Admin Phụ',
      });

      const ownerToken = authService.createToken({
        userId: SUPER_ADMIN_CONFIG.id,
        role: 'OWNER',
        fullName: SUPER_ADMIN_CONFIG.fullName,
      });

      // Normal Admin tries to promote student to ADMIN -> 403 Forbidden
      const reqPromoteDenied = new NextRequest('http://localhost:3000/api/admin/users', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${normalAdminToken}`,
        },
        body: JSON.stringify({ userId: 'student-id-1', newRole: 'ADMIN' }),
      });
      const resPromoteDenied = await userRolePatchHandler(reqPromoteDenied);
      expect(resPromoteDenied.status).toBe(403);
      const dataPromote = await resPromoteDenied.json();
      expect(dataPromote.error).toContain('Chủ sở hữu (OWNER)');

      // Normal Admin tries to modify OWNER -> 403 Forbidden
      const reqTouchOwner = new NextRequest('http://localhost:3000/api/admin/users', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${normalAdminToken}`,
        },
        body: JSON.stringify({ userId: SUPER_ADMIN_CONFIG.id, newRole: 'USER' }),
      });
      const resTouchOwner = await userRolePatchHandler(reqTouchOwner);
      expect(resTouchOwner.status).toBe(403);

      // Reset a persisted test account and verify the new credential.
      const student = await authService.loginUser(studentPhone, 'initialPassword123');
      const reqEmergency = new NextRequest('http://localhost:3000/api/admin/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`,
        },
        body: JSON.stringify({
          action: 'owner_reset_password',
          targetUserId: student.user.id,
          newPassword: 'newOwnerPassword123@',
        }),
      });
      const resEmergency = await userPostHandler(reqEmergency);
      expect(resEmergency.status).toBe(200);
      const dataEmergency = await resEmergency.json();
      expect(dataEmergency.success).toBe(true);
      await expect(authService.loginUser(studentPhone, 'initialPassword123')).rejects.toThrow();
      expect((await authService.loginUser(studentPhone, 'newOwnerPassword123@')).user.id).toBe(student.user.id);
    });

    it('should grant sovereign OWNER authority to co-owner phone 0375644195', async () => {
      const coOwnerPhone = '0375644195';
      let coOwnerUser;
      try {
        coOwnerUser = await authService.registerUser({
          fullName: 'Đồng Chủ Sở Hữu Tối Cao',
          phone: coOwnerPhone,
          password: 'superOwnerPassword2026@',
        });
      } catch {
        const res = await authService.loginUser(coOwnerPhone, 'superOwnerPassword2026@');
        coOwnerUser = res.user;
      }

      // 1. Effective role must resolve to OWNER
      expect(coOwnerUser.role).toBe('OWNER');

      // 2. isOwner and isAdminOrOwner must both return true
      expect(isOwner(coOwnerUser)).toBe(true);
      expect(isAdminOrOwner(coOwnerUser)).toBe(true);

      // 3. Token generated must carry OWNER role
      const token = authService.createToken({
        userId: coOwnerUser.id,
        role: coOwnerUser.role,
        fullName: coOwnerUser.fullName,
      });
      const decoded = authService.verifyToken(token);
      expect(decoded?.role).toBe('OWNER');

      // 4. Co-owner can access sovereign endpoints (e.g., system restore)
      const reqRestore = new NextRequest('http://localhost:3000/api/admin/system', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'restore', exams: [] }),
      });
      const resRestore = await systemHandler(reqRestore);
      expect(resRestore.status).toBe(200);

      // 5. Attempting to demote co-owner by normal admin must be rejected (403)
      const normalAdminToken = authService.createToken({
        userId: 'normal-admin-id',
        role: 'ADMIN',
        fullName: 'Admin Phụ',
      });
      const reqDemote = new NextRequest('http://localhost:3000/api/admin/users', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${normalAdminToken}`,
        },
        body: JSON.stringify({ userId: coOwnerUser.id, newRole: 'USER' }),
      });
      const resDemote = await userRolePatchHandler(reqDemote);
      expect(resDemote.status).toBe(403);
    });
  });
});

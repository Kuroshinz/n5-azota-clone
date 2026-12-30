import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { authService, getAuthUser } from '@/server/authService';
import { POST as register } from '@/app/api/auth/register/route';
import { POST as login } from '@/app/api/auth/login/route';
import { GET as adminExams } from '@/app/api/admin/exams/route';

const db = vi.hoisted(() => ({
  configured: true,
  $queryRaw: vi.fn(),
  user: { findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
  exam: { findMany: vi.fn() },
}));
vi.mock('@/server/prisma', () => ({ get isDatabaseConfigured() { return db.configured; }, prisma: db }));
const account = { id: 'qa-account', role: 'USER', phone: '0955500091', fullName: 'Current Name',passwordHash:'fake' };
const token = authService.createToken({userId:account.id, role:'ADMIN', fullName:'Old Name', phone:'0999999999'});
const request = (body?: object, jwt = token) => new NextRequest('http://localhost/api/test', {
  headers: jwt ? { authorization: 'Bearer ' + jwt } : {},
  ...(body ? { method:'POST', body:JSON.stringify(body) } : {}),
});
beforeEach(() => {
  vi.resetAllMocks();
  db.configured = true;
  db.$queryRaw.mockResolvedValue([{blocked:false}]);
  db.user.findUnique.mockResolvedValue(account);
});
afterEach(() => vi.unstubAllEnvs());

it('uses current database identity rather than stale role and owner phone claims', async () => {
  expect(await getAuthUser(request())).toEqual({ userId:account.id,role:'USER',phone:account.phone,fullName:account.fullName });
  expect((await adminExams(request())).status).toBe(403);
  expect(db.exam.findMany).not.toHaveBeenCalled();
});
it('checks only the trusted IP for bans and rejects blocked sessions', async()=>{
  vi.stubEnv('VERCEL','1');
  const req=request();
  req.headers.set('x-vercel-forwarded-for','192.0.2.31');
  req.headers.set('x-forwarded-for','192.0.2.55');
  db.$queryRaw.mockResolvedValue([{blocked:true}]);
  expect(await getAuthUser(req)).toBeNull();
  expect(db.$queryRaw.mock.calls[0]).toContain('192.0.2.31');
  expect(db.$queryRaw.mock.calls[0]).not.toContain('192.0.2.55');
  await expect(getAuthUser(req,{rejectInvalid:true})).rejects.toMatchObject({name:'InvalidAuthSession'});
});
it('refuses a session when the block list is unavailable',async()=>{
  db.$queryRaw.mockRejectedValue(new Error('internal'));
  await expect(getAuthUser(request())).rejects.toThrow();
});
it('returns no identity when an account was deleted', async () => {
  db.user.findUnique.mockResolvedValue(null);
  expect(await getAuthUser(request())).toBeNull();
  expect((await adminExams(request())).status).toBe(403);
});
it('fails closed when the identity database is unavailable', async () => {
  db.user.findUnique.mockRejectedValue(new Error('private database detail'));
  await expect(async () => getAuthUser(request())).rejects.toThrow();
  const response = await adminExams(request());
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain('private database detail');
});
it('does not silently turn a revoked session into a guest attempt', async () => {
  db.user.findUnique.mockResolvedValue(null);
  await expect(async () => getAuthUser(request(), {rejectInvalid:true})).rejects.toMatchObject({name:'InvalidAuthSession'});
  await expect(async () => getAuthUser(request(undefined,'invalid'), {rejectInvalid:true})).rejects.toMatchObject({name:'InvalidAuthSession'});
  expect(await getAuthUser(request(undefined,''), {rejectInvalid:true})).toBeNull();
});
it('registration and login never fall back to volatile memory after DB failure', async () => {
  db.user.findUnique.mockRejectedValue(new Error('DB unavailable'));
  db.user.findFirst.mockRejectedValue(new Error('DB unavailable'));
  const r = await register(request({fullName:'QA Registration',phone:'0955500092',password:'password-qa'},''));
  expect(r.status).toBe(503);
  expect(r.headers.get('set-cookie')).toBeNull();
  const l = await login(request({identifier:'0955500092',password:'password-qa'},''));
  expect(l.status).toBe(503);
});
it('rejects production authentication when database configuration is absent', async () => {
  db.configured = false;
  vi.stubEnv('NODE_ENV','production');
  await expect(async () => getAuthUser(request())).rejects.toThrow();
  const r = await register(request({fullName:'QA Registration',phone:'0955500093',password:'password-qa'},''));
  expect(r.status).toBe(503);
  expect((await login(request({identifier:'0955500093',password:'password-qa'},''))).status).toBe(503);
});

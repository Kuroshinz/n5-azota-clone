import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '../src/app/api/admin/system/route';

const state = vi.hoisted(() => ({ enabled: true, role: 'OWNER', deleteMany: vi.fn() }));
vi.mock('@/server/prisma', () => ({
  get isDatabaseConfigured() { return state.enabled; },
  prisma: { submission: { deleteMany: state.deleteMany } },
}));
vi.mock('@/server/authService', () => ({
  getAuthUser: () => ({ role: state.role }),
  isAdminOrOwner: (auth: {role:string}) => ['OWNER','ADMIN'].includes(auth.role),
  isOwner: (auth: {role:string}) => auth.role === 'OWNER',
  getLocalUsers: () => [],
}));
const request = () => new NextRequest('http://localhost/api/admin/system', {
  method:'POST', body:JSON.stringify({ action:'cleanup_test' }),
});
describe('Unsafe automatic submission cleanup', () => {
  beforeEach(() => {
    state.enabled = true; state.role = 'OWNER'; state.deleteMany.mockReset();
    state.deleteMany.mockResolvedValue({count:3});
  });
  it.each([true,false])('rejects old cleanup clients without touching records (DB=%s)', async enabled => {
    state.enabled = enabled;
    const response = await POST(request());
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({success:false});
    expect(state.deleteMany).not.toHaveBeenCalled();
  });
  it.each(['ADMIN','USER'])('still denies access for %s', async role => {
    state.role = role;
    expect((await POST(request())).status).toBe(403);
    expect(state.deleteMany).not.toHaveBeenCalled();
  });
});

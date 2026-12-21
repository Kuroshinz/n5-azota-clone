import {rememberCredential} from '@/server/sessionAuthority';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '../src/app/api/admin/stats/route';

const database = vi.hoisted(() => {
  const createModel = () => ({ count: vi.fn(), findMany: vi.fn() });
  return {
    configured: false,
    authorized: true,
    prisma: { user: createModel(), exam: createModel(), submission: createModel(), $transaction:vi.fn(), $queryRaw:vi.fn() },
  };
});

vi.mock('@/server/prisma', () => ({
  get isDatabaseConfigured() { return database.configured; },
  prisma: database.prisma,
}));
vi.mock('@/server/authService', () => ({
  getAuthUser: () => database.authorized?rememberCredential({userId:'qa-admin',role:'ADMIN'},'fake'):null,
  isAdminOrOwner: () => database.authorized,
}));

const request = new NextRequest('http://localhost/api/admin/stats');

describe('Admin statistics', () => {
  beforeEach(() => {
    database.authorized = true;
    database.configured = true;
    database.prisma.$transaction.mockReset().mockImplementation(fn=>fn(database.prisma));
    database.prisma.$queryRaw.mockReset().mockResolvedValue([{id:'qa-admin',role:'ADMIN',passwordHash:'fake'}]);
    for (const model of [database.prisma.user,database.prisma.exam,database.prisma.submission]) {
      model.count.mockReset().mockResolvedValue(0);
      model.findMany.mockReset().mockResolvedValue([]);
    }
  });

  it('restricts database diagnostics to administrators', async () => {
    database.authorized = false;
    database.configured = false;
    expect((await GET(request)).status).toBe(403);
  });

  it('reports a missing database configuration without sample counts', async () => {
    database.configured = false;
    const response = await GET(request);
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.code).toBe('DATABASE_NOT_CONFIGURED');
    expect(body).not.toHaveProperty('stats');
    expect(database.prisma.user.count).not.toHaveBeenCalled();
  });

  it('preserves zero counts returned by a working database', async () => {
    const response = await GET(request);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      stats: { totalUsers: 0, totalExams: 0, totalSubmissions: 0, violationCount: 0 },
      recent: { users: [], exams: [], submissions: [] },
    });
  });

  it('reports query failure without publishing partial counts or driver details', async () => {
    database.prisma.exam.count.mockRejectedValue(new Error('private connection detail'));
    const response = await GET(request);
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.code).toBe('DATABASE_QUERY_FAILED');
    expect(body).not.toHaveProperty('stats');
    expect(JSON.stringify(body)).not.toContain('private connection detail');
  });
});

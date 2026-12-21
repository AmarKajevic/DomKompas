import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { inTenantTx } from '@dom-kompas/database';
import type { PrismaService } from '../app/prisma/prisma.service';
import {
  addMember,
  addSecondTenantForOwner,
  createTenantWithOwner,
  createTestApp,
  login,
  refreshCookieFrom,
} from '../test/helpers';

describe('POST /api/auth/switch-tenant', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => ({ app, prisma } = await createTestApp()));
  beforeEach(() => prisma.rateLimit.deleteMany({}));
  afterAll(() => app.close());

  const http = () => request(app.getHttpServer());
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  const switchTo = (token: string, tenantId: string) =>
    http().post('/api/auth/switch-tenant').set(bearer(token)).send({ tenantId });

  it('promena doma: nov token radi u domu B, podaci se ne mešaju', async () => {
    const homeA = await createTenantWithOwner(prisma);
    const homeB = await addSecondTenantForOwner(prisma, homeA);
    const nurseA = await addMember(prisma, homeA.tenantId, 'nurse'); // osoblje samo u A
    const { accessToken } = await login(app, homeA.slug, homeA.email);

    const res = await switchTo(accessToken, homeB.tenantId);
    expect(res.status).toBe(200);
    const tokenB: string = res.body.accessToken;

    // /me kaže: sada si u domu B
    const me = await http().get('/api/auth/me').set(bearer(tokenB));
    expect(me.body.tenant.slug).toBe(homeB.slug);

    // Osoblje: samo dom B (vlasnik), bez sestre iz doma A
    const staff = await http().get('/api/staff').set(bearer(tokenB));
    expect(staff.status).toBe(200);
    expect(staff.body).toHaveLength(1);
    expect(staff.body.map((m: { username: string | null }) => m.username)).not.toContain(nurseA.username);
  });

  it('stari access token odmah prestaje da radi', async () => {
    const homeA = await createTenantWithOwner(prisma);
    const homeB = await addSecondTenantForOwner(prisma, homeA);
    const { accessToken } = await login(app, homeA.slug, homeA.email);

    await switchTo(accessToken, homeB.tenantId);

    // Stara sesija je opozvana → guard je odbija (Dan 9, korak 4)
    expect((await http().get('/api/auth/me').set(bearer(accessToken))).status).toBe(401);
  });

  it('nov refresh kolačić radi i ostaje u domu B; rok od 30 dana se ne pomera', async () => {
    const homeA = await createTenantWithOwner(prisma);
    const homeB = await addSecondTenantForOwner(prisma, homeA);
    const { accessToken } = await login(app, homeA.slug, homeA.email);

    const switched = await switchTo(accessToken, homeB.tenantId);
    const refreshed = await http().post('/api/auth/refresh').set('Cookie', refreshCookieFrom(switched));
    expect(refreshed.status).toBe(200);

    const me = await http().get('/api/auth/me').set(bearer(refreshed.body.accessToken));
    expect(me.body.tenant.slug).toBe(homeB.slug);

    const sessions = await prisma.session.findMany({
      where: { userId: homeA.ownerUserId },
      orderBy: { createdAt: 'asc' },
    });
    // login(A) → switch(B) → refresh(B): tri sesije, isti apsolutni rok
    expect(sessions).toHaveLength(3);
    expect(new Set(sessions.map((s) => s.absoluteExpiresAt.getTime())).size).toBe(1);
  });

  it('dom u kom nije član: 403', async () => {
    const homeA = await createTenantWithOwner(prisma);
    const stranger = await createTenantWithOwner(prisma); // drugi vlasnik, druga osoba
    const { accessToken } = await login(app, homeA.slug, homeA.email);

    expect((await switchTo(accessToken, stranger.tenantId)).status).toBe(403);
  });

  it('nepostojeći dom: isti 403 kao "nije član"', async () => {
    const homeA = await createTenantWithOwner(prisma);
    const { accessToken } = await login(app, homeA.slug, homeA.email);

    const res = await switchTo(accessToken, '00000000-0000-4000-8000-000000000000');
    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Nemate pristup ovom domu.');
  });

  it('suspendovano članstvo u domu B: 403', async () => {
    const homeA = await createTenantWithOwner(prisma);
    const homeB = await addSecondTenantForOwner(prisma, homeA);
    await inTenantTx(prisma, homeB.tenantId, (tx) =>
      tx.membership.update({ where: { id: homeB.ownerMembershipId }, data: { status: 'SUSPENDED' } }),
    );
    const { accessToken } = await login(app, homeA.slug, homeA.email);

    expect((await switchTo(accessToken, homeB.tenantId)).status).toBe(403);
  });

  it('isti dom: 400', async () => {
    const homeA = await createTenantWithOwner(prisma);
    const { accessToken } = await login(app, homeA.slug, homeA.email);

    expect((await switchTo(accessToken, homeA.tenantId)).status).toBe(400);
  });

  it('neispravan tenantId: 400 (zod)', async () => {
    const homeA = await createTenantWithOwner(prisma);
    const { accessToken } = await login(app, homeA.slug, homeA.email);

    expect((await switchTo(accessToken, 'nije-uuid')).status).toBe(400);
  });
});
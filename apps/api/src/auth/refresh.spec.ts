import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { inTenantTx } from '@dom-kompas/database';
import type { PrismaService } from '../app/prisma/prisma.service';
import { createTenantWithOwner, createTestApp, refreshCookieFrom, TEST_PASSWORD } from '../test/helpers';

describe('refresh i logout', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => ({ app, prisma } = await createTestApp()));
  beforeEach(() => prisma.rateLimit.deleteMany({}));
  afterAll(() => app.close());

  const http = () => request(app.getHttpServer());

  // Prijavi vlasnika novog doma, vrati sve što testu treba
  async function loginNewOwner() {
    const owner = await createTenantWithOwner(prisma);
    const res = await http()
      .post('/api/auth/login')
      .send({ tenantSlug: owner.slug, login: owner.email, password: TEST_PASSWORD });
    expect(res.status).toBe(200);
    return { owner, cookie: refreshCookieFrom(res) };
  }

  const refresh = (cookie?: string) => {
    const req = http().post('/api/auth/refresh');
    return cookie ? req.set('Cookie', cookie) : req;
  };

  it('refresh vraća nov access token i NOV refresh kolačić', async () => {
    const { cookie } = await loginNewOwner();

    const res = await refresh(cookie);

    expect(res.status).toBe(200);
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(refreshCookieFrom(res)).not.toBe(cookie); // rotacija
  });

  it('rok od 30 dana se ne pomera pri rotaciji', async () => {
    const { owner, cookie } = await loginNewOwner();
    await refresh(cookie);

    const sessions = await prisma.session.findMany({
      where: { userId: owner.ownerUserId },
      orderBy: { createdAt: 'asc' },
    });
    expect(sessions).toHaveLength(2);
    expect(sessions[1].absoluteExpiresAt).toEqual(sessions[0].absoluteExpiresAt);
  });

  it('ponovo poslat stari token: krađa → opozvane SVE sesije osobe', async () => {
    const { owner, cookie: t1 } = await loginNewOwner();
    const t2 = refreshCookieFrom(await refresh(t1)); // legitimna rotacija: T1 → T2

    expect((await refresh(t1)).status).toBe(401); // neko šalje stari T1
    expect((await refresh(t2)).status).toBe(401); // i T2 je sada mrtav

    const active = await prisma.session.count({ where: { userId: owner.ownerUserId, revokedAt: null } });
    expect(active).toBe(0);

    // Događaj je u zapisniku doma
    const audit = await inTenantTx(prisma, owner.tenantId, (tx) =>
      tx.auditLog.findMany({ where: { action: 'auth.token-reuse' } }),
    );
    expect(audit).toHaveLength(1);
  });

  it('član sa suspendovanim članstvom ne može da osveži token', async () => {
    const { owner, cookie } = await loginNewOwner();

    await inTenantTx(prisma, owner.tenantId, (tx) =>
      tx.membership.update({ where: { id: owner.ownerMembershipId }, data: { status: 'SUSPENDED' } }),
    );

    expect((await refresh(cookie)).status).toBe(401);
  });

  it('posle odjave refresh ne radi, a kolačić je obrisan', async () => {
    const { cookie } = await loginNewOwner();

    const out = await http().post('/api/auth/logout').set('Cookie', cookie);
    expect(out.status).toBe(204);
    // Brisanje kolačića = isti naziv, prazna vrednost, datum u prošlosti
    expect(String(out.headers['set-cookie'])).toMatch(/dk_refresh=;.*Expires=Thu, 01 Jan 1970/);

    expect((await refresh(cookie)).status).toBe(401);
  });

  it('odjava bez kolačića: i dalje 204 (idempotentno)', async () => {
    expect((await http().post('/api/auth/logout')).status).toBe(204);
  });

  it('refresh bez kolačića: 401', async () => {
    expect((await refresh()).status).toBe(401);
  });
});
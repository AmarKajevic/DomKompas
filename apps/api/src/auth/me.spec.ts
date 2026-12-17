import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { inTenantTx, provisionTenant } from '@dom-kompas/database';
import type { PrismaService } from '../app/prisma/prisma.service';
import { createTenantWithOwner, createTestApp, login } from '../test/helpers';

describe('JwtAuthGuard i GET /api/auth/me', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => ({ app, prisma } = await createTestApp()));
  beforeEach(() => prisma.rateLimit.deleteMany({}));
  afterAll(() => app.close());

  const me = (token?: string) => {
    const req = request(app.getHttpServer()).get('/api/auth/me');
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  it('bez tokena: 401', async () => {
    expect((await me()).status).toBe(401);
  });

  it('izmišljen token: 401', async () => {
    expect((await me('ovo.nije.jwt')).status).toBe(401);
  });

  it('javna ruta radi bez tokena', async () => {
    expect((await request(app.getHttpServer()).get('/api/health')).status).toBe(200);
  });

  it('vraća osobu, dom, dozvole i domove', async () => {
    const owner = await createTenantWithOwner(prisma);
    const { accessToken } = await login(app, owner.slug, owner.email);

    const res = await me(accessToken);

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(owner.email);
    expect(res.body.tenant.slug).toBe(owner.slug);
    expect(res.body.permissions).toHaveLength(30); // vlasnik ima sve
    expect(res.body.tenants.map((t: { slug: string }) => t.slug)).toEqual([owner.slug]);
  });

  it('osoba u dva doma: oba su u listi, a dozvole su iz trenutnog doma', async () => {
    const owner = await createTenantWithOwner(prisma);

    // Ista osoba (isti e-mail) postaje vlasnik i drugog doma
    const second = await provisionTenant(prisma, {
      name: `Drugi ${owner.slug}`,
      slug: `${owner.slug}-2`,
      owner: { email: owner.email, firstName: 'Test', lastName: 'Vlasnik' },
    });
    await inTenantTx(prisma, second.tenantId, (tx) =>
      tx.membership.update({ where: { id: second.ownerMembershipId }, data: { status: 'ACTIVE' } }),
    );

    const { accessToken } = await login(app, owner.slug, owner.email);
    const res = await me(accessToken);

    expect(res.body.tenant.slug).toBe(owner.slug); // prijavljen u prvi
    expect(res.body.tenants.map((t: { slug: string }) => t.slug).sort()).toEqual([owner.slug, `${owner.slug}-2`].sort());
  });

  it('posle odjave access token ODMAH prestaje da radi', async () => {
    const owner = await createTenantWithOwner(prisma);
    const { accessToken, cookie } = await login(app, owner.slug, owner.email);
    expect((await me(accessToken)).status).toBe(200);

    await request(app.getHttpServer()).post('/api/auth/logout').set('Cookie', cookie);

    // Token je i dalje potpisan i nije istekao, ali je sesija opozvana
    expect((await me(accessToken)).status).toBe(401);
  });
});
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import { inTenantTx, provisionTenant } from '@dom-kompas/database';
import { AppModule } from '../app/app.module';
import { PrismaService } from '../app/prisma/prisma.service';

describe('POST /api/auth/login', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const s = randomUUID().slice(0, 8);
  const slugA = `login-a-${s}`;
  const slugB = `login-b-${s}`;
  const email = `vlasnik-${s}@test.rs`;
  const username = `vera-${s}`;
  const PASSWORD = 'tacna-lozinka-123';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
    prisma = app.get(PrismaService);

    // Dom A: vlasnik sa lozinkom, aktivan, ima i korisničko ime
    const a = await provisionTenant(prisma, { name: 'A', slug: slugA, owner: { email, firstName: 'Vera', lastName: 'V' } });
    await prisma.user.update({ where: { id: a.ownerUserId }, data: { passwordHash: await hash(PASSWORD) } });
    await inTenantTx(prisma, a.tenantId, (tx) =>
      tx.membership.update({ where: { id: a.ownerMembershipId }, data: { status: 'ACTIVE', username } }),
    );

    // Dom B: postoji, ali Vera tamo nije član
    await provisionTenant(prisma, { name: 'B', slug: slugB, owner: { email: `drugi-${s}@test.rs`, firstName: 'D', lastName: 'D' } });
  });

  // Svi testovi dolaze sa iste IP adrese, pa brojač čistimo pre svakog
  beforeEach(() => prisma.rateLimit.deleteMany({}));

  afterAll(() => app.close());

  const login = (body: object) => request(app.getHttpServer()).post('/api/auth/login').send(body);

  it('ispravni podaci: access token i httpOnly refresh kolačić', async () => {
    const res = await login({ tenantSlug: slugA, login: email, password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toEqual(expect.any(String));

    const cookie: string = res.headers['set-cookie'][0];
    expect(cookie).toMatch(/^dk_refresh=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Path=\/api\/auth/);
  });

  it('e-mail ne zavisi od velikih i malih slova', async () => {
    const res = await login({ tenantSlug: slugA, login: email.toUpperCase(), password: PASSWORD });
    expect(res.status).toBe(200);
  });

  it('pogrešna lozinka i nepostojeći nalog: isti odgovor', async () => {
    const wrong = await login({ tenantSlug: slugA, login: email, password: 'pogresna' });
    const missing = await login({ tenantSlug: slugA, login: `nema-${s}@test.rs`, password: 'pogresna' });
    expect(wrong.status).toBe(401);
    expect(missing.status).toBe(401);
    expect(missing.body).toEqual(wrong.body);
  });

  it('korisničko ime radi samo na adresi svog doma', async () => {
    expect((await login({ tenantSlug: slugA, login: username, password: PASSWORD })).status).toBe(200);
    expect((await login({ tenantSlug: slugB, login: username, password: PASSWORD })).status).toBe(401);
  });

  it('pozvan vlasnik bez lozinke se ne prijavljuje', async () => {
    const res = await login({ tenantSlug: slugB, login: `drugi-${s}@test.rs`, password: 'bilo-sta' });
    expect(res.status).toBe(401);
  });

  it('šesti pokušaj u 15 minuta je odbijen, čak i sa tačnom lozinkom', async () => {
    for (let i = 0; i < 5; i++) {
      expect((await login({ tenantSlug: slugA, login: email, password: 'pogresna' })).status).toBe(401);
    }
    expect((await login({ tenantSlug: slugA, login: email, password: PASSWORD })).status).toBe(429);
  });

  it('neispravno telo zahteva: 400', async () => {
    expect((await login({ login: email })).status).toBe(400);
  });
});
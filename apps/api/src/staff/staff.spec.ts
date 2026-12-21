import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { inTenantTx } from '@dom-kompas/database';
import type { PrismaService } from '../app/prisma/prisma.service';
import { PermissionsService } from '../core/auth/permissions.service';
import { addMember, createTenantWithOwner, createTestApp, login } from '../test/helpers';

describe('GET /api/staff (staff.manage)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => ({ app, prisma } = await createTestApp()));
  beforeEach(() => prisma.rateLimit.deleteMany({}));
  afterAll(() => app.close());

  const staff = (token?: string) => {
    const req = request(app.getHttpServer()).get('/api/staff');
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  it('direktor vidi osoblje svog doma, sa ulogama', async () => {
    const home = await createTenantWithOwner(prisma);
    const nurse = await addMember(prisma, home.tenantId, 'nurse');
    const { accessToken } = await login(app, home.slug, home.email);

    const res = await staff(accessToken);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    const sestra = res.body.find((m: { username: string }) => m.username === nurse.username);
    expect(sestra.roles.map((r: { key: string }) => r.key)).toEqual(['nurse']);
    // passwordHash ne sme da procuri
    expect(JSON.stringify(res.body)).not.toMatch(/password/i);
  });

  it('sestra dobija 403', async () => {
    const home = await createTenantWithOwner(prisma);
    const nurse = await addMember(prisma, home.tenantId, 'nurse');
    const { accessToken } = await login(app, home.slug, nurse.username);

    const res = await staff(accessToken);

    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Nemate dozvolu za ovu radnju.');
  });

  it('bez prijave: 401, a ne 403 (redosled guard-ova)', async () => {
    expect((await staff()).status).toBe(401);
  });

  it('direktor doma B ne vidi osoblje doma A', async () => {
    const homeA = await createTenantWithOwner(prisma);
    const nurseA = await addMember(prisma, homeA.tenantId, 'nurse');
    const homeB = await createTenantWithOwner(prisma);
    const { accessToken } = await login(app, homeB.slug, homeB.email);

    const res = await staff(accessToken);

    expect(res.status).toBe(200);
    const usernames = res.body.map((m: { username: string | null }) => m.username);
    expect(usernames).not.toContain(nurseA.username);
    expect(res.body).toHaveLength(1); // samo direktor doma B
  });

  it('nova uloga važi tek posle brisanja keša', async () => {
    const home = await createTenantWithOwner(prisma);
    const nurse = await addMember(prisma, home.tenantId, 'nurse');
    const { accessToken } = await login(app, home.slug, nurse.username);
    expect((await staff(accessToken)).status).toBe(403); // keš sada pamti "sestra"

    // Direktor joj (direktno u bazi, ekran za ovo dolazi uskoro) dodeli i ulogu owner
    await inTenantTx(prisma, home.tenantId, async (tx) => {
      const owner = await tx.role.findFirstOrThrow({ where: { key: 'owner' } });
      await tx.membershipRole.create({ data: { membershipId: nurse.membershipId, roleId: owner.id } });
    });
    expect((await staff(accessToken)).status).toBe(403); // keš je i dalje star

    app.get(PermissionsService).invalidate(nurse.membershipId);
    expect((await staff(accessToken)).status).toBe(200); // posle brisanja: nova prava
  });
});
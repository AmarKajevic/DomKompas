import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import request from 'supertest';
import { inTenantTx, provisionTenant, SystemRoleKey } from '@dom-kompas/database';
import { AppModule } from '../app/app.module';
import { configureApp } from '../app/configure-app';
import { PrismaService } from '../app/prisma/prisma.service';
import { INestApplication } from '@nestjs/common';

export const TEST_PASSWORD = 'tacna-lozinka-123';

/** Cela aplikacija sa pravom bazom, bez servera na portu. */
export async function createTestApp() {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = configureApp(moduleRef.createNestApplication());
  await app.init();
  return { app, prisma: app.get(PrismaService) };
}

/** Nov dom sa aktivnim vlasnikom koji ima lozinku. Svaki poziv: nova imena. */
export async function createTenantWithOwner(prisma: PrismaService) {
  const s = randomUUID().slice(0, 8);
  const slug = `t-${s}`;
  const email = `vlasnik-${s}@test.rs`;

  const t = await provisionTenant(prisma, {
    name: `Test ${s}`,
    slug,
    owner: { email, firstName: 'Test', lastName: 'Vlasnik' },
  });
  await prisma.user.update({ where: { id: t.ownerUserId }, data: { passwordHash: await hash(TEST_PASSWORD) } });
  await inTenantTx(prisma, t.tenantId, (tx) =>
    tx.membership.update({ where: { id: t.ownerMembershipId }, data: { status: 'ACTIVE' } }),
  );

  return { ...t, slug, email };
}

/** Iz Set-Cookie zaglavlja izvuci "dk_refresh=..." (bez atributa), za slanje nazad. */
export function refreshCookieFrom(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  const cookie = raw?.find((c) => c.startsWith('dk_refresh='));
  if (!cookie) throw new Error('Odgovor nema dk_refresh kolačić');
  return cookie.split(';')[0];
}

/** Prijava → access token i refresh kolačić. */
export async function login(app: INestApplication, tenantSlug: string, loginName: string, password = TEST_PASSWORD) {
  const res = await request(app.getHttpServer())
    .post('/api/auth/login')
    .send({ tenantSlug, login: loginName, password });
  if (res.status !== 200) throw new Error(`Prijava nije uspela: ${res.status} ${JSON.stringify(res.body)}`);
  return { accessToken: res.body.accessToken as string, cookie: refreshCookieFrom(res) };
}

export async function addMember(prisma: PrismaService, tenantId: string, roleKey: SystemRoleKey) {
  const username = `clan-${randomUUID().slice(0, 8)}`;
  const user = await prisma.user.create({
    data: { firstName: 'Test', lastName: roleKey, passwordHash: await hash(TEST_PASSWORD) },
  });

  const membershipId = await inTenantTx(prisma, tenantId, async (tx) => {
    const role = await tx.role.findFirstOrThrow({ where: { key: roleKey } });
    const m = await tx.membership.create({ data: { userId: user.id, username, status: 'ACTIVE' } });
    await tx.membershipRole.create({ data: { membershipId: m.id, roleId: role.id } });
    return m.id;
  });

  return { userId: user.id, membershipId, username };
}

/** Ista osoba (isti e-mail) postaje aktivan vlasnik JOŠ jednog doma. */
export async function addSecondTenantForOwner(prisma: PrismaService, owner: { slug: string; email: string }) {
  const slug = `${owner.slug}-2`;
  const t = await provisionTenant(prisma, {
    name: `Drugi ${owner.slug}`,
    slug,
    owner: { email: owner.email, firstName: 'Test', lastName: 'Vlasnik' },
  });
  await inTenantTx(prisma, t.tenantId, (tx) =>
    tx.membership.update({ where: { id: t.ownerMembershipId }, data: { status: 'ACTIVE' } }),
  );
  return { ...t, slug };
}
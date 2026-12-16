import { randomUUID } from 'node:crypto';
import { PrismaClient, PrismaPg } from './index';
import { forTenant, inTenantTx } from './tenant';
import { provisionTenant } from './provision-tenant';

describe('provisionTenant', () => {
  const connectionString = process.env['DATABASE_URL'];
  if (!connectionString) throw new Error('DATABASE_URL nije podešen (.env)');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

  const suffix = randomUUID().slice(0, 8);
  const ownerEmail = `vlasnik-${suffix}@test.rs`;
  const created: string[] = []; // domovi za brisanje
  let ownerUserId: string;

  afterAll(async () => {
    // Redosled zbog stranih ključeva: dodele → članstva → uloge (dozvole idu kaskadno) → domovi → korisnik
    for (const tenantId of created) {
      await inTenantTx(prisma, tenantId, async (tx) => {
        await tx.membershipRole.deleteMany({});
        await tx.membership.deleteMany({});
        await tx.role.deleteMany({});
      });
    }
    await prisma.tenant.deleteMany({ where: { id: { in: created } } });
    if (ownerUserId) await prisma.user.delete({ where: { id: ownerUserId } });
    await prisma.$disconnect();
  });

  it('otvara dom sa 7 sistemskih uloga i vlasnikom sa ulogom owner', async () => {
    const result = await provisionTenant(prisma, {
      name: 'Dom Test',
      slug: `dom-test-${suffix}`,
      owner: { email: ownerEmail, firstName: 'Vera', lastName: 'Vlasnik' },
    });
    created.push(result.tenantId);
    ownerUserId = result.ownerUserId;

    const db = forTenant(prisma, result.tenantId);

    const roles = await db.role.findMany({ include: { permissions: true } });
    expect(roles).toHaveLength(7);
    expect(roles.every((r) => r.isSystem)).toBe(true);

    const owner = roles.find((r) => r.key === 'owner');
    expect(owner?.permissions).toHaveLength(30);

    const assignments = await db.membershipRole.findMany({
      where: { membershipId: result.ownerMembershipId, revokedAt: null },
      include: { role: true },
    });
    expect(assignments.map((a) => a.role.key)).toEqual(['owner']);
  });

  it('ista osoba kao vlasnik drugog doma: jedan nalog, dva članstva', async () => {
    const second = await provisionTenant(prisma, {
      name: 'Dom Test 2',
      slug: `dom-test2-${suffix}`,
      owner: { email: ownerEmail.toUpperCase(), firstName: 'Vera', lastName: 'Vlasnik' },
    });
    created.push(second.tenantId);

    // VELIKIM slovima, a isti nalog: to je citext iz Dana 1
    expect(second.ownerUserId).toBe(ownerUserId);
  });

  it('zauzeta adresa doma: greška, i ništa ne ostaje u bazi', async () => {
    // Brojimo samo domove OVOG testa: drugi spec fajlovi rade paralelno i prave/brišu svoje domove
    const ownTenants = { where: { slug: { contains: suffix } } };
    const before = await prisma.tenant.count(ownTenants);
    await expect(
      provisionTenant(prisma, {
        name: 'Duplikat',
        slug: `dom-test-${suffix}`, // isti slug kao prvi test
        owner: { email: `drugi-${suffix}@test.rs`, firstName: 'A', lastName: 'B' },
      }),
    ).rejects.toThrow();
    expect(await prisma.tenant.count(ownTenants)).toBe(before);
    expect(await prisma.user.findUnique({ where: { email: `drugi-${suffix}@test.rs` } })).toBeNull();
  });
});
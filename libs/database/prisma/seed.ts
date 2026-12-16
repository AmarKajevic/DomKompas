import 'dotenv/config';
import { hash } from '@node-rs/argon2';
import { PrismaClient, PrismaPg, inTenantTx, provisionTenant } from '../src/index';

// SAMO za lokalni razvoj. Lozinka je javna, jer stoji u gitu.
const DEV_PASSWORD = 'domkompas-dev';

async function main() {
  if (process.env['NODE_ENV'] === 'production') throw new Error('Seed je samo za lokalni razvoj');

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env['DATABASE_URL']! }) });
  try {
    if (await prisma.tenant.findUnique({ where: { slug: 'medikalija' } })) {
      console.log('Dom "medikalija" već postoji, preskačem.');
      return;
    }

    const passwordHash = await hash(DEV_PASSWORD);

    // Isti put kojim će dom otvarati administrator platforme
    const { tenantId, ownerUserId, ownerMembershipId } = await provisionTenant(prisma, {
      name: 'Medikalija',
      slug: 'medikalija',
      owner: { email: 'direktor@medikalija.test', firstName: 'Dragan', lastName: 'Direktor' },
    });

    // Prečica umesto pozivnice (pozivnice dolaze u nedelji 3)
    await prisma.user.update({ where: { id: ownerUserId }, data: { passwordHash, emailVerifiedAt: new Date() } });

    await inTenantTx(prisma, tenantId, async (tx) => {
      await tx.membership.update({
        where: { id: ownerMembershipId },
        data: { status: 'ACTIVE', joinedAt: new Date() },
      });

      // Sestra bez e-maila: prijava korisničkim imenom
      const nurse = await tx.user.create({ data: { firstName: 'Sanja', lastName: 'Petrović', passwordHash } });
      const role = await tx.role.findFirstOrThrow({ where: { key: 'nurse' } });
      const membership = await tx.membership.create({
        data: { userId: nurse.id, username: 'sanja.p', status: 'ACTIVE', joinedAt: new Date() },
      });
      await tx.membershipRole.create({ data: { membershipId: membership.id, roleId: role.id } });
    });

    console.log('✔ Dom "medikalija": direktor@medikalija.test i sanja.p, lozinka:', DEV_PASSWORD);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
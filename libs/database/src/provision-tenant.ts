import { PrismaClient } from './generated/prisma/client';
import { SYSTEM_ROLES, type SystemRoleKey } from './system-roles';

export type ProvisionTenantInput = {
  name: string;
  slug: string;
  owner: { email: string; firstName: string; lastName: string };
};

export type ProvisionTenantResult = {
  tenantId: string;
  ownerUserId: string;
  ownerMembershipId: string;
};

// Otvara dom: dom, 7 sistemskih uloga sa dozvolama, vlasnik sa ulogom owner.
// Sve u JEDNOJ transakciji: ako bilo šta pukne, ne ostaje ništa.
export function provisionTenant(
  prisma: PrismaClient,
  input: ProvisionTenantInput,
): Promise<ProvisionTenantResult> {
  return prisma.$transaction(async (tx) => {
    // 1. Dom. tenants nema RLS, a kontekst ne možemo postaviti pre nego što dom ima id.
    const tenant = await tx.tenant.create({
      data: { name: input.name, slug: input.slug, status: 'ACTIVE' },
    });

    // 2. Od ovde radimo "kao taj dom": svi DEFAULT tenant_id i RLS gledaju njega.
    //    Isto što radi inTenantTx, ali unutar transakcije koja je već počela.
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;

    // 3. Katalog dozvola iz baze: ključ → id
    const permissions = await tx.permission.findMany({ select: { id: true, key: true } });
    const permissionId = new Map(permissions.map((p) => [p.key, p.id]));

    // 4. Sistemske uloge i njihove dozvole
    const roleIds = {} as Record<SystemRoleKey, string>;
    for (const [key, def] of Object.entries(SYSTEM_ROLES) as [SystemRoleKey, (typeof SYSTEM_ROLES)[SystemRoleKey]][]) {
      const role = await tx.role.create({
        data: { key, name: def.name, description: def.description, isSystem: true },
      });
      roleIds[key] = role.id;

      await tx.rolePermission.createMany({
        data: def.permissions.map((p) => {
          const id = permissionId.get(p);
          // Ne bi smelo da se desi (test kataloga to čuva), ali ako se desi, transakcija se poništava
          if (!id) throw new Error(`Dozvola ${p} ne postoji u bazi (fali migracija?)`);
          return { roleId: role.id, permissionId: id };
        }),
      });
    }

    // 5. Vlasnik. Možda već ima nalog (radi u drugom domu), pa upsert po e-mailu:
    //    jedna osoba = jedan nalog, a članstvo u svakom domu posebno.
    const user = await tx.user.upsert({
      where: { email: input.owner.email },
      update: {},
      create: input.owner,
    });

    // INVITED: lozinku postavlja preko pozivnice (Dan 8+)
    const membership = await tx.membership.create({
      data: { userId: user.id, status: 'INVITED', invitedAt: new Date() },
    });

    await tx.membershipRole.create({
      data: { membershipId: membership.id, roleId: roleIds.owner },
    });

    return { tenantId: tenant.id, ownerUserId: user.id, ownerMembershipId: membership.id };
  });
}
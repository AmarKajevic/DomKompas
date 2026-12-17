import { Injectable } from '@nestjs/common';
import { inTenantTx } from '@dom-kompas/database';
import type { Permission } from '@dom-kompas/contracts';
import { PrismaService } from '../../app/prisma/prisma.service';

@Injectable()
export class PermissionsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Sve dozvole člana = unija dozvola svih njegovih AKTIVNIH uloga.
   * Sestra koja je i socijalni radnik ima dozvole obe uloge.
   */
  async forMembership(tenantId: string, membershipId: string): Promise<Permission[]> {
    const rows = await inTenantTx(this.prisma, tenantId, (tx) =>
      tx.rolePermission.findMany({
        where: {
          role: { assignments: { some: { membershipId, revokedAt: null } } },
        },
        select: { permission: { select: { key: true } } },
      }),
    );

    // Set uklanja duplikate (dve uloge sa istom dozvolom)
    return [...new Set(rows.map((r) => r.permission.key))].sort() as Permission[];
  }
}
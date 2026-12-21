import { Injectable } from '@nestjs/common';
import type { StaffListResponse } from '@dom-kompas/contracts';
import { TenantPrisma } from '../core/tenant/tenant-prisma.service';

@Injectable()
export class StaffService {
  constructor(private readonly tenantPrisma: TenantPrisma) {}

  async list(): Promise<StaffListResponse> {
    // Nigde "where: { tenantId }": dom je u kontekstu (iz tokena), a RLS filtrira.
    const rows = await this.tenantPrisma.db().membership.findMany({
      select: {
        id: true,
        status: true,
        username: true,
        user: { select: { firstName: true, lastName: true, email: true } },
        roles: {
          where: { revokedAt: null },
          select: { role: { select: { key: true, name: true } } },
        },
      },
      orderBy: [{ user: { lastName: 'asc' } }, { user: { firstName: 'asc' } }],
    });

    // Iz oblika baze u oblik ugovora (DTO). Ništa što nije u ugovoru ne izlazi napolje.
    return rows.map((r) => ({
      membershipId: r.id,
      firstName: r.user.firstName,
      lastName: r.user.lastName,
      email: r.user.email,
      username: r.username,
      status: r.status,
      roles: r.roles.map((a) => a.role),
    }));
  }
}
import { Injectable } from '@nestjs/common';
import { inTenantTx } from '@dom-kompas/database';
import type { Permission } from '@dom-kompas/contracts';
import { PrismaService } from '../../app/prisma/prisma.service';

const TTL_MS = 60_000; // mreža: čak i ako zaboravimo invalidate, zastarelo najviše minut

type Entry = { permissions: ReadonlySet<Permission>; expiresAt: number };

@Injectable()
export class PermissionsService {
  // Ključ: membershipId (UUID, jedinstven u celom sistemu, pa ne treba i tenantId)
  private readonly cache = new Map<string, Entry>();

  /** Skup dozvola člana. Iz keša ako je svež, inače iz baze. */
  async forMembership(tenantId: string, membershipId: string): Promise<ReadonlySet<Permission>> {
    const hit = this.cache.get(membershipId);
    if (hit && hit.expiresAt > Date.now()) return hit.permissions;

    const permissions = new Set(await this.load(tenantId, membershipId));
    this.cache.set(membershipId, { permissions, expiresAt: Date.now() + TTL_MS });
    return permissions;
  }

  /** Posle promene dodela JEDNOG člana (dodata ili oduzeta uloga, suspenzija). */
  invalidate(membershipId: string) {
    this.cache.delete(membershipId);
  }

  /** Posle promene dozvola neke ULOGE: utiče na sve njene članove, pa brišemo sve. */
  invalidateAll() {
    this.cache.clear();
  }

  private async load(tenantId: string, membershipId: string): Promise<Permission[]> {
    const rows = await inTenantTx(this.prisma, tenantId, (tx) =>
      tx.rolePermission.findMany({
        where: { role: { assignments: { some: { membershipId, revokedAt: null } } } },
        select: { permission: { select: { key: true } } },
      }),
    );
    return rows.map((r) => r.permission.key as Permission);
  }

  constructor(private readonly prisma: PrismaService) {}
}
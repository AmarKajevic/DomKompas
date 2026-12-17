import { randomUUID } from 'node:crypto';
import { PrismaClient, PrismaPg } from './index';
import { forTenant, inTenantTx, inUserTx } from './tenant';

// Tabele koje IMAJU tenant_id, a namerno NEMAJU RLS (nivo platforme, vidi plan).
// Svaka druga tabela sa tenant_id MORA imati RLS, inače test pada.
const PLATFORM_TABLES = ['sessions', 'auth_links', 'subscriptions', 'invoices'];

describe('izolacija domova (RLS)', () => {


  // Kao app_user, isto kao API u produkciji
  const connectionString = process.env['DATABASE_URL'];
  if (!connectionString) throw new Error('DATABASE_URL nije podešen (.env)');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

  let tenantA: string;
  let tenantB: string;
  let roleA: string;
  let roleB: string;
    let personId: string;
  let otherPersonId: string;

  beforeAll(async () => {
    // tenants nema RLS, pa app_user sme da ih pravi.
    // Nasumični slug: test može da se pusti više puta bez sudara.
    const a = await prisma.tenant.create({ data: { name: 'Test A', slug: `test-a-${randomUUID().slice(0, 8)}` } });
    const b = await prisma.tenant.create({ data: { name: 'Test B', slug: `test-b-${randomUUID().slice(0, 8)}` } });
    tenantA = a.id;
    tenantB = b.id;

    // Uloge pravimo KROZ kontekst doma, bez tenant_id: popunjava ga DEFAULT app_tenant_id().
    // Ovim usput testiramo i Deo A Dana 4.
    // Ručni SQL, jer Prisma create bez tenantId ne prolazi (traži relaciju `tenant`),
    // iako baza ima DEFAULT. Kolonu tenant_id zato namerno izostavljamo.
    roleA = await createRoleWithDefaultTenant(prisma, tenantA, 'Uloga A');
    roleB = await createRoleWithDefaultTenant(prisma, tenantB, 'Uloga B');

    personId = (await prisma.user.create({ data: { firstName: 'Dva', lastName: 'Doma' } })).id;
    otherPersonId = (await prisma.user.create({ data: { firstName: 'Neko', lastName: 'Drugi' } })).id;
    await inTenantTx(prisma, tenantA, (tx) => tx.membership.create({ data: { userId: personId, status: 'ACTIVE' } }));
    await inTenantTx(prisma, tenantB, (tx) => tx.membership.create({ data: { userId: personId, status: 'ACTIVE' } }));
  });

  afterAll(async () => {
    // Ako je beforeAll pao pre pravljenja domova, nema šta da se čisti
    if (!tenantA || !tenantB) return prisma.$disconnect();
    // Prvo uloge (svaka u svom domu), pa domovi (FK je RESTRICT)
    await inTenantTx(prisma, tenantA, (tx) => tx.role.deleteMany({}));
    await inTenantTx(prisma, tenantB, (tx) => tx.role.deleteMany({}));
     await inTenantTx(prisma, tenantA, (tx) => tx.membership.deleteMany({}));
    await inTenantTx(prisma, tenantB, (tx) => tx.membership.deleteMany({}));
    await prisma.tenant.deleteMany({ where: { id: { in: [tenantA, tenantB] } } });
    await prisma.user.deleteMany({ where: { id: { in: [personId, otherPersonId] } } });
    await prisma.$disconnect();
  });

  it('DEFAULT upisuje dom iz konteksta', async () => {
    const role = await forTenant(prisma, tenantA).role.findUnique({ where: { id: roleA } });
    expect(role?.tenantId).toBe(tenantA);
  });

  it('dom A vidi samo svoje uloge', async () => {
    const roles = await forTenant(prisma, tenantA).role.findMany();
    expect(roles.map((r) => r.id)).toContain(roleA);
    expect(roles.map((r) => r.id)).not.toContain(roleB);
    expect(roles.every((r) => r.tenantId === tenantA)).toBe(true);
  });

  it('dom A ne može da izmeni ulogu doma B', async () => {
    const result = await inTenantTx(prisma, tenantA, (tx) =>
      tx.role.updateMany({ where: { id: roleB }, data: { name: 'hakovano' } }),
    );
    expect(result.count).toBe(0);
  });

  it('dom A ne može da upiše red sa tenant_id doma B (WITH CHECK)', async () => {
    await expect(
      inTenantTx(prisma, tenantA, (tx) =>
        tx.role.create({ data: { tenantId: tenantB, key: 'uljez', name: 'Uljez' } }),
      ),
    ).rejects.toThrow();
  });

  it('bez konteksta: 0 redova u svakoj tabeli doma', async () => {
    for (const table of await rlsTables(prisma)) {
      // Ime tabele dolazi iz pg_class, ne od korisnika, pa je $queryRawUnsafe ovde bezbedan.
      const [{ count }] = await prisma.$queryRawUnsafe<{ count: bigint }[]>(`SELECT count(*) FROM "${table}"`);
      expect({ table, count: Number(count) }).toEqual({ table, count: 0 });
    }
  });

  it('svaka tabela sa tenant_id ima uključen i forsiran RLS i politiku (osim platformskih)', async () => {
    const rows = await prisma.$queryRaw<{ table: string; rls: boolean; forced: boolean; policies: bigint }[]>`
      SELECT c.relname AS "table",
             c.relrowsecurity AS rls,
             c.relforcerowsecurity AS forced,
             (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname) AS policies
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r'
        AND EXISTS (SELECT 1 FROM information_schema.columns col
                    WHERE col.table_schema = 'public' AND col.table_name = c.relname AND col.column_name = 'tenant_id')`;

    const missing = rows
      .filter((r) => !PLATFORM_TABLES.includes(r.table))
      .filter((r) => !r.rls || !r.forced || Number(r.policies) === 0)
      .map((r) => r.table);

    // Ako ovo padne: napravio si tabelu doma bez RLS-a. Dodaj ENABLE + FORCE + POLICY u migraciju.
    expect(missing).toEqual([]);
  });

  it('zapisnik se ne može menjati ni brisati', async () => {
    await expect(
      inTenantTx(prisma, tenantA, (tx) => tx.auditLog.deleteMany({})),
    ).rejects.toThrow(/permission denied/i);

    await expect(
      inTenantTx(prisma, tenantA, (tx) => tx.auditLog.updateMany({ data: { action: 'x' } })),
    ).rejects.toThrow(/permission denied/i);
  });
    it('osoba vidi svoja članstva u svim domovima', async () => {
    const own = await inUserTx(prisma, personId, (tx) => tx.membership.findMany());
    expect(own.map((m) => m.tenantId).sort()).toEqual([tenantA, tenantB].sort());
  });

  it('osoba ne vidi tuđa članstva', async () => {
    const seen = await inUserTx(prisma, otherPersonId, (tx) => tx.membership.findMany());
    expect(seen).toEqual([]);
  });

  it('kontekst osobe ne daje pristup podacima doma', async () => {
    const roles = await inUserTx(prisma, personId, (tx) => tx.role.findMany());
    expect(roles).toEqual([]);
  });

  it('kontekst osobe ne dozvoljava izmenu članstava (politika je samo SELECT)', async () => {
    const res = await inUserTx(prisma, personId, (tx) =>
      tx.membership.updateMany({ where: { userId: personId }, data: { status: 'SUSPENDED' } }),
    );
    expect(res.count).toBe(0);
  });
});

// Uloga bez tenant_id u INSERT-u: dom upisuje DEFAULT app_tenant_id() iz konteksta transakcije
async function createRoleWithDefaultTenant(prisma: PrismaClient, tenantId: string, name: string): Promise<string> {
  const [row] = await inTenantTx(prisma, tenantId, (tx) =>
    tx.$queryRaw<{ id: string }[]>`
      INSERT INTO roles (id, key, name, updated_at)
      VALUES (gen_random_uuid(), 'test', ${name}, now())
      RETURNING id::text`,
  );
  return row.id;
}

// Sve tabele sa tenant_id koje nisu platformske
async function rlsTables(prisma: PrismaClient): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ table_name: string }[]>`
    SELECT table_name FROM information_schema.columns
    WHERE table_schema = 'public' AND column_name = 'tenant_id'`;
  return rows.map((r) => r.table_name).filter((t) => !PLATFORM_TABLES.includes(t));
}
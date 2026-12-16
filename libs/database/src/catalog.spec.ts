import { PERMISSIONS } from '@dom-kompas/contracts';
import { PrismaClient, PrismaPg } from './index';
import { SYSTEM_ROLES } from './system-roles';

describe('katalog dozvola', () => {
  // permissions nema RLS, pa app_user (DATABASE_URL) sme da čita
  const connectionString = process.env['DATABASE_URL'];
  if (!connectionString) throw new Error('DATABASE_URL nije podešen (.env)');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  afterAll(() => prisma.$disconnect());

  it('kod i baza imaju isti spisak dozvola', async () => {
    const rows = await prisma.permission.findMany({ select: { key: true } });
    expect(rows.map((r) => r.key).sort()).toEqual([...PERMISSIONS].sort());
  });
});

describe('sistemske uloge', () => {
  it('owner ima sve dozvole', () => {
    expect([...SYSTEM_ROLES.owner.permissions].sort()).toEqual([...PERMISSIONS].sort());
  });

  it('negovateljica ima samo unos nege', () => {
    expect(SYSTEM_ROLES.caregiver.permissions).toEqual(['care.entry.care-only']);
  });

  // it.each: svaka uloga je poseban test, pa se u ispisu vidi KOJA uloga ima duplikat
  it.each(Object.entries(SYSTEM_ROLES))('%s nema istu dozvolu dvaput', (_key, role) => {
    // Proširujemo tip: unija tuple-ova raznih uloga ne dozvoljava indexOf
    const list: readonly string[] = role.permissions;
    const duplicates = list.filter((p, i) => list.indexOf(p) !== i);
    expect(duplicates).toEqual([]);
  });

  it('sestra nema trajno brisanje korisnika ni upravljanje osobljem', () => {
    expect(SYSTEM_ROLES.nurse.permissions).not.toContain('patients.purge');
    expect(SYSTEM_ROLES.nurse.permissions).not.toContain('staff.manage');
  });

  it('doktor ne odobrava unose za naplatu', () => {
    expect(SYSTEM_ROLES.doctor.permissions).not.toContain('care.approve');
  });
});
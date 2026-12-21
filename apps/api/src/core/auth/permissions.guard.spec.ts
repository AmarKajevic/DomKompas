import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { ClsService } from 'nestjs-cls';
import type { Permission } from '@dom-kompas/contracts';
import {PermissionsGuard} from './permission.guard'
import type { PermissionsService } from './permissions.service';
import { IS_PUBLIC } from './public.decorator';
import { ANY_MEMBER, REQUIRED_PERMISSIONS } from './permission.decorator';


// Lažni ExecutionContext: guard-u trebaju samo handler i klasa (za metadata i log)
const context = {
  getHandler: () => function nekaRuta() { return undefined; },
  getClass: () => class NekiController {},
} as unknown as ExecutionContext;

// Pravi guard sa lažnim zavisnostima. `meta` = koje oznake "ima" ruta.
function makeGuard(meta: Record<string, unknown>, granted: Permission[] = []) {
  const reflector = { getAllAndOverride: (key: string) => meta[key] } as unknown as Reflector;
  const permissions = {
    forMembership: jest.fn().mockResolvedValue(new Set(granted)),
  } as unknown as PermissionsService;
  const cls = {
    get: () => ({ userId: 'u', tenantId: 't', membershipId: 'm', sessionId: 's' }),
  } as unknown as ClsService;
  return { guard: new PermissionsGuard(reflector, permissions, cls), permissions };
}

describe('PermissionsGuard', () => {
  it('@Public: prolazi bez učitavanja dozvola', async () => {
    const { guard, permissions } = makeGuard({ [IS_PUBLIC]: true });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(permissions.forMembership).not.toHaveBeenCalled();
  });

  it('@AnyMember: prolazi bez učitavanja dozvola', async () => {
    const { guard, permissions } = makeGuard({ [ANY_MEMBER]: true });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(permissions.forMembership).not.toHaveBeenCalled();
  });

  it('ruta BEZ oznake: 403 (zatvoreno po defaultu)', async () => {
    const { guard } = makeGuard({}, ['staff.manage']); // čak i ako član ima sve
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('ima traženu dozvolu: prolazi', async () => {
    const { guard } = makeGuard({ [REQUIRED_PERMISSIONS]: ['staff.manage'] }, ['staff.manage']);
    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  it('traži dve, ima jednu: 403', async () => {
    const { guard } = makeGuard(
      { [REQUIRED_PERMISSIONS]: ['billing.read', 'patients.read'] },
      ['patients.read'],
    );
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(ForbiddenException);
  });
});
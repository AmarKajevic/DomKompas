import { BadRequestException, CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { TENANT_KEY } from './tenant-prisma.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// PRIVREMENO — briše se u fazi 1 kad dođe prava prijava.
// Bilo ko može da pošalje bilo koji X-Tenant-Id, pa ovo NIKAD ne sme u produkciju.
@Injectable()
export class DevTenantGuard implements CanActivate {
  constructor(private readonly cls: ClsService) {}

  canActivate(context: ExecutionContext): boolean {
    if (process.env.NODE_ENV === 'production') return false;

    const id = context.switchToHttp().getRequest().headers['x-tenant-id'];
    if (typeof id !== 'string' || !UUID.test(id)) {
      throw new BadRequestException('Zaglavlje X-Tenant-Id (UUID) je obavezno');
    }
    this.cls.set(TENANT_KEY, id);
    return true;
  }
}
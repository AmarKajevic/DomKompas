import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ClsService } from 'nestjs-cls';
import type { Permission } from '@dom-kompas/contracts';
import { AUTH_KEY, type AuthContext } from './auth-context';
import { IS_PUBLIC } from './public.decorator';
import { ANY_MEMBER, REQUIRED_PERMISSIONS } from './permission.decorator'
import { PermissionsService } from './permissions.service';

const FORBIDDEN = 'Nemate dozvolu za ovu radnju.';

@Injectable()
export class PermissionsGuard implements CanActivate {
  private readonly logger = new Logger(PermissionsGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly permissions: PermissionsService,
    private readonly cls: ClsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];

    // 1. Javne rute i rute za svakog člana: ništa više ne proveravamo
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;
    if (this.reflector.getAllAndOverride<boolean>(ANY_MEMBER, targets)) return true;

    // 2. Ruta MORA da kaže koju dozvolu traži. Ako ne kaže → zatvoreno, i greška u logu za programera.
    const required = this.reflector.getAllAndOverride<Permission[] | undefined>(REQUIRED_PERMISSIONS, targets);
    if (!required?.length) {
      this.logger.error(
        `Ruta ${context.getClass().name}.${context.getHandler().name} nema @RequirePermission, @AnyMember ni @Public`,
      );
      throw new ForbiddenException(FORBIDDEN);
    }

    // 3. Ko je? JwtAuthGuard je već upisao (radi pre ovog guard-a).
    const auth = this.cls.get<AuthContext>(AUTH_KEY);
    if (!auth) throw new UnauthorizedException(); // ne bi smelo da se desi; ako se desi, redosled je pokvaren

    // 4. Ima li SVE tražene dozvole?
    const granted = await this.permissions.forMembership(auth.tenantId, auth.membershipId);
    const allowed = required.every((p) => granted.has(p));
    if (!allowed) throw new ForbiddenException(FORBIDDEN);

    return true;
  }
}
import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ClsService } from 'nestjs-cls';
import type { Request } from 'express';
import { PrismaService } from '../../app/prisma/prisma.service';
import { TENANT_KEY } from '../tenant/tenant-prisma.service';
import { AUTH_KEY, type AccessTokenPayload, type AuthContext } from './auth-context';
import { IS_PUBLIC } from './public.decorator';

const UNAUTHORIZED = 'Prijavite se.';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly cls: ClsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // 1. Javna ruta? Gleda prvo metod, pa ceo kontroler.
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    // 2. Token iz zaglavlja "Authorization: Bearer <token>"
    const req = context.switchToHttp().getRequest<Request>();
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : undefined;
    if (!token) throw new UnauthorizedException(UNAUTHORIZED);

    // 3. Potpis i rok. Algoritam je fiksiran: ne dozvoljavamo tokenu da sam "kaže" kako se proverava.
    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token, { algorithms: ['HS256'] });
    } catch {
      throw new UnauthorizedException(UNAUTHORIZED);
    }

    // 4. Da li je sesija i dalje živa? Odjava i otkrivena krađa važe ODMAH,
    //    a ne tek kad access token istekne (do 15 min).
    const session = await this.prisma.session.findUnique({
      where: { id: payload.sid },
      select: { revokedAt: true },
    });
    if (!session || session.revokedAt) throw new UnauthorizedException(UNAUTHORIZED);

    // 5. U "džep" zahteva: ko je (za @CurrentAuth) i u kom domu (za TenantPrisma i RLS)
    const auth: AuthContext = {
      userId: payload.sub,
      tenantId: payload.tid,
      membershipId: payload.mid,
      sessionId: payload.sid,
    };
    this.cls.set(AUTH_KEY, auth);
    this.cls.set(TENANT_KEY, auth.tenantId);
    return true;
  }
}
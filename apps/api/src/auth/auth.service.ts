import { Injectable, OnModuleInit, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { hash, verify } from '@node-rs/argon2';
import { createHash, randomBytes } from 'node:crypto';
import { inTenantTx } from '@dom-kompas/database';
import type { LoginRequest } from '@dom-kompas/contracts';
import { PrismaService } from '../app/prisma/prisma.service';
import { RateLimitService } from '../core/rate-limit/rate-limit.service';

const DAY = 24 * 60 * 60 * 1000;
export const SESSION_IDLE_MS = 7 * DAY;
export const SESSION_ABSOLUTE_MS = 30 * DAY;

const INVALID = 'Pogrešni podaci za prijavu';

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

@Injectable()
export class AuthService implements OnModuleInit {
  private dummyHash = '';

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly rateLimit: RateLimitService,
  ) {}

  // Heš za poređenje kad osoba ne postoji: ista cena kao prava provera
  async onModuleInit() {
    this.dummyHash = await hash(randomBytes(16).toString('hex'));
  }

  async login(input: LoginRequest, meta: { ip: string; userAgent?: string }) {
    const accountKey = `login:acct:${input.tenantSlug}:${input.login.toLowerCase()}`;
    await this.rateLimit.hit(`login:ip:${meta.ip}`, 5, 15);
    await this.rateLimit.hit(accountKey, 5, 15);

    const tenant = await this.prisma.tenant.findUnique({ where: { slug: input.tenantSlug } });
    const member = tenant?.status === 'ACTIVE' ? await this.findMember(tenant.id, input.login) : null;

    // UVEK proveri lozinku, i kad osoba ne postoji (isto vreme odgovora)
    const passwordOk = await verify(member?.user.passwordHash ?? this.dummyHash, input.password);

    if (!tenant || !member || !passwordOk || member.user.status !== 'ACTIVE' || member.status !== 'ACTIVE') {
      throw new UnauthorizedException(INVALID);
    }

    await this.rateLimit.reset(accountKey);

    const refreshToken = randomBytes(32).toString('base64url');
    const now = Date.now();
    const session = await this.prisma.session.create({
      data: {
        userId: member.userId,
        tenantId: tenant.id,
        membershipId: member.id,
        tokenHash: sha256(refreshToken),
        method: 'PASSWORD',
        userAgent: meta.userAgent?.slice(0, 300),
        ipAddress: meta.ip,
        expiresAt: new Date(now + SESSION_IDLE_MS),
        absoluteExpiresAt: new Date(now + SESSION_ABSOLUTE_MS),
      },
    });

    await this.prisma.user.update({ where: { id: member.userId }, data: { lastLoginAt: new Date() } });

    const accessToken = await this.jwt.signAsync({
      sub: member.userId,  // ko
      tid: tenant.id,      // u kom domu
      mid: member.id,      // kojim članstvom (za dozvole)
      sid: session.id,     // koja sesija (za odjavu i opoziv)
    });

    return { accessToken, refreshToken };
  }

  // Osoba u domu: e-mail (globalan) ili korisničko ime (jedinstveno samo u domu)
  private findMember(tenantId: string, login: string) {
    return inTenantTx(this.prisma, tenantId, (tx) =>
      tx.membership.findFirst({
        where: login.includes('@') ? { user: { email: login } } : { username: login.toLowerCase() },
        include: { user: true },
      }),
    );
  }
}
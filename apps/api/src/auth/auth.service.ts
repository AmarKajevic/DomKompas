import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  OnModuleInit,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { hash, verify } from "@node-rs/argon2";
import { randomBytes } from "node:crypto";
import { inTenantTx, inUserTx } from "@dom-kompas/database";
import type { LoginRequest, MeResponse } from "@dom-kompas/contracts";
import { PrismaService } from "../app/prisma/prisma.service";
import { RateLimitService } from "../core/rate-limit/rate-limit.service";
import { SessionsService } from "./session.service";
import { PermissionsService } from "../core/auth/permissions.service";
import { AuthContext } from "../core/auth/auth-context";

// const DAY = 24 * 60 * 60 * 1000;
// export const SESSION_IDLE_MS = 7 * DAY;
// export const SESSION_ABSOLUTE_MS = 30 * DAY;

const INVALID = "Pogrešni podaci za prijavu";
const NO_ACCESS = "Nemate pristup ovom domu.";


// export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

@Injectable()
export class AuthService implements OnModuleInit {
  private dummyHash = "";

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly rateLimit: RateLimitService,
    private readonly sessions: SessionsService,
    private readonly permissions: PermissionsService
  ) {}

  // Heš za poređenje kad osoba ne postoji: ista cena kao prava provera
  async onModuleInit() {
    this.dummyHash = await hash(randomBytes(16).toString("hex"));
  }

  async login(input: LoginRequest, meta: { ip: string; userAgent?: string }) {
    const accountKey = `login:acct:${input.tenantSlug}:${input.login.toLowerCase()}`;
    await this.rateLimit.hit(`login:ip:${meta.ip}`, 5, 15);
    await this.rateLimit.hit(accountKey, 5, 15);

    const tenant = await this.prisma.tenant.findUnique({
      where: { slug: input.tenantSlug },
    });
    const member =
      tenant?.status === "ACTIVE"
        ? await this.findMember(tenant.id, input.login)
        : null;

    // UVEK proveri lozinku, i kad osoba ne postoji (isto vreme odgovora)
    const passwordOk = await verify(
      member?.user.passwordHash ?? this.dummyHash,
      input.password,
    );

    if (
      !tenant ||
      !member ||
      !passwordOk ||
      member.user.status !== "ACTIVE" ||
      member.status !== "ACTIVE"
    ) {
      throw new UnauthorizedException(INVALID);
    }

    await this.rateLimit.reset(accountKey);

    const { session, token } = await this.sessions.create({
      userId: member.userId,
      tenantId: tenant.id,
      membershipId: member.id,
      method: "PASSWORD",
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    await this.prisma.user.update({
      where: { id: member.userId },
      data: { lastLoginAt: new Date() },
    });

    return {
      accessToken: await this.signAccessToken(session),
      refreshToken: token,
    };
  }

  async refresh(
    refreshToken: string,
    meta: { ip: string; userAgent?: string },
  ) {
    const { session, token } = await this.sessions.rotate(refreshToken, meta);
    return {
      accessToken: await this.signAccessToken(session),
      refreshToken: token,
    };
  }
    async me(auth: AuthContext): Promise<MeResponse> {
    // Četiri nezavisna upita → paralelno. Ukupno traje koliko najsporiji, a ne zbir sva četiri.
    const [user, tenant, permissions, memberships] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({
        where: { id: auth.userId },
        select: { id: true, firstName: true, lastName: true, email: true },
      }),
      this.prisma.tenant.findUniqueOrThrow({
        where: { id: auth.tenantId },
        select: { id: true, name: true, slug: true },
      }),
      this.permissions.forMembership(auth.tenantId, auth.membershipId),
      // Kontekst OSOBE (ne doma): politika own_memberships pušta njena članstva iz svih domova
      inUserTx(this.prisma, auth.userId, (tx) =>
        tx.membership.findMany({
          // userId piše i ovde, iako ga politika već filtrira: dve provere su bolje od jedne
          where: { userId: auth.userId, status: 'ACTIVE', tenant: { status: 'ACTIVE' } },
          select: { tenant: { select: { id: true, name: true, slug: true } } },
          orderBy: { tenant: { name: 'asc' } },
        }),
      ),
    ]);

    return { user, tenant, permissions:[...permissions].sort(), tenants: memberships.map((m) => m.tenant) };
  }

  async switchTenant(auth: AuthContext, targetTenantId: string, meta: { ip: string; userAgent?: string }) {
    if (targetTenantId === auth.tenantId) throw new BadRequestException('Već ste u ovom domu.');

    // Tri nezavisna čitanja → paralelno
    const [current, tenant, user] = await Promise.all([
      // Trenutna sesija: guard je već potvrdio da je živa. Treba nam zbog roka i načina prijave.
      this.prisma.session.findUniqueOrThrow({ where: { id: auth.sessionId } }),
      this.prisma.tenant.findUnique({ where: { id: targetTenantId } }),
      this.prisma.user.findUniqueOrThrow({ where: { id: auth.userId } }),
    ]);

    // Članstvo u CILJNOM domu. userId je iz potpisanog tokena, ne iz zahteva:
    // niko ne može da traži tuđe članstvo.
    const membership =
      tenant?.status === 'ACTIVE'
        ? await inTenantTx(this.prisma, tenant.id, (tx) =>
            tx.membership.findFirst({ where: { userId: auth.userId } }),
          )
        : null;

    // Isti odgovor za: dom ne postoji / dom nije aktivan / nije član / članstvo nije aktivno
    if (!tenant || !membership || membership.status !== 'ACTIVE' || user.status !== 'ACTIVE') {
      throw new ForbiddenException(NO_ACCESS);
    }

    const { session, token } = await this.sessions.replace(current, {
      userId: auth.userId,
      tenantId: tenant.id,
      membershipId: membership.id,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return { accessToken: await this.signAccessToken(session), refreshToken: token };
  }


  // Jedno mesto koje zna šta je u access tokenu
  private signAccessToken(s: {
    id: string;
    userId: string;
    tenantId: string;
    membershipId: string;
  }) {
    return this.jwt.signAsync({
      sub: s.userId,
      tid: s.tenantId,
      mid: s.membershipId,
      sid: s.id,
    });
  }
  // Osoba u domu: e-mail (globalan) ili korisničko ime (jedinstveno samo u domu)
  private findMember(tenantId: string, login: string) {
    return inTenantTx(this.prisma, tenantId, (tx) =>
      tx.membership.findFirst({
        where: login.includes("@")
          ? { user: { email: login } }
          : { username: login.toLowerCase() },
        include: { user: true },
      }),
    );
  }
}

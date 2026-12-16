import {
  Injectable,
  OnModuleInit,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { hash, verify } from "@node-rs/argon2";
import { createHash, randomBytes } from "node:crypto";
import { inTenantTx } from "@dom-kompas/database";
import type { LoginRequest } from "@dom-kompas/contracts";
import { PrismaService } from "../app/prisma/prisma.service";
import { RateLimitService } from "../core/rate-limit/rate-limit.service";
import { SessionsService } from "./session.service";

// const DAY = 24 * 60 * 60 * 1000;
// export const SESSION_IDLE_MS = 7 * DAY;
// export const SESSION_ABSOLUTE_MS = 30 * DAY;

const INVALID = "Pogrešni podaci za prijavu";

// export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

@Injectable()
export class AuthService implements OnModuleInit {
  private dummyHash = "";

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly rateLimit: RateLimitService,
    private readonly sessions: SessionsService,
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

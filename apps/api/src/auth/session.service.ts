import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { inTenantTx, type Prisma } from '@dom-kompas/database';
import { PrismaService } from '../app/prisma/prisma.service';

const DAY = 24 * 60 * 60 * 1000;
export const SESSION_IDLE_MS = 7 * DAY;      // pomera se pri svakom refresh-u
export const SESSION_ABSOLUTE_MS = 30 * DAY; // NE pomera se nikad

// Ista poruka za sve razloge: napadaču ne govorimo ZAŠTO token ne važi
const INVALID_SESSION = 'Sesija nije važeća. Prijavite se ponovo.';

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

type NewSession = {
  userId: string;
  tenantId: string;
  membershipId: string;
  method: 'PASSWORD' | 'GOOGLE';
  ip: string;
  userAgent?: string;
  /** Pri rotaciji se prenosi iz stare sesije; pri prijavi se računa od sada */
  absoluteExpiresAt?: Date;
};

type RequestMeta = { ip: string; userAgent?: string };

@Injectable()
export class SessionsService {
  constructor(private readonly prisma: PrismaService) {}

  replace(
    old: {id: string; method:'PASSWORD' | 'GOOGLE'; absoluteExpiresAt: Date },
    next: {userId: string; tenantId: string; membershipId: string; ip:string; userAgent?:string;},

  ){
    return this.prisma.$transaction(async (tx) => {
        const created = await this.create(
            {...next, method: old.method, absoluteExpiresAt: old.absoluteExpiresAt}, tx
        )

        const claimed = await tx.session.updateMany({
            where: { id: old.id, revokedAt:null},
            data: {revokedAt: new Date(), replacedById: created.session.id}
        })

        if(claimed.count !== 1) throw new UnauthorizedException(INVALID_SESSION)

            return created;
    })


  }

  /**
   * Nova sesija. Vraća sesiju i SIROV token. Sirov token ide samo u kolačić,
   * u bazi je heš. Prima `db` da bi radio i unutar transakcije (rotacija).
   */
  async create(input: NewSession, db: Prisma.TransactionClient = this.prisma) {
    const token = randomBytes(32).toString('base64url');
    const now = Date.now();

    const session = await db.session.create({
      data: {
        userId: input.userId,
        tenantId: input.tenantId,
        membershipId: input.membershipId,
        tokenHash: sha256(token),
        method: input.method,
        userAgent: input.userAgent?.slice(0, 300),
        ipAddress: input.ip,
        expiresAt: new Date(now + SESSION_IDLE_MS),
        absoluteExpiresAt: input.absoluteExpiresAt ?? new Date(now + SESSION_ABSOLUTE_MS),
      },
    });

    return { session, token };
  }

  /** Refresh: proveri stari token, opozovi ga, napravi novu sesiju. */
  async rotate(token: string, meta: RequestMeta) {
    const old = await this.prisma.session.findUnique({
      where: { tokenHash: sha256(token) },
      include: { user: true, tenant: true },
    });
    if (!old) throw new UnauthorizedException(INVALID_SESSION);

    // ── 1. Već opozvana sesija ────────────────────────────────────────
    if (old.revokedAt) {
      if (old.replacedById) {
        // Token je VEĆ JEDNOM zamenjen novim → neko ima kopiju → krađa.
        await this.revokeAllForUser(old.userId);
        await this.auditTokenReuse(old.tenantId, old.userId, meta.ip);
      }
      // Bez replacedById: obična odjava. Samo odbij.
      throw new UnauthorizedException(INVALID_SESSION);
    }

    // ── 2. Istekla sesija ────────────────────────────────────────────
    const now = new Date();
    if (old.expiresAt <= now || old.absoluteExpiresAt <= now) {
      await this.revoke(old.id);
      throw new UnauthorizedException(INVALID_SESSION);
    }

    // ── 3. Da li osoba i dalje sme u ovaj dom? ────────────────────────
    // memberships ima RLS → čitamo ga KAO taj dom. Bez inTenantTx bi
    // findUnique vratio null, iako red postoji (RLS ga sakrije).
    const membership = await inTenantTx(this.prisma, old.tenantId, (tx) =>
      tx.membership.findUnique({ where: { id: old.membershipId } }),
    );
    if (old.user.status !== 'ACTIVE' || old.tenant.status !== 'ACTIVE' || membership?.status !== 'ACTIVE') {
      await this.revoke(old.id);
      throw new UnauthorizedException(INVALID_SESSION);
    }

    // ── 4. Rotacija: nova sesija + opoziv stare, SVE ILI NIŠTA ────────
    // return this.prisma.$transaction(async (tx) => {
    //   const next = await this.create(
    //     {
    //       userId: old.userId,
    //       tenantId: old.tenantId,
    //       membershipId: old.membershipId,
    //       method: old.method,
    //       ip: meta.ip,
    //       userAgent: meta.userAgent,
    //       absoluteExpiresAt: old.absoluteExpiresAt, // ← rok od 30 dana se NE pomera
    //     },
    //     tx,
    //   );

    //   // "Zauzmi" staru sesiju samo ako je JOŠ uvek aktivna (revokedAt: null).
    //   const claimed = await tx.session.updateMany({
    //     where: { id: old.id, revokedAt: null },
    //     data: { revokedAt: new Date(), replacedById: next.session.id },
    //   });

    //   // 0 = neki drugi zahtev je istu sesiju rotirao između našeg čitanja i ovog upisa.
    //   // Bacanje greške poništava celu transakciju, pa i novu sesiju iznad.
    //   if (claimed.count !== 1) throw new UnauthorizedException(INVALID_SESSION);

    //   return next;
    // });
    


    // -t. Rotacija: ista osoba, isti dom, novi token------------
    return this.replace(old, {
        userId: old.userId,
        tenantId: old.tenantId,
        membershipId: old.membershipId,
        ip: meta.ip,
        userAgent: meta.userAgent
    })
  }

  /** Odjava: opozovi sesiju ovog tokena (ako postoji i ako je aktivna). */
  async revokeByToken(token: string) {
    await this.prisma.session.updateMany({
      where: { tokenHash: sha256(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  revoke(sessionId: string) {
    return this.prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Sve aktivne sesije osobe, na svim uređajima i u svim domovima. */
  revokeAllForUser(userId: string) {
    return this.prisma.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  // Bezbednosni događaj ide u zapisnik doma: direktor vidi da je nečiji token ukraden.
  private auditTokenReuse(tenantId: string, userId: string, ip: string) {
    return inTenantTx(this.prisma, tenantId, (tx) =>
      tx.auditLog.create({
        data: { actorUserId: userId, action: 'auth.token-reuse', area: 'auth', ipAddress: ip },
      }),
    );
  }
}
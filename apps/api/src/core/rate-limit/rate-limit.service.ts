import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../app/prisma/prisma.service';

@Injectable()
export class RateLimitService {
  constructor(private readonly prisma: PrismaService) {}

  // Jedan atomičan SQL: brojanje i provera prozora u istom koraku,
  // pa ni dva istovremena zahteva ne mogu oba da "vide" 4 i prođu.
  async hit(key: string, limit: number, windowMinutes: number): Promise<void> {
    const [row] = await this.prisma.$queryRaw<{ count: number; reset_at: Date }[]>`
      INSERT INTO rate_limits (key, count, reset_at)
      VALUES (${key}, 1, now() + make_interval(mins => ${windowMinutes}::int))
      ON CONFLICT (key) DO UPDATE SET
        count    = CASE WHEN rate_limits.reset_at <= now() THEN 1 ELSE rate_limits.count + 1 END,
        reset_at = CASE WHEN rate_limits.reset_at <= now()
                        THEN now() + make_interval(mins => ${windowMinutes}::int)
                        ELSE rate_limits.reset_at END
      RETURNING count, reset_at`;

    if (row.count > limit) {
      throw new HttpException(
        {
          message: 'Previše pokušaja. Pokušajte ponovo za nekoliko minuta.',
          retryAfterSeconds: Math.ceil((row.reset_at.getTime() - Date.now()) / 1000),
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  reset(key: string) {
    return this.prisma.rateLimit.deleteMany({ where: { key } });
  }
}
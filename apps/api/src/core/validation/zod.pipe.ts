import { BadRequestException, PipeTransform } from '@nestjs/common';
import type { ZodType } from 'zod';

// @Body(new ZodPipe(Šema)) → telo je proverenog oblika i tipa, ili 400
export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new BadRequestException({ message: 'Neispravan zahtev', issues: result.error.issues });
    }
    return result.data;
  }
}
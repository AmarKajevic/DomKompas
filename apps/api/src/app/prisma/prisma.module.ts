import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

// Globalan: svaki modul može da ubrizga PrismaService bez posebnog importa.
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}

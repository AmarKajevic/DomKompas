import {ClsModule} from 'nestjs-cls';
import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';

import { TenantModule } from '../core/tenant/tenant.module';
import { AuthModule } from '../auth/auth.module';
import { StaffModule } from '../staff/staff.module';

@Module({
  imports: [ ClsModule.forRoot({
    global: true,
    middleware: {mount: true}
  }),PrismaModule, TenantModule, AuthModule, StaffModule],
  controllers: [AppController],
  providers: [AppService],
})


export class AppModule {}

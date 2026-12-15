import {ClsModule} from 'nestjs-cls';
import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { DevController } from '../dev/dev.controller';
import { TenantModule } from '../core/tenant/tenant.module';

@Module({
  imports: [ ClsModule.forRoot({
    global: true,
    middleware: {mount: true}
  }),PrismaModule, TenantModule],
  controllers: [AppController, DevController],
  providers: [AppService],
})


export class AppModule {}

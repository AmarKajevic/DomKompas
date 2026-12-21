import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { RateLimitService } from "../core/rate-limit/rate-limit.service";
import { SessionsService } from "./session.service";
import { APP_GUARD } from "@nestjs/core";
import { JwtAuthGuard } from "../core/auth/jwt-auth.guard";
import { PermissionsService } from "../core/auth/permissions.service";
import { PermissionsGuard } from "../core/auth/permission.guard";

@Module({
    imports: [
        JwtModule.registerAsync({
            global:true,
            useFactory: () => {
                const secret = process.env['JWT_ACCESS_SECRET']
                if(!secret || secret.length < 32) throw new Error('JWT_ACCESS_SECRET fali ili je kraci od 32 znaka')
                    return {secret, signOptions: {expiresIn: '15m', algorithm: 'HS256'}}
            }
        })
    ],
    controllers: [AuthController],
    providers: [AuthService, RateLimitService, SessionsService,PermissionsService, {provide: APP_GUARD, useClass: JwtAuthGuard}, {provide: APP_GUARD, useClass: PermissionsGuard}]

})

export class AuthModule {}
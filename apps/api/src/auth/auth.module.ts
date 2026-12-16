import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { RateLimitService } from "../core/rate-limit/rate-limit.service";
import { SessionsService } from "./session.service";

@Module({
    imports: [
        JwtModule.registerAsync({
            useFactory: () => {
                const secret = process.env['JWT_ACCESS_SECRET']
                if(!secret || secret.length < 32) throw new Error('JWT_ACCESS_SECRET fali ili je kraci od 32 znaka')
                    return {secret, signOptions: {expiresIn: '15m'}}
            }
        })
    ],
    controllers: [AuthController],
    providers: [AuthService, RateLimitService, SessionsService]

})

export class AuthModule {}
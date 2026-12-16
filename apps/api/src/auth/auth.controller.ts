import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { LoginRequest, type LoginResponse } from '@dom-kompas/contracts';
import { ZodPipe } from '../core/validation/zod.pipe';
import { AuthService, SESSION_ABSOLUTE_MS } from './auth.service';

export const REFRESH_COOKIE = 'dk_refresh';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodPipe(LoginRequest)) body: LoginRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponse> {
    const { accessToken, refreshToken } = await this.auth.login(body, {
      ip: req.ip ?? 'unknown',
      userAgent: req.headers['user-agent'],
    });

    res.cookie(REFRESH_COOKIE, refreshToken, {
      httpOnly: true,                                // JavaScript na stranici ne može da ga pročita (XSS)
      secure: process.env['NODE_ENV'] === 'production', // lokalno je http, pa bez Secure
      sameSite: 'lax',                               // tuđi sajt ga ne šalje uz POST (CSRF)
      path: '/api/auth',                             // ide samo uz /api/auth/*, ne uz svaki zahtev
      maxAge: SESSION_ABSOLUTE_MS,
    });

    return { accessToken };
  }
}
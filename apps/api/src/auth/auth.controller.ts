import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from "@nestjs/common";
import type { Request, Response } from "express";
import {
  LoginRequest,
  MeResponse,
  SwitchTenantRequest,
  type LoginResponse,
} from "@dom-kompas/contracts";
import { ZodPipe } from "../core/validation/zod.pipe";
import { AuthService } from "./auth.service";
import { SESSION_ABSOLUTE_MS, SessionsService } from "./session.service";
import { Public } from "../core/auth/public.decorator";
import { AuthContext, CurrentAuth } from "../core/auth/auth-context";
import { AnyMember } from "../core/auth/permission.decorator";

export const REFRESH_COOKIE = "dk_refresh";

// Opcije kolačića na JEDNOM mestu: postavljanje i brisanje moraju imati
// isti path, inače pregledač ne briše kolačić (vidi clearRefreshCookie).
const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env["NODE_ENV"] === "production",
  sameSite: "lax" as const,
  path: "/api/auth",
});

@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionsService,
  ) {}

  @Public()
  @Post("login")
  @HttpCode(200)
  async login(
    @Body(new ZodPipe(LoginRequest)) body: LoginRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponse> {
    const { accessToken, refreshToken } = await this.auth.login(
      body,
      meta(req),
    );
    setRefreshCookie(res, refreshToken);
    return { accessToken };
  }

  @Public()
  @Post("refresh")
  @HttpCode(200)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponse> {
    const token: unknown = req.cookies?.[REFRESH_COOKIE];
    if (typeof token !== "string" || !token)
      throw new UnauthorizedException(
        "Sesija nije važeća. Prijavite se ponovo.",
      );

    try {
      const { accessToken, refreshToken } = await this.auth.refresh(
        token,
        meta(req),
      );
      setRefreshCookie(res, refreshToken);
      return { accessToken };
    } catch (error) {
      // Neispravan token: obriši kolačić, da ga pregledač ne šalje iznova
      clearRefreshCookie(res);
      throw error;
    }
  }

  @Public()
  @Post("logout")
  @HttpCode(204) // 204 = uspeh, bez tela odgovora
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const token: unknown = req.cookies?.[REFRESH_COOKIE];
    if (typeof token === "string" && token)
      await this.sessions.revokeByToken(token);
    clearRefreshCookie(res);
  }
  @AnyMember()
  @Get("me")
  me(@CurrentAuth() auth: AuthContext): Promise<MeResponse> {
    return this.auth.me(auth);
  }

    @AnyMember()
  @Post('switch-tenant')
  @HttpCode(200)
  async switchTenant(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodPipe(SwitchTenantRequest)) body: SwitchTenantRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponse> {
    const { accessToken, refreshToken } = await this.auth.switchTenant(auth, body.tenantId, meta(req));
    setRefreshCookie(res, refreshToken);
    return { accessToken };
  }
}

function meta(req: Request) {
  return { ip: req.ip ?? "unknown", userAgent: req.headers["user-agent"] };
}

function setRefreshCookie(res: Response, token: string) {
  res.cookie(REFRESH_COOKIE, token, {
    ...cookieOptions(),
    maxAge: SESSION_ABSOLUTE_MS,
  });
}

function clearRefreshCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE, cookieOptions());
}

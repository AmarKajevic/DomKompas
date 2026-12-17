import { createParamDecorator, UnauthorizedException } from "@nestjs/common";
import { ClsServiceManager } from "nestjs-cls";

export type AuthContext = {
    userId: string;
    tenantId:string;
    membershipId:string;
    sessionId:string;
}

export type AccessTokenPayload = {sub: string; tid:string; mid:string; sid:string}

export const AUTH_KEY = 'auth'

export const CurrentAuth = createParamDecorator((): AuthContext => {
    const auth  = ClsServiceManager.getClsService().get<AuthContext>(AUTH_KEY);
    if(!auth) throw new UnauthorizedException()
    return auth;
})
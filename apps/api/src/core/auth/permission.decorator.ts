import type { Permission } from "@dom-kompas/contracts";
import { SetMetadata } from "@nestjs/common";

export const REQUIRED_PERMISSIONS = 'requiredPermissions';
export const ANY_MEMBER = 'anyMember';

export const RequirePermission = (...permissions: [Permission, ...Permission[]]) => 
    SetMetadata(REQUIRED_PERMISSIONS, permissions);

export const AnyMember = () => SetMetadata(ANY_MEMBER, true);
import { z } from 'zod';

export const LoginRequest = z.object({
  tenantSlug: z.string().regex(/^[a-z0-9-]{1,63}$/),
  login: z.string().trim().min(3).max(320), // e-mail ili korisničko ime
  password: z.string().min(1).max(200),
});
export type LoginRequest = z.infer<typeof LoginRequest>;

export const LoginResponse = z.object({ accessToken: z.string() });
export type LoginResponse = z.infer<typeof LoginResponse>

const TenantSummary = z.object({ id: z.string(), name: z.string(), slug: z.string() });

export const MeResponse = z.object({
  user: z.object({
    id: z.string(),
    firstName: z.string(),
    lastName: z.string(),
    email: z.string().nullable(), // sestra sa korisničkim imenom nema e-mail
  }),
  tenant: TenantSummary,           // dom u kom je sesija
  permissions: z.array(z.string()),
  tenants: z.array(TenantSummary), // svi domovi u kojima je osoba aktivan član
});

export const SwitchTenantRequest = z.object({
  tenantId: z.uuid(),
});
export type SwitchTenantRequest = z.infer<typeof SwitchTenantRequest>;

export type MeResponse = z.infer<typeof MeResponse>;
import { z } from 'zod';

export const LoginRequest = z.object({
  tenantSlug: z.string().regex(/^[a-z0-9-]{1,63}$/),
  login: z.string().trim().min(3).max(320), // e-mail ili korisničko ime
  password: z.string().min(1).max(200),
});
export type LoginRequest = z.infer<typeof LoginRequest>;

export const LoginResponse = z.object({ accessToken: z.string() });
export type LoginResponse = z.infer<typeof LoginResponse>;
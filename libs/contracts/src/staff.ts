import { z } from 'zod';

export const StaffMember = z.object({
  membershipId: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  email: z.string().nullable(),
  username: z.string().nullable(),
  status: z.enum(['INVITED', 'ACTIVE', 'SUSPENDED', 'REVOKED']),
  roles: z.array(z.object({ key: z.string(), name: z.string() })),
});
export type StaffMember = z.infer<typeof StaffMember>;

export const StaffListResponse = z.array(StaffMember);
export type StaffListResponse = z.infer<typeof StaffListResponse>;
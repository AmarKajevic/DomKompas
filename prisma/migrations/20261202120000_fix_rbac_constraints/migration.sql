-- Rename RoleScope values to UPPERCASE, consistent with the other enums.
-- RENAME VALUE keeps the type (and every FK/CHECK that uses it) intact.
ALTER TYPE "RoleScope" RENAME VALUE 'Tenant' TO 'TENANT';
ALTER TYPE "RoleScope" RENAME VALUE 'Facility' TO 'FACILITY';

-- Recreate the scope/facility check. The old one compared against
-- 'TENANT'/'FACILITY' while the enum held 'Tenant'/'Facility', so every insert failed.
ALTER TABLE "membership_role_assignments" DROP CONSTRAINT "mra_scope_facility_check";

ALTER TABLE "membership_role_assignments"
ADD CONSTRAINT "mra_scope_facility_check"
CHECK (
    ("scope" = 'TENANT' AND "facility_id" IS NULL)
    OR
    ("scope" = 'FACILITY' AND "facility_id" IS NOT NULL)
);

-- Facility FK is now tenant-safe: (tenant_id, facility_id) -> facilities(tenant_id, id).
-- It is declared in schema.prisma, so later `migrate dev` runs will keep it.
ALTER TABLE "membership_role_assignments" DROP CONSTRAINT "membership_role_assignments_facility_id_fkey";

ALTER TABLE "membership_role_assignments" ADD CONSTRAINT "membership_role_assignments_tenant_id_facility_id_fkey" FOREIGN KEY ("tenant_id", "facility_id") REFERENCES "facilities"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Facility assignment lives in membership_role_assignments; drop the stray column.
ALTER TABLE "memberships" DROP CONSTRAINT "memberships_facilityId_fkey";

ALTER TABLE "memberships" DROP COLUMN "facilityId";

-- Facility slug is unique per tenant (facilities_tenant_id_slug_key), not globally.
DROP INDEX "facilities_slug_key";

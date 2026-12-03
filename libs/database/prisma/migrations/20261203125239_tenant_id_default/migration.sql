-- AlterTable
ALTER TABLE "exchange_rates" ALTER COLUMN "tenant_id" SET DEFAULT app_tenant_id();

-- AlterTable
ALTER TABLE "membership_roles" ALTER COLUMN "tenant_id" SET DEFAULT app_tenant_id();

-- AlterTable
ALTER TABLE "memberships" ALTER COLUMN "tenant_id" SET DEFAULT app_tenant_id();

-- AlterTable
ALTER TABLE "role_permissions" ALTER COLUMN "tenant_id" SET DEFAULT app_tenant_id();

-- AlterTable
ALTER TABLE "roles" ALTER COLUMN "tenant_id" SET DEFAULT app_tenant_id();

-- AlterTable
ALTER TABLE "staff_members" ALTER COLUMN "tenant_id" SET DEFAULT app_tenant_id();

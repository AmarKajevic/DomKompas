-- CreateEnum
CREATE TYPE "RoleScope" AS ENUM ('Tenant', 'Facility');

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "key" VARCHAR(80) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" VARCHAR(255),
    "scope" "RoleScope" NOT NULL,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" UUID NOT NULL,
    "key" VARCHAR(120) NOT NULL,
    "module" VARCHAR(60) NOT NULL,
    "description" VARCHAR(255),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "tenant_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("tenant_id","role_id","permission_id")
);

-- CreateTable
CREATE TABLE "membership_role_assignments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "membership_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "scope" "RoleScope" NOT NULL,
    "facility_id" UUID,
    "assigned_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "membership_role_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "roles_tenant_id_scope_idx" ON "roles"("tenant_id", "scope");

-- CreateIndex
CREATE UNIQUE INDEX "roles_tenant_id_id_key" ON "roles"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "roles_tenant_id_id_scope_key" ON "roles"("tenant_id", "id", "scope");

-- CreateIndex
CREATE UNIQUE INDEX "roles_tenant_id_key_key" ON "roles"("tenant_id", "key");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_key_key" ON "permissions"("key");

-- CreateIndex
CREATE INDEX "permissions_module_idx" ON "permissions"("module");

-- CreateIndex
CREATE INDEX "role_permissions_permission_id_idx" ON "role_permissions"("permission_id");

-- CreateIndex
CREATE INDEX "membership_role_assignments_tenant_id_membership_id_revoked_idx" ON "membership_role_assignments"("tenant_id", "membership_id", "revoked_at");

-- CreateIndex
CREATE INDEX "membership_role_assignments_tenant_id_facility_id_revoked_a_idx" ON "membership_role_assignments"("tenant_id", "facility_id", "revoked_at");

-- CreateIndex
CREATE INDEX "membership_role_assignments_tenant_id_role_id_idx" ON "membership_role_assignments"("tenant_id", "role_id");

-- AddForeignKey
ALTER TABLE "roles" ADD CONSTRAINT "roles_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_tenant_id_role_id_fkey" FOREIGN KEY ("tenant_id", "role_id") REFERENCES "roles"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_role_assignments" ADD CONSTRAINT "membership_role_assignments_tenant_id_membership_id_fkey" FOREIGN KEY ("tenant_id", "membership_id") REFERENCES "memberships"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_role_assignments" ADD CONSTRAINT "membership_role_assignments_tenant_id_role_id_scope_fkey" FOREIGN KEY ("tenant_id", "role_id", "scope") REFERENCES "roles"("tenant_id", "id", "scope") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_role_assignments" ADD CONSTRAINT "membership_role_assignments_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "facilities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Ensure facility belongs to the same tenant.

ALTER TABLE "membership_role_assignments"
ADD CONSTRAINT "mra_tenant_facility_fkey"
FOREIGN KEY ("tenant_id", "facility_id")
REFERENCES "facilities" ("tenant_id", "id")
ON DELETE RESTRICT
ON UPDATE CASCADE;


-- TENANT roles must not have a facility.
-- FACILITY roles must have a facility.

ALTER TABLE "membership_role_assignments"
ADD CONSTRAINT "mra_scope_facility_check"
CHECK (
    (
        "scope"::text = 'TENANT'
        AND "facility_id" IS NULL
    )
    OR
    (
        "scope"::text = 'FACILITY'
        AND "facility_id" IS NOT NULL
    )
);


-- Prevent duplicate active tenant-wide role assignments.

CREATE UNIQUE INDEX "mra_unique_active_tenant_role"
ON "membership_role_assignments"
(
    "tenant_id",
    "membership_id",
    "role_id"
)
WHERE
    "facility_id" IS NULL
    AND "revoked_at" IS NULL;


-- Prevent duplicate active facility role assignments.

CREATE UNIQUE INDEX "mra_unique_active_facility_role"
ON "membership_role_assignments"
(
    "tenant_id",
    "membership_id",
    "role_id",
    "facility_id"
)
WHERE
    "facility_id" IS NOT NULL
    AND "revoked_at" IS NULL;
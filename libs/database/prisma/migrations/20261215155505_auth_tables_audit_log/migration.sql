/*
  Warnings:

  - The values [RESET] on the enum `AuthLinkPurpose` will be removed. If these variants are still used in the database, this will fail.
  - You are about to drop the column `prev_token_hash` on the `sessions` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[replaced_by_id]` on the table `sessions` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `membership_id` to the `sessions` table without a default value. This is not possible if the table is not empty.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "AuthLinkPurpose_new" AS ENUM ('INVITE', 'PASSWORD_RESET', 'EMAIL_VERIFY');
ALTER TABLE "auth_links" ALTER COLUMN "purpose" TYPE "AuthLinkPurpose_new" USING ("purpose"::text::"AuthLinkPurpose_new");
ALTER TYPE "AuthLinkPurpose" RENAME TO "AuthLinkPurpose_old";
ALTER TYPE "AuthLinkPurpose_new" RENAME TO "AuthLinkPurpose";
DROP TYPE "public"."AuthLinkPurpose_old";
COMMIT;

-- AlterTable
ALTER TABLE "sessions" DROP COLUMN "prev_token_hash",
ADD COLUMN     "membership_id" UUID NOT NULL,
ADD COLUMN     "replaced_by_id" UUID;

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_tenant_id(),
    "actor_user_id" UUID,
    "actor_name" VARCHAR(150),
    "action" VARCHAR(80) NOT NULL,
    "area" VARCHAR(60) NOT NULL,
    "entity_type" VARCHAR(60),
    "entity_id" UUID,
    "entity_label" VARCHAR(200),
    "subject_name" VARCHAR(150),
    "changed_fields" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "ip_address" VARCHAR(45),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "audit_logs_tenant_id_created_at_idx" ON "audit_logs"("tenant_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_tenant_id_actor_user_id_created_at_idx" ON "audit_logs"("tenant_id", "actor_user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_tenant_id_entity_type_entity_id_idx" ON "audit_logs"("tenant_id", "entity_type", "entity_id");

-- CreateIndex
CREATE UNIQUE INDEX "audit_logs_tenant_id_id_key" ON "audit_logs"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_replaced_by_id_key" ON "sessions"("replaced_by_id");

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_tenant_id_membership_id_fkey" FOREIGN KEY ("tenant_id", "membership_id") REFERENCES "memberships"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_replaced_by_id_fkey" FOREIGN KEY ("replaced_by_id") REFERENCES "sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ============================================================
-- audit_logs: tabela doma → RLS
-- ============================================================
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON audit_logs
  USING (tenant_id = app_tenant_id())
  WITH CHECK (tenant_id = app_tenant_id());

-- Zapisnik se samo dopisuje. Default privileges su app_user-u dali sve četiri radnje,
-- pa ovde oduzimamo dve (i TRUNCATE, za svaki slučaj).
REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM app_user;
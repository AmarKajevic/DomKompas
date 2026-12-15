import { Controller, Get, UseGuards } from "@nestjs/common";
import { DevTenantGuard } from "../core/tenant/dev-tenant.guard";
import { TenantPrisma } from "../core/tenant/tenant-prisma.service";

//privremeno
@Controller('dev')
@UseGuards(DevTenantGuard)
export class DevController {
    constructor(private readonly tenantPrisma: TenantPrisma) {}

    @Get('roles')
    roles() {
        return this.tenantPrisma.db().role.findMany({select: {key:true, name: true}})
    }
}
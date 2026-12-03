import { Controller, Get, UseGuards } from "@nestjs/common";
import { DevTenantGuard } from "./dev-tenant.guard";
import { TenantPrisma } from "./tenant-prisma.service";

@Controller('dev')
@UseGuards(DevTenantGuard)
export class DevController {
    constructor(private readonly tenantPrisma: TenantPrisma) {}

    @Get('roles')
    roles() {
        return this.tenantPrisma.db().role.findMany({select: {key:true, name: true}})
    }
}
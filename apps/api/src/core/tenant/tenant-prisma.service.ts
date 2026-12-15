import { Injectable } from "@nestjs/common";
import { ClsService } from "nestjs-cls";
import { PrismaService } from "../../app/prisma/prisma.service";
import { forTenant, inTenantTx, type Prisma } from "@dom-kompas/database";

export const TENANT_KEY = 'tenantId';


@Injectable()
export class TenantPrisma {
    constructor(
        private readonly prisma: PrismaService,
        private readonly cls: ClsService,
    ) {}

    private tenantId(): string {
        const id = this.cls.get<string>(TENANT_KEY);
        if(!id) throw new Error("Nema doma u kontekstu zahteva (fali guard!)");
        return id;
    }

    db() {
        return forTenant(this.prisma, this.tenantId());
    }

    tx<T>(fn : (tx: Prisma.TransactionClient) => Promise<T>) {
        return inTenantTx(this.prisma, this.tenantId(), fn);
    }
}
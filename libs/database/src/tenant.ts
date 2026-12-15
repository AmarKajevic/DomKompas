import { Prisma, PrismaClient } from "./generated/prisma/client"

export function forTenant(prisma: PrismaClient, tenantId: string) {
    return prisma.$extends({
        query: {
            $allModels: {
                async $allOperations({args, query}) {
                    const [, result] = await prisma.$transaction([
                        prisma.$executeRaw `SELECT set_config('app.tenant_id', ${tenantId}, true)`,
                        query(args)
                    ])
                    return result
                }
            }
        }
    })
}

export function inTenantTx<T>(prisma: PrismaClient, tenantId: string, fn: (tx: Prisma.TransactionClient) => Promise<T>) : Promise<T> {
    return prisma.$transaction(async (tx) => {
        await tx.$executeRaw `SELECT set_config('app.tenant_id', ${tenantId}, true)`
        return fn(tx)
    })
}
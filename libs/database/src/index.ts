// Prisma klijent (generiše se u ./generated: pnpm db:generate) i adapter za Postgres.
export * from './generated/prisma/client';
export { PrismaPg } from '@prisma/adapter-pg';
export * from './tenant';
export * from './system-roles'
export * from './provision-tenant'

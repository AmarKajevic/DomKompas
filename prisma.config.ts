import "dotenv/config";
import {defineConfig, env} from "prisma/config";

export default defineConfig({
    schema: "libs/database/prisma/schema.prisma",

    migrations: {
        path: 'libs/database/prisma/migrations',
        seed: 'tsx --tsconfig tsconfig.base.json libs/database/prisma/seed.ts',
    },

     datasource: { url: env('MIGRATE_DATABASE_URL') },
})
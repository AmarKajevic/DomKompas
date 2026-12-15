import { PERMISSIONS, type Permission} from '@dom-kompas/contracts'

type SystemRole = {
    name:string;
    description: string;
    permissions: readonly Permission[]
}

export const SYSTEM_ROLES = {
    owner: {
        name: 'Direktor',
        description: "Sve, ukljucujuci osoblje podesavanja i preplatu",
        permissions: PERMISSIONS
    },
    caregiver: {
        name: 'Negovateljica',
        description: "Dodaje negu korisniku",
        permissions: ['care.entry.care-only']
    },

} as const satisfies Record<string, SystemRole>;

export type SystemRoleKey = keyof typeof SYSTEM_ROLES;
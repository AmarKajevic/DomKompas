import { PERMISSIONS, type Permission } from '@dom-kompas/contracts';

type SystemRole = {
  name: string;
  description: string;
  permissions: readonly Permission[];
};

export const SYSTEM_ROLES = {
  owner: {
    name: 'Direktor',
    description: 'Sve, uključujući osoblje, podešavanja i pretplatu',
    permissions: PERMISSIONS,
  },
  main_nurse: {
    name: 'Glavna sestra',
    description: 'Koordinira negu, zalihe i obračun u domu',
    permissions: [
      'patients.read',
      'care.entry',
      'care.approve',
      'inventory.read',
      'inventory.manage',
      'inventory.family-stock',
      'billing.read',
      'billing.manage',
      'billing.schedule.read',
      'catalog.manage',
      'activity.read-all',
      'reports.medical.read',
      'reports.physio.read',
      'dossier.read',
      'calendar.write',
      'calendar.manage-all',
      'calendar.titles',
    ],
  },
  nurse: {
    name: 'Medicinska sestra',
    description: 'Unosi negu, lekove i materijal za korisnike',
    permissions: [
      'patients.read',
      'care.entry',
      'inventory.read',
      'inventory.family-stock',
      'reports.medical.read',
      'reports.physio.read',
      'calendar.write',
    ],
  },
  caregiver: {
    name: 'Negovateljica',
    description: 'Unosi usluge nege korisnicima',
    permissions: ['care.entry.care-only'],
  },
  doctor: {
    name: 'Doktor',
    description: 'Piše lekarske izveštaje za korisnike',
    permissions: [
      'patients.read',
      'reports.medical.read',
      'reports.medical.write',
      'dossier.read',
      'activity.read-medical',
      'calendar.write',
    ],
  },
  physiotherapist: {
    name: 'Fizioterapeut',
    description: 'Unosi redovne i vanredne fizikalne terapije i izveštaje',
    permissions: ['patients.read', 'reports.physio.read', 'reports.physio.write', 'calendar.write'],
  },
  social_worker: {
    name: 'Socijalni radnik',
    description: 'Prima i otpušta korisnike, vodi socijalni dosije i obrasce',
    permissions: [
      'patients.read',
      'patients.write',
      'patients.discharge',
      'patients.readmit',
      'dossier.read',
      'dossier.write',
      'dossier.forms',
      'billing.schedule.read',
      'calendar.write',
    ],
  },
} as const satisfies Record<string, SystemRole>;

export type SystemRoleKey = keyof typeof SYSTEM_ROLES;

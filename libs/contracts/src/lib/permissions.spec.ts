import { PERMISSIONS } from './permissions';

describe('PERMISSIONS', () => {
  it('nema duplikata', () => {
    expect(new Set(PERMISSIONS).size).toBe(PERMISSIONS.length);
  });

  it('svaki ključ je u formatu modul.radnja', () => {
    for (const key of PERMISSIONS) {
      expect(key).toMatch(/^[a-z]+(\.[a-z-]+)+$/);
    }
  });
});
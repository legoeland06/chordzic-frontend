import { describe, expect, it } from 'vitest';
import { sanitizeFileName } from './wavToMp3';

describe('sanitizeFileName — nom de fichier sûr', () => {
  it('remplace les caractères invalides par des underscores', () => {
    expect(sanitizeFileName('Ma Grille! (funk)')).toBe('Ma_Grille_funk');
    expect(sanitizeFileName('Fm7-Cm7')).toBe('Fm7-Cm7');
    expect(sanitizeFileName('  espaces  ')).toBe('espaces');
    expect(sanitizeFileName('accents éàç')).toBe('accents');
  });

  it('ne laisse jamais de underscores en double ni aux extrémités', () => {
    expect(sanitizeFileName('a!!b')).toBe('a_b');
    expect(sanitizeFileName('!a!')).toBe('a');
    expect(sanitizeFileName('')).toBe('');
  });
});

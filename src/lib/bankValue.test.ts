import { describe, expect, it } from 'vitest';
import { normalizeBankValue } from './bankValue';

describe('normalizeBankValue', () => {
  it('décrémente TOUTES les valeurs 1-based (1 → 0, 2 → 1, 127 → 126)', () => {
    expect(normalizeBankValue(1)).toBe(0);
    expect(normalizeBankValue(2)).toBe(1);
    expect(normalizeBankValue(127)).toBe(126);
  });

  it('décrémente 128 → 127 (banque percussion du sélecteur)', () => {
    expect(normalizeBankValue(128)).toBe(127);
  });

  it('borne les valeurs aberrantes après décrément', () => {
    expect(normalizeBankValue(129)).toBe(127);
    expect(normalizeBankValue(200)).toBe(127);
  });

  it('traite 0 / undefined / null / négatif comme « aucune banque »', () => {
    expect(normalizeBankValue(0)).toBe(0);
    expect(normalizeBankValue(undefined)).toBe(0);
    expect(normalizeBankValue(null)).toBe(0);
    expect(normalizeBankValue(-5)).toBe(0);
  });
});

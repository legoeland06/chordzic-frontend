import { describe, expect, it } from 'vitest';
import {
  BLOCK_SIZES, SLOTS, generateCombos, hasThreeConsecutiveK, mirror, partitions, rotate,
} from './drumPatterns';

describe('drumPatterns — primitives', () => {
  it('rotation circulaire', () => {
    expect(rotate(['R', 'L', 'R', 'R'], 1)).toEqual(['L', 'R', 'R', 'R']);
    expect(rotate(['R', 'L', 'R', 'R'], 4)).toEqual(['R', 'L', 'R', 'R']);
    expect(rotate(['R', 'L', 'R', 'R'], -1)).toEqual(['R', 'R', 'L', 'R']);
  });

  it('miroir L↔R', () => {
    expect(mirror(['R', 'L', 'R', 'R'])).toEqual(['L', 'R', 'L', 'L']);
  });

  it('partitions de 16 en blocs de tailles autorisées', () => {
    const parts = partitions(SLOTS, [...BLOCK_SIZES]);
    expect(parts.length).toBeGreaterThan(5);
    for (const p of parts) {
      expect(p.reduce((a, b) => a + b, 0)).toBe(16);
      for (const s of p) expect(BLOCK_SIZES).toContain(s);
    }
    expect(partitions(16, [4])).toEqual([[4, 4, 4, 4]]);
  });

  it('détecte trois K consécutifs', () => {
    expect(hasThreeConsecutiveK(['K', 'K', 'K', 'L'])).toBe(true);
    expect(hasThreeConsecutiveK(['K', 'K', 'L', 'K'])).toBe(false);
  });
});

describe('drumPatterns — génération', () => {
  it('produit des combinaisons valides (16 slots, blocs, pas 3 K)', () => {
    const combos = generateCombos({ bases: ['paradiddle'], maxKicks: 3, cap: 50 });
    expect(combos.length).toBeGreaterThan(0);
    for (const c of combos) {
      expect(c.tokens).toHaveLength(16);
      expect(c.blocks.reduce((a, b) => a + b, 0)).toBe(16);
      expect(hasThreeConsecutiveK(c.tokens)).toBe(false);
      expect(c.kicks).toBeGreaterThanOrEqual(1);
      expect(c.kicks).toBeLessThanOrEqual(3);
      // les K remplacent bien des L/R : aucun token inconnu
      for (const t of c.tokens) expect(['L', 'R', 'K']).toContain(t);
    }
  });

  it('respecte le plafond', () => {
    const combos = generateCombos({ maxKicks: 6, cap: 12 });
    expect(combos).toHaveLength(12);
  });

  it('déduplique les combinaisons identiques', () => {
    const combos = generateCombos({ bases: ['singlestroke'], rotations: [0], mirrored: [false], maxKicks: 2, cap: 200 });
    const keys = combos.map(c => `${c.tokens.join('')}|${c.blocks.join(',')}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('le miroir change bien le pattern de main', () => {
    const a = generateCombos({ bases: ['singlestroke'], rotations: [0], mirrored: [false], maxKicks: 1, cap: 1 })[0];
    const b = generateCombos({ bases: ['singlestroke'], rotations: [0], mirrored: [true], maxKicks: 1, cap: 1 })[0];
    expect(a.tokens).not.toEqual(b.tokens);
  });
});

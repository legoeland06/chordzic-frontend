import { describe, expect, it } from 'vitest';
import { firstGridBeat, laneGridLineX } from './laneGrid';

describe('laneGrid — alignement grille de fond / règle des mesures', () => {
  it('scroll entier : même position que la règle', () => {
    expect(laneGridLineX(4, 20, 100) + 100).toBe(80.5);
  });
  it('scroll fractionnaire (suivi) : ne décale pas la grille', () => {
    const sx = 20, scroll = 103.4, beat = 4;
    const local = laneGridLineX(beat, sx, scroll);
    expect(local + scroll).toBeCloseTo(Math.round(beat * sx) + 0.5, 10);
    // l'ancien calcul arrondissait après soustraction → écart
    const old = Math.round(beat * sx - scroll) + 0.5;
    expect(Math.abs((local + scroll) - (old + scroll))).toBeGreaterThan(0.1);
  });
});

describe('firstGridBeat — la grille audio garde la phase des mesures', () => {
  it('reste sur un multiple de 4 temps quel que soit scrollLeft', () => {
    const sx = 24;
    for (const scroll of [0, 24, 90, 180, 270, 496.1, 500, 103.4]) {
      const b0 = firstGridBeat(scroll, sx, 4);
      expect(b0 % 4).toBe(0);
      expect(b0).toBeLessThanOrEqual(Math.floor(scroll / sx));
      expect(b0).toBeGreaterThan(Math.floor(scroll / sx) - 4);
    }
  });
  it('règle le cas qui décalait la grille audio à scrollLeft=90 (sx=24)', () => {
    // floor(90 / 24) = 3 → l'ancien calcul dessinait 3, 7, 11… (1 temps trop tôt)
    expect(firstGridBeat(90, 24, 4)).toBe(0);
  });
});

import { describe, expect, it } from 'vitest';
import { laneGridLineX } from './laneGrid';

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

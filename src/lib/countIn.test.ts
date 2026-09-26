import { describe, expect, it } from 'vitest';
import {
  countInDurationSec,
  countInHits,
  EXPORT_COUNT_IN_BARS,
} from './countIn';

describe('countInDurationSec — durée du décompte', () => {
  it('2 mesures de 4/4 à 120 BPM = 4 s', () => {
    expect(countInDurationSec(2, 120, '4/4')).toBe(4);
  });

  it('suit la signature (3/4 → 6 temps) et le tempo', () => {
    expect(countInDurationSec(2, 120, '3/4')).toBe(3);
    expect(countInDurationSec(1, 60, '4/4')).toBe(4);
  });

  it('0 mesure ou tempo invalide → repli sûr', () => {
    expect(countInDurationSec(0, 120, '4/4')).toBe(0);
    expect(countInDurationSec(2, 0, '4/4')).toBe(4); // tempo 0 → 120
  });
});

describe('countInHits — plan des coups', () => {
  it('2 mesures de 4/4 : 8 coups, accents sur les temps 1', () => {
    const hits = countInHits(EXPORT_COUNT_IN_BARS, 120, '4/4', 'metronome');
    expect(hits).toHaveLength(8);
    expect(hits.map(h => h.accent)).toEqual([true, false, false, false, true, false, false, false]);
    // 120 BPM → 0,5 s par temps
    expect(hits.map(h => h.timeSec)).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]);
  });

  it('la charley sonne le MÊME plan que le métronome', () => {
    expect(countInHits(2, 100, '4/4', 'charley')).toEqual(countInHits(2, 100, '4/4', 'metronome'));
  });

  it('« none » → aucun coup', () => {
    expect(countInHits(2, 120, '4/4', 'none')).toEqual([]);
  });

  it('respecte la signature (2 mesures de 6/8 → 12 coups)', () => {
    const hits = countInHits(2, 120, '6/8', 'charley');
    expect(hits).toHaveLength(12);
    expect(hits.filter(h => h.accent)).toHaveLength(2);
  });
});

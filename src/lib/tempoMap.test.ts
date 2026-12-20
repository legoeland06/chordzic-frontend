import { describe, expect, it } from 'vitest';
import { beatAt, bpmAt, secSpan } from './tempoMap';

describe('tempoMap — conversions avec plusieurs tempi', () => {
  it('carte vide : conversion linéaire (comportement historique)', () => {
    expect(beatAt(4, 0, 120, [])).toBeCloseTo(8);
    expect(secSpan(0, 8, 120, [])).toBeCloseTo(4);
  });

  it('deux tempi : 4 s à 120 puis 8 s à 60 = 16 temps', () => {
    const map = [{ beat: 0, bpm: 120 }, { beat: 8, bpm: 60 }];
    expect(beatAt(4, 0, 120, map)).toBeCloseTo(8);
    expect(beatAt(12, 0, 120, map)).toBeCloseTo(16);
    expect(secSpan(0, 16, 120, map)).toBeCloseTo(12);
  });

  it('bpmAt : le dernier événement de beat ≤ position gagne', () => {
    const map = [{ beat: 0, bpm: 120 }, { beat: 8, bpm: 60 }];
    expect(bpmAt(4, 120, map)).toBe(120);
    expect(bpmAt(8, 120, map)).toBe(60);
  });

  it('tempo décimal : conversions cohérentes', () => {
    expect(secSpan(0, 4, 172.65, [])).toBeCloseTo((4 * 60) / 172.65, 10);
    expect(beatAt(4, 0, 172.65, [])).toBeCloseTo((4 * 172.65) / 60, 10);
    const map = [{ beat: 0, bpm: 172.65 }, { beat: 8, bpm: 160.5 }];
    expect(bpmAt(8, 120, map)).toBe(160.5);
  });
});

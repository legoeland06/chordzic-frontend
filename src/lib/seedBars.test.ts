/**
 * Tests de la fusion MESURE PAR MESURE générateur ↔ utilisateur (règle Eric
 * 10/09/2026) : le générateur ne remplit pas les mesures déjà écrites, ni
 * celles vidées volontairement.
 */
import { describe, expect, it } from 'vitest';
import {
  beatsPerBarFromSig,
  mergeSeedNotes,
  ownedBars,
  sameNotes,
  touchedBars,
} from './seedBars';
import type { PianoNote } from './pianoRollTypes';

const seed = (bar: number, pitch = 60, id = 'seed-0-x'): PianoNote =>
  ({ id, startTime: bar * 4, pitch, duration: 1, velocity: 100 });
const user = (bar: number, pitch = 72): PianoNote =>
  ({ id: `u-${bar}-${pitch}`, startTime: bar * 4, pitch, duration: 1, velocity: 100 });

describe('beatsPerBarFromSig', () => {
  it('lit le numérateur, défaut 4', () => {
    expect(beatsPerBarFromSig('4/4')).toBe(4);
    expect(beatsPerBarFromSig('7/8')).toBe(7);
    expect(beatsPerBarFromSig('3/4')).toBe(3);
    expect(beatsPerBarFromSig('')).toBe(4);
    expect(beatsPerBarFromSig('abc')).toBe(4);
  });
});

describe('touchedBars — mesure éditée ou VIDÉE volontairement', () => {
  it('détecte la mesure où l’on ajoute une note', () => {
    const before = [seed(0)];
    const after = [seed(0), user(2)];
    expect([...touchedBars(before, after, 4)]).toEqual([2]);
  });

  it('détecte la mesure VIDÉE (notes supprimées)', () => {
    const before = [seed(0), seed(1), seed(2)];
    const after = [seed(0), seed(2)];
    expect([...touchedBars(before, after, 4)]).toEqual([1]);
  });

  it('mesure inchangée → non marquée', () => {
    const before = [seed(5)];
    const after = [{ ...before[0] }];
    expect(touchedBars(before, after, 4).size).toBe(0);
  });
});

describe('ownedBars — propriété utilisateur', () => {
  it('mesures marquées + mesures contenant des notes utilisateur', () => {
    const existing = [seed(0), user(3)];
    const marked = new Set([7]);
    expect([...ownedBars(existing, marked, 4)].sort((a, b) => a - b)).toEqual([3, 7]);
  });
});

describe('mergeSeedNotes — générateur remplit tout SAUF les mesures possédées', () => {
  it('conserve les notes utilisateur et retire les seed des mesures possédées', () => {
    const existing = [seed(1, 60), user(2, 72)];
    const generated = [seed(1, 61, 'seed-0-0'), seed(2, 62, 'seed-0-1'), seed(3, 63, 'seed-0-2')];
    const owned = ownedBars(existing, new Set(), 4); // {2}
    const merged = mergeSeedNotes(existing, generated, owned, 4);
    // bar 1 : seed généré (non possédé) ; bar 2 : note utilisateur, aucun seed ; bar 3 : seed.
    expect(merged.filter(n => Math.floor(n.startTime / 4) === 2)).toEqual([user(2, 72)]);
    expect(merged.some(n => Math.floor(n.startTime / 4) === 1 && n.pitch === 61)).toBe(true);
    expect(merged.some(n => Math.floor(n.startTime / 4) === 3 && n.pitch === 63)).toBe(true);
  });

  it('une mesure VIDÉE volontairement (marquée) n’est pas remplie', () => {
    const existing: PianoNote[] = [];              // mesure vidée
    const generated = [seed(0, 60, 'seed-0-0'), seed(1, 62, 'seed-0-1')];
    const merged = mergeSeedNotes(existing, generated, new Set([0]), 4);
    expect(merged.filter(n => Math.floor(n.startTime / 4) === 0)).toEqual([]);
    expect(merged.filter(n => Math.floor(n.startTime / 4) === 1).length).toBe(1);
  });
});

describe('sameNotes', () => {
  it('compare le contenu en ignorant les ids', () => {
    expect(sameNotes([seed(0)], [{ ...seed(0), id: 'autre' }])).toBe(true);
    expect(sameNotes([seed(0)], [{ ...seed(0), pitch: 61 }])).toBe(false);
    expect(sameNotes([seed(0)], [])).toBe(false);
  });
});

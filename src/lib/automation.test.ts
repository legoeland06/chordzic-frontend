import { describe, expect, it } from 'vitest';
import {
  automationFromDoc, automationToDoc, clampPitch, clampVolume, emptyCurve, interpolate,
  normalizeAutomation, normalizeCurve, sampleCurve, valueAt,
} from './automation';

describe('automation — interpolation', () => {
  it('interpole linéairement entre deux points', () => {
    expect(interpolate([{ beat: 0, value: 0 }, { beat: 4, value: 4 }], 2)).toBeCloseTo(2);
    expect(interpolate([{ beat: 0, value: 0 }, { beat: 4, value: 4 }], 1)).toBeCloseTo(1);
  });
  it('tient la valeur des points extrêmes hors bornes', () => {
    expect(interpolate([{ beat: 2, value: 3 }, { beat: 4, value: 5 }], 0)).toBe(3);
    expect(interpolate([{ beat: 2, value: 3 }, { beat: 4, value: 5 }], 99)).toBe(5);
  });
  it('un seul point = valeur constante', () => {
    expect(interpolate([{ beat: 2, value: -1 }], 10)).toBe(-1);
  });
});

describe('automation — activation', () => {
  it('valueAt renvoie null si la courbe est désactivée ou vide', () => {
    expect(valueAt({ enabled: false, points: [{ beat: 0, value: 1 }] }, 0)).toBeNull();
    expect(valueAt({ enabled: true, points: [] }, 0)).toBeNull();
    expect(valueAt(undefined, 0)).toBeNull();
  });
  it('valueAt applique l’interpolation quand la courbe est active', () => {
    expect(valueAt({ enabled: true, points: [{ beat: 0, value: 0 }, { beat: 2, value: 2 }] }, 1)).toBeCloseTo(1);
  });
});

describe('automation — bornes et normalisation', () => {
  it('borne le pitch à −12…+12 et le volume à 0…127', () => {
    expect(clampPitch(99)).toBe(12);
    expect(clampPitch(-99)).toBe(-12);
    expect(clampVolume(300)).toBe(127);
    expect(clampVolume(-5)).toBe(0);
  });
  it('trie, borne et dédoublonne les points (dernier gagne)', () => {
    const c = normalizeCurve({ enabled: true, points: [
      { beat: 8, value: 20 }, { beat: 2, value: -20 }, { beat: 2, value: 5 },
    ] }, 10, 'pitch');
    expect(c.points).toEqual([{ beat: 2, value: 5 }, { beat: 8, value: 12 }]);
  });
  it('supprime les courbes vides à la normalisation globale', () => {
    const map = normalizeAutomation({ '1': { pitch: emptyCurve() } }, 100);
    expect(map).toEqual({});
  });
});

describe('automation — échantillonnage', () => {
  it('échantillonne la courbe à pas régulier et arrondit le volume', () => {
    const out = sampleCurve({ enabled: true, points: [{ beat: 0, value: 0 }, { beat: 1, value: 100 }] }, 0, 1, 0.25, 'volume');
    expect(out.length).toBeGreaterThanOrEqual(4);
    expect(out[0]).toEqual({ beat: 0, value: 0 });
    expect(out[out.length - 1].value).toBe(100);
  });
  it('renvoie [] si la courbe est inactive', () => {
    expect(sampleCurve({ enabled: false, points: [{ beat: 0, value: 0 }] }, 0, 4)).toEqual([]);
  });
});

describe('automation — document', () => {
  it('aller-retour conserve les courbes non vides', () => {
    const map = {
      '1': { pitch: { enabled: true, points: [{ beat: 0, value: 0 }, { beat: 2, value: 2 }] } },
      '2': { volume: { enabled: true, points: [{ beat: 0, value: 0 }, { beat: 4, value: 127 }] } },
      '3': { pitch: { enabled: false, points: [] } },
    };
    const doc = automationToDoc(map);
    expect(Object.keys(doc)).toEqual(['1', '2']);
    const back = automationFromDoc(doc, 100);
    expect(back['1'].pitch?.points).toHaveLength(2);
    expect(back['1'].pitch?.enabled).toBe(true);
  });
  it('ignore un document malformé', () => {
    expect(automationFromDoc(null, 100)).toEqual({});
    expect(automationFromDoc({ '1': { pitch: { points: 'nope' } } }, 100)).toEqual({});
  });
});

import { describe, expect, it } from 'vitest';
import {
  automationFromDoc, automationToDoc, clampPitch, clampVolume, emptyCurve, interpolate,
  normalizeAutomation, normalizeCurve, sampleCurve, valueAt, volumeGainAt, volumeGainEvents,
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

describe('automation — courbes de gain hors-ligne (exports)', () => {
  // Tempo 120 : 1 beat = 0,5 s.
  const b2s = (b: number) => b * 0.5;
  const s2b = (s: number) => s * 2;

  it('volumeGainAt borne le gain dans [0, 1] et tient les extrêmes', () => {
    expect(volumeGainAt([{ beat: 0, value: 0 }, { beat: 4, value: 127 }], 0)).toBe(0);
    expect(volumeGainAt([{ beat: 0, value: 0 }, { beat: 4, value: 127 }], 4)).toBe(1);
    expect(volumeGainAt([{ beat: 0, value: 63.5 }, { beat: 4, value: 127 }], 2)).toBeCloseTo(0.75, 3);
    expect(volumeGainAt([], 3)).toBe(1);
  });

  it('volumeGainEvents : valeur initiale à t=0 puis rampes aux points', () => {
    const pts = [{ beat: 0, value: 127 }, { beat: 4, value: 10 }, { beat: 8, value: 127 }];
    const evs = volumeGainEvents(pts, b2s, s2b, 0, 10);
    expect(evs.map(e => +e.sec.toFixed(3))).toEqual([0, 2, 4]);
    expect(evs[0].gain).toBeCloseTo(1);
    expect(evs[1].gain).toBeCloseTo(10 / 127, 4);
    expect(evs[2].gain).toBeCloseTo(1);
  });

  it('volumeGainEvents décale par la fenêtre et ignore les points hors fenêtre', () => {
    const pts = [{ beat: 0, value: 127 }, { beat: 4, value: 10 }, { beat: 8, value: 127 }, { beat: 20, value: 0 }];
    // Fenêtre de 2 s (= beat 4) à 4 s (= beat 8) : départ à 10/127, rampe à 1 à t=2 s.
    const evs = volumeGainEvents(pts, b2s, s2b, 2, 2);
    expect(evs.map(e => +e.sec.toFixed(3))).toEqual([0, 2]);
    expect(evs[0].gain).toBeCloseTo(10 / 127, 4);
    expect(evs[1].gain).toBeCloseTo(1);
    // Fenêtre hors des points : valeur tenue constante (pas d'extrapolation).
    const far = volumeGainEvents(pts, b2s, s2b, 100, 2);
    expect(far).toEqual([{ sec: 0, gain: 0 }]);
  });
});

describe('automation — formes d interpolation', () => {
  it('progresse selon la forme demandée (S, concave, convexe, palier)', async () => {
    const { interpProgress } = await import('./automation');
    expect(interpProgress(0.5, 'linear')).toBeCloseTo(0.5);
    expect(interpProgress(0.25, 's')).toBeLessThan(0.25);
    expect(interpProgress(0.5, 's')).toBeCloseTo(0.5);
    expect(interpProgress(0.75, 's')).toBeGreaterThan(0.75);
    expect(interpProgress(0.5, 'concave')).toBeGreaterThan(0.5);
    expect(interpProgress(0.5, 'convex')).toBeLessThan(0.5);
    expect(interpProgress(0.99, 'step')).toBe(0);
    expect(interpProgress(1, 'step')).toBe(1);
  });

  it('interpole les valeurs selon la forme du point de départ', () => {
    const pts = [
      { beat: 0, value: 0, interp: 'convex' as const },
      { beat: 4, value: 100, interp: 'concave' as const },
      { beat: 8, value: 0 },
    ];
    expect(interpolate(pts, 1)).toBeCloseTo(6.25); // 100 × (1/4)²
    expect(interpolate(pts, 6)).toBeCloseTo(25); // concave à t=0,5 : 75 % du chemin → 25
    expect(interpolate(pts, 2)).toBeCloseTo(25); // convexe à t=0,5 : 25 % du chemin → 25
    expect(interpolate(pts, 1)).toBeLessThan(25);
  });

  it('normalise et conserve la forme (document aller-retour)', () => {
    const c = normalizeCurve({ enabled: true, points: [
      { beat: 4, value: 100, interp: 's' },
      { beat: 0, value: 0, interp: 'convex' },
      { beat: 8, value: 50, interp: 'nope' as never },
    ] }, 10, 'volume');
    expect(c.points[0].interp).toBe('convex');
    expect(c.points[1].interp).toBe('s');
    expect(c.points[2].interp).toBeUndefined();
    const doc = automationToDoc({ '1': { volume: c } });
    const back = automationFromDoc(doc, 100);
    expect(back['1'].volume?.points[0].interp).toBe('convex');
    expect(back['1'].volume?.points[1].interp).toBe('s');
  });

  it('volumeGainEvents ajoute des points intermédiaires pour une forme non linéaire', () => {
    const b2s = (b: number) => b * 0.5;
    const s2b = (s: number) => s * 2;
    const pts = [{ beat: 0, value: 0, interp: 'convex' as const }, { beat: 4, value: 127 }];
    const evs = volumeGainEvents(pts, b2s, s2b, 0, 4);
    // Linéaire : seulement 2 événements (0 s et 2 s) ; convexe : intermédiaires.
    expect(evs.length).toBeGreaterThan(5);
    const mid = evs[Math.floor(evs.length / 2)];
    expect(mid.gain).toBeGreaterThan(0);
    expect(mid.gain).toBeLessThan(1);
    expect(evs[evs.length - 1].gain).toBeCloseTo(1, 6);
  });
});

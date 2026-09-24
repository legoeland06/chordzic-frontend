/**
 * Tests des paramètres de variabilité du style reggae (UI + API).
 */
import { describe, expect, it } from 'vitest';
import {
  REGGAE_DEFAULTS, REGGAE_FIELDS, REGGAE_GROUPS, REGGAE_PRESETS,
  clampReggaeVars, isReggaeDefault,
} from './reggaeVars';

describe('reggaeVars — défauts & presets', () => {
  it('les défauts reproduisent le comportement historique', () => {
    expect(REGGAE_DEFAULTS.fill_rate).toBe(25);
    expect(REGGAE_DEFAULTS.breath_rate).toBe(50);
    expect(REGGAE_DEFAULTS.hat_variety).toBe(5);
    expect(REGGAE_DEFAULTS.bass_variety).toBe(100);
    expect(isReggaeDefault({ ...REGGAE_DEFAULTS })).toBe(true);
  });

  it('le preset « Historique » est égal aux défauts', () => {
    const h = REGGAE_PRESETS.find(p => p.key === 'historique');
    expect(h).toBeDefined();
    expect(h!.vars).toEqual(REGGAE_DEFAULTS);
  });

  it('les presets couvrent les 15 champs et restent dans les bornes', () => {
    const keys = REGGAE_FIELDS.map(f => f.key).sort();
    for (const p of REGGAE_PRESETS) {
      expect(Object.keys(p.vars).sort()).toEqual(keys);
      for (const f of REGGAE_FIELDS) {
        expect(p.vars[f.key]).toBeGreaterThanOrEqual(f.min);
        expect(p.vars[f.key]).toBeLessThanOrEqual(f.max);
      }
    }
  });

  it('chaque champ déclare un label et un groupe connus', () => {
    for (const f of REGGAE_FIELDS) {
      expect(f.label.length).toBeGreaterThan(0);
      expect(REGGAE_GROUPS).toContain(f.group as typeof REGGAE_GROUPS[number]);
      expect(f.max).toBeGreaterThan(f.min);
    }
    // Aucun doublon de clé.
    expect(new Set(REGGAE_FIELDS.map(f => f.key)).size).toBe(REGGAE_FIELDS.length);
  });
});

describe('reggaeVars — clamp', () => {
  it('borne les valeurs hors limites et arrondit', () => {
    const c = clampReggaeVars({ fill_rate: 999, hat_variety: 0, bass_variety: -5 });
    expect(c.fill_rate).toBe(100);
    expect(c.hat_variety).toBe(1);
    expect(c.bass_variety).toBe(0);
  });

  it('conserve les valeurs valides et complète les absentes', () => {
    const c = clampReggaeVars({ ghost_rate_a: 77 });
    expect(c.ghost_rate_a).toBe(77);
    expect(c.ghost_rate_b).toBe(REGGAE_DEFAULTS.ghost_rate_b);
  });

  it('ignore les valeurs non numériques', () => {
    const c = clampReggaeVars({ china_rate: NaN as unknown as number });
    expect(c.china_rate).toBe(REGGAE_DEFAULTS.china_rate);
  });

  it('clampReggaeVars respecte le PAS des valeurs décimales (durée de la ghost)', () => {
    // 0.13 → arrondi au pas de 0.025 → 0.125 (valeur historique du défaut)
    expect(clampReggaeVars({ bass_ghost_dur: 0.13 }).bass_ghost_dur).toBeCloseTo(0.125, 5);
    // Bornes appliquées
    expect(clampReggaeVars({ bass_ghost_dur: 0.9 }).bass_ghost_dur).toBe(0.5);
    expect(clampReggaeVars({ bass_ghost_dur: 0.01 }).bass_ghost_dur).toBe(0.05);
    // Les champs entiers restent arrondis à l'unité
    expect(clampReggaeVars({ bass_ghost_every: 2.4 }).bass_ghost_every).toBe(2);
    expect(clampReggaeVars({ bass_ghost_vel: 200 }).bass_ghost_vel).toBe(127);
  });
});

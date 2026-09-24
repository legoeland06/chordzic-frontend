/**
 * Tests du module de variabilité reggae.
 *
 * ⚠️ Le catalogue (libellés, bornes, défauts, presets) vient du MOTEUR
 * (`GET /reggae-vars`) : ce fichier ne teste donc plus de table locale, mais
 * la LECTURE du catalogue, le cache, et les helpers de bornage.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EMPTY_REGGAE_VARS, clampReggaeVars, isReggaeDefault, loadReggaeCatalog,
  resetReggaeCatalogCache, type ReggaeVarsCatalog,
} from './reggaeVars';

/** Catalogue de TEST (forme exacte de la réponse du moteur). */
const CATALOG: ReggaeVarsCatalog = {
  defaults: { fill_rate: 25, breath_rate: 50, bass_ghost_dur: 0.125, bass_ghost_every: 2, bass_ghost_vel: 127 },
  fields: [
    { key: 'fill_rate', label: 'Fréquence des fills', group: 'Structure', min: 0, max: 100, step: 1, unit: '%' },
    { key: 'breath_rate', label: 'Respirations', group: 'Structure', min: 0, max: 100, step: 1, unit: '%' },
    { key: 'bass_ghost_every', label: '1 mesure sur', group: 'Basse', min: 0, max: 8, step: 1, unit: 'm.' },
    { key: 'bass_ghost_vel', label: 'Vélocité', group: 'Basse', min: 0, max: 127, step: 1, unit: '/127' },
    { key: 'bass_ghost_dur', label: 'Durée', group: 'Basse', min: 0.05, max: 0.5, step: 0.025, unit: 'tps' },
  ],
  groups: ['Structure', 'Basse'],
  presets: [
    { key: 'historique', label: 'Historique', vars: { fill_rate: 25, breath_rate: 50, bass_ghost_every: 2, bass_ghost_vel: 127, bass_ghost_dur: 0.125 } },
    { key: 'varie', label: 'Varié', vars: { fill_rate: 45, breath_rate: 65, bass_ghost_every: 2, bass_ghost_vel: 127, bass_ghost_dur: 0.125 } },
  ],
};

describe('reggaeVars — catalogue du moteur', () => {
  beforeEach(() => {
    resetReggaeCatalogCache();
    vi.restoreAllMocks();
  });

  it('charge {defaults, presets, fields, groups} et met en CACHE (1 seul fetch)', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(CATALOG), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const c1 = await loadReggaeCatalog('http://test');
    const c2 = await loadReggaeCatalog('http://test');
    expect(c1.fields).toHaveLength(CATALOG.fields.length);
    expect(c1.groups).toEqual(['Structure', 'Basse']);
    expect(c1.defaults.fill_rate).toBe(25);
    // Le second appel ne re-fetch pas (cache mémoire).
    expect(c2).toBe(c1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('échoue proprement si le moteur répond en erreur', async () => {
    globalThis.fetch = vi.fn(async () => new Response('nope', { status: 500 })) as unknown as typeof fetch;
    await expect(loadReggaeCatalog('http://test')).rejects.toThrow('HTTP 500');
  });
});

describe('reggaeVars — bornage avec le catalogue', () => {
  it('borne les valeurs hors limites (min/max du catalogue)', () => {
    const c = clampReggaeVars({ fill_rate: 999, breath_rate: -10 }, CATALOG.fields, CATALOG.defaults);
    expect(c.fill_rate).toBe(100);
    expect(c.breath_rate).toBe(0);
    expect(c.bass_ghost_vel).toBe(127); // complété par le défaut
  });

  it('respecte le PAS des valeurs décimales (durée de la ghost)', () => {
    // 0.13 → arrondi au pas de 0.025 → 0.125 (valeur historique du défaut)
    expect(clampReggaeVars({ bass_ghost_dur: 0.13 }, CATALOG.fields, CATALOG.defaults).bass_ghost_dur)
      .toBeCloseTo(0.125, 5);
    expect(clampReggaeVars({ bass_ghost_dur: 0.9 }, CATALOG.fields, CATALOG.defaults).bass_ghost_dur).toBe(0.5);
    expect(clampReggaeVars({ bass_ghost_dur: 0.01 }, CATALOG.fields, CATALOG.defaults).bass_ghost_dur).toBe(0.05);
  });

  it('ignore les valeurs non numériques et complète par les défauts', () => {
    const c = clampReggaeVars({ breath_rate: NaN as unknown as number }, CATALOG.fields, CATALOG.defaults);
    expect(c.breath_rate).toBe(50);
  });

  it('isReggaeDefault : vrai pour les défauts, faux dès qu’un champ diffère', () => {
    expect(isReggaeDefault({ ...CATALOG.defaults }, CATALOG.fields, CATALOG.defaults)).toBe(true);
    expect(isReggaeDefault({ ...CATALOG.defaults, fill_rate: 45 }, CATALOG.fields, CATALOG.defaults)).toBe(false);
    // Objet PARTIEL (amorçage vide) : considéré comme « défauts ».
    expect(isReggaeDefault({ ...EMPTY_REGGAE_VARS }, CATALOG.fields, CATALOG.defaults)).toBe(true);
  });
});

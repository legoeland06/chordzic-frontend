/**
 * Tests des préférences de DISPOSITION persistées (layoutPrefs).
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  LAYOUT_DEFAULTS,
  getLayoutPref,
  panelPctFromPx,
  readLayoutPrefs,
  resetLayoutPrefs,
  resetPanelLayouts,
  setLayoutPref,
  panelGroupStorageKey,
  hasSavedPanelLayout,
  normalizePanelTab,
} from './layoutPrefs';

const NS = 'chordzic_layout_v1';

describe('layoutPrefs — préférences de disposition persistées', () => {
  beforeEach(() => resetLayoutPrefs());
  afterEach(() => resetLayoutPrefs());

  it('valeur absente → fallback, valeur écrite → relue', () => {
    expect(getLayoutPref('panelOpen', true)).toBe(true);
    setLayoutPref('panelOpen', false);
    expect(getLayoutPref('panelOpen', true)).toBe(false);
  });

  it('une seule clé localStorage (espace de noms v1)', () => {
    setLayoutPref('panelTab', 'mixer');
    setLayoutPref('reggaeVarsOpen', true);
    expect(JSON.parse(localStorage.getItem(NS)!).panelTab).toBe('mixer');
    expect(Object.keys(readLayoutPrefs()).sort()).toEqual(['panelTab', 'reggaeVarsOpen']);
  });

  it('reset → tout effacé, retombe sur les défauts', () => {
    setLayoutPref('chordGridOpen', false);
    resetLayoutPrefs();
    expect(readLayoutPrefs()).toEqual({});
    expect(getLayoutPref('chordGridOpen', LAYOUT_DEFAULTS.chordGridOpen)).toBe(true);
  });

  it('contenu corrompu → objet vide (jamais d’exception)', () => {
    localStorage.setItem(NS, '{ceci n’est pas du json');
    expect(readLayoutPrefs()).toEqual({});
    expect(getLayoutPref('panelOpen', true)).toBe(true);
  });
});

describe('panelPctFromPx — conversion pixels → % (react-resizable-panels)', () => {
  it('168 px sur 1680 px → 10 % (colonne des pistes, défaut)', () => {
    expect(panelPctFromPx(168, 1680)).toBe(10);
  });

  it('respecte les bornes min/max en pixels avant conversion', () => {
    // Demande 40 px mais min 120 → 120/1200 = 10 %.
    expect(panelPctFromPx(40, 1200, { minPx: 120, maxPx: 460 })).toBe(10);
    // Demande 900 px mais max 460 → 460/1000 = 46 %.
    expect(panelPctFromPx(900, 1000, { minPx: 120, maxPx: 460 })).toBe(46);
  });

  it('conteneur non mesuré (0/absent) → fallbackPct, jamais 0 ni NaN', () => {
    expect(panelPctFromPx(168, 0)).toBe(14);
    expect(panelPctFromPx(168, -5, { fallbackPct: 8 })).toBe(8);
  });
});

describe('dispositions de panneaux (clés internes de react-resizable-panels)', () => {
  const KEY = 'chordzic_timeline_v1';

  beforeEach(() => localStorage.removeItem(panelGroupStorageKey(KEY)));
  afterEach(() => localStorage.removeItem(panelGroupStorageKey(KEY)));

  it('clé conforme au format attendu par la lib', () => {
    expect(panelGroupStorageKey('abc')).toBe('react-resizable-panels:abc');
  });

  it('hasSavedPanelLayout : faux sans disposition, vrai après sauvegarde', () => {
    expect(hasSavedPanelLayout(KEY)).toBe(false);
    localStorage.setItem(panelGroupStorageKey(KEY), '{}');
    expect(hasSavedPanelLayout(KEY)).toBe(true);
  });

  it('resetPanelLayouts : efface la disposition mémorisée', () => {
    localStorage.setItem(panelGroupStorageKey(KEY), '{}');
    resetPanelLayouts([KEY, 'autre']);
    expect(hasSavedPanelLayout(KEY)).toBe(false);
  });
});

describe('normalizePanelTab — l\'onglet 🎼 Live supprimé (24/09/2026)', () => {
  it('« live » (onglet supprimé) retombe sur « piano »', () => {
    expect(normalizePanelTab('live')).toBe('piano');
  });

  it('« mixer » est conservé', () => {
    expect(normalizePanelTab('mixer')).toBe('mixer');
  });

  it('« piano » et les valeurs inconnues retombent sur « piano »', () => {
    expect(normalizePanelTab('piano')).toBe('piano');
    expect(normalizePanelTab(undefined)).toBe('piano');
    expect(normalizePanelTab(null)).toBe('piano');
    expect(normalizePanelTab(42)).toBe('piano');
  });
});

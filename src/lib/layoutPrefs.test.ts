/**
 * Tests des préférences de DISPOSITION persistées (layoutPrefs).
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  LAYOUT_DEFAULTS,
  getLayoutPref,
  readLayoutPrefs,
  resetLayoutPrefs,
  setLayoutPref,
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

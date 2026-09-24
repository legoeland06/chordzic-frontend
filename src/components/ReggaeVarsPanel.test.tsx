/**
 * Tests du panneau de variabilité reggae (ReggaeVarsPanel).
 * jsdom : rendu + interaction (presets, remise à zéro d'un réglage).
 */
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import ReggaeVarsPanel from './ReggaeVarsPanel';
import { type ReggaeVarsCatalog, type ReggaeVarsVals } from '../lib/reggaeVars';

/** Catalogue de TEST (le vrai vient du moteur par GET /reggae-vars). */
const TEST_CATALOG: ReggaeVarsCatalog = {
  defaults: { fill_rate: 25, breath_rate: 50, bass_variety: 100, bass_ghost_dur: 0.125 },
  fields: [
    { key: 'fill_rate', label: 'Fréquence des fills', group: 'Structure', min: 0, max: 100, step: 1, unit: '%' },
    { key: 'breath_rate', label: 'Respirations', group: 'Structure', min: 0, max: 100, step: 1, unit: '%' },
    { key: 'bass_variety', label: 'Variété de la basse', group: 'Basse', min: 0, max: 300, step: 1, unit: '%' },
    { key: 'bass_ghost_dur', label: 'Durée de la ghost', group: 'Basse', min: 0.05, max: 0.5, step: 0.025, unit: 'tps' },
  ],
  groups: ['Structure', 'Basse'],
  presets: [
    { key: 'historique', label: 'Historique', vars: { fill_rate: 25, breath_rate: 50, bass_variety: 100, bass_ghost_dur: 0.125 } },
    { key: 'varie', label: 'Varié', vars: { fill_rate: 45, breath_rate: 65, bass_variety: 150, bass_ghost_dur: 0.125 } },
  ],
};

describe('ReggaeVarsPanel', () => {
  let root: Root;
  let container: HTMLElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    act(() => { root?.unmount(); });
    container.remove();
  });

  function mount(onChange = vi.fn(), vars = { ...TEST_CATALOG.defaults }) {
    root = createRoot(container);
    act(() => { root.render(<ReggaeVarsPanel vars={vars} onChange={onChange} catalog={TEST_CATALOG} />); });
    return onChange;
  }

  it('rend UN ONGLET à la fois (tous les groupes listés) + les presets', () => {
    mount();
    // Seul le 1er groupe (Structure) est affiché → ses slides seulement.
    const first = TEST_CATALOG.groups[0];
    const expected = TEST_CATALOG.fields.filter(f => f.group === first).length;
    expect(container.querySelectorAll('input[type="range"]').length).toBe(expected);
    const txt = container.textContent ?? '';
    // Les 5 onglets sont bien listés.
    for (const g of TEST_CATALOG.groups) expect(txt).toContain(g);
    for (const p of TEST_CATALOG.presets) expect(txt).toContain(p.label);
    expect(txt).toContain('Variabilité reggae');
    // Historique (défauts) → badge « historique », pas de bouton Réinitialiser.
    expect(txt).toContain('historique');
    expect([...container.querySelectorAll('button')].some(b => (b.textContent ?? '').includes('Réinitialiser'))).toBe(false);
  });

  it('changer d’onglet affiche les réglages de CE thème', () => {
    mount();
    // « Basse » a des champs propres (ex. « Variété de la basse »).
    const basseTab = [...container.querySelectorAll('button')].find(b => (b.textContent ?? '').includes('Basse'))!;
    act(() => { basseTab.click(); });
    const labels = [...container.querySelectorAll('input[type="range"]')].map(i => i.getAttribute('aria-label'));
    expect(labels).toContain('Variété de la basse');
    expect(labels).not.toContain('Respirations'); // champ de Structure, masqué
  });

  it('un preset appelle onChange avec SES valeurs', () => {
    const onChange = mount();
    const btn = [...container.querySelectorAll('button')].find(b => (b.textContent ?? '').trim() === 'Varié')!;
    act(() => { btn.click(); });
    const varie = TEST_CATALOG.presets.find(p => p.key === 'varie')!.vars;
    expect(onChange).toHaveBeenCalledWith({ ...varie });
  });

  it('un réglage modifié propose « ↺ » qui le remet au défaut (lui seul)', () => {
    const onChange = mount();
    // Modifie un slider (celui de fill_rate).
    const idx = TEST_CATALOG.fields.findIndex(f => f.key === 'fill_rate');
    const input = container.querySelectorAll('input[type="range"]')[idx] as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
    act(() => {
      setter.call(input, '80');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ fill_rate: 80 }));

    // Avec des valeurs modifiées, le ↺ du paramètre réinitialise CE réglage.
    const onChange2 = vi.fn();
    root.unmount();
    root = createRoot(container);
    act(() => { root.render(<ReggaeVarsPanel vars={{ ...TEST_CATALOG.defaults, fill_rate: 80 }} onChange={onChange2} catalog={TEST_CATALOG} />); });
    const resetBtn = [...container.querySelectorAll('button')].find(b => b.getAttribute('title')?.startsWith('Valeur par défaut'))!;
    expect(resetBtn).toBeTruthy();
    act(() => { resetBtn.click(); });
    expect(onChange2.mock.calls.some((c) => (c[0] as ReggaeVarsVals).fill_rate === TEST_CATALOG.defaults.fill_rate)).toBe(true);
  });
});

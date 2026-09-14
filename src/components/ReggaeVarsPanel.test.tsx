/**
 * Tests du panneau de variabilité reggae (ReggaeVarsPanel).
 * jsdom : rendu + interaction (presets, remise à zéro d'un réglage).
 */
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import ReggaeVarsPanel from './ReggaeVarsPanel';
import { REGGAE_DEFAULTS, REGGAE_FIELDS, REGGAE_GROUPS, REGGAE_PRESETS, type ReggaeVarsVals } from '../lib/reggaeVars';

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

  function mount(onChange = vi.fn(), vars = { ...REGGAE_DEFAULTS }) {
    root = createRoot(container);
    act(() => { root.render(<ReggaeVarsPanel vars={vars} onChange={onChange} />); });
    return onChange;
  }

  it('rend UN ONGLET à la fois (tous les groupes listés) + les presets', () => {
    mount();
    // Seul le 1er groupe (Structure) est affiché → ses slides seulement.
    const first = REGGAE_GROUPS[0];
    const expected = REGGAE_FIELDS.filter(f => f.group === first).length;
    expect(container.querySelectorAll('input[type="range"]').length).toBe(expected);
    const txt = container.textContent ?? '';
    // Les 5 onglets sont bien listés.
    for (const g of REGGAE_GROUPS) expect(txt).toContain(g);
    for (const p of REGGAE_PRESETS) expect(txt).toContain(p.label);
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
    const varie = REGGAE_PRESETS.find(p => p.key === 'varie')!.vars;
    expect(onChange).toHaveBeenCalledWith({ ...varie });
  });

  it('un réglage modifié propose « ↺ » qui le remet au défaut (lui seul)', () => {
    const onChange = mount();
    // Modifie un slider (celui de fill_rate).
    const idx = REGGAE_FIELDS.findIndex(f => f.key === 'fill_rate');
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
    act(() => { root.render(<ReggaeVarsPanel vars={{ ...REGGAE_DEFAULTS, fill_rate: 80 }} onChange={onChange2} />); });
    const resetBtn = [...container.querySelectorAll('button')].find(b => b.getAttribute('title')?.startsWith('Valeur par défaut'))!;
    expect(resetBtn).toBeTruthy();
    act(() => { resetBtn.click(); });
    expect(onChange2.mock.calls.some((c) => (c[0] as ReggaeVarsVals).fill_rate === REGGAE_DEFAULTS.fill_rate)).toBe(true);
  });
});

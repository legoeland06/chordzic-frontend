/**
 * Tests du panneau de variabilité reggae (ReggaeVarsPanel).
 * jsdom : rendu + interaction (presets, remise à zéro d'un réglage).
 */
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import ReggaeVarsPanel from './ReggaeVarsPanel';
import { REGGAE_DEFAULTS, REGGAE_FIELDS, REGGAE_PRESETS, type ReggaeVarsVals } from '../lib/reggaeVars';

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

  it('rend un slider par paramètre et affiche les presets', () => {
    mount();
    expect(container.querySelectorAll('input[type="range"]').length).toBe(REGGAE_FIELDS.length);
    const txt = container.textContent ?? '';
    for (const p of REGGAE_PRESETS) expect(txt).toContain(p.label);
    expect(txt).toContain('Variabilité reggae');
    // Historique (défauts) → badge « historique », pas de bouton Réinitialiser.
    expect(txt).toContain('historique');
    expect([...container.querySelectorAll('button')].some(b => (b.textContent ?? '').includes('Réinitialiser'))).toBe(false);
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

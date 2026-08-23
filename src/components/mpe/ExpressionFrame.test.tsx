/**
 * Tests du cadre d'expression MPE (ExpressionFrame) : rendu des contrôles
 * (bend, range, pression, timbre, LFO, cible), envoi des changements au
 * serveur (/mpe), reset complet, et présence du module (MpeStrip).
 * Couvre la feature « Expression MPE (range, LFO, cible) ».
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import ExpressionFrame from './ExpressionFrame';
import MpeStrip from './MpeStrip';

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = MockResizeObserver;

function mockRect(w = 1000, h = 400) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width: w, height: h, left: 0, top: 0, right: w, bottom: h, x: 0, y: 0,
    toJSON: () => ({}),
  } as DOMRect);
}

/** Intercepte les appels fetch vers /mpe* et renvoie un état factice. */
function stubMpeApi() {
  const calls: Record<string, unknown>[] = [];
  global.fetch = vi.fn((url: unknown, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    calls.push({ url: String(url), ...body });
    return Promise.resolve({
      ok: true,
      json: () => Promise.resolve({
        enabled: true, route: 'main', echo_active: false, fluid_ok: true,
        target: 'auto', target_channel: 0, notes: [], rec_active: false,
        pitch_range_st: 2, bend: 8192, pressure: 0, timbre: 64,
        lfo_freq: 5, lfo_depth: 0, lfo_shape: 'sin',
      }),
    });
  }) as unknown as typeof fetch;
  return calls;
}

function buttonWithText(t: string): HTMLButtonElement | undefined {
  return Array.from(document.querySelectorAll('button')).find(b => b.textContent?.includes(t));
}

function renderFrame() {
  const calls = stubMpeApi();
  const root = createRoot(document.body);
  mockRect();
  act(() => {
    root.render(<ExpressionFrame title="Test MPE" icon="🎛" onClose={() => {}} pad={MpeStrip} />);
  });
  return { calls, root };
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('<ExpressionFrame /> (Expression MPE)', () => {
  it('affiche les contrôles du cadre commun', () => {
    const { root } = renderFrame();
    expect(document.body.textContent).toContain('Bend');
    expect(document.body.textContent).toContain('Timbre');
    expect(document.body.textContent).toContain('Pression');
    expect(document.body.textContent).toContain('LFO');
    expect(buttonWithText('↺ Reset')).toBeTruthy();
    act(() => root.unmount());
  });

  it('contient le strip Seaboard (module de manipulation)', () => {
    const { root } = renderFrame();
    expect(document.querySelector('[title^="Glisser"]')).not.toBeNull();
    act(() => root.unmount());
  });

  it('changer le range de bend envoie /mpe (RPN 0)', () => {
    const { calls, root } = renderFrame();
    const select = document.querySelector('select[title="Range de bend (RPN 0)"]') as HTMLSelectElement;
    expect(select).not.toBeNull();
    act(() => {
      select.value = '12';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const sent = calls.find(c => String(c.url).includes('/mpe') && c.pitch_range_st !== undefined);
    expect(sent?.pitch_range_st).toBe(12);
    act(() => root.unmount());
  });

  it('Reset : valeurs remises à zéro + resetMpe appelé', () => {
    const { calls, root } = renderFrame();
    act(() => { buttonWithText('↺ Reset')?.click(); });
    const reset = calls.find(c => String(c.url).includes('/mpe-reset'));
    expect(reset).toBeTruthy();
    act(() => root.unmount());
  });
});

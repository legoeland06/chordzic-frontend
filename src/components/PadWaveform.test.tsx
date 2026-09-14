/**
 * Tests du waveform de pad + locator de départ (PadWaveform).
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import PadWaveform from './PadWaveform';

const PEAKS = Array.from({ length: 20 }, (_, i) => (i % 2 ? 0.8 : 0.3));

describe('PadWaveform', () => {
  let root: Root;
  let container: HTMLElement;

  afterEach(() => {
    act(() => { root?.unmount(); });
    container?.remove();
    vi.restoreAllMocks();
  });

  function mount(over: Partial<React.ComponentProps<typeof PadWaveform>> = {}) {
    const onChange = vi.fn();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root.render(
        <PadWaveform peaks={PEAKS} durationMs={1000} startMs={0} onChange={onChange} {...over} />,
      );
    });
    return { c: container, onChange };
  }

  it('dessine une barre par crête + le repère de départ', () => {
    const { c } = mount();
    const svg = c.querySelector('[data-testid="pad-waveform"]')!;
    expect(svg).toBeTruthy();
    // 1 rect (zone sautée absente à 0) + N barres
    expect(svg.querySelectorAll('rect').length).toBe(PEAKS.length);
    expect(svg.querySelector('[data-testid="start-locator"]')).toBeTruthy();
    expect(c.textContent).toContain('1000 ms');
    expect(c.textContent).toContain('départ : 0 ms');
  });

  it('grise la zone sautée quand le départ > 0', () => {
    const { c } = mount({ startMs: 500 });
    const svg = c.querySelector('[data-testid="pad-waveform"]')!;
    // +1 rect = la zone sautée
    expect(svg.querySelectorAll('rect').length).toBe(PEAKS.length + 1);
    expect(c.textContent).toContain('départ : 500 ms');
  });

  it('un clic sur la forme règle le départ (proportionnel)', () => {
    const { c, onChange } = mount();
    const svg = c.querySelector('[data-testid="pad-waveform"]') as unknown as SVGSVGElement;
    // jsdom : largeur nulle → on force un rect de 200 px
    svg.getBoundingClientRect = () => ({ left: 0, width: 200, top: 0, height: 64, right: 200, bottom: 64, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    act(() => {
      svg.dispatchEvent(Object.assign(new Event('pointerdown', { bubbles: true }), { clientX: 100, pointerId: 1 }));
    });
    expect(onChange).toHaveBeenCalled();
    // 100/200 → 50 % de 1000 ms = 500 ms
    expect(onChange.mock.calls[onChange.mock.calls.length - 1][0]).toBe(500);
  });

  it('borne le départ (jamais après la fin de l’échantillon)', () => {
    const { onChange } = mount();
    const svg = container.querySelector('[data-testid="pad-waveform"]') as unknown as SVGSVGElement;
    svg.getBoundingClientRect = () => ({ left: 0, width: 200, top: 0, height: 64, right: 200, bottom: 64, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    act(() => {
      svg.dispatchEvent(Object.assign(new Event('pointerdown', { bubbles: true }), { clientX: 500, pointerId: 1 }));
    });
    expect(onChange.mock.calls[0][0]).toBe(990); // 1000 - 10 ms de marge
  });

  it('durée inconnue → message', () => {
    const { c } = mount({ durationMs: 0 });
    expect(c.textContent).toContain('durée inconnue');
  });
});

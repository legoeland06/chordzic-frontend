// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import AutomationLane from './AutomationLane';
import type { AutomationCurve } from '../../lib/automation';

if (typeof window !== 'undefined' && !window.PointerEvent) {
  class PointerEventPolyfill extends MouseEvent {
    pointerId: number;
    constructor(type: string, init: MouseEventInit & { pointerId?: number } = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
    }
  }
  (window as unknown as { PointerEvent: typeof PointerEvent }).PointerEvent =
    PointerEventPolyfill as unknown as typeof PointerEvent;
}

let root: Root | null = null;
afterEach(() => {
  if (root) { act(() => root!.unmount()); root = null; }
  document.body.innerHTML = '';
});

function renderLane(curve: AutomationCurve | undefined, extra: Partial<{
  sx: number; scrollLeft: number; totalBeats: number;
}> = {}) {
  const onChange = vi.fn<(c: AutomationCurve) => void>();
  root = createRoot(document.body);
  act(() => {
    root!.render(
      <AutomationLane
        kind="volume"
        curve={curve}
        totalBeats={extra.totalBeats ?? 32}
        sx={extra.sx ?? 20}
        scrollLeft={extra.scrollLeft ?? 0}
        viewportW={320}
        height={42}
        color="#22d3ee"
        onChange={onChange}
        snapBeats={0}
      />,
    );
  });
  return onChange;
}

function mockRect(svg: Element) {
  (svg as unknown as { getBoundingClientRect: () => DOMRect }).getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 320, bottom: 42, width: 320, height: 42, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
}

describe('AutomationLane — axe du temps (zoom + scroll)', () => {
  it('place les points à beat × sx − scrollLeft et le path suit', () => {
    const curve: AutomationCurve = { enabled: true, points: [{ beat: 8, value: 0 }, { beat: 16, value: 127 }] };
    renderLane(curve, { sx: 20, scrollLeft: 100 });
    const svg = document.querySelector('[data-testid="automation-volume"]')!;
    const circles = Array.from(svg.querySelectorAll('circle'));
    expect(circles[0].getAttribute('cx')).toBe('60');  // 8×20 − 100
    expect(circles[1].getAttribute('cx')).toBe('220'); // 16×20 − 100
    expect(svg.querySelector('path')?.getAttribute('d')?.startsWith('M 60.00 ')).toBe(true);
    expect((svg as SVGElement).style.left).toBe('100px');
  });

  it('le zoom (sx) et le scroll réajustent les coordonnées', () => {
    const curve: AutomationCurve = { enabled: true, points: [{ beat: 4, value: 64 }] };
    renderLane(curve, { sx: 40, scrollLeft: 50 });
    const svg = document.querySelector('[data-testid="automation-volume"]')!;
    expect(svg.querySelector('circle')?.getAttribute('cx')).toBe('110'); // 4×40 − 50
  });
});

describe('AutomationLane — forme d interpolation (double-clic)', () => {
  it('double-clique la transition ouvre la modale et applique la forme S', () => {
    const curve: AutomationCurve = {
      enabled: true,
      points: [{ beat: 8, value: 0 }, { beat: 16, value: 127 }],
    };
    const onChange = renderLane(curve, { sx: 20, scrollLeft: 100 });
    const svg = document.querySelector('[data-testid="automation-volume"]')!;
    mockRect(svg);
    // Le clic sur la ligne n'ajoute PAS de point (réservé au double-clic).
    act(() => {
      svg.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 140, clientY: 21, button: 0 }));
    });
    expect(onChange).not.toHaveBeenCalled();
    act(() => {
      svg.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: 140, clientY: 21 }));
    });
    expect(document.querySelector('[data-testid="automation-shape-modal"]')).toBeTruthy();
    const optS = document.querySelector('[data-testid="automation-shape-opt-s"]') as HTMLButtonElement;
    expect(optS).toBeTruthy();
    act(() => { optS.click(); });
    expect(document.querySelector('[data-testid="automation-shape-modal"]')).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(1);
    const emitted = onChange.mock.calls[0][0] as AutomationCurve;
    expect(emitted.points[0].interp).toBe('s');
    expect(emitted.points[1].interp).toBeUndefined();
  });
});

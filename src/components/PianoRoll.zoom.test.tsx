/**
 * Test de régression : ZOOM AVANT/ARRIÈRE du PianoRoll INTÉGRÉ (embedded).
 * Réclamé par Eric : « régression sur le zoomIn des pianoRoll intégrés ».
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import PianoRoll from './PianoRoll';

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = MockResizeObserver;

const rect = { x: 0, y: 0, width: 800, height: 600, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}) };
Element.prototype.getBoundingClientRect = function () { return rect as DOMRect; };

function render(extra: Partial<React.ComponentProps<typeof PianoRoll>> = {}) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(
      <PianoRoll
        notes={[{ id: 'n1', startTime: 0, pitch: 60, duration: 1, velocity: 100 }]}
        onNotesChange={() => {}}
        trackLabel="Drums"
        channel={9}
        tempo={120}
        embedded
        {...extra}
      />,
    );
  });
  return { container, root };
}

/** % affiché DANS LE GROUPE ZOOM (à côté du bouton « + ») — pas un autre « % ». */
const zoomPct = (c: HTMLElement) => {
  void c;
  const plus = document.body.querySelector('button[title="Zoom avant"]');
  const m = (plus?.parentElement?.textContent ?? '').match(/(\d+)%/);
  return m ? parseInt(m[1], 10) : NaN;
};
const button = (title: string) =>
  [...document.body.querySelectorAll('button')].find(b => b.getAttribute('title') === title) as HTMLButtonElement;

describe('PianoRoll intégré — zoom', () => {
  let root: Root;
  let container: HTMLElement;

  afterEach(() => {
    act(() => { root?.unmount(); });
    container?.remove();
    vi.restoreAllMocks();
  });

  it('le bouton + zoome avant (et − revient), en intégré', () => {
    ({ container, root } = render());
    const plus = button('Zoom avant');
    const minus = button('Zoom arrière');
    expect(plus).toBeTruthy();
    expect(minus).toBeTruthy();

    const z0 = zoomPct(container);
    act(() => { plus.click(); });
    const z1 = zoomPct(container);
    expect(z1).toBeGreaterThan(z0); // 🔴 la régression : le zoom n'augmentait pas

    act(() => { plus.click(); });
    expect(zoomPct(container)).toBeGreaterThan(z1);

    act(() => { minus.click(); });
    expect(zoomPct(container)).toBeLessThan(z1 + 1);
    expect(zoomPct(container)).toBeGreaterThan(z0 - 1);
  });

  it('plafonne à 400 %', () => {
    ({ container, root } = render());
    const plus = button('Zoom avant');
    for (let i = 0; i < 20; i++) act(() => { plus.click(); });
    expect(zoomPct(container)).toBe(400);
  });
});

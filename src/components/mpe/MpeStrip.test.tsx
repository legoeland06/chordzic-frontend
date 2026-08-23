/**
 * Tests du Seaboard strip tactile (MpeStrip) : les gestes pointer sont
 * convertis en gestes MPE — X = pitch bend, Y = timbre (CC74), molette =
 * pression, et le retour auto au centre au relâchement (mode Seaboard).
 * Couvre la feature « Seaboard strip tactile ».
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { BEND_CENTER, StripGesture, TIMBRE_CENTER } from '../../lib/mpe';
import MpeStrip from './MpeStrip';

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = MockResizeObserver;

const W = 1000;
const H = 400;

function mockRect(w: number, h: number) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width: w, height: h, left: 0, top: 0, right: w, bottom: h, x: 0, y: 0,
    toJSON: () => ({}),
  } as DOMRect);
}

function stubPointerCapture(el: HTMLElement) {
  el.setPointerCapture = () => {};
  el.releasePointerCapture = () => {};
  el.hasPointerCapture = () => true;
}

function pointer(el: HTMLElement, type: string, x: number, y: number, pointerId = 1) {
  el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId, clientX: x, clientY: y }));
}

const nextFrame = () => new Promise(r => setTimeout(r, 40));

interface Harness {
  strip: HTMLElement;
  onGesture: ReturnType<typeof vi.fn>;
  onGestureEnd: ReturnType<typeof vi.fn>;
  root: Root;
}

function renderStrip(returnMode: 'center' | 'hold' = 'center'): Harness {
  const onGesture = vi.fn();
  const onGestureEnd = vi.fn();
  mockRect(W, H);
  const root = createRoot(document.body);
  act(() => {
    root.render(<MpeStrip returnMode={returnMode} onGesture={onGesture} onGestureEnd={onGestureEnd} />);
  });
  const strip = document.querySelector('[title^="Glisser"]') as HTMLElement;
  stubPointerCapture(strip);
  return { strip, onGesture, onGestureEnd, root };
}

function lastGesture(fn: ReturnType<typeof vi.fn>): StripGesture {
  const calls = fn.mock.calls as [StripGesture][];
  return calls[calls.length - 1][0];
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('<MpeStrip /> (Seaboard)', () => {
  it('glissé horizontal : bend (X → 14-bit, centre = 8192)', async () => {
    const h = renderStrip();
    act(() => pointer(h.strip, 'pointerdown', W / 2, H / 2));
    act(() => pointer(h.strip, 'pointermove', W * 0.75, H / 2)); // droite = aigu
    await nextFrame();
    const g = lastGesture(h.onGesture);
    expect(g.bend).toBeGreaterThan(BEND_CENTER);
    act(() => pointer(h.strip, 'pointerup', W * 0.75, H / 2));
    await nextFrame();
    act(() => h.root.unmount());
  });

  it('glissé vertical : timbre (Y → CC74, haut = brillant)', async () => {
    const h = renderStrip();
    act(() => pointer(h.strip, 'pointerdown', W / 2, H / 2));
    act(() => pointer(h.strip, 'pointermove', W / 2, H * 0.2)); // haut
    await nextFrame();
    const g = lastGesture(h.onGesture);
    expect(g.timbre).toBeGreaterThan(TIMBRE_CENTER);
    act(() => pointer(h.strip, 'pointerup', W / 2, H * 0.2));
    await nextFrame();
    act(() => h.root.unmount());
  });

  it('molette : pression (wheelToPressure — haut = +4)', async () => {
    const h = renderStrip();
    // deltaY négatif (molette vers le haut) → la pression AUGMENTE
    act(() => h.strip.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -100 })));
    await nextFrame();
    const g = lastGesture(h.onGesture);
    expect(g.pressure).toBe(4);
    act(() => h.root.unmount());
  });

  it('centre → glissé → relâchement : retour auto du bend au centre (mode Seaboard)', async () => {
    const h = renderStrip('center');
    act(() => pointer(h.strip, 'pointerdown', W / 2, H / 2));
    act(() => pointer(h.strip, 'pointermove', W * 0.9, H / 2));
    await nextFrame();
    const bent = lastGesture(h.onGesture);
    expect(bent.bend).toBeGreaterThan(BEND_CENTER);
    act(() => pointer(h.strip, 'pointerup', W * 0.9, H / 2));
    // L'animation de retour (rAF ~16 ms/frame) ramène le bend au centre :
    // ~12 frames depuis un bend élevé → attendre largement (350 ms).
    await new Promise(r => setTimeout(r, 350));
    const gestures = h.onGesture.mock.calls as [StripGesture][];
    const last = gestures[gestures.length - 1][0];
    expect(last.bend).toBe(BEND_CENTER);
    act(() => h.root.unmount());
  });

  it('aucun geste sans appui (pointermove seul ignoré)', async () => {
    const h = renderStrip();
    act(() => pointer(h.strip, 'pointermove', W / 2, H / 2));
    await nextFrame();
    expect(h.onGesture).not.toHaveBeenCalled();
    act(() => h.root.unmount());
  });
});

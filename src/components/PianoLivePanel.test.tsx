/**
 * Tests du PianoLivePanel — badge 🎛️ du son actuel du Roland (mode Live).
 *
 * jsdom : ResizeObserver mocké (fit scale du LivePiano), fetch mocké
 * (polling /live-input sans clavier ni notes).
 */
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import PianoLivePanel from './PianoLivePanel';
import type { LiveInstrumentState } from '../lib/liveInstrument';

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = MockResizeObserver;

/** Mock du contexte 2D (jsdom) : méthodes no-op, gradients avec addColorStop. */
function makeCtxMock(): CanvasRenderingContext2D {
  const gradient = { addColorStop: () => {} };
  return new Proxy({} as Record<string, unknown>, {
    get(_target, prop) {
      if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return () => gradient;
      if (prop === 'measureText') return () => ({ width: 0 });
      if (typeof prop === 'string') return () => {};
      return undefined;
    },
  }) as unknown as CanvasRenderingContext2D;
}

const THRU: LiveInstrumentState = {
  source: 'thru',
  vst3: { enabled: false, preset: null, error: null },
  fluid: { program: null, soundfont: null },
};
const SURGE: LiveInstrumentState = {
  source: 'vst3',
  vst3: { enabled: true, preset: { name: 'DX EP', path: '/k/DX EP.fxp' }, error: null },
  fluid: { program: null, soundfont: null },
};
const FLUID: LiveInstrumentState = {
  source: 'fluid',
  vst3: { enabled: false, preset: null, error: null },
  fluid: { program: 4, soundfont: null },
};

function renderPanel(props: React.ComponentProps<typeof PianoLivePanel>) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => { root.render(<PianoLivePanel {...props} />); });
  return { container, root };
}

async function settle() {
  await act(async () => { await Promise.resolve(); });
}

describe('PianoLivePanel — son du Roland en mode Live', () => {
  let root: Root;
  let container: HTMLElement;

  beforeEach(() => {
    globalThis.fetch = vi.fn(async () =>
      ({ ok: true, json: async () => ({ device: null, active: [] }) }),
    ) as unknown as typeof fetch;
  });

  afterEach(() => {
    act(() => { root?.unmount(); });
    container?.remove();
    vi.restoreAllMocks();
  });

  function mount(props: React.ComponentProps<typeof PianoLivePanel>) {
    ({ root, container } = renderPanel(props));
    return container;
  }

  it('mode live + thru : badge « 🎛️ 🔌 Roland GM » cliquable', async () => {
    const onOpen = vi.fn();
    const c = mount({ mode: 'live', onInsert: () => {}, live: THRU, onOpenInstruments: onOpen });
    await settle();

    const badge = c.querySelector('button[title*="Son actuel du Roland"]');
    expect(badge).toBeTruthy();
    expect(badge?.textContent).toContain('🎛️');
    expect(badge?.textContent).toContain('🔌 Roland GM');

    act(() => { (badge as HTMLButtonElement).click(); });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('mode live + vst3 : affiche le preset Surge', async () => {
    const c = mount({ mode: 'live', onInsert: () => {}, live: SURGE, onOpenInstruments: () => {} });
    await settle();
    const badge = c.querySelector('button[title*="Son actuel du Roland"]');
    expect(badge?.textContent).toContain('🎸 Surge — DX EP');
  });

  it('mode live + fluid : affiche le programme GM', async () => {
    const c = mount({ mode: 'live', onInsert: () => {}, live: FLUID, onOpenInstruments: () => {} });
    await settle();
    const badge = c.querySelector('button[title*="Son actuel du Roland"]');
    expect(badge?.textContent).toContain('🎹 FluidSynth — Electric Piano 1');
  });

  it('mode navig : le badge 🎛️ est aussi présent (même accès direct)', async () => {
    const onOpen = vi.fn();
    const c = mount({
      mode: 'navig', onInsert: () => {}, live: THRU, onOpenInstruments: onOpen,
      targetTrackLabel: null,
    });
    await settle();
    const badge = c.querySelector('button[title*="Son actuel du Roland"]');
    expect(badge).toBeTruthy();
    expect(badge?.textContent).toContain('🔌 Roland GM');
    act(() => { (badge as HTMLButtonElement).click(); });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('badge ⏳ pendant le chargement du moteur (liveBusy)', async () => {
    const c = mount({ mode: 'live', onInsert: () => {}, live: THRU, onOpenInstruments: () => {}, liveBusy: true });
    await settle();
    const badge = c.querySelector('button[title*="Changement de son en cours"]');
    expect(badge).toBeTruthy();
    expect(badge?.textContent).toContain('⏳ chargement…');
  });

  it('badge ⚠️ en cas d\'erreur du moteur (liveError)', async () => {
    const c = mount({
      mode: 'live', onInsert: () => {}, live: THRU, onOpenInstruments: () => {},
      liveError: 'FluidSynth indisponible — la cible PC n\'est pas branchée',
    });
    await settle();
    const badge = c.querySelector('button[title*="réessayer"]');
    expect(badge).toBeTruthy();
    expect(badge?.textContent).toContain('⚠️');
    expect(badge?.textContent).toContain('FluidSynth indisponible');
  });

  it('pas de badge sans état live ni sans onOpenInstruments', async () => {
    const c1 = mount({ mode: 'live', onInsert: () => {}, live: null, onOpenInstruments: () => {} });
    await settle();
    expect(c1.querySelector('button[title*="Son actuel du Roland"]')).toBeNull();

    const c2 = mount({ mode: 'live', onInsert: () => {}, live: THRU });
    await settle();
    expect(c2.querySelector('button[title*="Son actuel du Roland"]')).toBeNull();
  });
});

describe('PianoLivePanel — insertion auto suspendue pendant la lecture (bug 2)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('pendant playing : aucune insertion auto ; après le Stop le timer repart de zéro', async () => {
    vi.useFakeTimers();
    const onInsert = vi.fn();
    // Accord Fm tenu (F Ab C) : reconnu et insérable.
    globalThis.fetch = vi.fn(async (url: RequestInfo | URL) => {
      if (String(url).includes('/live-input')) {
        return new Response(JSON.stringify({ device: 'Roland RD-88', active: [41, 44, 48] }), {
          status: 200, headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as unknown as typeof fetch;

    const { root } = renderPanel({ mode: 'live', onInsert, playing: true });
    await settle();

    // Pendant la LECTURE : l'accord est tenu 4 s → AUCUNE insertion
    // (le pianiste accompagne, il ne compose pas).
    await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
    expect(onInsert).not.toHaveBeenCalled();

    // ARRÊT de la lecture : le timer repart de ZÉRO — le reliquat armé
    // pendant la lecture ne s'insère jamais rétroactivement. L'accord doit
    // être re-tenu 3 s (délai par défaut) pour se ré-armer.
    act(() => { root.render(<PianoLivePanel mode="live" onInsert={onInsert} playing={false} />); });
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(onInsert).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(onInsert).toHaveBeenCalledTimes(1);

    act(() => { root.unmount(); });
  });
});

describe('PianoLivePanel — bouton GraphChord (mode Live)', () => {
  let root: Root;
  let container: HTMLElement;

  beforeEach(() => {
    globalThis.fetch = vi.fn(async () =>
      ({ ok: true, json: async () => ({ device: null, active: [] }) }),
    ) as unknown as typeof fetch;
    // jsdom n'a pas de canvas 2D → stub no-op (le graphe tourne à vide).
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(makeCtxMock() as never);
  });

  afterEach(() => {
    act(() => { root?.unmount(); });
    container?.remove();
    vi.restoreAllMocks();
  });

  it("le bouton 🕸️ GraphChord est disponible en Live ET en Navig", async () => {
    ({ root, container } = renderPanel({ mode: 'live', onInsert: () => {} }));
    await settle();
    const btn = [...container.querySelectorAll('button')]
      .find(b => b.textContent?.includes('GraphChord'));
    expect(btn).toBeDefined();

    act(() => { root.unmount(); });
    ({ root, container } = renderPanel({ mode: 'navig', targetTrackLabel: 'Lead', onInsert: () => {} }));
    await settle();
    const btnNavig = [...container.querySelectorAll('button')]
      .find(b => b.textContent?.includes('GraphChord'));
    expect(btnNavig).toBeDefined();
  });

  it('le clic sur GraphChord ouvre le graphe (titre visible), le ✕ le ferme', async () => {
    ({ root, container } = renderPanel({ mode: 'live', onInsert: () => {} }));
    await settle();
    const btn = [...container.querySelectorAll('button')]
      .find(b => b.textContent?.includes('GraphChord'))!;
    act(() => { btn.click(); });
    expect(container.textContent).toContain('GraphChord');
    expect(container.querySelector('canvas')).not.toBeNull();

    const closeBtn = [...container.querySelectorAll('button')]
      .find(b => b.title === 'Fermer le graphe');
    expect(closeBtn).toBeDefined();
    act(() => { closeBtn!.click(); });
    expect(container.querySelector('canvas')).toBeNull();
  });

  it('mode Navig : le survol > 4 s d\'un accord déclenche la pré-écoute (onPreview)', async () => {
    vi.useFakeTimers();
    try {
      const onPreview = vi.fn();
      const onPreviewStop = vi.fn();
      ({ root, container } = renderPanel({
        mode: 'navig', targetTrackLabel: 'Lead', onInsert: () => {},
        onPreviewChord: onPreview, onPreviewStopChord: onPreviewStop,
      }));
      await settle();
      const btn = [...container.querySelectorAll('button')]
        .find(b => b.textContent?.includes('GraphChord'))!;
      act(() => { btn.click(); });
      expect(container.querySelector('canvas')).not.toBeNull();

      // Sans layout jsdom (rect 0), le nœud C est en (0, -215) monde.
      act(() => {
        window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 0, clientY: -215 }));
      });
      act(() => { vi.advanceTimersByTime(3000); });
      expect(onPreview).not.toHaveBeenCalled();
      act(() => { vi.advanceTimersByTime(1500); });
      expect(onPreview).toHaveBeenCalledTimes(1);
      expect(onPreview).toHaveBeenCalledWith('C');

      // Sortir du canvas → la boucle s'arrête.
      act(() => {
        container.querySelector('canvas')!.dispatchEvent(
          new MouseEvent('mouseleave', { bubbles: true }),
        );
      });
      expect(onPreviewStop).toHaveBeenCalledTimes(1);
    } finally {
      act(() => { root.unmount(); });
      container?.remove();
      vi.useRealTimers();
    }
  });
});

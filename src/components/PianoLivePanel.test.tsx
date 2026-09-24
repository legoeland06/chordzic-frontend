/**
 * Tests du PianoLivePanel — mode UNIQUE (ex-Live fusionné le 24/09/2026).
 *
 * Couvre : badge 🎛️ du son du Roland · bouton 🕸️ GraphChord + pré-écoute ·
 * insertion (« ➕ Piste » / « + Grille ») · garde « pas d'insertion
 * automatique pendant la lecture ».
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

/** Mock du poll /live-input renvoyant un accord Fm tenu (F Ab C = 41/44/48),
 *  reconnu et insérable — sert aux tests d'insertion. */
function mockKeyboardHeld() {
  globalThis.fetch = vi.fn(async (url: RequestInfo | URL) => {
    if (String(url).includes('/live-input')) {
      return new Response(JSON.stringify({ device: 'Roland RD-88', active: [41, 44, 48] }), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as unknown as typeof fetch;
}

describe('PianoLivePanel — son du Roland (mode unique)', () => {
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

  it('thru : badge « 🎛️ 🔌 Roland GM » cliquable', async () => {
    const onOpen = vi.fn();
    const c = mount({ onInsert: () => {}, live: THRU, onOpenInstruments: onOpen });
    await settle();

    const badge = c.querySelector('button[title*="Son actuel du Roland"]');
    expect(badge).toBeTruthy();
    expect(badge?.textContent).toContain('🎛️');
    expect(badge?.textContent).toContain('🔌 Roland GM');

    act(() => { (badge as HTMLButtonElement).click(); });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('vst3 : affiche le preset Surge', async () => {
    const c = mount({ onInsert: () => {}, live: SURGE, onOpenInstruments: () => {} });
    await settle();
    const badge = c.querySelector('button[title*="Son actuel du Roland"]');
    expect(badge?.textContent).toContain('🎸 Surge — DX EP');
  });

  it('fluid : affiche le programme GM', async () => {
    const c = mount({ onInsert: () => {}, live: FLUID, onOpenInstruments: () => {} });
    await settle();
    const badge = c.querySelector('button[title*="Son actuel du Roland"]');
    expect(badge?.textContent).toContain('🎹 FluidSynth — Electric Piano 1');
  });

  it('le badge reste accessible sans piste sélectionnée (ex-parité Live)', async () => {
    const onOpen = vi.fn();
    const c = mount({
      onInsert: () => {}, live: THRU, onOpenInstruments: onOpen,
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
    const c = mount({ onInsert: () => {}, live: THRU, onOpenInstruments: () => {}, liveBusy: true });
    await settle();
    const badge = c.querySelector('button[title*="Changement de son en cours"]');
    expect(badge).toBeTruthy();
    expect(badge?.textContent).toContain('⏳ chargement…');
  });

  it('badge ⚠️ en cas d\'erreur du moteur (liveError)', async () => {
    const c = mount({
      onInsert: () => {}, live: THRU, onOpenInstruments: () => {},
      liveError: 'FluidSynth indisponible — la cible PC n\'est pas branchée',
    });
    await settle();
    const badge = c.querySelector('button[title*="réessayer"]');
    expect(badge).toBeTruthy();
    expect(badge?.textContent).toContain('⚠️');
    expect(badge?.textContent).toContain('FluidSynth indisponible');
  });

  it('pas de badge sans état live ni sans onOpenInstruments', async () => {
    const c1 = mount({ onInsert: () => {}, live: null, onOpenInstruments: () => {} });
    await settle();
    expect(c1.querySelector('button[title*="Son actuel du Roland"]')).toBeNull();

    const c2 = mount({ onInsert: () => {}, live: THRU });
    await settle();
    expect(c2.querySelector('button[title*="Son actuel du Roland"]')).toBeNull();
  });
});

describe('PianoLivePanel — insertion : clic accord / « + Grille » / « ➕ Piste »', () => {
  let root: Root;
  let container: HTMLElement;

  beforeEach(() => { mockKeyboardHeld(); });

  afterEach(() => {
    act(() => { root?.unmount(); });
    container?.remove();
    vi.restoreAllMocks();
  });

  const findBtn = (c: HTMLElement, label: string) =>
    [...c.querySelectorAll('button')].find(b => b.textContent?.includes(label)) as HTMLButtonElement | undefined;

  it('+ Piste : insère dans la PISTE quand une piste est sélectionnée', async () => {
    const onInsert = vi.fn();
    const onInsertGrid = vi.fn();
    ({ root, container } = renderPanel({
      onInsert, onInsertGrid, targetTrackLabel: 'Lead',
    }));
    await settle();
    const btn = findBtn(container, '+ Piste');
    expect(btn).toBeTruthy();
    expect(btn!.disabled).toBe(false);
    act(() => { btn!.click(); });
    expect(onInsert).toHaveBeenCalledTimes(1);
    expect(onInsertGrid).not.toHaveBeenCalled();
  });

  it('+ Piste : DÉSACTIVÉ sans piste sélectionnée', async () => {
    ({ root, container } = renderPanel({
      onInsert: () => {}, onInsertGrid: () => {}, targetTrackLabel: null,
    }));
    await settle();
    const btn = findBtn(container, '+ Piste');
    expect(btn).toBeTruthy();
    expect(btn!.disabled).toBe(true);
  });

  it("le clic sur l'accord détecté insère dans la GRILLE, même SANS piste", async () => {
    const onInsert = vi.fn();
    const onInsertGrid = vi.fn();
    ({ root, container } = renderPanel({
      onInsert, onInsertGrid, targetTrackLabel: null,
    }));
    await settle();
    // Le geste PRINCIPAL : le gros accord (classe text-4xl).
    const gros = [...container.querySelectorAll('button')]
      .find(b => (b.className || '').includes('text-4xl')) as HTMLButtonElement;
    expect(gros).toBeTruthy();
    expect(gros.textContent).toContain('Fm');
    expect(gros.disabled).toBe(false); // aucune piste requise pour la grille
    act(() => { gros.click(); });
    expect(onInsertGrid).toHaveBeenCalledTimes(1);
    expect(onInsert).not.toHaveBeenCalled();
    // « ➕ Piste » reste bloqué tant qu'aucune piste n'est ciblée.
    expect(findBtn(container, '+ Piste')!.disabled).toBe(true);
  });

  it('« + Grille » : insère dans la GRILLE, y compris SANS piste sélectionnée', async () => {
    const onInsert = vi.fn();
    const onInsertGrid = vi.fn();
    ({ root, container } = renderPanel({
      onInsert, onInsertGrid, targetTrackLabel: null,
    }));
    await settle();
    const btn = findBtn(container, '+ Grille');
    expect(btn).toBeTruthy();
    expect(btn!.disabled).toBe(false); // aucune piste requise
    act(() => { btn!.click(); });
    expect(onInsertGrid).toHaveBeenCalledTimes(1);
    expect(onInsert).not.toHaveBeenCalled();
  });

  it('les DEUX boutons (+ Grille / + Piste) sont visibles sans accord détecté (grisés)', async () => {
    // Signalement Eric : « + Piste » n'apparaissait QUE quand un accord était
    // détecté → on ne voyait qu'un seul bouton et on ne comprenait pas.
    globalThis.fetch = vi.fn(async () =>
      ({ ok: true, json: async () => ({ device: 'Roland', active: [] }) }),
    ) as unknown as typeof fetch;
    ({ root, container } = renderPanel({ onInsert: () => {}, onInsertGrid: () => {} }));
    await settle();
    const grille = findBtn(container, '+ Grille')!;
    const piste = findBtn(container, '+ Piste')!;
    expect(grille).toBeTruthy();
    expect(piste).toBeTruthy();
    expect(grille.disabled).toBe(true); // aucun accord identifié
    expect(piste.disabled).toBe(true);
  });

  it('« + Grille » : absent si le parent ne fournit pas onInsertGrid', async () => {
    ({ root, container } = renderPanel({ onInsert: () => {}, targetTrackLabel: 'Lead' }));
    await settle();
    expect(findBtn(container, '+ Grille')).toBeUndefined();
  });
});

describe('PianoLivePanel — insertion auto suspendue pendant la lecture', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('pendant playing : aucune insertion auto ; après le Stop le timer repart de zéro', async () => {
    vi.useFakeTimers();
    const onInsertGrid = vi.fn();
    const noop = () => {};
    mockKeyboardHeld();

    // L'auto-insertion écrit dans la GRILLE — aucune piste requise.
    const { root } = renderPanel({ onInsert: noop, onInsertGrid, playing: true });
    await settle();

    // Pendant la LECTURE : l'accord est tenu 4 s → AUCUNE insertion
    // (le pianiste accompagne, il ne compose pas).
    await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
    expect(onInsertGrid).not.toHaveBeenCalled();

    // ARRÊT de la lecture : le timer repart de ZÉRO — le reliquat armé
    // pendant la lecture ne s'insère jamais rétroactivement. L'accord doit
    // être re-tenu 3 s (délai par défaut) pour se ré-armer.
    act(() => {
      root.render(<PianoLivePanel onInsert={noop} onInsertGrid={onInsertGrid} playing={false} />);
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(onInsertGrid).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(onInsertGrid).toHaveBeenCalledTimes(1);

    act(() => { root.unmount(); });
  });

  it('l\'auto-insertion écrit dans la GRILLE sans aucune piste sélectionnée', async () => {
    vi.useFakeTimers();
    const onInsert = vi.fn();
    const onInsertGrid = vi.fn();
    mockKeyboardHeld();
    const { root } = renderPanel({
      onInsert, onInsertGrid, targetTrackLabel: null,
    });
    try {
      await settle();
      await act(async () => { await vi.advanceTimersByTimeAsync(3500); });
      expect(onInsertGrid).toHaveBeenCalledTimes(1);
      expect(onInsert).not.toHaveBeenCalled();
    } finally {
      act(() => { root.unmount(); });
    }
  });
});

describe('PianoLivePanel — bouton GraphChord', () => {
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

  it('le bouton 🕸️ GraphChord est disponible avec ou sans piste sélectionnée', async () => {
    ({ root, container } = renderPanel({ onInsert: () => {}, targetTrackLabel: 'Lead' }));
    await settle();
    const btn = [...container.querySelectorAll('button')]
      .find(b => b.textContent?.includes('GraphChord'));
    expect(btn).toBeDefined();

    act(() => { root.unmount(); });
    ({ root, container } = renderPanel({ onInsert: () => {}, targetTrackLabel: null }));
    await settle();
    const btnNoTrack = [...container.querySelectorAll('button')]
      .find(b => b.textContent?.includes('GraphChord'));
    expect(btnNoTrack).toBeDefined();
  });

  it('le clic sur GraphChord ouvre le graphe (titre visible), le ✕ le ferme', async () => {
    ({ root, container } = renderPanel({ onInsert: () => {}, targetTrackLabel: 'Lead' }));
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

  it('le survol > 4 s d\'un accord déclenche la pré-écoute (onPreview)', async () => {
    vi.useFakeTimers();
    try {
      const onPreview = vi.fn();
      const onPreviewStop = vi.fn();
      ({ root, container } = renderPanel({
        targetTrackLabel: 'Lead', onInsert: () => {},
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

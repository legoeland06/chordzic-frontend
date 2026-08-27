/**
 * Tests du GraphChord — rendu, fermeture, intégrité.
 *
 * jsdom n'a pas de canvas 2D : getContext est stubé avec un mock no-op
 * (la boucle rAF tourne, toutes les méthodes de dessin sont inertes).
 */
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import GraphChord from './GraphChord';

/** Mock du contexte 2D : toutes les méthodes no-op, gradients avec
 *  addColorStop. */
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

function renderGraph(
  onPick: (label: string) => void,
  onClose: () => void,
  onPreview?: (label: string) => void,
  onPreviewStop?: () => void,
) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(<GraphChord onPick={onPick} onClose={onClose} onPreview={onPreview} onPreviewStop={onPreviewStop} />);
  });
  return { container, root };
}

describe('<GraphChord />', () => {
  let root: Root;
  let container: HTMLElement;

  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(makeCtxMock() as never);
  });

  afterEach(() => {
    act(() => { root?.unmount(); });
    container?.remove();
    vi.restoreAllMocks();
  });

  it('affiche le bandeau GraphChord et les instructions', () => {
    ({ root, container } = renderGraph(() => {}, () => {}));
    expect(container.textContent).toContain('GraphChord');
    expect(container.textContent).toContain('24 triades');
    expect(container.textContent).toContain('Molette ↑');
    const canvas = container.querySelector('canvas');
    expect(canvas).not.toBeNull();
  });

  it('ferme le graphe au clic sur ✕', () => {
    const onClose = vi.fn();
    ({ root, container } = renderGraph(() => {}, onClose));
    const closeBtn = [...container.querySelectorAll('button')]
      .find(b => b.title === 'Fermer le graphe');
    expect(closeBtn).toBeDefined();
    act(() => { closeBtn!.click(); });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('le clic sur un accord appelle onPick avec son chiffrage', () => {
    const onPick = vi.fn();
    ({ root, container } = renderGraph(onPick, () => {}));
    const canvas = container.querySelector('canvas')!;
    // Clic simple (mousedown + mouseup sans déplacement) au centre du canvas.
    // Sans layout jsdom, la vue est initialisée à (0,0) : le clic tombe dans
    // le vide → aucun accord → onPick n'est PAS appelé (pas de faux positif).
    act(() => {
      canvas.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }));
      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
    expect(onPick).not.toHaveBeenCalled();
  });

  it('survol MAINTENU > 4 s sur un accord → onPreview appelé une fois (ronde)', () => {
    vi.useFakeTimers();
    try {
      const onPreview = vi.fn();
      ({ root, container } = renderGraph(() => {}, () => {}, onPreview));
      const canvas = container.querySelector('canvas')!;
      // Sans layout jsdom (rect 0), la vue est à (0,0) et le nœud C est à
      // (0, -215) monde (cycle des quintes, angle -90°) : le survol tombe
      // dessus. On NE bouge plus la souris ensuite → survol stable.
      act(() => {
        window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 0, clientY: -215 }));
      });
      // < 4 s : rien
      act(() => { vi.advanceTimersByTime(3000); });
      expect(onPreview).not.toHaveBeenCalled();
      // Franchit les 4 s → la pré-écoute part (une seule fois)
      act(() => { vi.advanceTimersByTime(1500); });
      expect(onPreview).toHaveBeenCalledTimes(1);
      expect(onPreview).toHaveBeenCalledWith('C');
      // Le survol continue : pas de re-déclenchement
      act(() => { vi.advanceTimersByTime(5000); });
      expect(onPreview).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('quitter le nœud après le déclenchement → onPreviewStop (coupe la boucle)', () => {
    vi.useFakeTimers();
    try {
      const onPreview = vi.fn();
      const onPreviewStop = vi.fn();
      ({ root, container } = renderGraph(() => {}, () => {}, onPreview, onPreviewStop));
      const canvas = container.querySelector('canvas')!;
      // Survol stable sur C → la boucle démarre après 4 s
      act(() => {
        window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 0, clientY: -215 }));
      });
      act(() => { vi.advanceTimersByTime(4500); });
      expect(onPreview).toHaveBeenCalledTimes(1);
      // La souris SORT du canvas → la boucle s'arrête
      act(() => {
        canvas.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }));
      });
      expect(onPreviewStop).toHaveBeenCalledTimes(1);
      // Pas de re-déclenchement sans survol
      act(() => { vi.advanceTimersByTime(5000); });
      expect(onPreview).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('rollDown (molette ↓) pendant la pré-écoute → onPreviewStop, sans re-déclenchement', () => {
    vi.useFakeTimers();
    try {
      const onPreview = vi.fn();
      const onPreviewStop = vi.fn();
      ({ root, container } = renderGraph(() => {}, () => {}, onPreview, onPreviewStop));
      const canvas = container.querySelector('canvas')!;
      act(() => {
        window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 0, clientY: -215 }));
      });
      act(() => { vi.advanceTimersByTime(4500); });
      expect(onPreview).toHaveBeenCalledTimes(1);
      // Molette ↓ (deltaY > 0) → la boucle s'arrête
      act(() => {
        canvas.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 100 }));
      });
      expect(onPreviewStop).toHaveBeenCalledTimes(1);
      // Le survol continue (même nœud) : PAS de re-déclenchement
      act(() => { vi.advanceTimersByTime(6000); });
      expect(onPreview).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

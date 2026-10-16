/**
 * Tests du TonnetzTree (rosace harmonique jouable).
 *
 * Couvre : rendu des 94 nœuds · survol maintenu → pré-écoute sur 2 MESURES ·
 * fin du survol → arrêt · clic → insertion · ✕ → fermeture.
 *
 * jsdom : le survol de React (onMouseEnter/Leave) est déclenché par des
 * événements `mouseover`/`mouseout` natifs ; les timers sont simulés et
 * `performance.now` est piloté pour avancer le chrono de survol.
 */
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import TonnetzTree, { HOVER_DWELL_MS, PREVIEW_MEASURES } from './TonnetzTree';
import { TONNETZ_NODES } from '../lib/tonnetzTreeData';

let fakeNow = 0;

function enter(el: Element) {
  act(() => {
    el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body }));
  });
}
function leave(el: Element) {
  act(() => {
    el.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }));
  });
}
function advance(ms: number) {
  fakeNow += ms;
  act(() => { vi.advanceTimersByTime(ms); });
}

describe('TonnetzTree — rosace jouable', () => {
  let root: Root;
  let container: HTMLElement;
  const onPick = vi.fn();
  const onPreview = vi.fn();
  const onPreviewStop = vi.fn();
  const onClose = vi.fn();

  beforeEach(() => {
    fakeNow = 0;
    vi.useFakeTimers();
    vi.spyOn(performance, 'now').mockImplementation(() => fakeNow);
    for (const f of [onPick, onPreview, onPreviewStop, onClose]) f.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root.render(
        <TonnetzTree onPick={onPick} onPreview={onPreview}
                     onPreviewStop={onPreviewStop} onClose={onClose} />,
      );
    });
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const node = (id: number) => container.querySelector(`[data-testid="tonnetz-node-${id}"]`)!;

  it('affiche les 94 accords de la rosace', () => {
    expect(container.querySelectorAll('[data-testid^="tonnetz-node-"]')).toHaveLength(TONNETZ_NODES.length);
  });

  it('survol maintenu → pré-écoute de l\'accord sur 2 MESURES', () => {
    enter(node(1)); // Cm
    expect(onPreview).not.toHaveBeenCalled();
    advance(HOVER_DWELL_MS + 200);
    expect(onPreview).toHaveBeenCalledTimes(1);
    expect(onPreview).toHaveBeenCalledWith('Cm', PREVIEW_MEASURES);
    expect(PREVIEW_MEASURES).toBe(2);
  });

  it('un survol trop bref ne déclenche rien', () => {
    enter(node(1));
    advance(HOVER_DWELL_MS - 500);
    expect(onPreview).not.toHaveBeenCalled();
  });

  it('quitter le nœud coupe la pré-écoute', () => {
    enter(node(1));
    advance(HOVER_DWELL_MS + 200);
    expect(onPreview).toHaveBeenCalledTimes(1);
    leave(node(1));
    expect(onPreviewStop).toHaveBeenCalledTimes(1);
  });

  it('clic sur un accord → insertion du chiffrage', () => {
    act(() => { node(1).dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    expect(onPick).toHaveBeenCalledWith('Cm');
  });

  it('✕ ferme et coupe la pré-écoute en cours', () => {
    enter(node(2));
    advance(HOVER_DWELL_MS + 200);
    const close = container.querySelector('button[title="Fermer"]') as HTMLButtonElement;
    act(() => { close.click(); });
    expect(onPreviewStop).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

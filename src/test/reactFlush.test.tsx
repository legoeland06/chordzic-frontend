/**
 * Tests du GARDE-FOU DE DÉMONTAGE (cf. reactFlush.ts) — flake du 20/09/2026.
 *
 * Ce qui compte ici : prouver que le flush EXÉCUTE réellement le travail que
 * React a mis en file dans son scheduler (c'est exactement ce qui manquait au
 * moment où Vitest détruit jsdom). La démonstration est volontairement
 * séquentielle : sans flush, la mise à jour n'est pas encore appliquée ;
 * après flush, elle l'est.
 */
// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { act, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushPendingReactWork } from './reactFlush';

/** Composant qui planifie sa mise à jour par le SCHEDULER (macrotâche). */
function RenduDiffere() {
  const [n, setN] = useState(0);
  useEffect(() => {
    const id = setImmediate(() => setN(1));
    return () => clearImmediate(id);
  }, []);
  return <p data-testid="n">{n}</p>;
}

function monter(ui: React.ReactElement) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => { root.render(ui); });
  return { container, root };
}

describe('flushPendingReactWork — vider la file du scheduler React', () => {
  it('exécute le travail EN ATTENTE (c’est le correctif du flake)', async () => {
    const { container, root } = monter(<RenduDiffere />);
    // Juste après le montage : le setImmediate n'a pas encore tourné.
    expect(container.textContent).toBe('0');

    await flushPendingReactWork();

    // Après le flush, le travail planifié a été exécuté DANS l'environnement
    // de test (avant destruction de jsdom) → plus rien à exécuter « pour rien ».
    expect(container.textContent).toBe('1');
    act(() => { root.unmount(); });
    container.remove();
  });

  it('la file est bien vide après le flush (rien ne reste pour le démontage)', async () => {
    const { container, root } = monter(<RenduDiffere />);
    await flushPendingReactWork();
    await flushPendingReactWork();   // idempotent
    expect(container.textContent).toBe('1');
    act(() => { root.unmount(); });
    container.remove();
  });

  it('sans composant monté : ne lève rien (appelé sur TOUS les fichiers DOM)', async () => {
    await expect(flushPendingReactWork()).resolves.toBeUndefined();
  });

  it('sous horloge simulée : ne se bloque pas (microtâches seulement)', async () => {
    vi.useFakeTimers();
    try {
      const { container, root } = monter(<RenduDiffere />);
      // Un setTimeout réel ne s'exécuterait jamais : le flush doit rendre la
      // main quand même (sinon la suite entière se figerait).
      await expect(flushPendingReactWork()).resolves.toBeUndefined();
      act(() => { root.unmount(); });
      container.remove();
    } finally {
      vi.useRealTimers();
    }
  });
});

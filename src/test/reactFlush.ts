/**
 * reactFlush.ts — GARDE-FOU DE DÉMONTAGE des tests (flake du 20/09/2026).
 *
 * LE PROBLÈME. React 19 ne rend pas « tout de suite » : il met son travail en
 * file et le fait exécuter par son **scheduler** (`setImmediate` en Node).
 * Vitest, lui, détruit l'environnement jsdom dès la fin d'un fichier de tests.
 * Si une tâche du scheduler est encore en file à cet instant, elle s'exécute
 * dans un environnement mort :
 *
 *     ReferenceError: window is not defined
 *     ❯ performWorkOnRootViaSchedulerTask (react-dom-client)
 *     ❯ Immediate.performWorkUntilDeadline (scheduler)
 *     ❯ processImmediate (node:internal/timers)
 *
 * Conséquence perverse : **tous les tests passent** mais Vitest sort en **1**
 * (« Unhandled Error ») → le hook `pre-push` bloque un push légitime, et on
 * cherche une régression qui n'existe pas. Observé 1 fois le 20/09/2026
 * (attribué à `PianoLivePanel.test.tsx`, non reproductible à la demande :
 * c'est une course, sensible à la charge CPU).
 *
 * LE GARDE-FOU. Vider la file du scheduler AVANT que l'environnement ne
 * disparaisse : une macrotâche attendue à l'intérieur de `act()` laisse React
 * exécuter ce qu'il a en attente, tant que `document` existe encore.
 * Enregistré en `afterEach` (fichiers DOM) et en `afterAll` (toujours) par
 * `src/test/setup.ts`.
 *
 * ⚠️ Sous horloge SIMULÉE (`vi.useFakeTimers`), un `setTimeout` réel ne
 * s'exécuterait jamais : on ne vide alors que les microtâches — sinon `act()`
 * attendrait indéfiniment.
 */
import { vi } from 'vitest';
import { act } from 'react';

/**
 * Laisse React exécuter le travail qu'il a en file (scheduler + microtâches).
 * Best-effort : ne doit JAMAIS faire échouer une suite de tests.
 */
export async function flushPendingReactWork(): Promise<void> {
  // Tests « node » (aucun DOM) : rien à vider, et `act()` n'a pas de sens.
  if (typeof document === 'undefined') return;
  try {
    if (vi.isFakeTimers()) {
      // Horloge simulée : microtâches seulement (un setTimeout réel ne
      // s'exécuterait jamais → attente infinie).
      await act(async () => { await Promise.resolve(); });
      return;
    }
    await act(async () => {
      // Macrotâche : c'est là que le scheduler React décharge sa file.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      await Promise.resolve();
    });
  } catch {
    /* le garde-fou ne bloque jamais une suite */
  }
}

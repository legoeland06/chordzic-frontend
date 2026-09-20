/**
 * Setup global des tests Vitest.
 *
 * 1. Déclare l'environnement React pour les tests de composants : sans
 *    `IS_REACT_ACT_ENVIRONMENT`, `act()` (react-dom/test-utils) avertit
 *    « not configured to support act(...) ».
 *
 * 2. GARDE-FOU DE DÉMONTAGE (flake du 20/09/2026) : vide la file du scheduler
 *    React avant que Vitest ne détruise l'environnement jsdom. Sans lui, une
 *    tâche de rendu encore en file s'exécute après la disparition de `window`
 *    → « Unhandled Error: window is not defined » alors que TOUS les tests
 *    passent, et Vitest sort en 1 (donc un `pre-push` bloqué pour rien).
 *    Détail du mécanisme : `src/test/reactFlush.ts`.
 */
import { afterAll, afterEach } from 'vitest';
import { flushPendingReactWork } from './reactFlush';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Après CHAQUE test (fichiers DOM) : le travail planifié par un test ne doit
// pas attendre le démontage. Inerte pour les tests « node ».
afterEach(flushPendingReactWork);

// Et une dernière fois à la fin du fichier : couvre le travail planifié par
// les hooks `afterEach` eux-mêmes (démontages de root).
afterAll(flushPendingReactWork);

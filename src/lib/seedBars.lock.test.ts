/**
 * Tests des MESURES VERROUILLÉES (règle Eric 10/09/2026) — fonctions PURES :
 *  • lockedBarsOf : mesures que le générateur ne remplit plus (elles
 *    appartiennent à l'utilisateur : note non-`seed-` ou mesure MARQUÉE,
 *    y compris vidée volontairement) — liste triée croissante ;
 *  • releaseBars : retire d'un ensemble de notes celles des mesures listées
 *    (bouton « ♻ Régénérer ces mesures »).
 *
 * Conventions reprises de ./seedBars.test.ts (mêmes helpers, mêmes données).
 */
import { describe, expect, it } from 'vitest';
import { barsSpanned, lockedBarsOf, releaseBars } from './seedBars';
import type { PianoNote } from './pianoRollTypes';

const seed = (bar: number, pitch = 60, id = 'seed-0-x'): PianoNote =>
  ({ id, startTime: bar * 4, pitch, duration: 1, velocity: 100 });
const user = (bar: number, pitch = 72): PianoNote =>
  ({ id: `u-${bar}-${pitch}`, startTime: bar * 4, pitch, duration: 1, velocity: 100 });

describe('lockedBarsOf — mesures verrouillées par l’utilisateur', () => {
  it('renvoie les mesures MARQUÉES (mesure vidée / éditée), triées', () => {
    expect(lockedBarsOf([], new Set([7, 2, 5]), 4)).toEqual([2, 5, 7]);
  });

  it('renvoie les mesures contenant une note UTILISATEUR (id ≠ seed-)', () => {
    const existing = [seed(0), user(3), user(6)];
    expect(lockedBarsOf(existing, new Set(), 4)).toEqual([3, 6]);
  });

  it('ne verrouille PAS une mesure qui ne contient que des notes du générateur', () => {
    const existing = [seed(0, 60, 'seed-0-0'), seed(0, 64, 'seed-0-1'), seed(1, 67, 'seed-0-2')];
    expect(lockedBarsOf(existing, new Set(), 4)).toEqual([]);
  });

  it('TRI croissant quand marquées et notes utilisateur se mêlent', () => {
    const existing = [user(5), user(1)];
    // union {1,5} (notes) + {3,9} (marquées) → croissant, sans doublon
    expect(lockedBarsOf(existing, new Set([9, 3]), 4)).toEqual([1, 3, 5, 9]);
  });

  it('dédoublonne une mesure à la fois marquée ET porteuse de note utilisateur', () => {
    const existing = [user(4)];
    expect(lockedBarsOf(existing, new Set([4]), 4)).toEqual([4]);
  });

  it('ensembles VIDES → aucun verrou', () => {
    expect(lockedBarsOf([], new Set(), 4)).toEqual([]);
    expect(lockedBarsOf([], new Set<number>(), 4)).toEqual([]);
  });

  it('respecte beatsPerBar (signature) : la mesure suit la signature', () => {
    // signature 3/4 → bar = floor(startTime / 3)
    const existing = [{ id: 'u-x', startTime: 7, pitch: 60, duration: 1, velocity: 100 }];
    expect(lockedBarsOf(existing, new Set(), 3)).toEqual([2]);   // floor(7/3) = 2
    expect(lockedBarsOf(existing, new Set(), 4)).toEqual([1]);   // floor(7/4) = 1
  });
});

describe('releaseBars — libère les mesures listées (♻ Régénérer)', () => {
  it('retire les notes des mesures ciblées et conserve les autres', () => {
    const notes = [seed(0), user(1), seed(2, 64), user(3)];
    // libère les mesures 1 et 3 (les notes utilisateur y compris)
    const out = releaseBars(notes, [1, 3], 4);
    expect(out.map(n => n.id)).toEqual(['seed-0-x', 'seed-0-x']);      // mes. 0 et 2
    expect(out.map(n => Math.floor(n.startTime / 4))).toEqual([0, 2]);
  });

  it('conserve TOUT quand aucune mesure n’est ciblée', () => {
    const notes = [seed(0), user(2)];
    expect(releaseBars(notes, [], 4)).toEqual(notes);
  });

  it('entrée VIDE → tableau vide', () => {
    expect(releaseBars([], [1, 2], 4)).toEqual([]);
  });

  it('cible une mesure même si elle est déjà vide (aucun effet indésirable)', () => {
    const notes = [seed(0), user(2)];
    expect(releaseBars(notes, [5], 4)).toEqual(notes);
  });

  it('ne modifie PAS le tableau d’entrée (pur)', () => {
    const notes = [seed(0), user(1)];
    const copy = [...notes];
    releaseBars(notes, [1], 4);
    expect(notes).toEqual(copy);
  });

  it('respecte beatsPerBar : retire la mesure selon la signature', () => {
    const notes = [{ id: 'u-x', startTime: 7, pitch: 60, duration: 1, velocity: 100 }];
    expect(releaseBars(notes, [2], 3)).toEqual([]);            // floor(7/3) = 2 → retirée
    expect(releaseBars(notes, [1], 4)).toEqual([]);            // floor(7/4) = 1 → retirée
    expect(releaseBars(notes, [0], 4)).toEqual(notes);         // floor(7/4) ≠ 0 → conservée
  });
});

describe('notes À CHEVAL sur deux mesures (revue C3) — aucune mesure ne doit être regarnie sous une note utilisateur', () => {
  it('barsSpanned renvoie TOUTES les mesures couvertes par la note', () => {
    expect(barsSpanned(3, 1, 4)).toEqual([0]);        // 3 → 4 : mesure 0 seulement
    expect(barsSpanned(3, 3, 4)).toEqual([0, 1]);     // 3 → 6 : déborde en mesure 1
    expect(barsSpanned(0, 8, 4)).toEqual([0, 1]);     // note de 2 mesures
    expect(barsSpanned(2, 0.5, 4)).toEqual([0]);      // note très courte
    expect(barsSpanned(0, 1, 4)).toEqual([0]);        // pile dans une mesure
  });

  it('une note utilisateur qui DÉBORDE verrouille les DEUX mesures', () => {
    // commence à 3 (mesure 0), dure 2 temps → finit à 5 (mesure 1)
    const n: PianoNote = { id: 'u-x', startTime: 3, pitch: 60, duration: 2, velocity: 100 };
    expect(lockedBarsOf([n], new Set(), 4)).toEqual([0, 1]);
  });

  it('une note du GÉNÉRATEUR, même longue, ne verrouille rien', () => {
    const n: PianoNote = { id: 'seed-0-1', startTime: 3, pitch: 60, duration: 6, velocity: 100 };
    expect(lockedBarsOf([n], new Set(), 4)).toEqual([]);
  });
});

/**
 * grilleInput — logique pure de la grille d'accords texte.
 *
 * Extraite de ChordApp (drag & drop, reconstruction de l'input) pour être
 * testable : déplacer un accord et reconstruire la chaîne « temps:chiffrage ».
 */
import type { ChordData } from '../types/chord';

/** Reconstruit la chaîne de saisie depuis les accords (ordre courant). */
export function inputFromChords(chords: ChordData[]): string {
  return chords.map(c => `${c.time}:${c.chiffrage}`).join(' ');
}

/** Déplace un accord de `from` vers `to` (nouveau tableau, original intact). */
export function moveChord<T>(chords: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= chords.length || to >= chords.length) {
    return chords;
  }
  const next = [...chords];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

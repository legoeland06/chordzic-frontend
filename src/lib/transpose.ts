/**
 * Transposition globale de piste — logique PURE (testée).
 *
 * Le potentiomètre « Transpo » du Mixer décale TOUTES les notes de la piste :
 * c'est ce qui fait « bouger les notes verticalement » dans le Piano Roll.
 * La valeur référence par canal (dernière transposition appliquée aux notes)
 * est suivie côté ChordApp pour calculer le DELTA à appliquer à chaque
 * changement (robuste pendant un drag rapide du potentiomètre).
 */
import type { PianoNote } from './pianoRollTypes';

/** Hauteur MIDI bornée 0..127 (arrondie). */
export function clampPitch(p: number): number {
  return Math.max(0, Math.min(127, Math.round(p)));
}

/**
 * Décale TOUTES les notes de `delta` demi-tons (clamp 0..127). Renvoie la
 * MÊME référence si `delta === 0` ou liste vide — évite un re-render inutile
 * et un faux « changement » de notes.
 */
export function shiftNotes(notes: PianoNote[], delta: number): PianoNote[] {
  if (delta === 0 || notes.length === 0) return notes;
  return notes.map(n => ({ ...n, pitch: clampPitch(n.pitch + delta) }));
}

/**
 * Applique un changement de transposition à un dictionnaire de notes (canal →
 * notes) : décale les notes du canal `channel` de `delta` demi-tons. Renvoie
 * le MÊME dictionnaire si rien ne change (delta nul, canal absent ou vide).
 */
export function applyTransposeToNotes(
  notesByChannel: Record<number, PianoNote[]>,
  channel: number,
  delta: number,
): Record<number, PianoNote[]> {
  const notes = notesByChannel[channel];
  if (delta === 0 || !notes || notes.length === 0) return notesByChannel;
  return { ...notesByChannel, [channel]: shiftNotes(notes, delta) };
}

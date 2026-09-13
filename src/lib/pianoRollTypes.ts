/**
 * pianoRollTypes — types purs et fonctions de conversion pour le PianoRoll.
 *
 * Définit la structure d'une note de piano (PianoNote) et les constantes
 * de rendu (pixels par beat, hauteur de touche, etc.).
 * Fournit les fonctions de conversion pixel ↔ temps/pitch avec snap to grid.
 */

// ─── Types ──────────────────────────────────────────────────────────────

export interface PianoNote {
  id: string;
  startTime: number;  // Position en beats (0, 0.25, 1.0, 4.0, etc.)
  pitch: number;      // Note MIDI (0-127, 60 = C4)
  duration: number;   // Durée en beats
  velocity: number;   // Vélocité (0-127)
  /** true si la note a été modifiée par l'utilisateur (protège du re-seed). */
  edited?: boolean;
  /** Groupe (grouper/dégrouper) : les notes partageant le même groupId se
   * sélectionnent et se déplacent ensemble. Absent = note non groupée. */
  groupId?: string;
}

// ─── Constantes de rendu ───────────────────────────────────────────────

/** Pixels par beat (zoom par défaut). */
export const DEFAULT_PIXELS_PER_BEAT = 96;

/** Snap minimum : 1/16 de beat (double croche). */
export const SNAP_UNIT = 1 / 16;

/** Subdivisions de grille disponibles (du plus fin au plus grossier).
 * Base 1/12 = multiple commun de 3 et 4 → permet triolets (1/12, 1/6, 1/3)
 * et binaires (1/16, 1/8, 1/4…). 1/18 et 1/24 couvrent les sextolets. */
export const SNAP_UNITS: number[] = [
  1 / 32, 1 / 24, 1 / 18, 1 / 16, 1 / 12, 1 / 8, 1 / 6, 1 / 4, 1 / 3, 1 / 2, 1 / 1,
];

/** Snap par défaut : 1 temps (1/1) — demandé par Eric (2026-08-20) ; les
 * subdivisions plus fines (1/16, triolets…) restent disponibles au choix. */
export const DEFAULT_SNAP_UNIT = 1 / 1;

/** Durée minimale d'une note en mode snap libre (en beats).
 * Volontairement fine (1/100 de beat ≈ 3 ticks à 288 PPQ) pour laisser
 * toute la liberté de placement, tout en restant représentable en MIDI. */
export const MIN_FREE_DURATION = 0.01;

/** Hauteur d'une touche blanche en pixels. */
export const WHITE_KEY_HEIGHT = 16;

/** Hauteur d'une touche noire en pixels (un peu moins). */
export const BLACK_KEY_HEIGHT = 10;

/** Largeur du clavier de piano (colonne gauche). */
export const PIANO_KEYBOARD_WIDTH = 100;

/** Hauteur d'une rangée de note MIDI (pitch → y). Correspond à WHITE_KEY_HEIGHT. */
export const PITCH_ROW_HEIGHT = WHITE_KEY_HEIGHT;

/** Palette de couleurs pour la vélocité (dégradé). */
export function velocityColor(velocity: number): string {
  // De bleu foncé (faible) à jaune/rouge vif (fort)
  const t = velocity / 127;
  return `hsl(${220 - t * 160}, ${80 + t * 20}%, ${40 + t * 25}%)`;
}

/** Couleur d'une touche blanche par pitch (pour le clavier). */
export function pitchLabel(pitch: number): string {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const octave = Math.floor(pitch / 12) - 1;
  return `${names[pitch % 12]}${octave}`;
}

/** Vrai si la note MIDI est une touche noire (dièse/bémol). */
export function isBlackKey(pitch: number): boolean {
  const chroma = pitch % 12;
  return [1, 3, 6, 8, 10].includes(chroma);
}

/** Nom court d'une note (ex: "C", "F#"). */
export function noteName(pitch: number): string {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  return names[pitch % 12];
}

// ─── Conversions pixel ↔ temps ─────────────────────────────────────────

export function timeToPixels(time: number, pixelsPerBeat: number = DEFAULT_PIXELS_PER_BEAT): number {
  return time * pixelsPerBeat;
}

export function pixelsToTime(px: number, pixelsPerBeat: number = DEFAULT_PIXELS_PER_BEAT): number {
  return px / pixelsPerBeat;
}

export function pitchToPixels(
  pitch: number,
  maxPitch: number,
  pitchHeightPx: number = WHITE_KEY_HEIGHT,
): number {
  return (maxPitch - pitch) * pitchHeightPx;
}

export function pixelsToPitch(
  px: number,
  maxPitch: number,
  pitchHeightPx: number = WHITE_KEY_HEIGHT,
): number {
  return maxPitch - Math.round(px / pitchHeightPx);
}

/**
 * ÉCHELLE VERTICALE (fit-to-notes) : facteur de hauteur de rangée pour que
 * TOUTES les notes d'une piste tiennent dans la hauteur visible du piano
 * roll. Retourne un facteur ∈ [minScale, 1] appliqué à WHITE_KEY_HEIGHT.
 * Si les notes tiennent déjà (span × 16 px ≤ hauteur), retourne 1.
 * Fonction PURE (testable sans DOM).
 *
 * @param minPitch  pitch le plus grave des notes
 * @param maxPitch  pitch le plus aigu des notes
 * @param viewportH hauteur visible (px) du piano roll
 * @param marginH   marge verticale réservée (px)
 */
export function fitVerticalScale(
  minPitch: number,
  maxPitch: number,
  viewportH: number,
  marginH: number = 6,
  minScale: number = 0.12,
): number {
  if (viewportH <= 0) return 1;
  const span = Math.max(1, maxPitch - minPitch + 1); // nb de demi-tons occupés
  const neededRow = Math.max(1, viewportH - marginH) / span;
  const scale = neededRow / WHITE_KEY_HEIGHT;
  return Math.max(minScale, Math.min(1, scale));
}

/**
 * Snap une valeur temps au plus proche multiple de SNAP_UNIT.
 */
export function snapToGrid(time: number, unit: number = SNAP_UNIT): number {
  return Math.round(time / unit) * unit;
}

/**
 * Snap une valeur en pixels au plus proche grid vertical (pitch).
 */
export function snapPitch(pitch: number): number {
  return pitch; // Les pitches sont déjà discrets, pas besoin de snap
}

/**
 * Génère un ID unique pour une note.
 */
export function generateNoteId(): string {
  return `pn_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Étendue des notes visibles (pitch min/max) pour un ensemble de notes donné,
 * avec une marge d'une octave. Retourne des valeurs sécurisées (0-127).
 */
export function getVisibleRange(
  notes: PianoNote[],
  minPitch: number = 36,
  maxPitch: number = 96,
): { minPitch: number; maxPitch: number } {
  if (notes.length === 0) return { minPitch, maxPitch };

  const pitches = notes.map(n => n.pitch);
  const min = Math.max(0, Math.min(...pitches) - 6);
  const max = Math.min(127, Math.max(...pitches) + 6);

  // Arrondir pour commencer sur un C si possible
  const cMin = Math.floor(min / 12) * 12;
  const cMax = Math.ceil(max / 12) * 12 + 11;

  return {
    minPitch: Math.max(0, cMin),
    maxPitch: Math.min(127, cMax),
  };
}

/**
 * chordCapsule — helpers d'affichage des capsules d'accords du mode Live
 * (ChordGrid) : largeur PROPORTIONNELLE À LA DURÉE (règle Eric 08/09) —
 * la « capsule de base » vaut 4 temps (une mesure en 4/4) ; 2 temps = moitié
 * moins large, 1:Cm7x4 (4 mesures identiques) = 4 fois plus large, etc.
 * Les accords IDENTIQUES consécutifs (même chiffrage ET même durée) sont
 * FUSIONNÉS en une seule capsule : l'information n'est affichée qu'une fois,
 * la largeur totalise les durées. Taille de police du chiffrage garantie de
 * tenir (rien ne déborde) + durée compacte. Fonctions pures, testées dans
 * chordCapsule.test.ts.
 */
import type { ChordData } from '../types/chord';

/** Hauteur commune des capsules (px) — augmentée (08/09). */
export const CAPSULE_H = 88;

/** Largeur d'un TEMPS (une noire, 4/temps → temps) en px : la capsule de
 *  base (4 temps = 1 mesure) vaut 4 × PX_PER_BEAT. */
export const PX_PER_BEAT = 26;

/** Largeur intérieure utile de référence pour la police du chiffrage (px) :
 *  la police est choisie pour qu'une ligne du chiffrage ne dépasse pas. */
export const CAPSULE_INNER_W = 46;

/** Padding horizontal minimal d'une capsule (réparti de chaque côté). */
export const CAPSULE_PAD_X = 14;

/** Largeur minimale d'une capsule de SILENCE (pas de texte à loger). */
export const SILENCE_MIN_W = 18;

/** Largeur minimale d'une capsule pour loger son contenu (police calculée
 *  pour CAPSULE_INNER_W + padding) — garantit « rien ne déborde » même pour
 *  les durées très courtes (croches, doubles…). */
export function contentMinWidthPx(chiffrage: string): number {
  if (chiffrage === '_') return SILENCE_MIN_W;
  return Math.round(monoTextWidth(chiffrage, capsuleChordFontPx(chiffrage)) + CAPSULE_PAD_X);
}

/** Largeur d'une capsule selon sa durée TOTALE en temps (beats cumulés du
 *  run) : durée × PX_PER_BEAT, jamais moins que le contenu. */
export function capsuleWidthPx(beats: number, chiffrage: string): number {
  return Math.max(Math.round(beats * PX_PER_BEAT), contentMinWidthPx(chiffrage));
}

/** Largeur ESTIMÉE d'un texte mono à une taille donnée (avance moyenne d'un
 *  caractère ≈ 0.60 em pour les polices mono web usuelles). */
export function monoTextWidth(text: string, px: number): number {
  return text.length * 0.6 * px;
}

/** Taille de police (px) du chiffrage selon sa longueur : plus le chiffrage
 *  est long, plus la police est petite — la largeur estimée reste ≤
 *  CAPSULE_INNER_W pour les chiffrages jusqu'à 10 caractères (1 ligne).
 *  Au-delà, ChordGrid réduit encore la police et autorise 2 lignes
 *  (word-break) — jamais de débordement. */
export function capsuleChordFontPx(chiffrage: string): number {
  const n = chiffrage.length;
  if (n <= 3) return 15;
  if (n <= 5) return 12.5;
  if (n <= 7) return 10.5;
  if (n <= 10) return 8.5;
  return 7.5;
}

/** Vrai si le chiffrage tient sur UNE ligne dans la largeur intérieure de
 *  référence (largeur estimée ≤ CAPSULE_INNER_W). */
export function capsuleFitsOneLine(chiffrage: string): boolean {
  const px = capsuleChordFontPx(chiffrage);
  return monoTextWidth(chiffrage, px) <= CAPSULE_INNER_W;
}

// ─── Fusion des accords identiques consécutifs (runs) ──────────────────

/** Vrai si deux accords sont « identiques » au sens de la fusion : même
 *  chiffrage ET même durée. C'est la condition pour coller deux capsules. */
export function sameRun(a: Pick<ChordData, 'chiffrage' | 'time'>, b: Pick<ChordData, 'chiffrage' | 'time'>): boolean {
  return a.chiffrage === b.chiffrage && a.time === b.time;
}

/** Bornes du RUN (plage d'accords identiques consécutifs) contenant idx :
 *  { start, end } avec end EXCLU — start/end sont des index de chords.
 *  Un run ne traverse jamais une frontière ? Si, dans le flux : il fusionne
 *  des accords consécutifs identiques SANS considération de section — c'est
 *  ChordGrid qui découpe ensuite par groupe. */
export function runBounds<T extends Pick<ChordData, 'chiffrage' | 'time'>>(chords: T[], idx: number): { start: number; end: number } {
  const n = chords.length;
  if (n === 0 || idx < 0 || idx >= n) return { start: idx, end: idx + 1 };
  let start = idx;
  let end = idx + 1;
  while (start > 0 && sameRun(chords[start - 1], chords[idx])) start -= 1;
  while (end < n && sameRun(chords[end], chords[idx])) end += 1;
  return { start, end };
}

/** Durée TOTALE en temps d'un run de `count` occurrences d'un accord de
 *  durée `time` (diviseur) : count × (4/time) temps. */
export function runBeats(count: number, time: number): number {
  return (count * 4) / time;
}

// ─── Durée compacte ────────────────────────────────────────────────────

const FRACTIONS: Array<[number, string]> = [
  [0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'],
  [0.75, '¾'], [1 / 6, '⅙'], [5 / 6, '⅚'], [1 / 8, '⅛'],
];

/** Durée compacte d'une capsule, en TEMPS réels (beats). Ex. « 4 t »,
 *  « 16 t », « ½ t », « 1 ⅓ t ». Le libellé complet (figure rythmique) est
 *  fourni via l'attribut title de la capsule. */
export function compactBeats(beats: number): string {
  if (Number.isInteger(beats)) return `${beats} t`;
  const whole = Math.floor(beats);
  // Fractions usuelles — recherche TOLÉRANTE (précision flottante).
  const frac = beats - whole;
  const hit = FRACTIONS.find(([v]) => Math.abs(v - frac) < 1e-9);
  if (hit) return `${whole > 0 ? `${whole} ` : ''}${hit[1]} t`;
  return `${Math.round(beats * 100) / 100} t`;
}

/** Durée compacte depuis le diviseur (une noire = 1 temps dans une mesure à
 *  4 temps : time 1 = ronde 4 t, 2 = blanche 2 t, 4 = noire 1 t…). */
export function compactDuration(time: number): string {
  return compactBeats(4 / time);
}

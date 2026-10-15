/**
 * seedBars — fusion MESURE PAR MESURE entre le générateur (pistes « seed »)
 * et le contenu écrit par l'utilisateur.
 *
 * Règle Eric (10/09/2026) : « si ces pistes contiennent déjà des notes dans
 * certaines mesures, le générateur ne doit pas remplir ces mesures-là
 * précisément mais tout le reste » — et « si je vide volontairement une
 * mesure, ne pas la remplir ».
 *
 * → Une mesure est « propriété utilisateur » dès que :
 *   1. elle contient au moins une note écrite par l'utilisateur (id ≠ seed-),
 *   2. OU l'utilisateur l'a touchée lors d'une édition (y compris pour la
 *      VIDER : une mesure vidée volontairement reste vide).
 *
 * Le générateur remplit alors toutes les AUTRES mesures. Fonctions PURES
 * (testables sans DOM).
 */
import type { PianoNote } from './pianoRollTypes';

/** Nombre de temps par mesure depuis une signature « N/D » (défaut 4). */
export function beatsPerBarFromSig(sig: string): number {
  const n = parseInt(String(sig).split('/')[0], 10);
  return Number.isFinite(n) && n > 0 ? n : 4;
}

/** Index de mesure (bar) d'une position en temps. */
export function barIndex(startTime: number, beatsPerBar: number): number {
  return Math.floor(startTime / beatsPerBar);
}

/** Note produite par le générateur (pré-remplissage seed) ? */
export function isSeedNote(id: string): boolean {
  return id.startsWith('seed-');
}

/** Regroupe les notes par mesure. */
function groupByBar(notes: PianoNote[], beatsPerBar: number): Map<number, PianoNote[]> {
  const m = new Map<number, PianoNote[]>();
  for (const n of notes) {
    const b = barIndex(n.startTime, beatsPerBar);
    const arr = m.get(b);
    if (arr) arr.push(n);
    else m.set(b, [n]);
  }
  return m;
}

/** Signature d'un ensemble de notes (pitch/position/durée) — pour le diff. */
function barSignature(notes: PianoNote[]): string {
  return notes
    .map(n => `${n.pitch}@${n.startTime.toFixed(4)}:${n.duration.toFixed(4)}`)
    .sort()
    .join('|');
}

/**
 * Mesures TOUCHÉES par une édition : toute mesure dont le contenu (notes,
 * positions, durées) a changé entre `before` et `after` — une mesure VIDÉE
 * en fait partie (elle doit rester vide au prochain pré-remplissage).
 */
export function touchedBars(
  before: PianoNote[],
  after: PianoNote[],
  beatsPerBar: number,
): Set<number> {
  const a = groupByBar(before, beatsPerBar);
  const b = groupByBar(after, beatsPerBar);
  const out = new Set<number>();
  for (const bar of new Set([...a.keys(), ...b.keys()])) {
    if (barSignature(a.get(bar) ?? []) !== barSignature(b.get(bar) ?? [])) out.add(bar);
  }
  return out;
}

/**
 * Mesures que couvre une note (début → fin), bornes INCLUSES : une note
 * utilisateur qui déborde d'une mesure sur la suivante verrouille LES DEUX
 * (sinon le générateur remplissait la seconde → chevauchement — revue C3).
 */
export function barsSpanned(
  startTime: number,
  duration: number,
  beatsPerBar: number,
): number[] {
  const first = barIndex(startTime, beatsPerBar);
  const end = Math.max(startTime, startTime + duration - 1e-6);
  const last = barIndex(end, beatsPerBar);
  const out: number[] = [];
  for (let b = first; b <= last; b++) out.push(b);
  return out;
}

/**
 * Mesures « propriété utilisateur » : celles déjà marquées (mesures vidées /
 * éditées) + toutes celles COUVERTES par une note utilisateur (id ≠ seed-),
 * débordement compris.
 */
export function ownedBars(
  existing: PianoNote[],
  marked: Set<number>,
  beatsPerBar: number,
): Set<number> {
  const out = new Set<number>(marked);
  for (const n of existing) {
    if (isSeedNote(n.id)) continue;
    for (const b of barsSpanned(n.startTime, n.duration, beatsPerBar)) out.add(b);
  }
  return out;
}

/**
 * Fusion : les notes UTILISATEUR sont conservées telles quelles ; les notes
 * GÉNÉRÉES ne sont retenues que dans les mesures NON possédées. Résultat
 * trié par position puis hauteur.
 */
export function mergeSeedNotes(
  existing: PianoNote[],
  generated: PianoNote[],
  owned: Set<number>,
  beatsPerBar: number,
): PianoNote[] {
  const kept = existing.filter(n => !isSeedNote(n.id));
  const gen = generated.filter(n => !owned.has(barIndex(n.startTime, beatsPerBar)));
  return [...kept, ...gen].sort(
    (x, y) => x.startTime - y.startTime || x.pitch - y.pitch,
  );
}

/**
 * Mesures VERROUILLÉES d'une piste : celles que le générateur ne remplit
 * plus parce qu'elles appartiennent à l'utilisateur (note non-`seed-` ou
 * mesure touchée par une édition, y compris pour la vider). Liste triée —
 * sert à l'afficher (« n mesures verrouillées par ton édition »).
 */
export function lockedBarsOf(
  existing: PianoNote[],
  marked: Set<number>,
  beatsPerBar: number,
): number[] {
  return [...ownedBars(existing, marked, beatsPerBar)].sort((a, b) => a - b);
}

/**
 * Retire d'un ensemble de notes toutes celles situées dans les mesures
 * `bars` — utilisé par « ♻ Régénérer ces mesures » : on libère les mesures
 * verrouillées (notes utilisateur comprises) pour que le générateur les
 * remplisse à nouveau au pré-remplissage suivant.
 */
export function releaseBars(
  notes: PianoNote[],
  bars: number[],
  beatsPerBar: number,
): PianoNote[] {
  const set = new Set(bars);
  return notes.filter(n => !set.has(barIndex(n.startTime, beatsPerBar)));
}

/** Deux tableaux de notes ont-ils le même contenu (ids ignorés) ? */
export function sameNotes(a: PianoNote[], b: PianoNote[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].startTime !== b[i].startTime
      || a[i].pitch !== b[i].pitch
      || a[i].duration !== b[i].duration) return false;
  }
  return true;
}

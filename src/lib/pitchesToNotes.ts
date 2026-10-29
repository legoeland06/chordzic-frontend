/**
 * Conversion des notes jouées sur le clavier MIDI en notes de piano
 * roll — utilisée par le mode Navig pour insérer l'accord dans la piste
 * sélectionnée, et pour l'illumination fidèle de la piste jouée.
 *
 * ⚠️ L'ORDRE des notes est celui imposé par le pianiste quand il plaque
 * l'accord : le serveur relaie les note-on dans l'ordre d'arrivée (plus de
 * tri par hauteur), et cette conversion le conserve tel quel — elle ne
 * passe plus par le dictionnaire d'harmonie (QUALITY_INTERVALS), qui
 * imposait un ordre fixe (fondamentale, tierce, quinte…). Les hauteurs
 * réelles jouées (inversions, basses, extensions) sont donc préservées.
 */
import type { PianoNote } from './pianoRollTypes';

/** Vélocité par défaut des notes insérées. */
export const DEFAULT_VELOCITY = 80;

/**
 * Construit les notes de piano roll à partir des pitchs RÉELLEMENT joués
 * (état `active` de /live-input, ordre d'appui conservé par le serveur).
 * Une note par pitch, même durée/position/vélocité, ids uniques — l'ordre
 * du tableau d'entrée est préservé dans le tableau de sortie.
 */
export function pitchesToPianoNotes(
  pitches: number[],
  startBeats: number,
  durationBeats: number,
  velocity = DEFAULT_VELOCITY,
): PianoNote[] {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  return pitches.map((pitch, i) => ({
    id: `live-${stamp}-${i}`,
    startTime: startBeats,
    pitch,
    duration: durationBeats,
    velocity,
  }));
}

/**
 * Pitchs des notes ACTIVES à une position donnée (en beats) — une note est
 * active quand `startTime <= pos < startTime + duration`. C'est ce qui
 * alimente l'illumination du piano en mode Navig, fidèle au contenu de la
 * piste jouée (que la lecture soit WAV ou MIDI : même tête de lecture).
 */
export function activePitchesAt(notes: PianoNote[], posBeats: number): number[] {
  return notes
    .filter(n => posBeats >= n.startTime && posBeats < n.startTime + n.duration)
    .map(n => n.pitch);
}
/** Une piste MIDI contributrice de l'illumination : son canal, sa couleur
 * (`trackColor(channel)`) et ses notes. */
export interface PitchColorSource {
  channel: number;
  color: string;
  notes: PianoNote[];
}

/**
 * Couleurs d'illumination par pitch ACTIF, toutes pistes confondues
 * (illumination multi-pistes du LivePiano — demande Eric 29/10/2026).
 *
 * Une touche allumée porte la couleur de la piste qui la joue. Quand
 * PLUSIEURS pistes jouent le MÊME pitch au même instant, la touche reçoit
 * la LISTE de leurs couleurs (ordre des canaux croissants, doublons
 * retirés) : c'est l'appelant qui les mélange (`blendColors`, superposition
 * à transparence égale) — la règle de mélange reste ainsi testable sans DOM
 * et sans dépendre de l'ordre du tableau d'entrée (tri interne).
 *
 * Pure : aucun accès DOM, aucun état — appelable ~20 fois/s depuis le store
 * playhead sans coût de re-rendu.
 */
export function activePitchColorsAt(
  sources: readonly PitchColorSource[],
  posBeats: number,
): Map<number, string[]> {
  const out = new Map<number, string[]>();
  const ordered = [...sources].sort((a, b) => a.channel - b.channel);
  for (const src of ordered) {
    for (const n of src.notes) {
      if (posBeats < n.startTime || posBeats >= n.startTime + n.duration) continue;
      const list = out.get(n.pitch);
      if (list) {
        if (!list.includes(src.color)) list.push(src.color);
      } else {
        out.set(n.pitch, [src.color]);
      }
    }
  }
  return out;
}

/** Vrai si deux cartes pitch -> couleurs sont identiques (garde anti-rendu :
 * l'illumination est recalculée à chaque tick de la tête de lecture). */
export function samePitchColors(
  a: ReadonlyMap<number, readonly string[]>,
  b: ReadonlyMap<number, readonly string[]>,
): boolean {
  if (a === b) return true;
  if (a.size !== b.size) return false;
  for (const [pitch, colors] of a) {
    const other = b.get(pitch);
    if (!other || other.length !== colors.length) return false;
    for (let i = 0; i < colors.length; i++) {
      if (other[i] !== colors[i]) return false;
    }
  }
  return true;
}

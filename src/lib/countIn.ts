/**
 * countIn.ts — DÉCOMPTE de tête pour les exports « Export4Musicians »
 * (demande Eric 26/09/2026).
 *
 * À l'écoute, un MP3 doit commencer par **2 mesures de décompte** (métronome
 * ou charley) pour que le morceau ne démarre pas directement sur le premier
 * temps : le musicien entend la mesure, puis entre au bon moment.
 *
 * Ce module est PUR (aucune E/S) : il calcule le PLAN du décompte (positions en
 * secondes + accents) et sa durée. La synthèse audio (Web Audio hors-ligne) vit
 * dans `browserSynth.prependCountIn`, testée en intégration.
 */
import { beatsPerBarOf } from './grilleDoc';

/** Son du décompte : métronome (clic) · charley (hi-hat) · aucun. */
export type CountInKind = 'metronome' | 'charley' | 'none';

/** Nombre de mesures par DÉFAUT d'un décompte d'export. */
export const EXPORT_COUNT_IN_BARS = 2;

export interface CountInHit {
  /** Position du coup, en SECONDES depuis le début du décompte. */
  timeSec: number;
  /** Coup ACCENTUÉ (temps 1 de chaque mesure). */
  accent: boolean;
}

/** Durée du décompte (secondes) : `bars` mesures de `sig` à `tempo`. */
export function countInDurationSec(bars: number, tempo: number, sig: string): number {
  const bpm = tempo > 0 ? tempo : 120;
  const n = Math.max(0, Math.floor(bars)) * beatsPerBarOf(sig);
  return (n * 60) / bpm;
}

/**
 * Plan des coups du décompte : un coup par TEMPS, accent sur le temps 1 de
 * chaque mesure. `none` (ou 0 mesure) → aucun coup.
 */
export function countInHits(
  bars: number,
  tempo: number,
  sig: string,
  kind: CountInKind,
): CountInHit[] {
  if (kind === 'none') return [];
  const bpm = tempo > 0 ? tempo : 120;
  const beatsPerBar = beatsPerBarOf(sig);
  const total = Math.max(0, Math.floor(bars)) * beatsPerBar;
  const spb = 60 / bpm;
  const out: CountInHit[] = [];
  for (let i = 0; i < total; i++) {
    out.push({ timeSec: i * spb, accent: i % beatsPerBar === 0 });
  }
  return out;
}

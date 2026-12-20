/**
 * sampleLoop.ts — fonctions pures de la boucle sample (mode Navig).
 *
 * Séparées du moteur Web Audio pour être testables unitairement :
 *  - calcul de phase avec décalage NÉGATIF (double modulo) ;
 *  - alignement sur la grille : durée d'une mesure, période de boucle
 *    « parfaite » (multiple entier de la mesure — coupe ou silence).
 */

/** Borne du décalage de phase (ms) : −200..+200. */
import { tempoKey } from './tempo';

export const SAMPLE_OFFSET_MIN = -2000;
export const SAMPLE_OFFSET_MAX = 2000;

/** Volume par défaut du sample (0-100) — volontairement DOUX (55 ≈ −3 dB
 * vs 80) : les samples bruts sont souvent plus forts que le rendu
 * FluidSynth. Le slider reste disponible en aval pour ajuster. */
export const DEFAULT_SAMPLE_VOLUME = 55;

/** Vrai si le sample (nom complet, ex. « snap5_160.wav ») appartient au
 * bucket de clés du tempo donné — utilisé pour rebasculer automatiquement
 * le sample quand on CHANGE de tempo. */
export function sampleBelongsToTempo(
  sample: string,
  tempo: number,
  bucketKeys: string[],
): boolean {
  const key = tempoKey(tempo);
  return bucketKeys.some((s) => sample === `${s}_${key}.wav`);
}

/** Borne une valeur de décalage dans [MIN, MAX]. */
export function clampSampleOffset(ms: number): number {
  if (!Number.isFinite(ms)) return 0;
  return Math.max(SAMPLE_OFFSET_MIN, Math.min(SAMPLE_OFFSET_MAX, ms));
}

/**
 * Position de lecture dans le sample (secondes) pour la position courante
 * du morceau et un décalage de phase donné.
 *
 * `phase = (position_du_morceau + décalage) mod durée_de_la_période`
 * — le double modulo garantit un résultat dans [0, durée) même pour un
 * décalage NÉGATIF (le sample est tiré en arrière dans le temps).
 * `durationSec` est la PÉRIODE de boucle effective : durée brute du sample
 * s'il est déjà aligné, ou période recadrée (voir fitSampleToGrid) sinon.
 */
export function computeSamplePhase(
  positionSec: number,
  offsetMs: number,
  durationSec: number,
): number {
  if (!(durationSec > 0)) return 0;
  const shifted = positionSec + offsetMs / 1000;
  let phase = ((shifted % durationSec) + durationSec) % durationSec;
  // Robustesse flottante : un résultat à ε près de la durée (ex. 3,9999…
  // pour 4 s) est en réalité le DÉBUT du sample — le normaliser à 0 évite
  // de jouer un échantillon quasi vide en fin de buffer.
  const eps = durationSec * 1e-12;
  if (phase < eps || phase > durationSec - eps) phase = 0;
  return phase;
}

// ─── Alignement du sample sur la grille (mesures) ────────────────────────
//
// Le sample est répété en boucle pour couvrir tout le morceau. Pour qu'il ne
// DÉRIVE PAS par rapport au métronome (à chaque boucle, la phase se décale
// de `durée_sample − durée_de_la_période`), la période de boucle doit être un
// MULTIPLE ENTIER de la durée d'une mesure. Si le sample n'est pas déjà
// parfait, on l'ajuste automatiquement :
//  - trop long  → coupé à la période cible ;
//  - trop court → complété par du silence (espace entre chaque répétition).

/**
 * Microsecondes par noire du tempo MIDI EFFECTIF du rendu serveur :
 * `floor(60_000_000 / tempo)` (render.rs, meta event 0x51). Le WAV principal
 * ET le clic (métronome) sont échantillonnés sur CETTE grille — pas sur la
 * durée flottante 60/tempo. Ex. : 133 BPM → 451127 µs (au lieu de 451127,82) :
 * c'est la « longueur effective d'une mesure » de la séquence, la seule sur
 * laquelle la boucle sample peut être alignée SANS dériver à long terme.
 */
export function tempoMicrosPerBeat(tempo: number): number {
  const t = Number.isFinite(tempo) && tempo > 0 ? Math.max(1, tempo) : 120;
  return Math.floor(60_000_000 / t);
}

/** Durée EFFECTIVE d'une noire (s) dans le rendu serveur (tempo MIDI arrondi). */
export function beatDurationSec(tempo: number): number {
  return tempoMicrosPerBeat(tempo) / 1_000_000;
}

/** Durée d'UNE mesure EFFECTIVE en secondes (ex. 4/4 à 120 BPM → 2 s). */
export function measureDurationSec(tempo: number, beatsPerBar: number): number {
  const bpb = Number.isFinite(beatsPerBar) && beatsPerBar >= 1 ? Math.floor(beatsPerBar) : 4;
  return beatDurationSec(tempo) * bpb;
}

/** Tolérance d'ajustement (s) : en dessous, le sample est considéré déjà
 * aligné (~1 échantillon à 44,1 kHz — inaudible, on ne touche à rien). */
export const SAMPLE_GRID_EPS_SEC = 1 / 44100;

export type SampleGridMode = 'exact' | 'cut' | 'pad';

export interface SampleGridFit {
  /** Période de boucle cible (s) = bars × durée d'une mesure. */
  periodSec: number;
  /** Nombre de mesures couvertes par la période. */
  bars: number;
  /** Ajustement appliqué : 'exact' = déjà parfait, 'cut' = sample trop
   * long (coupé), 'pad' = sample trop court (silence ajouté). */
  mode: SampleGridMode;
  /** Écart (s) entre la durée brute et la période cible (>0 = trop long). */
  deltaSec: number;
}

/** Calcule la période de boucle « parfaite » pour un sample : le multiple
 * entier de la mesure le plus proche de sa durée réelle (1 mesure minimum).
 * Ex. : sample 4,05 s, mesure 4 s → période 4 s (coupé de 50 ms) ;
 * sample 3,7 s, mesure 4 s → période 4 s (300 ms de silence ajoutés).
 *
 * `loopMeasures` (optionnel) : nombre de mesures de la boucle de LECTURE du
 * morceau (N). Quand il est fourni, la période choisie DOIT DIVISER la durée
 * de la boucle (`bars | N`) : au wrap (fin → début, mode loop / repeat
 * [L, R[), la tête saute de N mesures — si la période du sample ne divise
 * pas N × mesure, sa phase continue (boucle Web Audio) alors que la tête a
 * sauté → déphasage CUMULATIF à chaque répétition. Avec `bars | N`, le wrap
 * retrouve le sample pile à sa phase initiale (calé au 1 de la 1re mesure),
 * décalage (offset) utilisateur compris — sans aucun recalage. Parmi les
 * diviseurs de N, on prend celui le plus proche de la durée naturelle du
 * sample ; à égalité de distance, le PLUS GRAND diviseur (le pad est préféré
 * au crop : le contenu du groove est préservé). Sans `loopMeasures`,
 * comportement historique (multiple le plus proche, sans contrainte). */
export function fitSampleToGrid(
  sampleDurationSec: number,
  measureSec: number,
  loopMeasures?: number,
): SampleGridFit {
  if (!(sampleDurationSec > 0) || !(measureSec > 0)) {
    return { periodSec: Math.max(0, sampleDurationSec), bars: 1, mode: 'exact', deltaSec: 0 };
  }
  const naturalBars = Math.max(1, Math.round(sampleDurationSec / measureSec));
  let bars = naturalBars;
  if (loopMeasures !== undefined && Number.isFinite(loopMeasures) && loopMeasures >= 1) {
    const n = Math.max(1, Math.round(loopMeasures));
    // Diviseur de n le plus proche de naturalBars ; égalité → le PLUS GRAND.
    let best = 1;
    let bestDist = Infinity;
    for (let d = 1; d <= n; d++) {
      if (n % d !== 0) continue;
      const dist = Math.abs(d - naturalBars);
      if (dist < bestDist || (dist === bestDist && d > best)) {
        bestDist = dist;
        best = d;
      }
    }
    bars = best;
  }
  const periodSec = bars * measureSec;
  const deltaSec = sampleDurationSec - periodSec;
  if (Math.abs(deltaSec) < SAMPLE_GRID_EPS_SEC) {
    // Déjà sur la grille à < 1 échantillon : periodSec reste le multiple
    // STRICT de la mesure (l'appelant décide de recopier ou non).
    return { periodSec, bars, mode: 'exact', deltaSec: 0 };
  }
  return { periodSec, bars, mode: deltaSec > 0 ? 'cut' : 'pad', deltaSec };
}

/**
 * SYNCHRONISATION DU DÉPART DU MORCEAU sur le clic du métronome (REC audio).
 *
 * ⚠️ Le métronome sort par **PyAudio/PipeWire** (script `metro1.2.py`, côté
 * serveur) et le morceau par **Web Audio** (navigateur) : deux chemins audio,
 * donc deux latences de sortie. Le décompte, lui, est demandé à une date
 * ABSOLUE (`start_epoch_ms`) : le premier clic tombe sur la grille au ms près.
 *
 * Le départ du morceau ne doit donc PAS passer par un `setTimeout` (il dérive
 * de plusieurs ms, davantage sous charge) : on calcule l'instant ABSOLU du
 * temps 1 et le moteur PLANIFIE son départ sur l'horloge audio
 * (`playBufferFrom(…, delaySec)`), ce qui est échantillon-précis.
 *
 * Si un décalage CONSTANT subsiste (différence des latences de sortie des deux
 * chemins), il se corrige avec `REC_METRO_COMP_MS` — une seule valeur, à
 * calibrer à l'oreille (avancer le morceau = valeur positive).
 */

/** Compensation constante du départ du morceau, en ms (0 = aucune).
 *  Positif = le morceau démarre plus TÔT (on avance la musique vers le clic). */
export const REC_METRO_COMP_MS = 0;

/**
 * Délai (ms) avant lequel le morceau doit être ENTENDU pour tomber sur
 * `echeanceEpochMs` (instant absolu du temps 1). Jamais négatif : si
 * l'échéance est passée, le moteur démarre au plus tôt (0).
 */
export function delaiDepartMs(
  echeanceEpochMs: number,
  nowMs: number = Date.now(),
  compMs: number = REC_METRO_COMP_MS,
): number {
  return Math.max(0, echeanceEpochMs - nowMs - compMs);
}

/**
 * Instant ABSOLU (horloge `performance.now()`, même horloge que les tampons de
 * l'enregistreur) visé pour le temps 1 — c'est LUI qu'on pose comme ancre du
 * clip : la prise démarre donc exactement quand le morceau est émis, au lieu
 * d'attendre un sondage.
 */
export function cibleWallMs(
  echeanceEpochMs: number,
  perfNowMs: number,
  nowMs: number = Date.now(),
  compMs: number = REC_METRO_COMP_MS,
): number {
  return perfNowMs + delaiDepartMs(echeanceEpochMs, nowMs, compMs);
}

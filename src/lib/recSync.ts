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
 *
 * ⚠️ NE PAS CONFONDRE avec la « Latence » affichée dans le transport : celle-ci
 * compense la latence d'ENTRÉE (le signal du piano/micro arrive en retard au
 * navigateur) et sert à POSER le clip sur la grille. Ici c'est la SORTIE
 * (métronome PyAudio ↔ morceau Web Audio) : autre chemin, autre valeur.
 *
 * Piste d'amélioration (non appliquée) : l'ancre du clip vise l'instant
 * d'ÉMISSION ; l'instant ENTENDU vaut `émission + ctx.outputLatency` (~35 ms en
 * Chrome sur ce poste). Le corriger décalerait toutes les prises et
 * invaliderait la « Latence » d'entrée calibrée à l'œil — à décider avec Eric.
 */

/**
 * Compensation du départ du morceau par rapport au clic, en ms.
 *  Positif = le morceau démarre plus TÔT (on avance la musique vers le clic).
 *
 * ⚠️ C'est une propriété du MATÉRIEL : le métronome sort par PyAudio/PipeWire,
 * le morceau par Web Audio → deux chemins, deux latences de sortie. La valeur
 * dépend donc de la sortie choisie (casque, piano, dongle USB).
 *
 * Réglable par l'utilisateur dans le panneau du métronome (préférence locale) :
 * c'est la seule façon FIABLE de la régler (une mesure au micro est trop
 * imprécise : attaque du morceau douce, ∓30 ms). Défaut ci-dessous = 0.
 */
export const REC_METRO_COMP_MS = 0;

/** Clé de la préférence locale du décalage REC (ms). */
export const REC_COMP_KEY = 'chordzic_rec_comp_ms';

/** Clé du décalage de LECTURE (ms) — métronome pendant ▶ Play.
 *  ⚠️ RÉGLAGE SÉPARÉ de celui du REC : en lecture l'alignement s'appuie sur la
 *  POSITION DU MOTEUR (`getPianoRollPositionRaw`), en REC sur une échéance
 *  absolue — les deux chemins n'ont donc pas le même biais (mesuré à l'oreille
 *  par Eric : REC parfait à +65 ms, LECTURE en retard d'environ 200 ms). */
export const LECTURE_COMP_KEY = 'chordzic_lecture_comp_ms';

/** Bornes du décalage réglable (± 200 ms : au-delà, c'est un autre problème). */
export const REC_COMP_MIN = -200;
export const REC_COMP_MAX = 200;

/** Décalage RÉGLÉ par l'utilisateur (0 si non réglé / illisible), borné. */
export function lireCompMs(): number {
  try {
    const v = parseInt(localStorage.getItem(REC_COMP_KEY) || '', 10);
    if (!Number.isFinite(v)) return REC_METRO_COMP_MS;
    return Math.max(REC_COMP_MIN, Math.min(REC_COMP_MAX, v));
  } catch {
    return REC_METRO_COMP_MS;
  }
}

/** Mémorise le décalage réglé par l'utilisateur (borné). */
export function ecrireCompMs(ms: number): void {
  ecrirePrefComp(REC_COMP_KEY, ms);
}

/** Décalage RÉGLÉ pour la LECTURE.
 *  ⚠️ Par défaut : on REPREND le réglage du REC — mêmes deux chemins audio
 *  (métronome PyAudio ↔ morceau Web Audio), donc le même ordre de grandeur ;
 *  l'utilisateur peut toujours le régler séparément s'il en a besoin. */
export function lireCompLectureMs(): number {
  try {
    const brut = localStorage.getItem(LECTURE_COMP_KEY);
    if (brut === null) return lireCompMs();
    return lirePrefComp(LECTURE_COMP_KEY);
  } catch {
    return lireCompMs();
  }
}

/** Mémorise le décalage de LECTURE (borné). */
export function ecrireCompLectureMs(ms: number): void {
  ecrirePrefComp(LECTURE_COMP_KEY, ms);
}

/** Lecture d'une préférence de décalage (défaut = `REC_METRO_COMP_MS`, bornée). */
function lirePrefComp(cle: string): number {
  try {
    const v = parseInt(localStorage.getItem(cle) || '', 10);
    if (!Number.isFinite(v)) return REC_METRO_COMP_MS;
    return Math.max(REC_COMP_MIN, Math.min(REC_COMP_MAX, v));
  } catch {
    return REC_METRO_COMP_MS;
  }
}

/** Écriture d'une préférence de décalage (bornée). */
function ecrirePrefComp(cle: string, ms: number): void {
  try {
    const v = Math.max(REC_COMP_MIN, Math.min(REC_COMP_MAX, Math.round(ms)));
    localStorage.setItem(cle, String(v));
  } catch {
    /* stockage indisponible : le réglage ne vaut que pour la session */
  }
}

/**
 * Délai (ms) avant lequel le morceau doit être ENTENDU pour tomber sur
 * `echeanceEpochMs` (instant absolu du temps 1). Jamais négatif : si
 * l'échéance est passée, le moteur démarre au plus tôt (0).
 */
export function delaiDepartMs(
  echeanceEpochMs: number,
  nowMs: number = Date.now(),
  compMs: number = lireCompMs(),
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
  compMs: number = lireCompMs(),
): number {
  return perfNowMs + delaiDepartMs(echeanceEpochMs, nowMs, compMs);
}

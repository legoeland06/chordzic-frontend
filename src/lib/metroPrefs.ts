/**
 * Métronome externe (script `metro1.2.py`) — préférences partagées et
 * pilotage depuis les flux d'ENREGISTREMENT.
 *
 * • Le bouton « Métronome » du transport et les REC (MIDI + audio) utilisent
 *   LES MÊMES préférences (sortie, volume, fenêtre), mémorisées en
 *   localStorage → ce que tu règles dans le bouton s'applique au décompte.
 * • Pour un REC, le premier clic est demandé à une date ABSOLUE
 *   (`start_epoch_ms`) : le script attend cette date (précision ~1 ms), donc
 *   le décompte tombe pile sur la grille du morceau même si le démarrage du
 *   process a pris du temps. Le métronome continue pendant toute la prise et
 *   s'arrête avec elle (`rec: true`).
 */
import { backendUrl } from './chordUtils';
import { lireCompLectureMs } from './recSync';

const API_BASE = backendUrl();

export const METRO_VISUAL_KEY = 'metro_visual';
export const METRO_SINK_KEY = 'metro_sink';
export const METRO_VOLUME_KEY = 'metro_volume';

/** Temps de démarrage du script (python + PyAudio ≈ 150-300 ms) → pré-roll. */
export const METRO_PREROLL_MS = 900;
/** Décompte d'enregistrement : 4 temps (une mesure 4/4), comme le clic interne. */
export const METRO_COUNT_IN_BEATS = 4;

export type MetroPrefs = { visual: boolean; sink: string; volume: number };

/** Lecture localStorage tolérante (tests / environnement sans stockage). */
export function lirePref(cle: string): string | null {
  try {
    return localStorage.getItem(cle);
  } catch {
    return null;
  }
}

export function ecrirePref(cle: string, valeur: string) {
  try {
    localStorage.setItem(cle, valeur);
  } catch {
    /* stockage indisponible : la préférence ne vaut que pour la session */
  }
}

/** Préférences du métronome (sortie, volume, fenêtre). */
export function metroPrefs(): MetroPrefs {
  const v = parseInt(lirePref(METRO_VOLUME_KEY) || '100', 10);
  return {
    visual: lirePref(METRO_VISUAL_KEY) !== 'no',
    sink: lirePref(METRO_SINK_KEY) || '',
    volume: Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 100,
  };
}

/** Payload `metro_rec` attendu par le serveur (décompte + clic de prise). */
export function metroRecPayload(
  over: Partial<MetroPrefs> = {},
  prerollMs = METRO_PREROLL_MS,
): { sink: string; volume: number; visual: boolean; preroll_ms: number } {
  const p = { ...metroPrefs(), ...over };
  return { sink: p.sink, volume: p.volume, visual: p.visual, preroll_ms: prerollMs };
}

/**
 * Démarre le métronome externe (sans « REC ») : pour un DÉCOMPTE d'enregistrement
 * (`rec: true` — il s'arrête avec la prise) ou pour une LECTURE (`rec: false`).
 * Renvoie false si le serveur refuse.
 */
export async function demarrerMetro(opts: {
  tempo: number;
  sig: string;
  targetEpochMs: number;
  rec: boolean;
  prefs?: Partial<MetroPrefs>;
}): Promise<boolean> {
  const p = { ...metroPrefs(), ...opts.prefs };
  try {
    const r = await fetch(`${API_BASE}/metro-start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bpm: opts.tempo,
        signature: opts.sig,
        visual: p.visual,
        sink: p.sink,
        volume: p.volume,
        start_epoch_ms: Math.round(opts.targetEpochMs),
        rec: opts.rec,
      }),
    });
    return r.ok;
  } catch {
    return false;
  }
}

/**
 * Lance le métronome pour un enregistrement : le PREMIER clic doit tomber à
 * `targetEpochMs` (ms Unix). Le métronome est marqué « REC » (il s'arrête avec
 * la session). Renvoie false si le serveur refuse (le REC continue alors avec
 * le clic interne en repli).
 */
export async function startMetroRec(opts: {
  tempo: number;
  sig: string;
  targetEpochMs: number;
  prefs?: Partial<MetroPrefs>;
}): Promise<boolean> {
  return demarrerMetro({ ...opts, rec: true });
}

/** Arrête le métronome (fin de prise). Sans effet s'il n'y en a pas. */
export async function stopMetroRec(): Promise<void> {
  try {
    await fetch(`${API_BASE}/metro-stop`, { method: 'POST' });
  } catch {
    /* backend injoignable : rien à faire */
  }
}

// ─── Métronome de LECTURE (▶ Play) ──────────────────────────────────────

/**
 * Époque du PREMIER clic pour une LECTURE : le premier temps (multiple du
 * battement) qui laisse au script le temps de démarrer (pré-roll) — ainsi le
 * clic tombe PILE sur la grille du morceau, jamais « entre deux temps ».
 * Pur → testable.
 */
export function premierClicLectureMs(
  posEpochMs: number,
  tempo: number,
  compMs = 0,
  posBeats = 0,
  beatsParMesure = 4,
): number {
  const beat = 60000 / Math.max(40, tempo);
  const bpb = Math.max(1, Math.round(beatsParMesure) || 4);
  // ⚠️ Le PREMIER clic du métronome est ACCENTUÉ (c'est le temps 1 de « sa »
  // mesure) : il doit donc tomber sur un DÉBUT DE MESURE du morceau — sinon les
  // accents tombent n'importe où (bug vécu : accent sur le 4e temps !) et un
  // réglage en ms ne peut rien corriger. On vise le prochain début de mesure qui
  // laisse au script le temps de démarrer (pré-roll).
  const cible = Math.ceil((posBeats + METRO_PREROLL_MS / beat) / bpb) * bpb;
  return Math.round(posEpochMs + (cible - posBeats) * beat - compMs);
}

/** Nombre de temps par mesure d'une signature « 4/4 » (numérateur), défaut 4. */
export function beatsParMesureDe(sig: string): number {
  const n = parseInt((sig || '4/4').split('/')[0] || '4', 10);
  return Number.isFinite(n) && n > 0 ? n : 4;
}

/** Un métronome de LECTURE tourne-t-il (démarré par ▶ Play) ? */
let metroLecture = false;
export function metroLectureActif(): boolean {
  return metroLecture;
}

/** Clé du préférence « Décompte d'une mesure au Play » (métronome de lecture). */
export const DECOMPTE_PLAY_KEY = 'chordz…y';

/** Le décompte au Play est-il activé ? (défaut : NON — le morceau part tout de suite). */
export function lireDecomptePlay(): boolean {
  try {
    return localStorage.getItem(DECOMPTE_PLAY_KEY) === 'yes';
  } catch {
    return false;
  }
}

/** Active/désactive le décompte d'une mesure au ▶ Play. */
export function ecrireDecomptePlay(on: boolean): void {
  try {
    if (on) localStorage.setItem(DECOMPTE_PLAY_KEY, 'yes');
    else localStorage.removeItem(DECOMPTE_PLAY_KEY);
  } catch {
    /* stockage indisponible : le réglage ne vaut que pour la session */
  }
}

/**
 * Instant (ms Unix) du DÉPART DU MORCEAU quand on fait un décompte d'UNE MESURE
 * au Play : le métronome clique sa mesure (1er clic à `premierClicMs`), le
 * morceau démarre une mesure plus tard — c'est alors le temps 1 de la mesure 1 du
 * morceau, et la grille du clic coïncide avec celle du morceau (le clic est
 * entendu une mesure avant). Pur → testable.
 */
export function departMusiqueApresDecompteMs(
  premierClicMs: number,
  tempo: number,
  beatsParMesure = 4,
  compMs = 0,
): number {
  const beat = 60000 / Math.max(40, tempo);
  return Math.round(premierClicMs + Math.max(1, Math.round(beatsParMesure) || 4) * beat - compMs);
}

/**
 * Démarre le métronome pour un DÉCOMPTE DE LECTURE (une mesure de clic avant le
 * morceau) : le 1er clic tombe à `premierClicMs` (échéance absolue).
 */
export async function startMetroDecomptePlay(
  tempo: number,
  sig: string,
  premierClicMs: number,
): Promise<boolean> {
  metroLecture = await demarrerMetro({ tempo, sig, targetEpochMs: premierClicMs, rec: false });
  return metroLecture;
}

/**
 * Démarre le métronome de LECTURE, aligné sur la grille (durée du morceau) : le
 * 1er clic arrive au premier temps « atteignable » (> pré-roll), puis le clic
 * continue pendant toute la lecture. Arrêt par `stopMetroLecture` (Stop, Pause,
 * fin du morceau).
 *
 * ⚠️ Il y a UN SEUL métronome côté serveur : ne jamais démarrer celui-ci
 * pendant un enregistrement (le décompte a le sien).
 */
export async function startMetroLecture(
  tempo: number,
  sig: string,
  posBeats: number,
  posEpochMs: number = Date.now(),
): Promise<void> {
  const cible = premierClicLectureMs(
    posEpochMs, tempo, lireCompLectureMs(), posBeats, beatsParMesureDe(sig),
  );
  metroLecture = await demarrerMetro({ tempo, sig, targetEpochMs: cible, rec: false });
  if (metroLecture) {
    window.__audioDbg?.(`métronome de LECTURE : 1er clic dans ${cible - Date.now()} ms`);
  }
}

/** Arrête le métronome de LECTURE (sans effet s'il ne tourne pas). */
export async function stopMetroLecture(): Promise<void> {
  if (!metroLecture) return;
  metroLecture = false;
  await stopMetroRec();
}

/** Époque (ms Unix) du premier clic à partir de « maintenant + pré-roll ». */
export function epochPourDecompte(prerollMs = METRO_PREROLL_MS, nowMs = Date.now()): number {
  return Math.round(nowMs + prerollMs);
}

/**
 * Époque du premier clic déduite d'une horloge audio (Web Audio) : l'app
 * planifie ses clics dans `ctx.currentTime`, il faut donc convertir
 * (maintenant + délai) en heure absolue. L'écart entre l'horloge audio et
 * l'horloge système est mesuré À L'INSTANT (stable ensuite).
 */
export function epochDepuisHorlogeAudio(
  ctx: { currentTime: number },
  delaiSec: number,
  nowMs = Date.now(),
): number {
  return Math.round(nowMs + delaiSec * 1000);
}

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
  // ⚠️ JAMAIS de fenêtre pour une PRISE : la fenêtre pygame du script volait
  // le focus et n'apportait rien pendant l'enregistrement (demande Eric
  // 27/10). La fenêtre reste réservée au bouton métronome du transport.
  return demarrerMetro({ ...opts, rec: true, prefs: { ...opts.prefs, visual: false } });
}

/** Arrête le métronome (fin de prise). Sans effet s'il n'y en a pas. */
export async function stopMetroRec(): Promise<void> {
  try {
    await fetch(`${API_BASE}/metro-stop`, { method: 'POST' });
  } catch {
    /* backend injoignable : rien à faire */
  }
}

// ─── MÉTRONOME DE LECTURE : déclenché PAR L'UTILISATEUR ────────────────────
//
// Historique : le métronome était lancé AUTOMATIQUEMENT au ▶ Play (et à chaque
// scrub), ce qui n'a jamais été fiable — le morceau peut démarrer sur un RENDU
// (1-3 s de retard) ou sur un cache, et le script met ~1 s à ouvrir sa sortie :
// la grille du clic finissait décalée d'un nombre entier de temps.
//
// Depuis le 26/09/2026, la règle est : **c'est l'utilisateur qui déclenche le
// métronome** (bouton « Métronome » du transport, à l'arrêt comme en lecture).
// La seule contrainte tenue par l'app : son PREMIER clic est son temps FORT
// (l'accent) → il doit tomber sur le **temps 1 d'une mesure** du morceau. On le
// pose donc sur le prochain temps 1 (voir `premierClicLectureMs`), en tenant
// compte du décalage de LECTURE réglé dans le panneau du métronome.

/**
 * Époque du PREMIER clic quand on lance le métronome PENDANT la lecture : le
 * prochain DÉBUT DE MESURE du morceau qui laisse au script le temps de démarrer
 * (pré-roll) — le temps fort du clic tombe donc PILE sur le temps 1, jamais
 * « entre deux temps ». `compMs` = décalage de LECTURE (positif = clic plus tôt,
 * il compense le fait que le chemin audio du clic est plus lent que celui du
 * morceau). Pur → testable.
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

/**
 * Démarre le métronome À LA DEMANDE pendant la lecture : son premier clic (le
 * temps fort) est posé sur le prochain temps 1 de la mesure du morceau.
 * `posBeats`/`posEpochMs` = position de lecture et instant correspondant (lus
 * dans le MÊME geste utilisateur). Renvoie false si le serveur refuse.
 */
export async function startMetroLigneLecture(
  tempo: number,
  sig: string,
  posBeats: number,
  posEpochMs: number,
  prefs: Partial<MetroPrefs> = {},
): Promise<boolean> {
  const cible = premierClicLectureMs(
    posEpochMs, tempo, lireCompLectureMs(), posBeats, beatsParMesureDe(sig),
  );
  return demarrerMetro({ tempo, sig, targetEpochMs: cible, rec: false, prefs });
}

// ─── Décomptes d'ENREGISTREMENT (le métronome est lancé côté serveur) ───────

/**
 * Époque (ms Unix) du premier clic à partir de « maintenant + pré-roll ».
 */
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

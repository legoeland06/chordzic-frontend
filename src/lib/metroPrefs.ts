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
        rec: true,
      }),
    });
    return r.ok;
  } catch {
    return false;
  }
}

/** Arrête le métronome (fin de prise). Sans effet s'il n'y en a pas. */
export async function stopMetroRec(): Promise<void> {
  try {
    await fetch(`${API_BASE}/metro-stop`, { method: 'POST' });
  } catch {
    /* backend injoignable : rien à faire */
  }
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

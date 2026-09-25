/**
 * AUTO-CALIBRATION du décalage métronome ↔ navigateur (bouton « Calibrer »).
 *
 * Le clic du métronome sort par **PyAudio/PipeWire** (script serveur) et le
 * morceau par **Web Audio** (navigateur) : deux chemins, deux latences. Chrome
 * annonce `ctx.outputLatency = 32 ms` alors que le chemin réel est ≈ 100 ms
 * (mesuré) → une valeur « déclarée » serait PIRE que le réglage à l'oreille.
 *
 * La seule mesure fiable est ACOUSTIQUE, et c'est le principe retenu :
 *   1. l'app demande UN clic au métronome à une échéance absolue connue ;
 *   2. l'app émet SON PROPRE burst 4 kHz à une autre échéance connue (le clic
 *      vient de l'app : la politique autoplay de Chrome bloque un son injecté) ;
 *   3. le serveur capture le MONITOR de la sortie pendant les deux sons et
 *      mesure leurs arrivées → `comp = (arrivée_web − échéance_web)`
 *      `− (arrivée_metro − échéance_metro)` (le « const » de la capture
 *      s'annule).
 *
 * Signe de `comp` : > 0 = le chemin du navigateur est plus LENT → le morceau
 * doit démarrer plus tôt. C'est la convention du champ « Décalage REC » ; le
 * champ « Décalage LECTURE » a la convention INVERSE (il avance le clic) → on
 * y écrit `−comp` (mesuré à l'oreille par Eric : REC +65 / LECTURE −65).
 *
 * ⚠️ La calibration suppose que le clic du métronome et celui de l'app sortent
 * par LA MÊME sortie (sinon une seule capture ne peut pas comparer les deux).
 * On tente donc de router le clic de l'app vers la sortie choisie
 * (`AudioContext.setSinkId`) ; sans ce réglage, le navigateur reste sur la
 * sortie par défaut → calibrer avec « Sortie : défaut » est le plus sûr.
 */
import { backendUrl } from './chordUtils';
import { ecrireCompLectureMs, ecrireCompMs } from './recSync';

const API_BASE = backendUrl();

/** Fréquence du clic de calibration (Hz) — hors des harmoniques du clic métro. */
export const CLIC_CALIB_HZ = 4000;
/** Durée du clic de calibration (s). */
export const CLIC_CALIB_DUREE_S = 0.05;
/** Amplitude du clic de calibration (0-1) : bien au-dessus du bruit de fond. */
export const CLIC_CALIB_GAIN = 0.9;
/** Horizon avant le premier clic du métronome (ms) — le script démarre en
 *  ~300 ms ; le serveur exige ≥ 1200 ms (il refuse en dessous). */
export const CALIB_HORIZON_MS = 2000;
/** Écart entre le clic du métronome et celui de l'app (ms) — les deux sons
 *  doivent être nets et séparés dans la capture (le serveur exige ≥ 1200 ms). */
export const CALIB_ECART_MS = 1200;

export type CalibResultat = {
  ok: boolean;
  comp_ms?: number;
  arrivee_metro_ms?: number;
  arrivee_web_ms?: number;
  pic_metro?: number;
  pic_web?: number;
  /** Fiabilité de la mesure : « haute » (train de clics régulier), « moyenne »
   *  (train court ou résidus plus larges), « faible » (à NE PAS appliquer). */
  confiance?: 'haute' | 'moyenne' | 'faible' | string;
  /** Nombre de clics du métronome détectés (preuve que le train est réel). */
  clics_metro?: number;
  /** Espacement réel mesuré entre clics (ms) vs attendu 60000/tempo. */
  espacement_ms?: number;
  ecart_espacement_ms?: number;
  /** Résidu maximal de l'ajustement du train de clics (ms). */
  residu_max_ms?: number;
  /** Valeurs écrites dans les deux champs quand la mesure a réussi. */
  rec?: number;
  lecture?: number;
  erreur?: string | null;
};

/** Échéances de la calibration : métronome puis navigateur. PUR → testable. */
export function epochsCalib(
  nowMs: number,
  horizonMs = CALIB_HORIZON_MS,
  ecartMs = CALIB_ECART_MS,
): { metroEpochMs: number; webEpochMs: number } {
  const metroEpochMs = Math.round(nowMs + Math.max(1200, horizonMs));
  return { metroEpochMs, webEpochMs: metroEpochMs + Math.max(1200, ecartMs) };
}

/** Contexte audio de calibration (créé à la demande, réutilisé ensuite). */
let contexte: AudioContext | null = null;

function contexteAudio(): AudioContext | null {
  try {
    if (!contexte || contexte.state === 'closed') {
      const AC = window.AudioContext;
      if (!AC) return null;
      contexte = new AC();
    }
    if (contexte.state === 'suspended') void contexte.resume();
    return contexte;
  } catch {
    return null;
  }
}

/**
 * Émet le clic de calibration (burst 4 kHz) à une date ABSOLUE : la
 * planification passe par l'horloge audio (échantillon-précis), pas par un
 * setTimeout. Renvoie le délai (ms) avant l'émission, ou lève une erreur si le
 * navigateur ne peut pas émettre.
 */
export function jouerClicCalib(epochMs: number, ctx: AudioContext | null = contexteAudio()): number {
  if (!ctx) throw new Error("le navigateur ne peut pas émettre le clic de calibration (AudioContext indisponible)");
  const delai = Math.max(0, (epochMs - Date.now()) / 1000);
  const t = ctx.currentTime + delai;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.value = CLIC_CALIB_HZ;
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(CLIC_CALIB_GAIN, t + 0.002);
  gain.gain.setValueAtTime(CLIC_CALIB_GAIN, t + CLIC_CALIB_DUREE_S - 0.005);
  gain.gain.linearRampToValueAtTime(0, t + CLIC_CALIB_DUREE_S);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + CLIC_CALIB_DUREE_S + 0.01);
  return Math.round(delai * 1000);
}

/**
 * Applique le décalage mesuré aux DEUX champs : REC = `comp`, LECTURE = `−comp`
 * (conventions opposées). Renvoie les valeurs écrites. PUR → testable si on
 * injecte les écritures.
 */
export function appliquerCalib(
  compMs: number,
  ecrireRec: (ms: number) => void = ecrireCompMs,
  ecrireLecture: (ms: number) => void = ecrireCompLectureMs,
): { rec: number; lecture: number } {
  const borne = (v: number) => Math.max(-200, Math.min(200, Math.round(v) || 0));
  const rec = borne(compMs);
  const lecture = borne(-compMs);
  ecrireRec(rec);
  ecrireLecture(lecture);
  return { rec, lecture };
}

/** Route le clic de calibration vers une sortie PRÉCISE (si Chrome l'accepte). */
async function routerSortie(ctx: AudioContext, sink?: string): Promise<boolean> {
  if (!sink) return true; // défaut : le navigateur y est déjà
  const setId = (ctx as unknown as { setSinkId?: (id: string) => Promise<void> }).setSinkId;
  if (!setId) return false;
  try {
    await setId.call(ctx, sink);
    return true;
  } catch {
    return false;
  }
}

/**
 * Déroule une calibration complète : planifie le clic de l'app, demande au
 * serveur de capturer (métronome + clic app), puis applique le décalage mesuré.
 *
 * ⚠️ Le clic est planifié AVANT la requête : celle-ci est BLOQUANTE côté
 * serveur (elle dure toute la capture, 2-5 s).
 */
export async function calibrerMetro(opts: {
  tempo: number;
  sig: string;
  sink?: string;
  volume?: number;
  jouer?: (epochMs: number) => number;
  fetchImpl?: typeof fetch;
  appliquer?: (compMs: number) => { rec: number; lecture: number };
  now?: () => number;
}): Promise<CalibResultat> {
  const now = opts.now ?? (() => Date.now());
  const f = opts.fetchImpl ?? fetch;
  const { metroEpochMs, webEpochMs } = epochsCalib(now());
  const ctx = contexteAudio();
  const jouer = opts.jouer ?? ((ms: number) => jouerClicCalib(ms, ctx));
  try {
    if (ctx && opts.sink) await routerSortie(ctx, opts.sink);
    jouer(webEpochMs);
  } catch (e) {
    return { ok: false, erreur: e instanceof Error ? e.message : String(e) };
  }
  try {
    const r = await f(`${API_BASE}/metro-calibrate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bpm: opts.tempo,
        signature: opts.sig,
        sink: opts.sink ?? '',
        volume: opts.volume ?? 80,
        metro_epoch_ms: metroEpochMs,
        web_epoch_ms: webEpochMs,
      }),
    });
    const d = (await r.json().catch(() => ({}))) as CalibResultat & { error?: string };
    if (!r.ok) return { ok: false, erreur: d?.error || `Erreur ${r.status}` };
    if (!d.ok) return { ok: false, confiance: d?.confiance, erreur: d?.erreur || 'mesure impossible' };
    // 🚧 Garde-fou : une mesure « faible » (train de clics non validé, pics
    // noyés dans le bruit) n'est PAS appliquée — mieux vaut ne rien changer que
    // d'écrire un décalage faux (mesures instables vues : 94 … 122 ms).
    if (d.confiance === 'faible') {
      return {
        ...d,
        ok: false,
        erreur:
          d.erreur ||
          'mesure peu fiable (clics du métronome non validés) — réessaie, ou règle à la main',
      };
    }
    const applique = (opts.appliquer ?? appliquerCalib)(d.comp_ms ?? 0);
    return { ...d, ...applique };
  } catch (e) {
    return { ok: false, erreur: e instanceof Error ? e.message : String(e) };
  }
}

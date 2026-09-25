/**
 * Bouton MÉTRONOME — lance le métronome standalone d'Eric (`metro1.2.py`) sur
 * le TEMPO et la SIGNATURE du morceau, avec le VOLUME et la SORTIE AUDIO
 * choisis ; re-cliquer l'arrête.
 *
 * Le script tourne côté SERVEUR (routes /metro-start|stop|state|devices) :
 * c'est un programme audio INDÉPENDANT, sans synchro avec l'horloge du morceau
 * — pour la piste de clic calée sur le rendu, c'est le panneau « Piste de clic »
 * (ClickControl).
 *
 * - Case « fenêtre » : visualiseur du script (compteur de mesures).
 * - Sélecteur « sortie » : sinks PipeWire (piano, casque…) ou « défaut système ».
 * - Champ numérique « volume » : 0-100 %.
 * Ces trois réglages sont mémorisés (localStorage) et appliqués AU LANCEMENT
 * (le script ne les change pas à chaud) → ils sont désactivés pendant la marche.
 */
import { Metronome, Square, Target } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { backendUrl } from '../lib/chordUtils';
import { METRO_SINK_KEY, METRO_VISUAL_KEY, METRO_VOLUME_KEY } from '../lib/metroPrefs';
import { ecrireCompLectureMs, ecrireCompMs, lireCompLectureMs, lireCompMs } from '../lib/recSync';
import { startMetroLigneLecture } from '../lib/metroPrefs';
import { calibrerMetro } from '../lib/metroCalib';

const API_BASE = backendUrl();
/** Préférences locales (mémorisées entre deux sessions) — partagées avec les
 * décomptes d'enregistrement (voir lib/metroPrefs.ts). */
const VISUAL_KEY = METRO_VISUAL_KEY;
const SINK_KEY = METRO_SINK_KEY;
const VOLUME_KEY = METRO_VOLUME_KEY;
/** Période de surveillance quand le métronome tourne (ms). */
const POLL_MS = 3000;

type Props = {
  tempo: number;
  sig: string;
  /** Position de lecture (temps + instant) si le morceau JOUE — sert à poser le
   *  PREMIER clic du métronome sur le prochain temps 1 de la mesure. Absente ou
   *  null = morceau à l'arrêt → clic immédiat. */
  position?: () => { beats: number; epochMs: number } | null;
};

type Sink = { id: number; name: string; label: string };

type MetroInfo = {
  running: boolean;
  pid?: number | null;
  bpm?: number | null;
  sig?: string | null;
  visual?: boolean;
};

/** Lecture localStorage tolérante (mode test/node). */
function prefs(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function setPref(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* stockage indisponible : la préférence ne vaut que pour la session */
  }
}

/**
 * Tempo affiché dans l'info-bulle : « 120 » (entier) ou « 92.5 » — même
 * formatage que le script (format_bpm côté serveur).
 */
function bpmLabel(tempo: number): string {
  return Number.isInteger(tempo) ? tempo.toFixed(0) : String(tempo);
}

export default function MetroButton({ tempo, sig, position }: Props) {
  const [running, setRunning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sinks, setSinks] = useState<Sink[]>([]);
  const [visual, setVisual] = useState(() => prefs(VISUAL_KEY) !== 'no');
  const [sink, setSink] = useState(() => prefs(SINK_KEY) || '');
  const [volume, setVolume] = useState(() => {
    const v = parseInt(prefs(VOLUME_KEY) || '100', 10);
    return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 100;
  });
  /** Décalage REC (ms) : le morceau vs le clic du métronome. Dépend de la
   *  SORTIE (deux chemins audio : PyAudio ↔ Web Audio) → réglé à l'oreille. */
  const [recComp, setRecComp] = useState(() => lireCompMs());
  const changeRecComp = (ms: number) => {
    const v = Math.max(-200, Math.min(200, Math.round(ms) || 0));
    setRecComp(v);
    ecrireCompMs(v);
  };
  /** Décalage du clic en LECTURE (▶ Play) — réglage SÉPARÉ du REC : l'alignement
   *  s'appuie sur la position du moteur, donc le biais n'est pas le même. */
  const [lectureComp, setLectureComp] = useState(() => lireCompLectureMs());
  const changeLectureComp = (ms: number) => {
    const v = Math.max(-200, Math.min(200, Math.round(ms) || 0));
    setLectureComp(v);
    ecrireCompLectureMs(v);
  };
  /** Auto-calibration acoustique (« Calibrer ») : mesure le décalage réel entre
   *  le chemin du métronome et celui du navigateur, puis remplit les DEUX champs. */
  const [calibBusy, setCalibBusy] = useState(false);
  const [calibMsg, setCalibMsg] = useState<string | null>(null);
  const [calibErr, setCalibErr] = useState<string | null>(null);

  /** Lance la calibration : l'app émet son clic 4 kHz à une échéance connue, le
   *  serveur fait cliquer le métronome et capture les deux sons, puis renvoie
   *  l'écart mesuré (les deux champs sont renseignés automatiquement). */
  const calibrer = () => {
    setCalibBusy(true);
    setCalibErr(null);
    setCalibMsg('mesure en cours… (quelques secondes)');
    calibrerMetro({ tempo, sig, sink, volume })
      .then((r) => {
        if (!r.ok) {
          setCalibErr(r.erreur || 'mesure impossible');
          setCalibMsg(null);
          return;
        }
        // calibrerMetro a écrit les deux champs → on relit pour rafraîchir l'UI.
        setRecComp(lireCompMs());
        setLectureComp(lireCompLectureMs());
        const fiab = r.confiance === 'moyenne' ? ' · fiabilité moyenne' : '';
        setCalibMsg(
          `écart mesuré : ${(r.comp_ms ?? 0) >= 0 ? '+' : ''}${r.comp_ms ?? 0} ms` +
            ` (${r.clics_metro ?? '?'} clics valides${fiab})` +
            ` → REC ${lireCompMs()} / LECTURE ${lireCompLectureMs()} ms`,
        );
      })
      .catch((e: unknown) => setCalibErr(e instanceof Error ? e.message : String(e)))
      .finally(() => setCalibBusy(false));
  };
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  /** Relit l'état côté serveur (un métronome peut aussi avoir été lancé au
   * clavier, ou s'être arrêté tout seul : fenêtre fermée, Ctrl+C, crash). */
  const refresh = useCallback(() => {
    fetch(`${API_BASE}/metro-state`)
      .then((r) => r.json())
      .then((d: MetroInfo) => setRunning(!!d.running))
      .catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Sorties audio proposées (sinks PipeWire : piano, casque…).
  useEffect(() => {
    fetch(`${API_BASE}/metro-devices`)
      .then((r) => r.json())
      .then((d: { sinks?: Sink[] }) => setSinks(Array.isArray(d.sinks) ? d.sinks : []))
      .catch(() => setSinks([]));
  }, []);

  // Surveillance pendant la marche (le script peut mourir seul).
  useEffect(() => {
    if (timer.current) {
      clearInterval(timer.current);
      timer.current = null;
    }
    if (running) timer.current = setInterval(refresh, POLL_MS);
    return () => {
      if (timer.current) {
        clearInterval(timer.current);
        timer.current = null;
      }
    };
  }, [running, refresh]);

  const toggleVisual = (v: boolean) => {
    setVisual(v);
    setPref(VISUAL_KEY, v ? 'yes' : 'no');
  };
  const changeSink = (v: string) => {
    setSink(v);
    setPref(SINK_KEY, v);
  };
  const changeVolume = (v: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(v)));
    setVolume(clamped);
    setPref(VOLUME_KEY, String(clamped));
  };

  const start = () => {
    setBusy(true);
    setErr(null);
    // 🥁 Lancé PENDANT la lecture : le premier clic du script est son temps FORT
    // (l'accent) → on le pose sur le prochain temps 1 de la mesure du morceau
    // (décalage de LECTURE appliqué) : le temps fort tombe donc sur le temps 1.
    // À l'arrêt : aucune mesure à rejoindre → clic immédiat.
    const pos = position?.() ?? null;
    const requete = pos
      ? startMetroLigneLecture(tempo, sig, pos.beats, pos.epochMs, { visual, sink, volume }).then(
          (ok) => {
            if (!ok) throw new Error('Le serveur a refusé le lancement du métronome');
            return true;
          },
        )
      : fetch(`${API_BASE}/metro-start`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bpm: tempo, signature: sig, visual, sink, volume }),
        }).then(async (r) => {
          const d = (await r.json().catch(() => ({}))) as { error?: string };
          if (!r.ok) throw new Error(d?.error || `Erreur ${r.status}`);
          return true;
        });
    requete
      .then(() => setRunning(true))
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusy(false));
  };

  const stop = () => {
    setBusy(true);
    setErr(null);
    fetch(`${API_BASE}/metro-stop`, { method: 'POST' })
      .then(async (r) => {
        const d = (await r.json().catch(() => ({}))) as { error?: string };
        if (!r.ok) throw new Error(d?.error || `Erreur ${r.status}`);
        setRunning(false);
      })
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusy(false));
  };

  const title = running
    ? `Arrêter le métronome (script metro1.2.py) — lancé à ${bpmLabel(tempo)} BPM, ${sig}`
    : `Lancer le métronome d'Eric (metro1.2.py) sur ce morceau :` +
      ` ${bpmLabel(tempo)} BPM · ${sig} · volume ${volume}%` +
      `${visual ? ' · avec fenêtre' : ' · clic seul'}` +
      ` — en lecture, son premier temps FORT est posé sur le prochain temps 1 de la mesure.`;

  const ctl =
    'bg-gray-800 text-gray-300 text-[10px] rounded-md px-1 py-1 border border-gray-700 disabled:opacity-50';

  return (
    <div className="flex flex-wrap items-center gap-1.5 max-w-full px-1 py-1 rounded-lg border border-gray-800 bg-gray-900/60">
      <button
        type="button"
        onClick={() => (running ? stop() : start())}
        disabled={busy}
        aria-label={running ? 'Arrêter le métronome' : 'Lancer le métronome'}
        aria-pressed={running}
        title={title}
        className={
          running
            ? 'flex items-center gap-1 px-2 py-1 rounded-md text-[11px] bg-amber-900/50 border border-amber-500 text-amber-200 hover:bg-amber-800/60 disabled:opacity-50 transition-colors shrink-0'
            : 'flex items-center gap-1 px-2 py-1 rounded-md text-[11px] bg-gray-800 border border-gray-700 text-gray-300 hover:text-white hover:bg-gray-700 disabled:opacity-50 transition-colors shrink-0'
        }
      >
        {running ? (
          <Square className="w-3 h-3" />
        ) : (
          <Metronome className="w-3.5 h-3.5 text-amber-400" />
        )}
        Métronome
      </button>

      {/* Sortie audio du clic (sinks PipeWire) */}
      <select
        value={sink}
        onChange={(e) => changeSink(e.target.value)}
        disabled={running}
        aria-label="Sortie du métronome"
        title={
          running
            ? 'Sortie appliquée au lancement — arrête le métronome pour la changer'
            : 'Sortie audio du clic (piano, casque…) : « défaut » suit la sortie du système'
        }
        className={`${ctl} max-w-[130px]`}
      >
        <option value="">Sortie : défaut</option>
        {sinks.map((s) => (
          <option key={s.name} value={s.name}>
            {s.label}
          </option>
        ))}
      </select>

      {/* Volume du clic (spinner) */}
      <label
        className="flex items-center gap-1 text-[10px] text-gray-400"
        title={
          running
            ? 'Volume appliqué au lancement — arrête le métronome pour le changer'
            : 'Volume du clic (0-100 %)'
        }
      >
        <input
          type="number"
          min={0}
          max={100}
          step={5}
          value={volume}
          onChange={(e) => changeVolume(Number(e.target.value))}
          disabled={running}
          aria-label="Volume du métronome"
          className={`${ctl} w-12`}
        />
        %
      </label>

      <label
        className="flex items-center gap-1 text-[10px] text-gray-400"
        title="Décalage du MORCEAU par rapport au clic pendant un enregistrement. Le métronome sort par PyAudio/PipeWire et le morceau par Web Audio : deux chemins, deux latences → le décalage dépend de la sortie choisie. Positif = le morceau démarre plus tôt (si tu l'entends EN RETARD sur le clic, augmente ; s'il est en avance, diminue). Enregistre un REC, écoute, ajuste de quelques ms."
      >
        Décalage REC
        <input
          type="number"
          min={-200}
          max={200}
          step={5}
          value={recComp}
          onChange={(e) => changeRecComp(Number(e.target.value))}
          aria-label="Décalage du morceau au REC"
          className={`${ctl} w-14`}
        />
        ms
      </label>

      <label
        className="flex items-center gap-1 text-[10px] text-gray-400"
        title="Décalage du CLIC pendant une LECTURE (▶ Play). Réglage SÉPARÉ de celui du REC : en lecture, l'alignement s'appuie sur la position du moteur, donc le biais diffère. Positif = le clic arrive plus tôt (si tu l'entends EN RETARD sur le morceau, augmente ; s'il est en avance, diminue)."
      >
        Décalage LECTURE
        <input
          type="number"
          min={-200}
          max={200}
          step={5}
          value={lectureComp}
          onChange={(e) => changeLectureComp(Number(e.target.value))}
          aria-label="Décalage du clic en lecture"
          className={`${ctl} w-14`}
        />
        ms
      </label>

      <button
        type="button"
        onClick={calibrer}
        disabled={busy || calibBusy || running}
        aria-label="Calibrer le décalage métronome"
        title={
          running
            ? 'Arrête le métronome pour calibrer (la mesure en a besoin pour cliquer)'
            : 'Auto-calibration acoustique : le métronome clique une fois et l’app émet son propre clic 4 kHz ; le serveur capture les deux sons et mesure le décalage réel des deux chemins audio → les deux champs sont renseignés. À refaire si tu changes de sortie audio. Utilise « Sortie : défaut » (le navigateur y est déjà).'
        }
        className={`${ctl} flex items-center gap-1 px-1.5 py-1 hover:text-white`}
      >
        <Target className="w-3 h-3 text-sky-400" />
        {calibBusy ? '…' : 'Calibrer'}
      </button>

      <label
        className="flex items-center gap-1 text-[10px] text-gray-400 cursor-pointer"
        title="Ouvrir la fenêtre du script au lancement (visualiseur + compteur de mesures). Décoche pour n'avoir que le clic."
      >        <input
          type="checkbox"
          checked={visual}
        aria-label="Afficher la fenêtre du métronome"
          onChange={(e) => toggleVisual(e.target.checked)}
          disabled={running}
          className="accent-amber-500"
        />
        fenêtre
      </label>

      {calibMsg && <span className="text-[10px] text-sky-300 max-w-[190px] leading-tight" title={calibMsg}>🎯 {calibMsg}</span>}
      {calibErr && (
        <span className="text-[10px] text-red-400 max-w-[190px] leading-tight" title={calibErr}>
          ⚠ calibration : {calibErr}
        </span>
      )}

      {err && (
        <span className="text-[10px] text-red-400 max-w-[140px] truncate" title={err}>
          ⚠ {err}
        </span>
      )}
    </div>
  );
}

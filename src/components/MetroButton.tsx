/**
 * Bouton MÉTRONOME — lance le métronome standalone d'Eric (`metro1.2.py`,
 * via son wrapper `tempo` : venv + priorité temps réel SCHED_FIFO) sur le
 * TEMPO et la SIGNATURE du morceau, en un clic ; re-cliquer l'arrête.
 *
 * Le script tourne côté SERVEUR (routes /metro-start|stop|state) : c'est un
 * programme audio INDÉPENDANT, sans synchro avec l'horloge du morceau — pour
 * la piste de clic du rendu (synchro parfaite), c'est le panneau
 * « Piste de clic » (ClickControl).
 *
 * Case « fenêtre » : ouvre le visualiseur du script (compteur de mesures) au
 * lancement. Préférence locale (localStorage), mémorisée.
 */
import { Metronome, Square } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { backendUrl } from '../lib/chordUtils';

const API_BASE = backendUrl();
/** Préférence locale : ouvrir la fenêtre du script ? */
const VISUAL_KEY = 'metro_visual';
/** Période de surveillance quand le métronome tourne (ms). */
const POLL_MS = 3000;

type Props = { tempo: number; sig: string };

type MetroInfo = {
  running: boolean;
  pid?: number | null;
  bpm?: number | null;
  sig?: string | null;
  visual?: boolean;
};

/**
 * Tempo affiché dans l'info-bulle : « 120 » (entier) ou « 92.5 » — même
 * formatage que le script (format_bpm côté serveur).
 */
function bpmLabel(tempo: number): string {
  return Number.isInteger(tempo) ? tempo.toFixed(0) : String(tempo);
}

export default function MetroButton({ tempo, sig }: Props) {
  const [running, setRunning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [visual, setVisual] = useState(() => {
    try {
      return localStorage.getItem(VISUAL_KEY) !== 'no';
    } catch {
      return true;
    }
  });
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
    try {
      localStorage.setItem(VISUAL_KEY, v ? 'yes' : 'no');
    } catch {
      /* stockage indisponible : la préférence ne vaut que pour la session */
    }
  };

  const start = () => {
    setBusy(true);
    setErr(null);
    fetch(`${API_BASE}/metro-start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bpm: tempo, signature: sig, visual }),
    })
      .then(async (r) => {
        const d = (await r.json().catch(() => ({}))) as { error?: string };
        if (!r.ok) throw new Error(d?.error || `Erreur ${r.status}`);
        setRunning(true);
      })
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
      ` ${bpmLabel(tempo)} BPM · ${sig}${visual ? ' · avec fenêtre' : ' · clic seul'}`;

  return (
    <div className="flex items-center gap-1.5 max-w-full px-1 py-1 rounded-lg border border-gray-800 bg-gray-900/60">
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

      <label
        className="flex items-center gap-1 text-[10px] text-gray-400 cursor-pointer"
        title="Ouvrir la fenêtre du script au lancement (visualiseur + compteur de mesures). Décoche pour n'avoir que le clic."
      >
        <input
          type="checkbox"
          checked={visual}
          onChange={(e) => toggleVisual(e.target.checked)}
          disabled={running}
          className="accent-amber-500"
        />
        fenêtre
      </label>

      {err && (
        <span className="text-[10px] text-red-400 max-w-[140px] truncate" title={err}>
          ⚠ {err}
        </span>
      )}
    </div>
  );
}

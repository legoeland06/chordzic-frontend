/**
 * AudioPurgeButton — purge des WAV du PROJET COURANT.
 *
 * N'envoie QUE le manifeste `takes` (audioTakes du projet). Le serveur
 * exclut de lui-même :
 *  - les fichiers référencés par un AUTRE projet,
 *  - les prises en cours (`keep`, clips en mémoire),
 *  - les fichiers de moins de 24 h.
 *
 * Deux temps : analyse (dry-run) → confirmation → suppression.
 */
import { useState } from 'react';
import { backendUrl } from '../../lib/chordUtils';

interface GcPlan {
  count: number;
  bytes: number;
  files: string[];
  deleted: number;
  freed_bytes: number;
}

export default function AudioPurgeButton({ takes, keep }: { takes: string[]; keep: string[] }) {
  const [open, setOpen] = useState(false);
  const [plan, setPlan] = useState<GcPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const call = async (confirm: boolean) => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const r = await fetch(`${backendUrl()}/audio-gc`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ takes, keep, confirm, min_age_hours: 24 }),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = (await r.json()) as GcPlan;
      if (confirm) {
        setDone(`${j.deleted} fichier(s) supprimé(s) — ${(j.freed_bytes / 1048576).toFixed(1)} Mo libérés`);
        setOpen(false);
      } else {
        setPlan({ ...j, files: j.files ?? [] });
        setOpen(true);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div data-mixer-purge="1" className="shrink-0 w-[150px] h-[320px] rounded-xl border border-cyan-900/60 bg-gradient-to-b from-gray-800/70 to-gray-900/80 p-2 flex flex-col gap-2">
        <div className="text-[10px] uppercase tracking-wider text-gray-500">Prises</div>
        <button
          onClick={() => void call(false)}
          disabled={busy || takes.length === 0}
          data-tel="audio:purge"
          title={
            takes.length === 0
              ? 'Aucune prise dans le manifeste de ce projet'
              : 'Analyser les prises de CE projet inutilisées depuis plus de 24 h'
          }
          className="rounded-lg border border-cyan-800/70 bg-cyan-950/40 px-2 py-1.5 text-[11px] text-cyan-100 hover:bg-cyan-900/60 disabled:opacity-40"
        >
          🧹 Purger ce projet
        </button>
        <div className="text-[9px] text-gray-500 leading-snug">
          {takes.length} prise(s) au manifeste.
        </div>
        {error && <div className="text-[9px] text-red-300">{error}</div>}
        {done && <div className="text-[9px] text-emerald-300">{done}</div>}
      </div>

      {open && plan && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-cyan-900/60 bg-gray-900 p-4 shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <h3 className="text-sm font-bold text-white mb-2">🧹 Purger les prises inutilisées</h3>
            <p className="text-xs text-gray-300 mb-2">
              <b className="text-cyan-200">{plan.count}</b> fichier(s) —{' '}
              <b className="text-cyan-200">{(plan.bytes / 1048576).toFixed(1)} Mo</b> récupérables.
            </p>
            <p className="text-[10px] text-gray-500 mb-3">
              Seuls les WAV du manifeste de CE projet, non utilisés par un autre projet,
              absents de l'état en cours et âgés de plus de 24 h seront supprimés.
              Cette action est irréversible.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => { setOpen(false); void call(true); }}
                disabled={busy || plan.count === 0}
                className="flex-1 rounded-lg bg-red-800 px-3 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-40"
              >
                Supprimer définitivement
              </button>
              <button
                onClick={() => setOpen(false)}
                className="rounded-lg bg-gray-800 px-3 py-2 text-xs text-gray-300 hover:bg-gray-700"
              >
                Annuler
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

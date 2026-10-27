/**
 * Export4MusiciansModal — « Export4Musicians » (demande Eric 26/09/2026).
 *
 * Modale de choix MULTIPLE : l'utilisateur coche une ou plusieurs pistes du
 * projet, puis valide. Pour CHAQUE piste cochée, l'application exporte le
 * morceau en MP3 SANS cette piste — de quoi travailler sa partie en
 * accompagnement (ex. le bassiste sans la basse).
 *
 * La modale ne fait AUCUN calcul : elle affiche la liste (fournie par le
 * parent) et délègue l'export à ChordApp, qui rend le mix amputé de chaque
 * piste et l'encode en MP3 en ARRIÈRE-PLAN (l'appli reste utilisable).
 *
 * Fichier produit : `<morceau>_<tempo>_<piste>_LESS.mp3`.
 */
import { useEffect, useRef } from 'react';
import type { CountInKind } from '../lib/countIn';
import type { Export4TrackItem } from '../lib/export4musicians';

interface Export4MusiciansModalProps {
  show: boolean;
  onClose: () => void;
  /** Pistes exportables (MIDI puis audio). */
  items: Export4TrackItem[];
  /** Identifiants cochés (état contrôlé par le parent). */
  selected: string[];
  onToggle: (id: string) => void;
  /** Coche / décoche TOUT (case maître). */
  onToggleAll: (selectAll: boolean) => void;
  /** Lance l'export des pistes cochées. */
  onExport: () => void | Promise<void>;
  /** Nom du morceau (aperçu du nom de fichier). */
  songName: string;
  /** Décompte ajouté en tête de CHAQUE fichier exporté. */
  countIn: CountInKind;
  onCountInChange: (k: CountInKind) => void;
  busy?: boolean;
  /** Avancement : piste en cours / total. */
  progress?: { done: number; total: number; label: string } | null;
  status?: string | null;
}

export function Export4MusiciansModal({
  show, onClose, items, selected, onToggle, onToggleAll, onExport,
  songName, countIn, onCountInChange, busy = false, progress = null, status = null,
}: Export4MusiciansModalProps) {
  // Case maître : état indéterminé quand une PARTIE seulement est cochée.
  const masterRef = useRef<HTMLInputElement>(null);
  const all = items.length > 0 && items.every(i => selected.includes(i.id));
  const some = items.some(i => selected.includes(i.id));
  useEffect(() => {
    if (masterRef.current) masterRef.current.indeterminate = some && !all;
  }, [some, all]);

  if (!show) return null;

  const row = 'flex items-center gap-2 px-3 py-1.5 rounded-lg border border-gray-800 bg-[var(--c-panel-2)] cursor-pointer select-none hover:border-cyan-500/40';
  const badge = 'px-1.5 py-0.5 rounded bg-[var(--c-raise)] text-gray-400 text-[9.5px] font-mono whitespace-nowrap';

  return (
    <div
      className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center"
      onClick={busy ? undefined : onClose}
      data-testid="export4musicians-modal"
    >
      <div
        className="bg-gray-900 rounded-xl border border-gray-700 p-5 w-full max-w-lg mx-4 shadow-2xl max-h-[80vh] flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 mb-1">
          <h3 className="text-sm font-bold text-white">🎧 Export4Musicians</h3>
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-white text-xs"
            title={busy ? 'Fermer — l’export continue en arrière-plan' : 'Fermer'}
          >
            ✕
          </button>
        </div>
        <p className="text-[10.5px] text-gray-500 leading-relaxed mb-3">
          Coche les pistes que le musicien doit <b className="text-gray-300">entendre sans</b> :
          chaque piste cochée produit <b className="text-gray-300">un MP3 du morceau privé de cette piste</b>
          {' '}(<code className="text-gray-400">{songName || 'morceau'}_&lt;tempo&gt;_&lt;piste&gt;_LESS.mp3</code>).
          Chaque fichier commence par <b className="text-gray-300">2 mesures de décompte</b> pour que le
          musicien entre au bon moment. L'export tourne en arrière-plan : l'application reste utilisable.
        </p>

        <label className="flex items-center gap-2 text-[11px] text-gray-300 mb-2 cursor-pointer select-none">
          <input
            ref={masterRef}
            type="checkbox"
            checked={all}
            onChange={e => onToggleAll(e.target.checked)}
            className="accent-cyan-500"
            data-testid="export4-master"
          />
          Tout cocher / décocher
          <span className="text-gray-600">({selected.length}/{items.length})</span>
        </label>

        <div className="flex-1 overflow-y-auto space-y-1 pr-1">
          {items.length === 0 ? (
            <p className="text-[10.5px] text-gray-600 py-2">Aucune piste dans le projet.</p>
          ) : (
            items.map(it => (
              <label key={it.id} className={row} data-testid={`export4-item-${it.id}`}>
                <input
                  type="checkbox"
                  checked={selected.includes(it.id)}
                  onChange={() => onToggle(it.id)}
                  disabled={busy}
                  className="accent-cyan-500"
                />
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-bold text-white truncate">{it.label}</div>
                  <div className="flex flex-wrap items-center gap-1 mt-0.5">
                    {it.kind === 'midi'
                      ? <span className={badge}>canal {it.channel}</span>
                      : <span className={badge}>🎧 audio</span>}
                    {it.drums && <span className={badge}>🥁 percus</span>}
                    {it.muted && <span className={badge}>🔇 muette</span>}
                  </div>
                </div>
              </label>
            ))
          )}
        </div>

        <div className="mt-3 pt-3 border-t border-gray-800">
          <div className="flex items-center gap-2 mb-2 text-[11px] text-gray-300">
            <span className="text-gray-400">Décompte en tête :</span>
            {([
              ['metronome', '⏱ Métronome'],
              ['charley', '🥁 Charley'],
              ['none', '∅ Aucun'],
            ] as Array<[CountInKind, string]>).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => onCountInChange(k)}
                disabled={busy}
                className={`px-2 h-6 rounded-md border text-[10.5px] font-semibold transition-colors disabled:opacity-40 ${
                  countIn === k
                    ? 'bg-[#1d2b1f] border-cyan-500/60 text-cyan-200'
                    : 'bg-[var(--c-panel-2)] border-[var(--c-line)] text-gray-400 hover:text-white'
                }`}
                title={k === 'none' ? 'Pas de décompte' : `2 mesures puis le morceau`}
              >
                {lbl}
              </button>
            ))}
          </div>
          <button
            onClick={() => { void onExport(); }}
            disabled={busy || selected.length === 0}
            className="w-full px-3 h-9 rounded-lg bg-[#2f6ba8] hover:bg-[#3a7ab8] text-white text-[11px] font-bold transition-colors disabled:opacity-40"
            title="Exporter un MP3 par piste cochée (mix privé de cette piste)"
          >
            {busy
              ? `⏳ Export… ${progress ? `${progress.done}/${progress.total} — ${progress.label}` : ''}`
              : `⬇ Exporter ${selected.length || ''} fichier${selected.length > 1 ? 's' : ''} MP3`}
          </button>
          {busy && (
            <div className="mt-2 h-1.5 rounded-full bg-[var(--c-raise)] overflow-hidden">
              <div
                className="h-full bg-cyan-500 transition-all"
                style={{ width: `${progress ? Math.round((progress.done / Math.max(1, progress.total)) * 100) : 0}%` }}
              />
            </div>
          )}
          {status && <p className="text-[10.5px] text-cyan-300 mt-2 break-words">{status}</p>}
        </div>
      </div>
    </div>
  );
}

export default Export4MusiciansModal;

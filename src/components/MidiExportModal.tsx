/**
 * MidiExportModal — EXPORT MIDI de l'arrangement (demande Eric 15/09/2026).
 *
 * Deux façons d'exporter :
 *  - **Multi-pistes** : un SMF **format 1** — une piste MTrk par piste du
 *    projet (nommée d'après son libellé), tempo + signature dans une piste
 *    conducteur. C'est ce qu'attendent les séquenceurs/DAW.
 *  - **Par piste** : un fichier `.mid` (format 0) par piste, via le ⬇ de
 *    chaque ligne.
 *
 * La modale ne fait AUCUN calcul : elle délègue au parent (ChordApp), qui
 * construit le corps de rendu et appelle `/export-midi`.
 */
import type { TrackConfig } from '../lib/audioEngine';

interface MidiExportModalProps {
  show: boolean;
  onClose: () => void;
  /** Pistes du projet (ordre d'affichage). */
  tracks: TrackConfig[];
  /** Nom du morceau (piste conducteur + nom de fichier). */
  songName: string;
  /** Exporter aussi les pistes muettes (état contrôlé par le parent). */
  includeMuted: boolean;
  onToggleIncludeMuted: (v: boolean) => void;
  /** Export multi-pistes (SMF format 1). */
  onExportAll: () => void | Promise<void>;
  /** Export d'UNE piste (canal source). */
  onExportTrack: (channel: number) => void | Promise<void>;
  busy?: boolean;
  status?: string | null;
}

export function MidiExportModal({
  show, onClose, tracks, songName, includeMuted, onToggleIncludeMuted,
  onExportAll, onExportTrack, busy = false, status = null,
}: MidiExportModalProps) {
  if (!show) return null;

  const row = 'flex items-center gap-2 px-3 py-1.5 rounded-lg border border-gray-800 bg-[var(--c-panel-2)]';
  const badge = 'px-1.5 py-0.5 rounded bg-[var(--c-raise)] text-gray-400 text-[9.5px] font-mono whitespace-nowrap';

  return (
    <div
      className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center"
      onClick={onClose}
      data-testid="midi-export-modal"
    >
      <div
        className="bg-gray-900 rounded-xl border border-gray-700 p-5 w-full max-w-lg mx-4 shadow-2xl max-h-[80vh] flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 mb-1">
          <h3 className="text-sm font-bold text-white">🎼 Export MIDI</h3>
          <button onClick={onClose} className="text-gray-500 hover:text-white text-xs" title="Fermer">✕</button>
        </div>
        <p className="text-[10.5px] text-gray-500 leading-relaxed mb-3">
          L'arrangement <b className="text-gray-300">tel qu'il sonne</b> (même seed de session que la lecture),
          avec le tempo et la signature. <b className="text-gray-300">Multi-pistes</b> = un fichier
          {' '}<code className="text-gray-400">.mid</code> format 1, une piste par piste du projet (Lead, Bass,
          Drums…) prête à rouvrir dans un séquenceur. Chaque piste peut aussi être exportée séparément.
        </p>

        <label className="flex items-center gap-2 text-[11px] text-gray-300 mb-3 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeMuted}
            onChange={e => onToggleIncludeMuted(e.target.checked)}
            className="accent-cyan-500"
          />
          Inclure les pistes muettes (le mute ne concerne que la lecture)
        </label>

        <div className="flex-1 overflow-y-auto space-y-1 pr-1">
          {tracks.length === 0 ? (
            <p className="text-[10.5px] text-gray-600 py-2">Aucune piste dans le projet.</p>
          ) : (
            tracks.map(t => (
              <div key={t.channel} className={row}>
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-bold text-white truncate">{t.label}</div>
                  <div className="flex flex-wrap items-center gap-1 mt-0.5">
                    <span className={badge}>canal {t.channel}</span>
                    {t.drums && <span className={badge}>🥁 percus</span>}
                    {t.kit && <span className={badge}>🥁 {t.kit}</span>}
                    {t.mute && <span className={badge}>🔇 muette</span>}
                  </div>
                </div>
                <button
                  onClick={() => { void onExportTrack(t.channel); }}
                  disabled={busy}
                  className="px-2.5 h-7 rounded-md bg-[var(--c-panel-2)] border border-[var(--c-line)] text-gray-300 hover:text-white hover:border-cyan-500/50 text-[10.5px] font-semibold transition-colors shrink-0 disabled:opacity-40"
                  title={`Exporter la piste « ${t.label} » en .mid (format 0)`}
                >
                  ⬇ .mid
                </button>
              </div>
            ))
          )}
        </div>

        <div className="mt-3 pt-3 border-t border-gray-800">
          <button
            onClick={() => { void onExportAll(); }}
            disabled={busy || tracks.length === 0}
            className="w-full px-3 h-9 rounded-lg bg-[#2f6ba8] hover:bg-[#3a7ab8] text-white text-[11px] font-bold transition-colors disabled:opacity-40"
            title="Exporter TOUT l'arrangement en un fichier MIDI multi-pistes (SMF format 1)"
          >
            {busy ? '⏳ Export…' : `⬇ Multi-pistes — ${songName || 'morceau'}.mid (format 1)`}
          </button>
          {status && <p className="text-[10.5px] text-cyan-300 mt-2">{status}</p>}
        </div>
      </div>
    </div>
  );
}

export default MidiExportModal;

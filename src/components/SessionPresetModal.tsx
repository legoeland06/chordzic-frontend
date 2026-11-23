/**
 * SessionPresetModal — PRESETS DE SESSION (kit + instruments + pattern +
 * groove + variabilité reggae + FX), avec bouton APPLIQUER.
 *
 * Demande Eric (15/09/2026) : « Presets de SESSION : mémoriser kit +
 * instruments + pattern + groove + reggaeVars + FX → “Reggae Cool”,
 * “Jazz Trio”… (bouton Appliquer). »
 *
 * La modale ne touche PAS au projet : elle affiche les presets d'usine
 * (frontend) et les presets enregistrés (serveur, `~/ChordZIC/presets/`),
 * et délègue l'application au parent (ChordApp). La suppression demande
 * toujours une confirmation (règle UI).
 */
import { useEffect, useState } from 'react';
import {
  entryBadges, FACTORY_PRESETS, presetBadges, presetDateLabel,
  type PresetEntry, type SessionPreset,
} from '../lib/sessionPreset';

interface SessionPresetModalProps {
  show: boolean;
  onClose: () => void;
  /** Presets enregistrés (liste légère serveur). */
  presets: PresetEntry[];
  /** Applique un preset d'usine (document complet déjà connu). */
  onApplyFactory: (preset: SessionPreset) => void;
  /** Applique un preset serveur (le parent le charge puis l'applique). */
  onApplyEntry: (entry: PresetEntry) => void | Promise<void>;
  /** Enregistre la session COURANTE sous ce nom. */
  onSave: (name: string) => void | Promise<void>;
  /** Supprime un preset serveur (confirmation gérée ici). */
  onDelete: (file: string) => void | Promise<void>;
  /** Opération serveur en cours (désactive les boutons). */
  busy?: boolean;
  /** Message d'état affiché dans le pied (ex. « ✓ Preset appliqué »). */
  status?: string | null;
  /** Nom proposé par défaut pour l'enregistrement. */
  defaultName?: string;
}

export function SessionPresetModal({
  show, onClose, presets, onApplyFactory, onApplyEntry, onSave, onDelete,
  busy = false, status = null, defaultName = '',
}: SessionPresetModalProps) {
  const [name, setName] = useState(defaultName);
  /** Preset en attente de confirmation de suppression (null = aucun). */
  const [pendingDelete, setPendingDelete] = useState<PresetEntry | null>(null);

  // À chaque ouverture : champ d'enregistrement réinitialisé.
  useEffect(() => {
    if (show) {
      setName(defaultName);
      setPendingDelete(null);
    }
  }, [show, defaultName]);

  if (!show) return null;

  const card = 'flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-800 bg-[var(--c-panel-2)] hover:border-gray-600 transition-colors';
  const badge = 'px-1.5 py-0.5 rounded bg-[var(--c-raise)] text-gray-400 text-[9.5px] font-mono whitespace-nowrap';

  return (
    <div
      className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center"
      onClick={onClose}
      data-testid="session-preset-modal"
    >
      <div
        className="bg-gray-900 rounded-xl border border-gray-700 p-5 w-full max-w-xl mx-4 shadow-2xl max-h-[80vh] flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 mb-1">
          <h3 className="text-sm font-bold text-white">🎛 Presets de session</h3>
          <button onClick={onClose} className="text-gray-500 hover:text-white text-xs" title="Fermer">✕</button>
        </div>
        <p className="text-[10.5px] text-gray-500 leading-relaxed mb-3">
          Mémorise le <b className="text-gray-300">kit de batterie</b> (par piste), les{' '}
          <b className="text-gray-300">instruments</b>, le <b className="text-gray-300">pattern</b>, le{' '}
          <b className="text-gray-300">groove</b>, la <b className="text-gray-300">variabilité reggae</b> et les{' '}
          <b className="text-gray-300">FX</b>. La grille et les notes du projet ne sont PAS modifiées — les pistes
          absentes du preset sont conservées.
        </p>

        <div className="flex-1 overflow-y-auto space-y-3 pr-1">
          {/* ── Presets d'usine ── */}
          <div>
            <div className="text-[10px] uppercase tracking-wide text-gray-500 mb-1.5">Presets d'usine</div>
            <div className="space-y-1">
              {FACTORY_PRESETS.map(p => (
                <div key={p.name} className={card}>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-bold text-cyan-400 truncate">{p.name}</div>
                    <div className="flex flex-wrap gap-1 mt-0.5">
                      {presetBadges(p).map(b => <span key={b} className={badge}>{b}</span>)}
                    </div>
                  </div>
                  <button
                    onClick={() => onApplyFactory(p)}
                    disabled={busy}
                    className="px-2.5 h-7 rounded-md bg-emerald-800 hover:bg-emerald-700 text-white text-[10.5px] font-bold transition-colors shrink-0 disabled:opacity-40"
                    title={`Appliquer « ${p.name} » à la session courante`}
                  >
                    Appliquer
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* ── Mes presets ── */}
          <div>
            <div className="text-[10px] uppercase tracking-wide text-gray-500 mb-1.5">
              Mes presets {presets.length > 0 && <span className="text-gray-600">({presets.length})</span>}
            </div>
            {presets.length === 0 ? (
              <p className="text-[10.5px] text-gray-600 py-2">
                Aucun preset enregistré — enregistre la session courante ci-dessous.
              </p>
            ) : (
              <div className="space-y-1">
                {presets.map(e => (
                  <div key={e.file ?? e.name} className={card}>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-white truncate">{e.name}</div>
                      <div className="flex flex-wrap items-center gap-1 mt-0.5">
                        {entryBadges(e).map(b => <span key={b} className={badge}>{b}</span>)}
                        {presetDateLabel(e) && <span className="text-[9.5px] text-gray-600">{presetDateLabel(e)}</span>}
                      </div>
                    </div>
                    <button
                      onClick={() => { void onApplyEntry(e); }}
                      disabled={busy}
                      className="px-2.5 h-7 rounded-md bg-emerald-800 hover:bg-emerald-700 text-white text-[10.5px] font-bold transition-colors shrink-0 disabled:opacity-40"
                      title={`Appliquer « ${e.name} » à la session courante`}
                    >
                      Appliquer
                    </button>
                    <button
                      onClick={() => setPendingDelete(e)}
                      disabled={busy}
                      className="w-7 h-7 rounded-md bg-[var(--c-panel-2)] border border-[var(--c-line)] text-gray-500 hover:text-red-300 hover:border-red-500/40 transition-colors shrink-0 disabled:opacity-40"
                      title="Supprimer ce preset"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ── Confirmation de suppression ── */}
        {pendingDelete && (
          <div className="mt-3 p-3 rounded-lg border border-red-900/60 bg-[#1b1214]">
            <p className="text-xs text-gray-300 leading-relaxed mb-2">
              Supprimer définitivement le preset « <b className="text-white">{pendingDelete.name}</b> » ?
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => { void onDelete(pendingDelete.file ?? pendingDelete.name); setPendingDelete(null); }}
                className="flex-1 px-3 py-1.5 bg-red-800 hover:bg-red-700 text-white text-[10.5px] font-bold rounded-lg transition-colors"
              >
                🗑 Supprimer
              </button>
              <button
                onClick={() => setPendingDelete(null)}
                className="flex-1 px-3 py-1.5 bg-gray-800 hover:bg-gray-700 text-gray-400 text-[10.5px] font-bold rounded-lg transition-colors"
              >
                Annuler
              </button>
            </div>
          </div>
        )}

        {/* ── Enregistrer la session courante ── */}
        <div className="mt-3 pt-3 border-t border-gray-800">
          <label className="text-[10px] uppercase tracking-wide text-gray-500">Enregistrer la session courante</label>
          <div className="flex gap-2 mt-1">
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              onKeyDown={e => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === 'Enter' && name.trim()) { void onSave(name.trim()); }
                if (e.key === 'Escape') onClose();
              }}
              placeholder="Reggae Cool, Jazz Trio…"
              className="flex-1 bg-gray-800 text-white text-xs px-3 py-2 rounded-lg border border-gray-700 focus:border-blue-500 outline-none"
            />
            <button
              onClick={() => { if (name.trim()) void onSave(name.trim()); }}
              disabled={busy || !name.trim()}
              className="px-3 h-9 rounded-lg bg-[#2f6ba8] hover:bg-[#3a7ab8] text-white text-[10.5px] font-bold transition-colors shrink-0 disabled:opacity-40"
              title="Enregistrer les réglages de session courants (kit, instruments, pattern, groove, variabilité, FX)"
            >
              💾 Enregistrer
            </button>
          </div>
          {status && <p className="text-[10.5px] text-cyan-300 mt-2">{status}</p>}
        </div>
      </div>
    </div>
  );
}

export default SessionPresetModal;

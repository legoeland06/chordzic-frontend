/**
 * SaveLoadModal — modals de sauvegarde et chargement des grilles.
 *
 * Deux modals indépendants, contrôlés par des props booléennes :
 * - `<SaveModal>` : nom pré-rempli (projet courant ou « sansTitre »),
 *   modifiable, confirmation avant d'ÉCRASER une grille existante
 * - `<LoadModal>` : liste des grilles sauvegardées + suppression avec
 *   confirmation (jamais de suppression directe — règle UI)
 *
 * Les données sont persistées via le serveur (~/ChordZIC/grilles) avec repli
 * localStorage dans ChordApp.
 */
import { useState, useEffect } from 'react';
import type { GrilleEntry } from '../lib/grilleDoc';
import { sanitizeGrilleName } from '../lib/grilleDoc';

interface SaveModalProps {
  show: boolean;
  onClose: () => void;
  onSave: (name: string) => void;
  /** Titre du modal (défaut : Sauvegarder la grille). */
  title?: string;
  /** Placeholder du champ (défaut : Nom de la grille). */
  placeholder?: string;
  /** Libellé du bouton (défaut : Sauvegarder). */
  buttonLabel?: string;
  /** Nom pré-rempli dans le champ (projet courant, « sansTitre » si jamais
   * sauvegardé). Réinitialisé à CHAQUE ouverture. */
  initialName?: string;
  /** Noms de FICHIERS déjà présents sur le serveur (sanitisés, sans .json).
   * Sauvegarder sous un nom qui existe déjà → confirmation « Écraser ? ». */
  existingFiles?: string[];
  /** Nom de fichier du projet courant (projectName sanitisé) — ré-enregistrer
   * la MÊME grille (mise à jour normale) ne demande pas de confirmation. */
  currentFile?: string;
}

interface LoadModalProps {
  show: boolean;
  onClose: () => void;
  grilles: GrilleEntry[];
  onLoad: (entry: GrilleEntry) => void | Promise<void>;
  onDelete: (id: string) => void;
}

// ─── SaveModal ──────────────────────────────────────────────────────────

export function SaveModal({ show, onClose, onSave, title, placeholder, buttonLabel, initialName = '', existingFiles = [], currentFile }: SaveModalProps) {
  const [name, setName] = useState(initialName);
  /** Nom en attente de confirmation d'écrasement (null = aucun). */
  const [pendingOverwrite, setPendingOverwrite] = useState<string | null>(null);

  // À chaque ouverture : nom du projet courant pré-rempli (modifiable),
  // et reset de la confirmation d'écrasement.
  useEffect(() => {
    if (show) {
      setName(initialName);
      setPendingOverwrite(null);
    }
  }, [show, initialName]);

  if (!show) return null;

  const submit = (raw: string) => {
    const n = raw.trim();
    if (!n) return;
    const safe = sanitizeGrilleName(n);
    // Écraser ? Seulement si un AUTRE fichier porte déjà ce nom sanitisé
    // (ré-enregistrer la grille courante = mise à jour, sans confirmation).
    const overwritesExisting = existingFiles.includes(safe) && safe !== currentFile;
    if (overwritesExisting) { setPendingOverwrite(n); return; }
    onSave(n);
    setName('');
    setPendingOverwrite(null);
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center"
      onClick={onClose}
    >
      <div
        className="bg-gray-900 rounded-xl border border-gray-700 p-6 w-full max-w-80 mx-4 shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        <h3 className="text-sm font-bold text-white mb-3">{title ?? '💾 Sauvegarder la grille'}</h3>

        {pendingOverwrite ? (
          <div className="mb-1">
            <p className="text-xs text-amber-200 leading-relaxed mb-3">
              ⚠️ Une grille « <b className="text-white">{pendingOverwrite}</b> » existe déjà sur le
              serveur. L'écraser avec le projet courant ?
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => { onSave(pendingOverwrite); setName(''); setPendingOverwrite(null); }}
                className="flex-1 px-4 py-2 bg-amber-700 hover:bg-amber-600 text-white text-xs font-bold rounded-lg transition-colors"
              >
                Écraser
              </button>
              <button
                onClick={() => setPendingOverwrite(null)}
                className="flex-1 px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-400 text-xs font-bold rounded-lg transition-colors"
              >
                Annuler
              </button>
            </div>
          </div>
        ) : (
          <>
            <input
              autoFocus
              value={name}
              onChange={e => setName(e.target.value)}
              onKeyDown={e => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === 'Enter') submit(name);
                if (e.key === 'Escape') onClose();
              }}
              className="w-full bg-gray-800 text-white text-sm font-mono px-3 py-2 rounded-lg border border-gray-700 focus:border-blue-500 outline-none mb-4"
              placeholder={placeholder ?? 'Nom de la grille'}
            />
            <div className="flex gap-2">
              <button
                onClick={() => submit(name)}
                disabled={!name.trim()}
                className="flex-1 px-4 py-2 bg-emerald-700 hover:bg-emerald-600 disabled:bg-gray-800 disabled:text-gray-600 text-white text-xs font-bold rounded-lg transition-colors"
              >
                {buttonLabel ?? 'Sauvegarder'}
              </button>
              <button
                onClick={onClose}
                className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-400 text-xs font-bold rounded-lg transition-colors"
              >
                Annuler
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ─── LoadModal ──────────────────────────────────────────────────────────

export function LoadModal({ show, onClose, grilles, onLoad, onDelete }: LoadModalProps) {
  /** Grille en attente de confirmation de suppression (null = aucune). */
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    if (show) setPendingDelete(null);
  }, [show]);

  if (!show) return null;

  return (
    <div
      className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center"
      onClick={onClose}
    >
      <div
        className="bg-gray-900 rounded-xl border border-gray-700 p-6 w-full max-w-96 mx-4 shadow-2xl max-h-[70vh] flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        <h3 className="text-sm font-bold text-white mb-3">📂 Grilles sauvegardées</h3>

        {pendingDelete ? (
          // Suppression : confirmation obligatoire (jamais de suppression
          // directe — même règle que les pistes et le Nouveau projet).
          <div className="mb-1">
            <p className="text-xs text-gray-300 leading-relaxed mb-3">
              Supprimer définitivement la grille «{' '}
              <b className="text-white">{pendingDelete.name}</b> » ? Cette action est
              irréversible.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => { onDelete(pendingDelete.id); setPendingDelete(null); }}
                className="flex-1 px-4 py-2 bg-red-800 hover:bg-red-700 text-white text-xs font-bold rounded-lg transition-colors"
              >
                🗑 Supprimer
              </button>
              <button
                onClick={() => setPendingDelete(null)}
                className="flex-1 px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-400 text-xs font-bold rounded-lg transition-colors"
              >
                Annuler
              </button>
            </div>
          </div>
        ) : grilles.length === 0 ? (
          <p className="text-gray-500 text-xs py-6 text-center">Aucune grille sauvegardée</p>
        ) : (
          <div className="flex-1 overflow-y-auto space-y-1">
            {grilles.map((g) => (
              <div
                key={g.file ?? g.name}
                className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-gray-800 cursor-pointer group"
                onClick={() => onLoad(g)}
              >
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-bold text-cyan-400 truncate">{g.name}</div>
                  <div className="text-[10px] text-gray-500 truncate">
                    {(g.inputPreview ?? g.input)?.trim() ? (
                      <>{g.inputPreview ?? g.input} · {g.tempo ?? ''}bpm</>
                    ) : (
                      <>🎹 projet Navig (notes piano roll) · {g.tempo ?? ''}bpm</>
                    )}
                  </div>
                </div>
                <div className="text-[10px] text-gray-600 hidden group-hover:block">
                  {typeof g.date === 'number'
                    ? new Date(g.date * 1000).toLocaleString('fr-FR')
                    : g.date}
                </div>
                <button
                  onClick={e => { e.stopPropagation(); setPendingDelete({ id: g.file ?? g.name, name: g.name }); }}
                  className="text-gray-400 hover:text-red-400 text-sm transition-colors"
                  title="Supprimer cette grille"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}

        <button
          onClick={onClose}
          className="mt-3 px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-400 text-xs font-bold rounded-lg transition-colors"
        >
          Fermer
        </button>
      </div>
    </div>
  );
}

// ─── NewProjectModal ────────────────────────────────────────────────────

interface NewProjectModalProps {
  show: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

/** Confirmation avant « Nouveau projet » : action destructive, jamais
 * exécutée sans accord explicite (même règle que la suppression de piste). */
export function NewProjectModal({ show, onClose, onConfirm }: NewProjectModalProps) {
  if (!show) return null;

  return (
    <div
      className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center"
      onClick={onClose}
    >
      <div
        className="bg-gray-900 rounded-xl border border-gray-700 p-6 w-full max-w-80 mx-4 shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        <h3 className="text-sm font-bold text-white mb-2">✨ Nouveau projet</h3>
        <p className="text-xs text-gray-400 mb-1">
          Effacer le projet courant et repartir de zéro ?
        </p>
        <p className="text-[10px] text-gray-500 mb-4">
          La grille, les pistes, les notes des piano rolls et tous les réglages
          seront réinitialisés. L'auto-sauvegarde locale sera purgée (un
          rechargement ne restaurera pas l'ancien projet).
        </p>
        <div className="flex gap-2">
          <button
            onClick={onConfirm}
            className="flex-1 px-4 py-2 bg-red-800 hover:bg-red-700 text-white text-xs font-bold rounded-lg transition-colors"
          >
            ✨ Nouveau projet
          </button>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-400 text-xs font-bold rounded-lg transition-colors"
          >
            Annuler
          </button>
        </div>
      </div>
    </div>
  );
}

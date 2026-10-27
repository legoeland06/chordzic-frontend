/**
 * ControlBar — barre de contrôle principale : jouer, stop, effacer,
 * sauvegarder, charger, exporter, importer, nouveau projet et extraction WAV.
 *
 * L'analyse de la grille est AUTOMATIQUE (debounce ~0,6 s après la frappe,
 * re-parse au clic sur Jouer) : le bouton « Analyser » a été supprimé —
 * plus rien à déclencher manuellement.
 *
 * Design affiné (finesse des lignes, fonds sombres discrets, accents colorés
 * limités aux actions principales) — cohérent avec le mode Navig. Le tempo et
 * la bascule 📱 Navig. vivent dans la LiveSettingsBar (rangée de réglages).
 */
import { memo } from 'react';
import { Play, Square, Trash2, Save, FolderOpen, Download, FilePlus2, FileText } from 'lucide-react';

interface ControlBarProps {
  /** Contenu optionnel affiché à l'extrême droite de la barre (ex. bascule
   * de mode) — toujours visible, hors des panneaux rétractables. */
  rightSlot?: React.ReactNode;

  chords: { time: number }[];
  playing: boolean;
  onPlay: () => void;
  onStop: () => void;
  onClear: () => void;
  onSave: () => void;
  onLoad: () => void;
  onExport: () => void;
  onImport: () => void;
  /** Génère le PDF de présentation du morceau (lyrics + accords + structure). */
  onPdf: () => void;
  /** Réinitialise le projet courant (Nouveau projet). */
  onNewProject: () => void;
  /** Extrait le dernier rendu WAV (mode Navig) en fichier téléchargeable. */
  onExtractWav: () => void;
  /** Vrai si un WAV a déjà été rendu (bouton Extract actif). */
  hasWav: boolean;
}

/** Bouton neutre (fonds sombre, texte gris clair — style Navig). */
const btn = 'h-7 px-2.5 flex items-center gap-1.5 rounded-md text-[10px] font-semibold border transition-colors shrink-0 disabled:opacity-40 disabled:hover:bg-[var(--c-panel-2)]';

function ControlBar({
  chords, playing,
  onPlay, onStop, onClear,
  onSave, onLoad, onExport, onImport, onNewProject,
  onExtractWav, hasWav, onPdf,
  rightSlot,
}: ControlBarProps) {
  return (
    <div data-tel-zone="transport" className="bg-gray-900 rounded-xl border border-gray-800 p-2 sm:p-3 mb-2 overflow-x-auto">
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
        {/* ── Boutons de lecture ── */}
        <button
          onClick={onPlay}
          disabled={playing || chords.length === 0}
          className={`${btn} bg-[#2f6ba8] border-[#3a7ab8] text-white hover:bg-[#3a7ab8] disabled:hover:bg-[#2f6ba8]`}
        >
          <Play className="w-3 h-3" /> Jouer
        </button>

        <button
          onClick={onStop}
          className={`${btn} bg-[var(--c-panel-2)] border-[var(--c-line)] text-[#e8a0b0] hover:bg-[#2a1a24]`}
        >
          <Square className="w-3 h-3" /> Stop
        </button>

        {/* ── Extraction du rendu WAV (mode Navig) ── */}
        <button
          onClick={onExtractWav}
          disabled={!hasWav}
          className={`${btn} bg-[var(--c-panel-2)] border-[var(--c-line)] text-[#c9a45c] hover:bg-[var(--c-raise)]`}
          title="Extrait le dernier rendu WAV (mode Navig) en fichier .wav"
        >
          <Download className="w-3 h-3" /> Extract Wav
        </button>

        <button
          onClick={onClear}
          className={`${btn} bg-[var(--c-panel-2)] border-[var(--c-line)] text-[var(--c-muted-2)] hover:text-white hover:bg-[var(--c-raise)]`}
          title="Effacer la grille"
        >
          <Trash2 className="w-3 h-3" /> Effacer
        </button>

        {/* Séparateur */}
        <div className="w-px h-5 bg-[var(--c-line)] shrink-0" />

        {/* ── Sauvegarde / Chargement / Nouveau ── */}
        <button
          onClick={onSave}
          className={`${btn} bg-[var(--c-panel-2)] border-[var(--c-line)] text-[var(--c-muted-2)] hover:text-white hover:bg-[var(--c-raise)]`}
          title="Sauvegarder le projet"
        >
          <Save className="w-3 h-3" /> Save
        </button>
        <button
          onClick={onLoad}
          className={`${btn} bg-[var(--c-panel-2)] border-[var(--c-line)] text-[var(--c-muted-2)] hover:text-white hover:bg-[var(--c-raise)]`}
          title="Charger un projet"
        >
          <FolderOpen className="w-3 h-3" /> Load
        </button>

        <button
          onClick={onNewProject}
          className={`${btn} bg-[var(--c-panel-2)] border-[var(--c-line)] text-[var(--c-muted-2)] hover:text-white hover:bg-[var(--c-raise)]`}
          title="Nouveau projet — efface la grille, les pistes et les réglages pour repartir de zéro"
        >
          <FilePlus2 className="w-3 h-3" /> Nouveau
        </button>

        {/* Export / Import JSON */}
        <button
          onClick={onExport}
          className={`${btn} bg-[var(--c-panel-2)] border-[var(--c-line)] text-[var(--c-muted-2)] hover:text-white hover:bg-[var(--c-raise)]`}
          title="Exporter"
        >
          📤
        </button>
        <button
          onClick={onImport}
          className={`${btn} bg-[var(--c-panel-2)] border-[var(--c-line)] text-[var(--c-muted-2)] hover:text-white hover:bg-[var(--c-raise)]`}
          title="Importer"
        >
          📥
        </button>

        {/* PDF de présentation du morceau */}
        <button
          onClick={onPdf}
          className={`${btn} bg-[var(--c-panel-2)] border-[var(--c-line)] text-[var(--c-muted-2)] hover:text-white hover:bg-[var(--c-raise)]`}
          title="Générer le PDF du morceau (lyrics + accords + structure)"
        >
          <FileText className="w-3 h-3" /> PDF
        </button>
        {rightSlot && (
          <div className="ml-auto flex items-center gap-1.5 shrink-0">
            {rightSlot}
          </div>
        )}
      </div>
    </div>
  );
}


export default memo(ControlBar);

/**
 * Zone « transport » — barre sticky du DAW : play/pause/stop/begin, lecture
 * MIDI, LED, compteurs, locators L/R, tempo, retour Live, menu transport.
 *
 * Extrait de DawView.tsx le 15/11/2026, SANS changement de comportement :
 * le JSX est identique, les valeurs passent désormais par des props.
 */
import React from 'react';
import { Cable, Download, FolderOpen, HelpCircle, Pause, Play, Save, Settings, Square, Upload } from 'lucide-react';
import CollapsiblePanel from '../CollapsiblePanel';
import MidiLinkButton from '../MidiLinkButton';
import MpeMenu from '../mpe/MpeMenu';
import ProgressBar from '../ProgressBar';
import SyncBadge from '../SyncBadge';
import TransportReadout from '../TransportReadout';
import { LocatorField } from './Locators';
import type { AudioEngine, TrackConfig } from '../../lib/audioEngine';
import type { ChordData } from '../../types/chord';
import type { LiveInstrumentState, RenderInstrument } from '../../lib/liveInstrument';
import type { kitNotesFromPianoRolls } from '../../lib/kitPlayback';
import type { PlayState } from './dawTypes';

export interface TransportZoneProps {
  /* lecture / transport */
  playState: PlayState;
  midiPlaying: boolean;
  doPlay: (delaySec?: number) => void;
  doPause: () => void;
  doStop: () => void;
  doBegin: () => void;
  toggleMidiPlay: () => void;
  /* temps / locators */
  tempo: number;
  onTempoChange: (t: number) => void;
  sig: string;
  beatsPerBar: number;
  totalBeats: number;
  locL: number; locR: number;
  onLocatorsChange: (l: number, r: number) => void;
  playing: boolean;
  /* pistes / moteur */
  tracks: TrackConfig[];
  chords: ChordData[];
  engine: AudioEngine;
  hasWav: boolean;
  bouncing: boolean;
  /* batterie / kit */
  drumKit?: string | null;
  kitTarget?: number;
  onKitTargetChange?: (channel: number) => void;
  kitNotes: ReturnType<typeof kitNotesFromPianoRolls>;
  kitDiag: string;
  /* MPE */
  mpeActive: boolean;
  onSelectMpe: (moduleId: string) => void;
  /* panneaux / menus */
  filesPanelOpen: boolean;
  setFilesPanelOpen: React.Dispatch<React.SetStateAction<boolean>>;
  transportMenuOpen: boolean;
  setTransportMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setShowDrumKit: React.Dispatch<React.SetStateAction<boolean>>;
  setShowInstruments: React.Dispatch<React.SetStateAction<boolean>>;
  setShowPorts: React.Dispatch<React.SetStateAction<boolean>>;
  lastAutosaveAt: number | null;
  status: string;
  statusColor?: string;
  /* actions */
  onSave: () => void;
  onLoad: () => void;
  onImport: () => void;
  onImportPdf: () => void;
  onExport: () => void;
  onExportPdf: () => void;
  onExportSection: () => void;
  onExtractWav: () => void;
  onMidiExport: () => void;
  onExport4Musicians?: () => void;
  onPresets: () => void;
  onPostProd: () => void;
  onShowNow?: () => void;
  onHelp: () => void;
  serverAudio?: boolean;
  onServerAudioChange?: (v: boolean) => void;
  live: LiveInstrumentState;
  renderInstruments: Record<number, RenderInstrument>;
  /* styles partagés */
  tBtn: string; tBtnPlay: string; tSep: string;
  tLcd: string; tLcdLabel: string; tLcdVal: string;
}

export default function TransportZone({
  playState, midiPlaying, doPlay, doPause, doStop, doBegin, toggleMidiPlay,
  tempo, onTempoChange, sig, beatsPerBar, totalBeats, locL, locR, onLocatorsChange, playing,
  tracks, chords, engine, hasWav, bouncing, live, renderInstruments,
  drumKit, kitTarget, onKitTargetChange, kitNotes, kitDiag,
  mpeActive, onSelectMpe,
  filesPanelOpen, setFilesPanelOpen, transportMenuOpen, setTransportMenuOpen,
  setShowDrumKit, setShowInstruments, setShowPorts,
  lastAutosaveAt, status, statusColor,
  onSave, onLoad, onImport, onImportPdf, onExport, onExportPdf, onExportSection,
  onExtractWav, onMidiExport, onExport4Musicians, onPresets, onPostProd, onShowNow, onHelp,
  serverAudio, onServerAudioChange,
  tBtn, tBtnPlay, tSep, tLcd, tLcdLabel, tLcdVal,
}: TransportZoneProps) {
  return (
  <>
  {/* ── Barre de transport STICKY — rangée 1 seule : transport
      (play/stop/pause), lecture MIDI, LED, compteurs, locators L/R,
      tempo, retour Live. Reste visible en haut de l'écran au scroll ;
      les rangées 2-3 (clic, boucles, réglages, fichiers) défilent dans
      le panneau dédié ci-dessous (demande Eric 08/09). ── */}
  <div data-testid="zone-transport" className="w-full flex flex-col gap-1.5 py-1.5 px-2 bg-[var(--c-bg-2)] border border-[var(--c-line-2)] rounded-lg sticky top-0 z-30">
    {/* Rangée 1 — transport & position */}
    <div className="flex flex-wrap items-center gap-1.5">
    {/* Transport : begin / play / stop / pause */}
    <button
      onClick={() => doPlay()}
      disabled={playState === 'playing'}
      className={playState === 'paused' ? `${tBtn} bg-amber-800/70 border-amber-700 text-amber-100 hover:bg-amber-700` : tBtnPlay}
      title={playState === 'paused' ? 'Reprendre la lecture' : 'Lire depuis la tête de lecture (Play)'}
    >
      <Play className="w-5 h-5" />
    </button>
    <button onClick={doStop} title="Arrêter (Stop)" className={`${tBtn} px-2.5 py-1.5 hover:bg-[#8f3b3b] hover:border-[#a84a4a] hover:text-white`}><Square className="w-4 h-4" /></button>
    <button onClick={doPause} disabled={playState !== 'playing'} title="Pause (la tête se fige)" className={tBtn}><Pause className="w-4 h-4" /></button>

    {/* Lecture MIDI : toutes les pistes sur le port choisi (ex. Roland) */}
    <button
      onClick={toggleMidiPlay}
      className={`h-7 px-2 flex items-center gap-1 rounded-md border transition-colors shrink-0 text-[9px] font-bold ${
        midiPlaying
          ? 'bg-[#8f3b3b] text-white border-[#a84a4a] hover:bg-[#a84a4a]'
          : 'bg-[#2a4a2f] text-[#8fd8a8] border-[#2f5a3a] hover:bg-[#335a3a] hover:text-white'
      }`}
      title={midiPlaying
        ? 'Arrêter la lecture MIDI'
        : 'Lecture MIDI — toutes les pistes sur le port MIDI choisi (ex. Roland), comme le mode Live (réglage : ⚙)'}
    >
      {midiPlaying ? <Square className="w-3.5 h-3.5" /> : <Cable className="w-3.5 h-3.5" />} {midiPlaying ? 'STOP' : 'MIDI'}
    </button>

    {/* Nombre de postes connectés (discret, ≥ 2 seulement). */}
    <SyncBadge />

    {/* Accord en cours — OUVERT À LA DEMANDE (fermé par défaut). */}
    <button
      onClick={onShowNow}
      title="Afficher l'accord en cours (à la demande)"
      data-tel="transport:accord-now"
      className={tBtn}
    >
      🎼
    </button>

    {/* ⚙ TRANSPORT — regroupe les contrôles RARES (télémétrie). */}
    <div className="relative shrink-0" data-transport-menu>
      <button
        onClick={() => setTransportMenuOpen(v => !v)}
        title="⚙ Transport — contrôles rares (Begin, lien MIDI, MPE, extraction WAV, export de section)"
        data-tel="transport:menu"
        className={tBtn}
      >
        ⚙
      </button>
      {transportMenuOpen && (
        <div className="absolute left-0 top-full mt-1 z-50 w-72 rounded-lg border border-[#2a3342] bg-[var(--c-bg-2)] p-1 shadow-[0_12px_30px_rgba(0,0,0,0.8)]">
          <div className="px-2 py-1 text-[9px] uppercase tracking-wider text-gray-500">Transport</div>
          <label className="flex items-center gap-2 px-2 py-1 text-[11px] text-gray-300 cursor-pointer hover:bg-gray-800/50 rounded">
            <input type="checkbox" checked={serverAudio} onChange={e => onServerAudioChange?.(e.target.checked)} />
            🔊 Son sur le serveur (multi-poste)
          </label>
          <button
            onClick={() => { doBegin(); setTransportMenuOpen(false); }}
            data-tel="transport:begin"
            className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-[11px] text-gray-200 hover:bg-[var(--c-raise)]"
          >⏮ Revenir au début</button>
          <div className="my-1 h-px bg-[var(--c-line)]" />
          <div className="px-2 py-1 text-[9px] uppercase tracking-wider text-gray-500">Outils rares</div>
          <div className="px-1 py-1"><MidiLinkButton /></div>
          <div className="px-1 py-1"><MpeMenu onSelect={onSelectMpe} active={mpeActive} /></div>
          <button
            onClick={() => { onExtractWav(); setTransportMenuOpen(false); }}
            disabled={!hasWav}
            data-tel="transport:extract-wav"
            className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-[11px] text-gray-200 hover:bg-[var(--c-raise)] disabled:opacity-40"
          >⬇ Extraire le dernier WAV</button>
          <button
            onClick={() => { onExportSection(); setTransportMenuOpen(false); }}
            disabled={!(locR > locL)}
            data-tel="transport:export-section"
            className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-[11px] text-[#c9a45c] hover:bg-[#2a2a1e] disabled:opacity-40"
          >✂ Exporter la section [L, R[</button>
        </div>
      )}
    </div>

    <div className={tSep} />

    {/* LED de statut */}
    <span
      className={`w-2 h-2 rounded-full shrink-0 ${playState === 'playing' ? 'bg-red-500 animate-pulse' : playState === 'paused' ? 'bg-amber-400' : 'bg-gray-700'}`}
      title={playState === 'playing' ? 'Lecture en cours' : playState === 'paused' ? 'En pause' : 'Arrêté'}
    />

    {/* Compteurs (afficheurs LCD) — s'abonnent au store playhead (~10 fps),
        sans re-render du transport/DAW pendant la lecture */}
    <TransportReadout
      beatsPerBar={beatsPerBar}
      tempo={tempo}
      durSec={engine.getPianoRollDuration() || (totalBeats * 60) / Math.max(40, tempo)}
    />
    {/* Locators [L, R[ — au format mesure.temps (comme le compteur MES),
        flèches ▲▼ = ±1 temps, édition directe au format MMM.T */}
    <LocatorField
      label="L" color="#7dd3fc" value={locL} beatsPerBar={beatsPerBar}
      min={0} max={Math.max(0, locR - 1)}
      onChange={(v) => onLocatorsChange(v, locR)}
    />
    <LocatorField
      label="R" color="#fbbf24" value={locR} beatsPerBar={beatsPerBar}
      min={locL + 1} max={Math.max(locL + 1, Math.ceil(totalBeats))}
      onChange={(v) => onLocatorsChange(locL, v)}
    />
    <div className={tLcd} title="Tempo (BPM)">
      <span className={tLcdLabel}>BPM</span>
      <span className={tLcdVal}>{tempo}</span>
    </div>
    <div className={tLcd} title="Signature rythmique">
      <span className={tLcdLabel}>Sig.</span>
      <span className={tLcdVal}>{sig}</span>
    </div>

    {/* Tempo (réglage) — slider + champ NUMÉRIQUE ÉDITABLE (comme le
        mode Live), fourchette d'acceptation 40-260 BPM. */}
    <div className="flex items-center gap-1 shrink-0">
      <input
        type="range" min={40} max={260} value={tempo}
        onChange={(e) => onTempoChange(parseInt(e.target.value))}
        className="w-16 accent-[#6ea8d8] shrink-0"
        title="Tempo (40-260 BPM)"
      />
      <input
        type="number" min={40} max={260} value={tempo}
        onChange={(e) => {
          const v = parseInt(e.target.value, 10);
          if (!Number.isNaN(v)) {
            onTempoChange(Math.max(40, Math.min(260, v)));
          }
        }}
        className="w-10 bg-transparent text-[10px] font-bold text-[#6ea8d8] outline-none shrink-0"
        title="Tempo en BPM (40-260)"
      />
    </div>

    {/* Informations utilisateur (ancien « Top » à droite) FIGÉES ici :
        statut du dernier geste + horodatage de l'auto-sauvegarde locale
        — visibles même après un long scroll (demande Eric 18/09). */}
    <div className="ml-auto flex items-center gap-2 shrink-0 pl-2">
      <span
        className={`text-xs font-mono truncate max-w-[46vw] ${statusColor}`}
        title={status}
      >
        {status}
      </span>
      {lastAutosaveAt !== null && (
        <span
          className="text-[10px] text-emerald-500/90 font-mono shrink-0"
          title="Auto-sauvegarde locale active : la session est restaurée automatiquement en cas d'actualisation ou de fermeture (localStorage)."
        >
          💾 {new Date(lastAutosaveAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
        </span>
      )}
    </div>

    </div>
    {/* Barre de progression — position réelle / durée totale (playhead). */}
    <ProgressBar
      chords={chords}
      playing={playState === 'playing'}
      totalBeats={totalBeats}
      beatsPerBar={beatsPerBar}
      tempo={tempo}
    />

    {/* ── 📁 Fichiers & vues — MÊME PANNEAU que le contrôle général
        (play/stop), demande Eric 18/10/2026 : une seule zone d'outils. ── */}
    <div className="pt-1.5 mt-0.5 border-t border-[var(--c-line-2)]/80">
    <CollapsiblePanel
      title="📁 Fichiers & vues"
      open={filesPanelOpen}
      onToggle={() => setFilesPanelOpen(v => !v)}
    >
    <div className="flex flex-wrap items-center gap-1.5 pl-1">
    {/* Fichiers */}
    <button onClick={onSave} title="Sauvegarder la grille (Save)" data-tel="files:save" className={tBtn}><Save className="w-3.5 h-3.5" /></button>
    <button onClick={onLoad} title="Charger une grille (Load)" data-tel="files:load" className={tBtn}><FolderOpen className="w-3.5 h-3.5" /></button>
    <button
      onClick={onPresets}
      data-tel="files:presets"
      title="Presets de session — mémorise kit de batterie, instruments, pattern, groove, variabilité reggae et FX (Reggae Cool, Jazz Trio…), et les réapplique au projet courant"
      className={tBtn}
    >
      🎛
    </button>
    <button onClick={onExport} title="Exporter en JSON" data-tel="files:export-json" className={tBtn}><Upload className="w-3.5 h-3.5" /></button>
    <button onClick={onExportPdf} title="Générer le PDF du morceau (lyrics + accords + structure)" data-tel="files:export-pdf" className={tBtn}>📄</button>
    <button
      onClick={onMidiExport}
      data-tel="files:export-midi"
      title="Exporter l'arrangement en MIDI — un fichier multi-pistes (format 1, une piste nommée par piste) ou une piste à part"
      className={tBtn}
    >
      🎼
    </button>
    <button
      onClick={onExport4Musicians}
      data-tel="files:export4musicians"
      title="Export4Musicians — exporter le morceau en MP3 SANS une ou plusieurs pistes (ex. sans la basse, pour que le bassiste travaille sa partie). Chaque piste cochée donne un fichier <morceau>_<tempo>_<piste>_LESS.mp3 ; l'export tourne en arrière-plan."
      className="px-2.5 h-7 flex items-center gap-1.5 rounded-md bg-[var(--c-panel-2)] border border-[var(--c-line)] text-[#7fb6d8] hover:text-white hover:border-cyan-500/50 text-[10.5px] font-semibold transition-colors shrink-0"
    >
      🎧 Export4Musicians
    </button>
    <button onClick={onImport} title="Importer un fichier JSON" data-tel="files:import-json" className={tBtn}><Download className="w-3.5 h-3.5" /></button>
    <button
      onClick={onImportPdf}
      data-tel="files:import-pdf"
      title="Importer une grille depuis un PDF (chart texte, ou PDF exporté par chordZIC = restitution exacte ; un scan, lui, demande la lecture visuelle)"
      className="px-2.5 h-7 flex items-center gap-1.5 rounded-md bg-[var(--c-panel-2)] border border-[var(--c-line)] text-[var(--c-muted-2)] hover:text-white hover:border-[#3a7ab8]/60 text-[10.5px] font-semibold transition-colors shrink-0"
    >
      📄 Grille PDF
    </button>

    <div className="ml-auto flex items-center gap-1.5">
      <button
        onClick={onPostProd}
        data-tel="files:postprod"
        disabled={bouncing}
        className="px-2.5 h-7 flex items-center gap-1.5 rounded-md bg-[#1d2118] text-[#c9a45c] border border-[#c9a45c]/40 hover:bg-[#2a2a1e] text-[10.5px] font-semibold transition-colors shrink-0 disabled:opacity-50"
        title="Bouncer les pistes MIDI et audio entre les locators [L, R[ (effets + courbes volume/pitch) → mode PostProd — les pistes vides sont ignorées"
      >
        {bouncing ? '⏳ Bounce…' : '🎚 PostProd'}
      </button>
      <button onClick={() => setShowPorts(true)} title="Ports MIDI & Audio — choisir vers quoi brancher l'application" className={tBtn}><Settings className="w-3.5 h-3.5" /></button>
      <button
        onClick={() => {
          const perc = tracks.filter(t => t.channel === 9 || t.drums);
          if (!perc.some(t => t.channel === kitTarget) && perc[0]) onKitTargetChange?.(perc[0].channel);
          setShowDrumKit(true);
        }}
        title="Kit de batterie perso (🥁) — importer tes échantillons (wav/mp3/flac…), les mapper sur les pads MIDI et les écouter (piste ciblée dans le Mixer)"
        className={`${tBtn} ${drumKit ? 'text-amber-300 border-amber-500/50' : ''}`}
      >
        🥁
      </button>
      {drumKit && (
        <span
          className={`text-[9px] font-mono whitespace-nowrap ${kitNotes.length === 0 ? 'text-amber-400' : 'text-gray-500'}`}
          title="Diagnostic du kit : notes de batterie jouées au navigateur · état du sampler · état du contexte audio. Si les notes sont 0 ou l'audio non running, c'est le SERVEUR qui joue la batterie (aucun silence)."
        >
          {kitDiag}
        </span>
      )}
      <button
        onClick={() => setShowInstruments(true)}
        title="Instruments — moteur live (Surge/FluidSynth) + rendu par piste"
        className={`${tBtn} ${Object.keys(renderInstruments).length > 0 || live.source !== 'thru' ? 'text-cyan-300 border-cyan-500/50' : ''}`}
      >
        🎛️
      </button>
      <button onClick={onHelp} title="Aide" className={tBtn}><HelpCircle className="w-3.5 h-3.5" /></button>
    </div>
    </div>
    </CollapsiblePanel>
    </div>
  </div>

  </>
  );
}

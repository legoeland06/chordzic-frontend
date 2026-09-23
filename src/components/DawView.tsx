/**
 * DawView — vue « table de mixage + pistes » du mode Navigateur (📱 Navig.).
 *
 * Layout type DAW, destiné au travail sur les pistes instrument :
 * - Barre de transport complète : ▶ Play / ⏸ Pause / ■ Stop / ⏮ Begin
 * - TABLE DE MIXAGE : une colonne par piste (nom éditable, instrument,
 *   fader de volume, mute) — remplace le champ texte des accords
 * - PISTES HORIZONTALES : une ligne par piste, notes en petits rectangles
 *   (canvas). Fines par défaut, agrandissables/rétrécissables au chevron.
 *   Clic sur la ligne (canvas) = déplacer la tête de lecture (scrub).
 *   Clic sur l'étiquette = ouvrir le Piano Roll de la piste.
 * - LIGNE VERTICALE de lecture qui court pendant la lecture, se fige à la
 *   pause, et se déplace au clic.
 */
import React, { memo, useRef, useEffect, useMemo, useState, useCallback } from 'react';
import { Play, Pause, Square, SkipBack, Download, Upload, Save, FolderOpen, Repeat, HelpCircle, ChevronUp, ChevronDown, Settings, Cable, Piano, Scissors, RotateCcw } from 'lucide-react';
import { useLayoutPref, resetLayoutPrefs, resetPanelLayouts, LAYOUT_DEFAULTS, panelPctFromPx } from '../lib/layoutPrefs';
import { clampLanePpb, minLanePpb } from '../lib/laneScale';
import { Panel, PanelGroup, PanelResizeHandle, type ImperativePanelGroupHandle } from 'react-resizable-panels';
import MidiLinkButton from './MidiLinkButton';
import MpeMenu from './mpe/MpeMenu';
import InstrumentPicker from './InstrumentPicker';
import DrumKitEditor from './DrumKitEditor';
import { DrumSampler } from '../lib/drumSampler';
import { KitTrackPlayer, drumChannelsOf, kitNotesFromPianoRolls } from '../lib/kitPlayback';
import { kitFileUrl, listKits, loadKit } from '../lib/drumKitApi';
import type { DrumSample } from '../lib/drumKit';
import ClickControl from './ClickControl';
import MetroButton from './MetroButton';
import LoopControl from './LoopControl';
import PianoRoll from './PianoRoll';
import PianoLivePanel from './PianoLivePanel';
import AudioClipEditor from './AudioClipEditor';
import { sendPianoNote } from '../lib/pianoNote';
import { fetchDrumMap } from '../lib/drumNames';
import LiveSettingsBar from './LiveSettingsBar';
import CollapsiblePanel from './CollapsiblePanel';
import ReggaeVarsPanel from './ReggaeVarsPanel';
import HarmonyAssistant from './HarmonyAssistant';
import ChordGrid from './ChordGrid';
import ChordInput from './ChordInput';
import AnnotationsPanel from './AnnotationsPanel';
import { chordIndexAtBeat } from '../lib/chordUtils';
import { ALL_MIDI_CHANNELS, channelLabel, isChannelTaken, isPercussion } from '../lib/trackChannels';import { reorganizeStructure } from '../lib/structureFormat';
import type { ReggaeVarsVals } from '../lib/reggaeVars';
import PlayheadLine from './PlayheadLine';
import TransportReadout from './TransportReadout';
import { getProjectClipboard, isAudioClipboard, makeAudioClipboard, setProjectClipboard, subscribeProjectClipboard } from '../lib/projectClipboard';
import { getPlayheadPosition, setPlayheadPosition } from '../lib/playhead';
import { AudioEngine, TrackConfig, FX_ZERO } from '../lib/audioEngine';
import type { SampleLoopCfg } from '../lib/browserSynth';
import { backendUrl } from '../lib/chordUtils';
import { getClickSig } from '../lib/clickPrefs';
import { beatsPerBarOf } from '../lib/grilleDoc';
import { wrapLoopPositionSec, locBeatToMes, locMesToBeat, computeStartBeats, laneTop, loopWindowSec } from '../lib/navPosition';
import { parseRepeat } from '../types/chord';
import type { ChordData } from '../types/chord';
import { moveChord } from '../lib/grilleInput';
import { PIANO_KEYBOARD_WIDTH, DEFAULT_SNAP_UNIT, SNAP_UNITS, snapToGrid } from '../lib/pianoRollTypes';
import type { PianoNote } from '../lib/pianoRollTypes';
import type { RecognizedChord } from '../lib/chordRecognition';
import { pitchesToPianoNotes } from '../lib/pitchesToNotes';
import { RecMidiEvent, countdownClicks, recEventsToNotes } from '../lib/recMidi';
import {
  METRO_COUNT_IN_BEATS, METRO_PREROLL_MS, epochPourDecompte, startMetroRec, stopMetroRec,
} from '../lib/metroPrefs';
import { tempoMicrosPerBeat } from '../lib/sampleLoop';
import { anySolo, effectiveMute } from '../lib/solo';
import { addMarkerAt, type MarkerDoc } from '../lib/markers';
import MarkerTrack, { MarkerEditor, MARKER_LANE_H } from './MarkerTrack';
import { applyCarriedBuffers, AUDIO_CLIP_MIN_SEC, importedAudioTrack, importedTrackName, makeAudioTrackId, normalizePan, pasteAudioClips, rebindClipBuffers, snapBeatToGrid, stillUnbuffered, takeClip, withClipBuffer, type AudioTrackDoc, type AudioTrackState } from '../lib/audioClip';
import {
  ChunkAccumulator,
  applyRecordGain,
  encodeWavPcm,
  rmsOf,
  samplesToDurationSec,
  REC_GAIN_DEFAULT_DB,
  REC_GAIN_MAX_DB,
} from '../lib/recordAudio';

// ─── Constantes d'affichage ────────────────────────────────────────────

/** Pixels par beat dans les lanes (zoom lecture compact, notes en pixels). */
const API_BASE = backendUrl();

// Tag unique de build — BUMPER À CHAQUE DÉPLOIEMENT pour vérifier le cache.
const AUDIO_BUILD_TAG = 'dbg10-0135';

// ── Mini-panneau de débogage audio (coin bas droit, hors React) ─────────
// Journalise les transitions REC/STOP pour diagnostiquer à distance sans F12.
declare global {
  interface Window { __audioDbg?: (msg: string) => void }
}
function audioDbgInit() {
  if (window.__audioDbg) return;
  const el = document.createElement('div');
  el.id = 'audio-dbg';
  el.style.cssText = 'position:fixed;right:6px;bottom:6px;z-index:9999;max-width:44vw;font:9px/1.35 monospace;color:#9fe8ff;background:rgba(0,0,0,.82);border:1px solid #2b4a55;border-radius:6px;padding:4px 6px;white-space:pre-wrap;pointer-events:none;';
  document.body.appendChild(el);
  const lines: string[] = [];
  window.__audioDbg = (msg: string) => {
    lines.push(`${new Date().toLocaleTimeString('fr-FR', { hour12: false })} ${msg}`);
    if (lines.length > 14) lines.shift();
    el.textContent = lines.join('\n');
  };
  window.__audioDbg(`build ${AUDIO_BUILD_TAG}`);
  // Capture les erreurs globales (crash muet = ligne dans le badge)
  window.addEventListener('error', (ev) => {
    window.__audioDbg?.('⚠️ window.onerror : ' + (ev.message || String(ev.error)));
  });
  window.addEventListener('unhandledrejection', (ev) => {
    window.__audioDbg?.('⚠️ rejet non géré : ' + (ev.reason instanceof Error ? ev.reason.message : String(ev.reason)));
  });
}
// ⚠️ Badge de logs = OUTIL DE DEV (Vite :5176) — jamais en prod (:4000),
// où il n'y a ni badge ni capture d'erreurs (règle Eric 20:14).
if (import.meta.env.DEV && typeof document !== 'undefined') audioDbgInit();
const LANE_PPB = 24;
/** Zoom horizontal des lanes : plage 0.25× – 8× (6 à 192 px/beat). */
const LANE_ZOOM_MAX = LANE_PPB * 8;

/** Métadonnées des ZONES du cœur (ordre personnalisable — phase 2).
 *  Source unique des tailles par défaut / bornes / repliabilité. */
const ZONE_META: Record<string, { label: string; defaultSize: number; minSize: number; collapsible: boolean }> = {
  transport: { label: 'Transport', defaultSize: 12, minSize: 5, collapsible: true },
  controle: { label: 'Panneau de contrôle', defaultSize: 22, minSize: 8, collapsible: true },
  superieur: { label: 'Panneau supérieur (piano / mixer)', defaultSize: 22, minSize: 6, collapsible: true },
  timeline: { label: 'Pistes (timeline)', defaultSize: 40, minSize: 10, collapsible: false },
};
/** Ordre par DÉFAUT des zones du cœur (haut → bas). */
const ZONE_ORDER_DEFAULT = ['transport', 'controle', 'superieur', 'timeline'];
/** Largeur par défaut (px) de la colonne des noms de pistes (timeline). */
const TIMELINE_NAMES_PX = 168;
const TIMELINE_NAMES_MIN_PX = 120;
const TIMELINE_NAMES_MAX_PX = 460;
/** Pixels par demi-ton quand une lane est agrandie. */
const PITCH_PX = 6;
/** Hauteur d'une lane fine (défaut). */
const LANE_COMPACT_H = 26;
/** Hauteur d'une lane de piste AUDIO (waveform + boutons REC/STOP).
 * ≈ 1,5 × la lane MIDI compacte (30 px avec sa bordure) — les pistes
 * audio portent une waveform, elles méritent plus d'air (règle Eric). */
const AUDIO_LANE_H = 45;
/** Hauteur d'une lane agrandie : accueille le PianoRoll intégré (éditable). */
const LANE_PIANOROLL_H = 300;
/** Durée minimale affichée (beats). */
const MIN_BEATS = 16;

/** Couleur d'une piste selon son canal (cohérent avec TrackPanel). */
const trackColor = (ch: number) =>
  ch === 0 ? '#60a5fa'
  : ch === 2 ? '#fbbf24'
  : ch === 3 ? '#c084fc'
  : ch === 9 ? '#f87171'
  : ch === 4 ? '#34d399'
  : '#26d3ff';

/** Icône d'une piste selon son canal. */
const trackIcon = (ch: number) =>
  ch === 0 ? '🎹' : ch === 2 ? '🎸' : ch === 3 ? '🎻' : ch === 9 ? '🥁' : '🎼';

/** Kits de percussion du Roland JUNO-D6/D7/D8 (ZEN-Core) — banques MIDI
 * (MSB/LSB) + program. Noms par défaut : PR-A / COMMON / USER + numéro
 * (identifiables à l'oreille sur le synthé). */
const JUNO_DRUM_KITS = [
  ...Array.from({ length: 37 }, (_, i) => ({ key: `pra:${i + 1}`, label: `JUNO PR-A ${String(i + 1).padStart(2, '0')}`, msb: 70, lsb: 74, program: i + 1 })),
  ...Array.from({ length: 74 }, (_, i) => ({ key: `common:${i + 1}`, label: `JUNO COMMON ${String(i + 1).padStart(2, '0')}`, msb: 86, lsb: 65, program: i + 1 })),
  ...Array.from({ length: 16 }, (_, i) => ({ key: `user:${i + 1}`, label: `JUNO USER ${String(i + 1).padStart(2, '0')}`, msb: 70, lsb: 7, program: i + 1 })),
];

// ─── Props ─────────────────────────────────────────────────────────────

/** Tableau vide STABLE (même référence) — éviter les re-renders en boucle
 * quand une prop tableau est mémoïsée avec `?? EMPTY_NOTES`. */
const EMPTY_NOTES: PianoNote[] = [];

interface DawViewProps {
  tracks: TrackConfig[];
  pianoNotes: Record<number, PianoNote[]>;
  /** Pistes AUDIO (enregistrements d'instrument) — v1 : un clip par piste. */
  audioTracks: AudioTrackState[];
  onAudioTracksChange: (tracks: AudioTrackState[]) => void;
  /** Pousse l'état AVANT un geste d'édition audio terminé (historique). */
  onAudioUndoPush: (before: AudioTrackState[]) => void;
  onAudioUndo: () => void;
  onAudioRedo: () => void;
  audioCanUndo: boolean;
  audioCanRedo: boolean;
  onUpdateAudioTrack: (id: string, patch: Partial<AudioTrackDoc>) => void;
  onRemoveAudioTrack: (id: string) => void;
  /** Crée directement une piste audio vierge (bouton ➕ rapide). */
  onAddAudioTrack: () => void;
  /** Re-fetche + attache les buffers de fichiers audio manquants après un
   * collage inter-pistes (les clips collés portent un fichier inconnu de
   * la piste de destination — fix 07/09). */
  onAttachAudioBuffers: (files: string[]) => void;
  playing: boolean;
  hasWav: boolean;
  tempo: number;
  loopOn: boolean;
  /** Locators [L, R[ (beats) — intervalle de boucle du repeat. R ≤ L = pas
   * d'intervalle (boucle complète du morceau). */
  locL: number;
  locR: number;
  onLocatorsChange: (l: number, r: number) => void;
  sig: string;                          // signature rythmique (compteur de mesures)
  input: string;                        // signature du contenu (re-rendu si modifié)
  volume: number;
  onSetVolume: (v: number) => void;
  use432: boolean;
  onSet432: (v: boolean) => void;
  walkingBass: boolean;
  onSetWalkingBass: (v: boolean) => void;
  /** 🎶 Extensions diatoniques 9e/6e des accords (option commutable). */
  diatonicExt?: boolean;
  onSetDiatonicExt?: (v: boolean) => void;
  drumPattern: string;
  onSetDrumPattern: (v: string) => void;
  groove: 'ternaire' | 'binaire';
  onSetGroove: (v: 'ternaire' | 'binaire') => void;
  /** VARIABILITÉ du style reggae (panneau UI, partagé avec le mode Live). */
  reggaeVars: ReggaeVarsVals;
  onReggaeVarsChange: (v: ReggaeVarsVals) => void;
  /** Grille d'accords (capsules) — affichée AUSSI en mode Navig (demande Eric). */
  chords: ChordData[];
  highlighted: number;
  dragIdx: number | null;
  onClickChord: (c: ChordData, beats: number) => void;
  onDragStart: (idx: number) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: (idx: number) => void;
  onDragEnd: () => void;
  onDeleteRun: (indices: number[]) => void;
  /** Éditeur « Accords & structure » (champ texte) — accessible aussi en Navig. */
  onInputChange: (v: string) => void;
  inputCursorRef?: React.MutableRefObject<{ start: number; end: number }>;
  onSetSig: (v: string) => void;
  engine: AudioEngine;                  // lecture / pause / seek
  onPlay: (startAtBeats?: number) => void; // rend le WAV (moteur interne, silencieux) + joue — le son du synthé se fait via ▶ MIDI
  onExtractWav: () => void;
  onTempoChange: (t: number) => void;
  onSetLoop: (v: boolean) => void;
  onSave: () => void;
  onLoad: () => void;
  onExport: () => void;
  onImport: () => void;
  /** Boucle sample (mode Navig) : config + mise à jour (appliquée en direct). */
  sampleLoop: SampleLoopCfg;
  onSampleLoopChange: (patch: Partial<SampleLoopCfg>) => void;
  onAddTrack: () => void;
  onRemoveTrack: (channel: number) => void;
  /** Duplique une piste (config + notes) sur un canal MIDI libre. */
  onDuplicateTrack: (channel: number) => void;
  onUpdateTrack: (channel: number, cfg: Partial<TrackConfig>) => void;
  /** CHANGE LE CANAL MIDI d'une piste (sélecteur du mixeur, 16 canaux). */
  onTrackChannelChange?: (from: number, to: number) => void;
  /** Réordonne les pistes (drag & drop des lanes) — ordre partagé avec la
   * table de mixage et le mode Live. from/to = indices dans `tracks`. */
  onReorderTracks: (from: number, to: number) => void;
  /** Met à jour les notes d'une piste (édition directe dans le PianoRoll intégré). */
  onNotesChange: (channel: number, notes: PianoNote[]) => void;
  /** Lecture MIDI globale (mode Navig) : toutes les pistes sur le port MIDI choisi. */
  onPlayMidiAll: (startAtBeats?: number, excludeChannel?: number, recAfterBeats?: number) => Promise<boolean>;
  onHelp: () => void;
  /** Menu 🎛 MPE : sélection d'un module de contrôleur MPE. */
  /** PRÉPARATION du play-along (rendu en cache, SANS lecture) — appelée avant
   * le décompte d'un REC audio : la musique démarre alors PILE après les
   * 4 temps (le rendu FluidSynth de 1-3 s est fait AVANT le décompte). */
  onPrepare?: () => Promise<void>;
  onSelectMpe: (moduleId: string) => void;
  /** Vrai si une modal MPE est ouverte (style du bouton). */
  mpeActive: boolean;
  /** Exporte la section [L, R[ (locators) en WAV. */
  onExportSection: () => void;
  /** Génère le PDF de présentation du morceau (lyrics + accords + structure). */
  onExportPdf: () => void;
  /** PRESETS DE SESSION (kit, instruments, pattern, groove, variabilité, FX). */
  onPresets: () => void;
  /** EXPORT MIDI (multi-pistes format 1 / par piste). */
  onMidiExport: () => void;
  /** Informations utilisateur de l'en-tête (ex-« Top » droite) — FIGÉES dans
   *  la barre de transport sticky pour rester visibles au scroll. */
  status?: string;
  statusColor?: string;
  lastAutosaveAt?: number | null;
  /** 🚩 PISTE REPÈRES (intervalles colorés) — en amont de toutes les pistes. */
  markers?: MarkerDoc[];
  onMarkersChange?: (markers: MarkerDoc[]) => void;
  /** 🏷️ Insertion d'une annotation à la position du CURSEUR du champ
   *  d'édition (paire de balises) — géré par ChordApp (qui connaît le curseur
   *  et peut repositionner le caret après insertion). */
  onInsertAnnotation?: (label: string) => void;
  /** Curseur demandé par le parent pour le champ d'édition (caret à placer). */
  inputCaretRef?: React.MutableRefObject<number | null>;
  /** Bounce multitrack → ouvre le mode PostProd. */
  onPostProd: () => void;
  /** Instruments du rendu par canal (SFZ/Surge/SF2/VST3) — vide = FluidSynth. */
  renderInstruments: Record<number, import('../lib/liveInstrument').RenderInstrument>;
  onRenderInstrumentsChange: (v: Record<number, import('../lib/liveInstrument').RenderInstrument>) => void;
  /** Moteur live (thru Roland / Surge XT / FluidSynth) — état serveur. */
  live: import('../lib/liveInstrument').LiveInstrumentState;
  /** Change le moteur live : (source, preset?, program?). */
  onLiveChange: (
    source: import('../lib/liveInstrument').LiveSource,
    preset?: string | null,
    program?: number | null,
  ) => void;
  /** Changement du moteur live en cours (badge LivePiano : ⏳). */
  liveBusy?: boolean;
  /** Dernière erreur du moteur live (badge LivePiano : ⚠️). */
  liveError?: string | null;
  /** Pré-écoute GraphChord (survol > 4 s sur un accord) — même mécanique
   *  que le mode Live : l'accord est joué EN BOUCLE (4 mesures) avec toute
   *  l'instrumentation. Sans ces callbacks, le graphe s'ouvre mais reste
   *  muet en mode Navig. */
  onPreviewChord?: (label: string) => void;
  /** Coupe la pré-écoute GraphChord (fin du survol / rollDown / fermeture). */
  onPreviewStopChord?: () => void;
  /** Vue Live : un accord reconnu au clavier est inséré dans la GRILLE
   *  (champ d'édition) au lieu de la piste sélectionnée. */
  onGridInsert?: (chord: { label: string }) => void;
  /** Kit de batterie perso (🥁) assigné à la piste Drums (canal 9). */
  drumKit?: string | null;
  /** Révision du kit (incrémentée à chaque sauvegarde) — force le rechargement
   *  du mapping/des échantillons par le sampler navigateur. */
  drumKitRev?: number;
  /** Change le kit de batterie perso (null = aucun). */
  onDrumKitChange?: (name: string | null) => void;
  /** 🥁 MULTI-KIT : canal de la piste de percussion CIBLÉE par l'éditeur. */
  kitTarget?: number;
  /** Change la piste ciblée par l'éditeur de kit. */
  onKitTargetChange?: (channel: number) => void;
  /** 🥁 Assigne un kit perso à UNE piste de percussion (multi-kit). */
  onTrackKitChange?: (channel: number, name: string | null) => void;
  /** Vrai pendant le bounce (le bouton est désactivé). */
  bouncing: boolean;
}

/** Coordonnées d'un point sur un cercle (pour les arcs de knob). */
function polar(cx: number, cy: number, r: number, angleDeg: number): [number, number] {
  const a = (angleDeg * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}

/** Chemin SVG d'un arc de cercle (pour la course d'un knob). */
function arcPath(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const [x0, y0] = polar(cx, cy, r, a0);
  const [x1, y1] = polar(cx, cy, r, a1);
  const large = Math.abs(a1 - a0) > 180 ? 1 : 0;
  const sweep = a1 > a0 ? 1 : 0;
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} ${sweep} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

/** Potentiomètre circulaire (drag vertical pour régler, 0-100). */
function Knob({ label, value, onChange, fmt }: {
  label: string; value: number; onChange: (v: number) => void; fmt?: (v: number) => string;
}) {
  const valRef = useRef(value);
  valRef.current = value;
  const dragRef = useRef<{ y: number; v0: number } | null>(null);
  const angle = -135 + (valRef.current / 100) * 270;
  const [ix, iy] = polar(18, 18, 11, angle);
  return (
    <div className="flex flex-col items-center gap-0.5 select-none" title={`${label} — appliqué au rendu WAV (mode Navig)`}>
      <svg
        width={36} height={36} viewBox="0 0 36 36"
        className="cursor-ns-resize touch-none"
        onPointerDown={(e) => {
          (e.target as Element).setPointerCapture?.(e.pointerId);
          dragRef.current = { y: e.clientY, v0: valRef.current };
        }}
        onPointerMove={(e) => {
          const d = dragRef.current;
          if (!d) return;
          const dv = (d.y - e.clientY) * (100 / 110);
          onChange(Math.max(0, Math.min(100, Math.round(d.v0 + dv))));
        }}
        onPointerUp={() => { dragRef.current = null; }}
      >
        <circle cx={18} cy={18} r={15} fill="#101319" stroke="#2a2f3b" strokeWidth={1.5} />
        {/* Course (fond) */}
        <path d={arcPath(18, 18, 11, -135, 135)} stroke="#262b36" strokeWidth={3} fill="none" strokeLinecap="round" />
        {/* Course (valeur) */}
        <path d={arcPath(18, 18, 11, -135, angle)} stroke="#b8954f" strokeWidth={3} fill="none" strokeLinecap="round" />
        {/* Repère */}
        <line x1={18} y1={18} x2={ix} y2={iy} stroke="#e0b96a" strokeWidth={2} strokeLinecap="round" />
        <circle cx={18} cy={18} r={2.5} fill="#0c0e12" stroke="#8f7a4a" strokeWidth={1} />
      </svg>
      <span className="text-[8px] text-gray-500 font-mono leading-none">{label}</span>
      <span className="text-[8px] text-gray-400 font-mono leading-none">{fmt ? fmt(value) : value}</span>
    </div>
  );
}

/** Fader de volume FUSIONNÉ avec le vumètre : la course du fader est le
 * vumètre de la piste (remplissage coloré selon l'activité), le curseur
 * indique le volume. Clic/drag n'importe où sur la course = régler le volume. */
function FaderVU({ volume, level, onVolume }: {
  volume: number; level: number; onVolume: (v: number) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<number | null>(null);
  const setFromY = useCallback((clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const frac = 1 - Math.max(0, Math.min(1, (clientY - r.top) / r.height));
    onVolume(Math.max(1, Math.min(127, Math.round(frac * 127))));
  }, [onVolume]);
  return (
    <div className="flex flex-col items-center gap-1 select-none h-full">
      <div
        ref={trackRef}
        className="relative w-7 flex-1 min-h-0 rounded-md bg-[#0a0c10] border border-[#23272f] overflow-hidden cursor-pointer touch-none"
        title="Volume — la course sert aussi de vumètre (activité pendant la lecture)"
        onPointerDown={(e) => {
          (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
          dragRef.current = e.clientY;
          setFromY(e.clientY);
        }}
        onPointerMove={(e) => { if (dragRef.current !== null) setFromY(e.clientY); }}
        onPointerUp={() => { dragRef.current = null; }}
      >
        {/* Vumètre : remplissage depuis le bas (vert → jaune → rouge) */}
        <div
          className="absolute inset-x-0 bottom-0 transition-[height] duration-75"
          style={{
            height: `${Math.round(level * 100)}%`,
            background: 'linear-gradient(to top, rgba(74,222,128,0.85), rgba(250,204,21,0.85) 60%, rgba(248,113,113,0.9) 85%)',
          }}
        />
        {/* Graduations fines (repères de niveau) */}
        <div
          className="absolute inset-0 pointer-events-none opacity-40"
          style={{ background: 'repeating-linear-gradient(to top, transparent 0 9px, #1b2029 9px 10px)' }}
        />
        {/* Curseur de volume */}
        <div className="absolute inset-x-0 pointer-events-none" style={{ bottom: `${(volume / 127) * 100}%` }}>
          <div className="h-[5px] w-full bg-[#e0b96a] rounded-[2px] shadow-[0_0_4px_rgba(224,185,106,0.6)]" />
        </div>
      </div>
      <span className="text-[9px] text-gray-400 font-mono leading-none">{volume}</span>
    </div>
  );
}

/** Mini-vumètre (4 tirets superposés) pour les lanes de pistes. */
function MiniVU({ level }: { level: number }) {
  const lit = Math.round(Math.max(0, Math.min(1, level)) * 4);
  const color = (i: number) =>
    i < lit ? (i < 2 ? '#4ade80' : i < 3 ? '#facc15' : '#f87171') : '#262a34';
  return (
    <div className="flex flex-col justify-end gap-[2px] w-[7px] shrink-0" title="Activité de la piste">
      {[0, 1, 2, 3].map(i => (
        <div key={i} className="h-[3px] w-full rounded-[1px]" style={{ backgroundColor: color(i), transition: 'background-color 60ms linear' }} />
      ))}
    </div>
  );
}

// ─── Lane : une piste horizontale avec ses notes (canvas) ─────────────

/** Hauteur d'une lane selon son état (partagée entre le panneau des
 * labels et le panneau des canvas pour un alignement parfait).
 * Mode détail (défaut) : hauteur proportionnelle au registre des notes ;
 * piste vide = hauteur minimale. */
function laneHeightFor(notes: PianoNote[], detailed: boolean): number {
  if (!detailed) return LANE_COMPACT_H;
  if (notes.length === 0) return 48;
  let mn = 127, mx = 0;
  for (const n of notes) { if (n.pitch < mn) mn = n.pitch; if (n.pitch > mx) mx = n.pitch; }
  return Math.max(48, (Math.min(127, mx + 2) - Math.max(0, mn - 2) + 1) * PITCH_PX);
}

const TrackLane = memo(function TrackLane({
  track, notes, totalBeats, compact, onScrub, scrollLeft = 0, viewportW = 0,
}: {
  track: TrackConfig;
  notes: PianoNote[];
  totalBeats: number;
  compact: boolean;
  onScrub: (beats: number) => void;
  /** Décalage horizontal du viewport (px) — canvas fenêtré. */
  scrollLeft?: number;
  /** Largeur du viewport (px) — canvas fenêtré. */
  viewportW?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const color = trackColor(track.channel);
  /** Largeur réelle (CSS) du CONTENU — mesurée via ResizeObserver. */
  const [width, setWidth] = useState(200);

  // Suivre la largeur réelle du contenu (zoom, redimensionnement)
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const update = () => setWidth(wrap.getBoundingClientRect().width || 200);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  // Plage de pitch (utilisée seulement en vue agrandie)
  const { minPitch, maxPitch } = useMemo(() => {
    if (notes.length === 0) return { minPitch: 36, maxPitch: 96 };
    let mn = 127, mx = 0;
    for (const n of notes) { if (n.pitch < mn) mn = n.pitch; if (n.pitch > mx) mx = n.pitch; }
    return { minPitch: Math.max(0, mn - 2), maxPitch: Math.min(127, mx + 2) };
  }, [notes]);

  // laneHeightFor attend `detailed` : on lui passe l'inverse de `compact`
  // (compact=true → aperçu → hauteur réduite ; compact=false → détail complet).
  const laneHeight = laneHeightFor(notes, !compact);

  // Canvas FENÊTRÉ : il ne couvre que la partie VISIBLE du contenu
  // ([scrollLeft, scrollLeft+canvasW[). Sans viewportW → pleine largeur.
  // → jamais de canvas géant au zoom fort (limites navigateur, RAM).
  const canvasW = Math.max(1, Math.round(Math.min(
    viewportW > 0 ? viewportW : width,
    Math.max(1, width - scrollLeft),
  )));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || canvasW <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(canvasW * dpr));
    canvas.height = Math.max(1, Math.round(laneHeight * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    // Échelle réelle : largeur du CONTENU / totalBeats (les positions sont
    // dessinées dans le repère du contenu, décalées de scrollLeft).
    const sx = totalBeats > 0 ? width / totalBeats : 1;

    // Fond
    ctx.fillStyle = '#14141d';
    ctx.fillRect(0, 0, canvasW, laneHeight);

    // Lignes de temps (mesures) + numéros — mesures VISIBLES uniquement
    const b0 = Math.max(0, Math.floor(scrollLeft / Math.max(1, sx)));
    const b1 = Math.min(totalBeats, Math.ceil((scrollLeft + canvasW) / Math.max(1, sx)));
    for (let beat = b0; beat <= b1; beat++) {
      const x = Math.round(beat * sx - scrollLeft) + 0.5;
      ctx.strokeStyle = beat % 4 === 0 ? '#333455' : '#222233';
      ctx.lineWidth = beat % 4 === 0 ? 1 : 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, laneHeight);
      ctx.stroke();
      if (beat % 4 === 0 && !compact && sx > 14) {
        ctx.fillStyle = '#4a4b6e';
        ctx.font = '8px monospace';
        ctx.fillText(`${beat / 4 + 1}`, x + 2, 10);
      }
    }

    // Lignes de pitch (vue agrandie uniquement) — horizontales : pleine fenêtre
    if (!compact) {
      for (let p = minPitch; p <= maxPitch; p++) {
        const y = (maxPitch - p) * PITCH_PX + PITCH_PX - 0.5;
        ctx.strokeStyle = p % 12 === 0 ? '#2d2d4a' : '#1d1d2c';
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvasW, y);
        ctx.stroke();
      }
    }

    // Notes (petits rectangles) — seules les notes VISIBLES sont dessinées
    const v0 = scrollLeft;
    const v1 = scrollLeft + canvasW;
    for (const n of notes) {
      const nx0 = n.startTime * sx;
      const nx1 = (n.startTime + n.duration) * sx;
      if (nx1 < v0 || nx0 > v1) continue;
      const x = nx0 - scrollLeft;
      const w = Math.max(2, n.duration * sx);
      if (compact) {
        // Vue fine : bande unique, pixels centrés
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.5 + (n.velocity / 127) * 0.5;
        ctx.fillRect(x, 2, w, laneHeight - 4);
        ctx.globalAlpha = 1;
      } else {
        const y = (maxPitch - n.pitch) * PITCH_PX;
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.45 + (n.velocity / 127) * 0.55;
        ctx.fillRect(x, y, w, PITCH_PX - 1);
        ctx.globalAlpha = 1;
      }
    }

  }, [notes, color, width, canvasW, laneHeight, minPitch, maxPitch, totalBeats, compact, scrollLeft]);

  /** Clic sur la lane → déplacer la tête de lecture (scrub). La conversion
   * passe par le WRAP (pleine largeur du contenu) — indépendante du canvas
   * fenêtré. */
  const handleScrub = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const beats = Math.max(0, ((e.clientX - rect.left) / rect.width) * totalBeats);
    onScrub(beats);
  };

  return (
    <div
      ref={wrapRef}
      className="w-full h-full overflow-hidden rounded border border-gray-800 group-hover:border-gray-600 transition-colors relative"
    >
      <canvas
        ref={canvasRef}
        className="absolute top-0"
        style={{ left: scrollLeft, width: canvasW, height: laneHeight, display: 'block', cursor: 'copy', touchAction: 'none' }}
        onPointerDown={handleScrub}
        title="Clic : déplacer la tête de lecture · Molette : zoomer (centré sur le curseur)"
      />
      {/* Ligne de lecture animée (store playhead, sans re-render) */}
      <PlayheadLine scale={totalBeats > 0 ? width / totalBeats : 1} contentWidth={width} />
    </div>
  );
});

/** Champ locator éditable au format mesure.temps + flèches ▲▼ (±1 temps).
 * La position interne reste en beats (le backend attend des beats). */
function LocatorField({ label, color, value, beatsPerBar, min, max, onChange }: {
  label: 'L' | 'R'; color: string; value: number; beatsPerBar: number;
  min: number; max: number; onChange: (beat: number) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const clamp = (v: number) => Math.max(min, Math.min(Math.round(v), max));
  const commit = (text: string) => {
    const b = locMesToBeat(text, beatsPerBar);
    if (b !== null) onChange(clamp(b));
    setEditing(null);
  };
  return (
    <div className="flex items-center gap-0.5 shrink-0" title={`Locator ${label} — intervalle de boucle [L, R[ (format mesure.temps, snap de la grille)`}>
      <span className="text-[9px] font-bold" style={{ color }}>{label}</span>
      <div className="flex items-center bg-[#0a0c10] border border-[#1f2733] rounded overflow-hidden">
        <input
          className="w-12 bg-transparent text-[10px] font-mono text-center py-0.5 focus:outline-none focus:bg-[#10151d]"
          style={{ color }}
          value={editing ?? locBeatToMes(value, beatsPerBar)}
          onChange={(e) => setEditing(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commit((e.target as HTMLInputElement).value);
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
        <div className="flex flex-col border-l border-[#1f2733]">
          <button
            className="w-4 h-3 leading-none text-[7px] text-[#5c6472] hover:text-white hover:bg-[#1a2230]"
            onClick={() => onChange(clamp(value + 1))}
          >▲</button>
          <button
            className="w-4 h-3 leading-none text-[7px] text-[#5c6472] hover:text-white hover:bg-[#1a2230] border-t border-[#1f2733]"
            onClick={() => onChange(clamp(value - 1))}
          >▼</button>
        </div>
      </div>
    </div>
  );
}

// ─── Composant principal ───────────────────────────────────────────────

/** Règle graduée des MESURES dans la barre des locators : un trait fin à
 * chaque mesure + le NUMÉRO de la mesure, alignés sur l'échelle RÉELLE du
 * contenu (locContentW, comme la zone de boucle et les poignées L/R). Le
 * contenu entier est translaté par le scroll → pas de calcul de visibilité.
 * Les numéros ne s'affichent que si la largeur d'une mesure le permet
 * (sinon un numéro toutes les K mesures, pour ne jamais se chevaucher).
 * pointer-events-none : la règle n'interfère ni avec les poignées ni avec
 * la zone de boucle. Composant STABLE (module-level + memo). */
const LocatorRuler = memo(function LocatorRuler({ totalBeats, contentW, beatsPerBar }: {
  totalBeats: number;
  contentW: number;
  beatsPerBar: number;
}) {
  const t = Math.max(1, totalBeats);
  const bpb = Math.max(1, Math.round(beatsPerBar));
  const sx = contentW / t; // px par beat (échelle réelle, étirement compris)
  const measurePx = bpb * sx;
  const measures = Math.ceil(t / bpb);
  // Espacement des numéros : chaque mesure si lisible (≥ 26 px), sinon
  // toutes les K mesures (K = ceil(26 / largeur) → jamais de chevauchement).
  const minNumPx = 26;
  const step = measurePx >= minNumPx ? 1 : Math.max(1, Math.ceil(minNumPx / Math.max(0.01, measurePx)));
  const marks: React.ReactNode[] = [];
  for (let m = 0; m < measures; m++) {
    const x = Math.round(m * bpb * sx);
    const numbered = m % step === 0;
    marks.push(
      <div key={m} className="absolute bottom-0 pointer-events-none" style={{ left: x }}>
        {/* Trait de mesure (plus marqué quand numéroté) */}
        <div
          className="w-px"
          style={{ height: numbered ? 9 : 5, background: numbered ? '#46557c' : '#25314f' }}
        />
        {numbered && (
          <span
            className="absolute left-[3px] font-mono leading-none"
            style={{ bottom: 2, fontSize: 9, color: '#7d8ab0' }}
          >
            {m + 1}
          </span>
        )}
      </div>
    );
  }
  return <>{marks}</>;
});

/** Poignée draggable d'un locator (L ou R) — composant STABLE (module-level) :
 * défini dans le corps de DawView, il serait REMONTÉ à chaque render pendant
 * le drag → perte de la capture du pointeur → déplacements par à-coups. */
function LocatorHandle({ side, beat, contentW, totalBeats, color, onMove }: {
  side: 'L' | 'R'; beat: number; contentW: number; totalBeats: number;
  color: string; onMove: (clientX: number) => void;
}) {
  return (
    <div
      className="absolute top-0 bottom-0 z-10 cursor-ew-resize select-none touch-none flex items-center justify-center"
      style={{ left: (beat * contentW) / Math.max(1, totalBeats) - 6, width: 12 }}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) onMove(e.clientX);
      }}
      onPointerUp={(e) => {
        if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
          (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
        }
      }}
    >
      <div className="w-[3px] h-full rounded-full" style={{ background: color }} />
      <span className="absolute top-0 left-1/2 -translate-x-1/2 text-[9px] font-bold" style={{ color }}>
        {side}
      </span>
    </div>
  );
}

export default function DawView({
  tracks, pianoNotes, audioTracks, onAudioTracksChange,
  onAudioUndoPush, onAudioUndo, onAudioRedo, audioCanUndo, audioCanRedo,
  onUpdateAudioTrack, onRemoveAudioTrack,
  onAddAudioTrack, onAttachAudioBuffers, playing, hasWav, tempo, loopOn, locL, locR, onLocatorsChange, sig, input, engine,
  onExportPdf,
  onPresets,
  onMidiExport,
  volume, onSetVolume, use432, onSet432, walkingBass, onSetWalkingBass, drumPattern, onSetDrumPattern,
  groove, onSetGroove,
  reggaeVars, onReggaeVarsChange,
  chords, highlighted, dragIdx,
  onClickChord, onDragStart, onDragOver, onDrop, onDragEnd, onDeleteRun,
  onInputChange, inputCursorRef,
  onSetSig,
  onPlay, onExtractWav, onTempoChange, onSetLoop,
  onSave, onLoad, onExport, onImport,
  sampleLoop, onSampleLoopChange,
  onAddTrack, onRemoveTrack, onDuplicateTrack, onUpdateTrack, onReorderTracks, onNotesChange, onPlayMidiAll, onHelp,
  onSelectMpe, mpeActive, onExportSection,
  onPostProd, bouncing,
  renderInstruments, onRenderInstrumentsChange,
  live, onLiveChange, liveBusy = false, liveError = null,
  onPreviewChord, onPreviewStopChord, onGridInsert,
  drumKit, onDrumKitChange, drumKitRev = 0, kitTarget = 9, onKitTargetChange, onTrackKitChange,
  onTrackChannelChange,
  status = '', statusColor = 'text-gray-400', lastAutosaveAt = null,
  markers, onMarkersChange,
  onInsertAnnotation, inputCaretRef,
  diatonicExt = false, onSetDiatonicExt,
  onPrepare,
}: DawViewProps) {
  // ── Transport local (Play/Pause/Stop/Begin + tête de lecture) ──
  type PlayState = 'idle' | 'playing' | 'paused';
  const [playState, setPlayState] = useState<PlayState>('idle');
  /** Canal dont la lane est AGRANDIE (PianoRoll intégré). Une seule à la
   * fois : la barre d'outils (dans la zone transport) pilote cette piste. */
  const [expandedCh, setExpandedCh] = useState<number | null>(null);
  /** Canal ouvert dans le Piano Roll MODAL (grande échelle) — ouvert depuis
   * le bouton ⛶ de la toolbar du PianoRoll intégré. Les deux partagent les
   * MÊMES notes (pianoNotes) : cohérence totale et instantanée. */
  const [modalPianoRoll, setModalPianoRoll] = useState<number | null>(null);

  /**
   * COLONNES DU MIXEUR DÉPLIÉES (bouton « … ») — demande Eric 19/09/2026 :
   * les pistes s'affichent par défaut en forme RÉDUITE (nom + volume) et le
   * bouton « … » élargit la colonne pour retrouver la carte complète
   * (instrument, kit, canal MIDI, FX, mute, solo, duplication…).
   * Clés : `midi-<canal>` et `audio-<id>`.
   */
  const [mixerWide, setMixerWide] = useState<Set<string>>(new Set());
  const mixerWideOf = (key: string) => mixerWide.has(key);
  const toggleMixerWide = (key: string) => setMixerWide(prev => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  /** Panneau « Variabilité reggae » (mode Navig) déployé ? */
  const [reggaeVarsOpen, setReggaeVarsOpen] = useLayoutPref('reggaeVarsOpen', LAYOUT_DEFAULTS.reggaeVarsOpen);
  /** Panneau « Accords (capsules) » (mode Navig) déployé ? */
  const [chordGridOpen, setChordGridOpen] = useLayoutPref('chordGridOpen', LAYOUT_DEFAULTS.chordGridOpen);
  /** Panneau « Accords & structure » (champ texte, mode Navig) déployé ? */
  const [chordInputOpen, setChordInputOpen] = useLayoutPref('chordInputOpen', LAYOUT_DEFAULTS.chordInputOpen);
  /** Panneau Annotations du champ d'édition — s'ouvre au clic dans le champ. */
  const [annotationsOpen, setAnnotationsOpen] = useState(false);
  /** Retour visuel du bouton « Réorganiser la structure ». */
  const [reorgMsg, setReorgMsg] = useState('');
  /** Accord en cours pendant la lecture — calculé depuis
   *  le playhead, pour la grille en capsules. */
  const [navChordIdx, setNavChordIdx] = useState(-1);
  useEffect(() => {
    if (playState !== 'playing') { setNavChordIdx(-1); return; }
    const id = setInterval(() => setNavChordIdx(chordIndexAtBeat(chords, getPlayheadPosition())), 100);
    return () => clearInterval(id);
  }, [playState, chords]);
  /** Clavier de piano vertical en marge (portal keys-slot) — rétractable par
   * l'utilisateur (bouton 🎹 de la toolbar), préférence persistée. */
  const [keysVisible, setKeysVisible] = useState(() => {
    try { return localStorage.getItem('chordzic_pr_keys') !== 'off'; } catch { return true; }
  });
  const toggleKeys = useCallback(() => {
    setKeysVisible(v => {
      const nv = !v;
      try { localStorage.setItem('chordzic_pr_keys', nv ? 'on' : 'off'); } catch { /* stockage indisponible */ }
      return nv;
    });
  }, []);
  /** Index de la piste agrandie (pour aligner le slot clavier sur sa lane). */
  const expandedIndex = tracks.findIndex(t => t.channel === expandedCh);
  /** Panneau supérieur : rétractable, deux onglets — 🎹 Piano (défaut, à la
   * place de la table de mixage) ou 🎚 Mixer. */
  const [panelOpen, setPanelOpen] = useLayoutPref('panelOpen', LAYOUT_DEFAULTS.panelOpen);
  const [panelTab, setPanelTab] = useLayoutPref<'live' | 'piano' | 'mixer'>('panelTab', LAYOUT_DEFAULTS.panelTab);
  /** Modal 🎛️ Instruments du rendu (SFZ/VST3 par piste). */
  const [showInstruments, setShowInstruments] = useState(false);
  const [showDrumKit, setShowDrumKit] = useState(false);
  /** Noms des percussions du kit SFZ assigné au canal drums (null → GM). */
  const [drumMap, setDrumMap] = useState<Record<number, string> | null>(null);

  // Kit drums : quand un instrument SFZ est assigné au canal 9, on demande
  // au serveur le mapping pitch → nom (marge du Piano Roll). Sinon table GM.
  useEffect(() => {
    let cancelled = false;
    const drumKit = renderInstruments[9];
    if (drumKit?.engine === 'sfz') {
      fetchDrumMap(drumKit.path).then(map => {
        if (!cancelled) setDrumMap(map);
      });
    } else {
      setDrumMap(null);
    }
    return () => { cancelled = true; };
  }, [renderInstruments]);
  /** Index de la piste en cours de drag (réordonnancement des lanes). */
  const [dragTrackIdx, setDragTrackIdx] = useState<number | null>(null);
  /** Index de la piste AUDIO en cours de drag (réordonnancement, comme les
   *  pistes MIDI — demande Eric 08/09). */
  const [dragAudioIdx, setDragAudioIdx] = useState<number | null>(null);
  /** Signature du dernier rendu : si le contenu change → re-rendu au Play. */
  const renderSigRef = useRef('');
  /** Signature de la config du clic au moment du dernier rendu. */
  const renderClickSigRef = useRef('');

  // ── Durée totale à afficher : la grille (input) + les notes, minimum 4 mesures
  const totalBeats = useMemo(() => {
    let max = MIN_BEATS;
    // Durée TOTALE de la grille : SOMME des durées des accords (chaque
    // accord de durée t dure 4/t beats) — l'ancien calcul prenait le MAX
    // d'un seul accord (4/t) → totalBeats ≈ 1 ou MIN_BEATS → le ticker MIDI
    // stoppait/enroulait la tête à MI-MORCEAU (son coupé au mauvais moment).
    let sum = 0;
    for (const tok of input.split(/\s+/)) {
      const { base, repeat } = parseRepeat(tok);
      const m = base.match(/^(\d+):/);
      if (m) sum += (4 / parseInt(m[1], 10)) * repeat;
    }
    if (sum > 0) max = Math.max(max, sum);
    for (const list of Object.values(pianoNotes)) {
      for (const n of list) max = Math.max(max, n.startTime + n.duration);
    }
    return Math.ceil(max);
  }, [input, pianoNotes]);

  // ── Zoom molette des lanes (centré sur le curseur, tête de lecture intacte) ──
  const [lanePpb, setLanePpb] = useState(LANE_PPB);
  const lanePpbRef = useRef(LANE_PPB);
  const lanesScrollRef = useRef<HTMLDivElement>(null);
  /** Largeur VISIBLE du conteneur de scroll (px) — pour les canvas fenêtrés
   * (fond des lanes, grille) : jamais plus large que le viewport. */
  const [lanesViewportW, setLanesViewportW] = useState(0);
  useEffect(() => {
    const el = lanesScrollRef.current;
    if (!el) return;
    const measure = () => setLanesViewportW(el.clientWidth);
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, []);

  // ── Split HORIZONTAL interne à la timeline (phase 1b) : colonne des NOMS de
  // pistes ⇄ zone des LANES. La largeur de la colonne est une préférence en
  // PIXELS (168 px par défaut) : elle reste STABLE quand la fenêtre change de
  // taille (un simple % dériverait : 23 % d'un écran large ≠ 168 px).
  // react-resizable-panels n'accepte que des POURCENTAGES → on convertit dans
  // les deux sens (application et retour du glisser-déposer).
  // ⚠️ Le ref d'un PanelGroup est un handle impératif, PAS un nœud DOM : on
  // mesure donc un conteneur dédié (timelineGroupRef).
  const [timelineNamesPx, setTimelineNamesPx] = useLayoutPref<number>('timelineNamesPx', TIMELINE_NAMES_PX);
  const timelineGroupRef = useRef<HTMLDivElement>(null);
  const timelineSplitRef = useRef<ImperativePanelGroupHandle>(null);
  const [timelineGroupW, setTimelineGroupW] = useState(0);
  useEffect(() => {
    const el = timelineGroupRef.current;
    if (!el) return;
    const measure = () => setTimelineGroupW(el.clientWidth);
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, []);
  /** Pct (0-100) de la colonne des noms pour la largeur mesurée. */
  const namesPct = () => panelPctFromPx(timelineNamesPx, timelineGroupW, { minPx: TIMELINE_NAMES_MIN_PX, maxPx: TIMELINE_NAMES_MAX_PX });
  // Applique la largeur en PIXELS — à chaque changement de préférence OU de
  // largeur disponible (la colonne garde sa taille absolue).
  useEffect(() => {
    if (!timelineGroupW) return;
    const pct = panelPctFromPx(timelineNamesPx, timelineGroupW, { minPx: TIMELINE_NAMES_MIN_PX, maxPx: TIMELINE_NAMES_MAX_PX });
    timelineSplitRef.current?.setLayout([pct, 100 - pct]);
  }, [timelineGroupW, timelineNamesPx]);
  /** Retour du glisser : % → pixels (mémorisé ; tolérance anti-boucle). */
  const handleTimelineLayout = useCallback((layout: number[]) => {
    if (!timelineGroupW || !layout?.length) return;
    const px = (layout[0] * timelineGroupW) / 100;
    const clamped = Math.round(Math.min(TIMELINE_NAMES_MAX_PX, Math.max(TIMELINE_NAMES_MIN_PX, px)));
    setTimelineNamesPx((prev) => (Math.abs(prev - clamped) < 3 ? prev : clamped));
  }, [timelineGroupW, setTimelineNamesPx]);

  // ── ORDRE des zones du cœur (phase 2) : personnalisable au glisser-déposer,
  // mémorisé. On ne déplace QUE les <Panel> (clés stables) → aucun démontage,
  // les états internes (zoom des Piano Rolls, scroll, onglets, sélections)
  // survivent au réordonnancement.
  const [zoneOrder, setZoneOrder] = useLayoutPref<string[]>('zoneOrder', ZONE_ORDER_DEFAULT);
  const zoneDragIdRef = useRef<string | null>(null);
  /** Ordre NORMALISÉ : ordre mémorisé (filtré) puis zones connues manquantes. */
  const orderedZones = useMemo(() => {
    const kept = (Array.isArray(zoneOrder) ? zoneOrder : []).filter((z) => z in ZONE_META);
    return [...kept, ...ZONE_ORDER_DEFAULT.filter((z) => !kept.includes(z))];
  }, [zoneOrder]);
  const moveZone = useCallback((from: string | null, to: string) => {
    if (!from || from === to) return;
    // ⚠️ La lib mémorise sa disposition en tableau POSITIONNEL (clé = ensemble
    // des ids) : après un réordonnancement, elle réappliquerait les tailles
    // aux mauvaises zones. On efface donc sa sauvegarde → chaque zone repart
    // de sa taille par défaut (identité), puis l'utilisateur peut réajuster.
    resetPanelLayouts(['chordzic_core_v1']);
    setZoneOrder((prev) => {
      const base = (Array.isArray(prev) ? prev : []).filter((z) => z in ZONE_META);
      const list = [...base, ...ZONE_ORDER_DEFAULT.filter((z) => !base.includes(z))];
      const fi = list.indexOf(from);
      const ti = list.indexOf(to);
      if (fi < 0 || ti < 0) return prev;
      list.splice(fi, 1);
      list.splice(ti, 0, from);
      return list;
    });
  }, [setZoneOrder]);
  const onZoneDragStart = useCallback((zid: string, e: React.DragEvent) => {
    zoneDragIdRef.current = zid;
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  }, []);
  const onZoneDragEnd = useCallback(() => { zoneDragIdRef.current = null; }, []);
  const onZoneDragOver = useCallback((e: React.DragEvent) => {
    if (zoneDragIdRef.current) {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    }
  }, []);
  const onZoneDrop = useCallback((zid: string, e: React.DragEvent) => {
    e.preventDefault();
    moveZone(zoneDragIdRef.current, zid);
    zoneDragIdRef.current = null;
  }, [moveZone]);
  /** Accessibilité : déplace une zone d'un cran (↑ = monter, ↓ = descendre). */
  const moveZoneBy = useCallback((zid: string, delta: number) => {
    const i = orderedZones.indexOf(zid);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= orderedZones.length) return;
    moveZone(zid, orderedZones[j]);
  }, [orderedZones, moveZone]);

  // ── Locators [L, R[ : barre de boucle au-dessus des lanes, synchronisée
  // au scroll horizontal (même échelle beats→px que la zone de contenu). ──
  const LOC_BAR_H = 26; // hauteur de la barre des locators (px) — loge la règle graduée des mesures
  const [lanesScrollLeft, setLanesScrollLeft] = useState(0);
  const locBarRef = useRef<HTMLDivElement>(null);
  const [locBarW, setLocBarW] = useState(0);
  /** Contenu TRANSLATÉ de la barre (pour la conversion pointeur→beat : son
   * rect inclut le translate → la position dans le contenu est exacte,
   * scroll horizontal compris). */
  const locContentRef = useRef<HTMLDivElement>(null);
  /** Largeur RÉELLE du contenu des lanes (mesurée) : la barre doit être sur
   * la MÊME échelle que les lanes, quel que soit le zoom/l'étirement. */
  const lanesContentRef = useRef<HTMLDivElement>(null);
  const [lanesContentW, setLanesContentW] = useState(0);
  useEffect(() => {
    const el = lanesContentRef.current;
    if (!el) return;
    const measure = () => setLanesContentW(el.getBoundingClientRect().width);
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, []);
  // Snap des locators : celui du PianoRoll intégré (même snap que les notes
  // insérées) — remonté via onSnapChange. Défaut : snap du PianoRoll.
  const [locSnapUnit, setLocSnapUnit] = useState(DEFAULT_SNAP_UNIT);
  const [locSnapEnabled, setLocSnapEnabled] = useState(true);
  const handleLocSnap = useCallback((unit: number, enabled: boolean) => {
    setLocSnapUnit(unit);
    setLocSnapEnabled(enabled);
  }, []);
  useEffect(() => {
    const el = locBarRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setLocBarW(el.clientWidth));
    ro.observe(el);
    setLocBarW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  /** Largeur réelle du contenu des lanes (étiré si plus court que le
   * viewport) — MESURÉE pour rester pile sur l'échelle des lanes après zoom. */
  const locContentW = lanesContentW || Math.max(totalBeats * lanePpb, locBarW || 1);
  /** Échelle effective des lanes (px/beat) : les lanes compactes dessinent
   * avec largeur_réelle/totalBeats (étirées) — le PianoRoll intégré doit
   * utiliser la MÊME échelle, sinon sa grille est décalée des autres pistes
   * (et les locators ne tombent plus sur sa grille). */
  const laneEffectivePpb = lanesContentW > 0 ? lanesContentW / Math.max(1, totalBeats) : lanePpb;

  // ── Hauteur MINIMALE du plan de travail (phase 3) ────────────────────────
  // Le PROJET peut exiger plus de hauteur que l'écran (beaucoup de pistes) :
  // on publie un plancher CSS que la coquille applique → la PAGE défile au
  // lieu d'écraser les zones. Sous ce plancher, rien ne change (l'app occupe
  // exactement l'écran).
  const workMinH = useMemo(() => {
    const lanes =
      tracks.reduce((a, t) => a + (expandedCh === t.channel ? LANE_PIANOROLL_H : LANE_COMPACT_H) + 4, 0) +
      audioTracks.length * AUDIO_LANE_H;
    // Timeline = barre des locators + bande des repères + entrée + en-tête.
    const timelineH = LOC_BAR_H + MARKER_LANE_H + 44 + lanes;
    const HEADER = 60;      // en-tête de l'app (titre, Nouveau, ❓)
    const DAW_CHROME = 44;  // marges + bordure + ligne de statut de DawView
    const HANDLES = 24;     // 3 séparateurs de zones
    const FLOORS = { transport: 96, controle: 130, superieur: 130 };
    return Math.round(
      HEADER + DAW_CHROME + FLOORS.transport + FLOORS.controle + FLOORS.superieur + timelineH + HANDLES,
    );
  }, [tracks, audioTracks, expandedCh]);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.style.setProperty('--chordzic-work-min-h', `${workMinH}px`);
    return () => { document.documentElement.style.removeProperty('--chordzic-work-min-h'); };
  }, [workMinH]);

  // Initialisation : locators jamais touchés (0/0) → R = fin du morceau
  // (zone [0, totalBeats[ = boucle complète, poignées aux extrémités).
  useEffect(() => {
    if (locR <= locL && totalBeats > 0) {
      onLocatorsChange(0, totalBeats);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalBeats]);

  /** Déplace un locator (drag) : pointeur → beat avec snap-to-grid (entier).
   * Le contenu translaté : getBoundingClientRect inclut le translate →
   * clientX − rect.left = position dans le contenu, sans gérer le scroll. */
  const moveLocator = (side: 'L' | 'R', clientX: number) => {
    const el = locContentRef.current;
    if (!el) return;
    // Rect du contenu TRANSLATÉ : clientX − rect.left = position dans le
    // contenu (le translate −scrollLeft est inclus) → aucun décalage au drag
    // même après un scroll horizontal.
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const raw = ((clientX - rect.left) * Math.max(1, totalBeats)) / Math.max(1, rect.width);
    // Snap-to-grid : le MÊME snap que les notes insérées (PianoRoll intégré),
    // pas seulement le temps entier.
    const snapped = locSnapEnabled ? snapToGrid(raw, locSnapUnit) : raw;
    if (side === 'L') {
      const v = Math.max(0, Math.min(snapped, locR - 1));
      if (v !== locL) onLocatorsChange(v, locR);
    } else {
      const v = Math.max(locL + 1, Math.min(snapped, Math.ceil(totalBeats)));
      if (v !== locR) onLocatorsChange(locL, v);
    }
  };

  /** Ppb minimum pour montrer TOUTE la piste (fit-to-width). Le panneau
   * de scroll ne contient que le CONTENU (labels séparés, fixes à gauche). */
  const minPpbFor = (el: HTMLElement) => minLanePpb(el.clientWidth, totalBeats);

  useEffect(() => {
    const el = lanesScrollRef.current;
    if (!el) return;
    const handler = (e: WheelEvent) => {
      // La molette sur le Piano Roll INTÉGRÉ est gérée par le composant
      // (scroll vertical du registre / zoom Ctrl / scroll horizontal Shift) —
      // ne PAS zoomer les lanes par-dessus (bug « le scroll zoome aussi »).
      const t = e.target as HTMLElement | null;
      if (t && t.closest && t.closest('[data-pr-scroll]')) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const xView = e.clientX - rect.left;              // souris dans le viewport
      const oldPpb = lanePpbRef.current;
      // Largeur réelle de la zone des notes (étirée si < viewport)
      const contentW = Math.max(el.scrollWidth, 1);
      // Beat pointé par la souris
      const beat = ((xView + el.scrollLeft) * totalBeats) / contentW;
      // Zoom exponentiel nuancé : fin au geste doux, rapide au geste fort
      const factor = Math.exp(-e.deltaY * 0.0015);
      const newPpb = clampLanePpb(oldPpb * factor, el.clientWidth, totalBeats, LANE_ZOOM_MAX);
      if (Math.abs(newPpb - oldPpb) < 0.01) return;
      lanePpbRef.current = newPpb;
      setLanePpb(newPpb);
      // Le beat pointé reste sous le curseur après le zoom
      requestAnimationFrame(() => {
        if (lanesScrollRef.current) {
          const el2 = lanesScrollRef.current;
          const newContentW = Math.max(totalBeats * newPpb, el2.clientWidth);
          el2.scrollLeft = Math.max(0, (beat * newContentW) / totalBeats - xView);
        }
      });
    };
    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  }, [totalBeats]);

  // Re-clamp quand la durée change (grille chargée) OU quand la ZONE est
  // redimensionnée : `lanesViewportW` est remesuré par le ResizeObserver du
  // conteneur de scroll → poignée de panneau, fenêtre et zoom navigateur
  // passent tous par là (phase 1c : fit-to-width recalculé au resize).
  useEffect(() => {
    const el = lanesScrollRef.current;
    if (!el) return;
    const clamp = () => {
      const minPpb = minPpbFor(el);
      if (lanePpbRef.current < minPpb) {
        lanePpbRef.current = minPpb;
        setLanePpb(minPpb);
      }
    };
    clamp();
    window.addEventListener('resize', clamp);
    return () => window.removeEventListener('resize', clamp);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalBeats, lanesViewportW]);

  /** Vrai quand le sampler navigateur a réellement chargé le kit (pads > 0).
   *  Entre dans la signature de rendu (voir contentSig). */
  const [kitBrowserReady, setKitBrowserReady] = useState(false);
  /** 🥁 Noms des kits perso disponibles (sélecteur du Mixer). */
  const [drumKitNames, setDrumKitNames] = useState<string[]>([]);
  useEffect(() => {
    listKits().then(ks => setDrumKitNames(ks.map(k => k.name))).catch(() => {});
  }, [drumKitRev]);

  const contentSig = useMemo(
    () => JSON.stringify({
      input, tempo,
      notes: pianoNotes,
      tracks: tracks.map(t => `${t.channel}:${t.program}:${t.volume}:${t.mute}:${t.label}:${JSON.stringify(t.fx ?? FX_ZERO)}`),
      // ⚠️ LE KIT DOIT ÊTRE DANS LA SIGNATURE : sinon le buffer déjà rendu (avec
      // les drums GM) est RÉUTILISÉ au ▶ Play alors que le sampler navigateur
      // joue aussi le kit → DOUBLE batterie (charley décalé de quelques ms).
      kit: drumKit ?? '',
      kitRev: drumKitRev,
      kitAudio: kitBrowserReady,
    }),
    [input, tempo, pianoNotes, tracks, drumKit, drumKitRev, kitBrowserReady],
  );

  // ── Afficheurs (compteurs) ─────────────────────────────────────
  const beatsPerBar = (() => {
    const n = parseInt(sig.split('/')[0] ?? '', 10);
    return Number.isFinite(n) && n > 0 ? n : 4;
  })();

  // ── Vumètres par piste (énergie des notes actives à la position courante) ──
  const [levels, setLevels] = useState<Record<number, number>>({});
  /** Vumètres à ~10 fps (imperceptible) : le setLevels re-rend le DAW — on
   * l évite à chaque tick de lecture (optimisation C). */
  const lastLevelsRef = useRef(0);
  const refreshLevels = useCallback((beats: number) => {
    const now = Date.now();
    if (now - lastLevelsRef.current < 100) return;
    lastLevelsRef.current = now;
    const cur: Record<number, number> = {};
    for (const t of tracks) {
      const notes = pianoNotes[t.channel] ?? [];
      let maxV = 0, sumV = 0;
      for (const n of notes) {
        if (beats >= n.startTime && beats < n.startTime + n.duration) {
          if (n.velocity > maxV) maxV = n.velocity;
          sumV += n.velocity;
        }
      }
      cur[t.channel] = Math.min(1, (maxV + 0.25 * sumV) / 127);
    }
    setLevels(prev => {
      const keys = new Set([...Object.keys(prev).map(Number), ...Object.keys(cur).map(Number)]);
      const out: Record<number, number> = {};
      for (const ch of keys) out[ch] = Math.max(cur[ch] ?? 0, (prev[ch] ?? 0) * 0.85);
      return out;
    });
  }, [tracks, pianoNotes]);

  // ── Lecture MIDI globale (transport) : état, tête de lecture, stop ──
  const [midiPlaying, setMidiPlaying] = useState(false);
  const midiTimerRef = useRef<number | null>(null);
  const midiStartRef = useRef(0);
  const midiFromRef = useRef(0);

  const stopMidi = useCallback(async () => {
    setMidiPlaying(false);
    if (midiTimerRef.current !== null) {
      clearInterval(midiTimerRef.current);
      midiTimerRef.current = null;
    }
    try { await fetch(`${API_BASE}/navig-stop-midi`, { method: 'POST' }); } catch { /* ignore */ }
  }, []);

  const startMidi = useCallback((fromBeats = 0, excludeChannel?: number, recAfterBeats?: number): Promise<boolean> => {
    // Toggle exclusif : la lecture MIDI remplace la lecture WAV (sinon le
    // WAV — et son clic mixé — continue de tourner par-dessus le MIDI).
    if (playState === 'playing') {
      engine.stop();
      setPlayState('idle');
      setLevels({});
    }
    const result = onPlayMidiAll(fromBeats, excludeChannel, recAfterBeats);
    setMidiPlaying(true);
    midiStartRef.current = performance.now();
    midiFromRef.current = fromBeats;
    setPlayheadPosition(fromBeats);
    if (midiTimerRef.current !== null) clearInterval(midiTimerRef.current);
    midiTimerRef.current = window.setInterval(() => {
      const elapsedSec = (performance.now() - midiStartRef.current) / 1000;
      const beats = midiFromRef.current + (elapsedSec * tempo) / 60;
      // Intervalle de boucle (locators) : la tête wrappe dans [L, R[ —
      // même référentiel que le backend (navig-play-midi boucle [L, R[).
      const loopEnd = locR > locL ? locR : totalBeats;
      const loopStart = locR > locL ? locL : 0;
      if (beats >= loopEnd) {
        if (loopOn) {
          // BOUCLE (repeat) : la tête repart au début de l'intervalle et la
          // lecture CONTINUE — le backend boucle déjà ; NE PAS appeler
          // stopMidi() ici (ça tuait la boucle à la fin du 1er passage).
          setPlayheadPosition(loopStart + ((beats - loopStart) % (loopEnd - loopStart)));
          return;
        }
        setPlayheadPosition(totalBeats);
        stopMidi();
        return;
      }
      setPlayheadPosition(beats);
    }, 50);
    return result;
  }, [onPlayMidiAll, tempo, totalBeats, stopMidi, engine, playState, loopOn, locL, locR]);

  /** Bascule la lecture MIDI globale (bouton ▶ MIDI et raccourci
   * Shift+Espace du PianoRoll) : démarre à la position courante (respectant
   * la boucle) ou arrête si elle tourne déjà. */
  const toggleMidiPlay = useCallback(() => {
    if (midiPlaying) stopMidi();
    else startMidi(computeStartBeats(loopOn, locL, locR, getPlayheadPosition()));
  }, [midiPlaying, stopMidi, startMidi, loopOn, locL, locR]);

  const doStop = useCallback(() => {
    stopMidi();
    engine.stop();
    // 🥁 Kit navigateur : couper les voix et armer un nouveau départ.
    kitTickActiveRef.current = false;
    kitPlayerRef.current?.stop();
    stopAllKits();
    setPlayState('idle');
    setPlayheadPosition(0);
    setLevels({});
    // Si un enregistrement audio tourne (peu importe le bouton ■ utilisé :
    // piste ou transport), on termine la prise proprement (commit du clip).
    if (audioRecStateRef.current !== 'off') {
      window.__audioDbg?.('■ transport pendant un REC audio → arrêt de la prise');
      void stopAudioRecRef.current();
    }
  }, [engine, stopMidi]);

  const doBegin = useCallback(() => {
    stopMidi();
    engine.stop();
    setPlayState('idle');
    setPlayheadPosition(0);
    setLevels({});
  }, [engine, stopMidi]);

  const doPlay = useCallback(() => {
    // Réveil du contexte audio du kit DANS le geste utilisateur (sinon le
    // navigateur peut garder le contexte « suspended » → batterie muette).
    resumeAllKits();
    if (playState === 'paused') {
      engine.resumePianoRoll();
      setPlayState('playing');
      return;
    }
    // Re-rendre si le CONTENU a changé OU si la config du clic a changé
    // (la case « Dans le rendu », la sortie, le son, le volume…). Sans ça,
    // Play rejouait l'ancien buffer (rendu avant l'activation du clic).
    // En mode SÉPARÉ (sortie dédiée), on re-rend TOUJOURS : la lecture est
    // serveur (double canaux), il n'y a pas de buffer local à rejouer.
    const clickSig = getClickSig();
    let clickSeparated = false;
    try { clickSeparated = !!(JSON.parse(clickSig) as { out_device?: string | null }).out_device; } catch { /* ignore */ }
    // Démarrage : si le repeat boucle [L, R[ et que la tête est AU-DELÀ de
    // l'intervalle, la lecture revient au locator gauche. Une tête avant L
    // (dont 0 par défaut) joue depuis la tête — le premier Play doit
    // entendre le début du morceau, pas sauter à L (bug locator L ≠ 001.1).
    const startBeats = computeStartBeats(loopOn, locL, locR, getPlayheadPosition());
    if (clickSeparated || contentSig !== renderSigRef.current || clickSig !== renderClickSigRef.current) {
      renderSigRef.current = contentSig;
      renderClickSigRef.current = clickSig;
      setPlayheadPosition(startBeats);
      onPlay(startBeats);
    } else {
      // Buffer déjà rendu → jouer depuis la position de la tête
      engine.playNavigFrom((startBeats * 60) / tempo, loopOn);
    }
    setPlayState('playing');
  }, [playState, contentSig, engine, onPlay, tempo, loopOn, locL, locR]);

  const doPause = useCallback(() => {
    engine.pausePianoRoll();
    // 🥁 Kit navigateur : couper les voix ; la reprise recale la frontière.
    kitTickActiveRef.current = false;
    kitPlayerRef.current?.stop();
    stopAllKits();
    setPlayState('paused');
  }, [engine]);

  /** Scrub : clic sur une lane → déplace la tête. En lecture MIDI, relance
   * la lecture MIDI depuis la position cliquée. */
  const doScrub = useCallback(async (beats: number) => {
    setPlayheadPosition(beats);
    if (midiPlaying) {
      await stopMidi();
      startMidi(beats);
      return;
    }
    if (playState === 'playing' || playState === 'paused') {
      engine.seekNavig((beats * 60) / tempo);
    }
  }, [playState, engine, tempo, midiPlaying, stopMidi, startMidi]);

  // Ticker : position de lecture → ligne verticale (+ détection de fin)
  const doStopRef = useRef(doStop);
  doStopRef.current = doStop;
  useEffect(() => {
    if (playState !== 'playing') return;
    const id = setInterval(() => {
      const raw = engine.getPianoRollPositionRaw();
      const dur = engine.getPianoRollDuration();
      if (raw < 0 || dur <= 0) return;
      // Intervalle de boucle EFFECTIF : la fin est BORNÉE à la durée réelle du
      // morceau — un locator droit placé APRÈS la dernière mesure ne doit pas
      // empêcher le wrap (sinon la tête ne boucle plus et tout se décale).
      const win = loopOn
        ? loopWindowSec(locL, locR, tempo, dur)
        : { start: 0, end: dur, looping: false };
      const endSec = win.looping ? win.end : dur;
      // ── 🥁 KIT DE BATTERIE PERSO : programmé PAR CE TICKER (même position
      // et MÊME wrap que la tête de lecture → cohérence de boucle garantie).
      // Plus de ticker séparé : il dépendait d'effets React (ordre, fermetures)
      // et pouvait ne jamais démarrer (batterie muette jusqu'à un changement).
      const sampler = kitSamplersRef.current.values().next().value?.sampler;
      const player = kitPlayerRef.current;
      if (kitMapRef.current.size > 0 && sampler && player && !midiPlayingRef.current) {
        void sampler.resume();
        const spb = 60 / Math.max(40, tempo);
        const sec = win.looping ? wrapLoopPositionSec(raw, win.start, win.end) : raw;
        const beat = sec / spb;
        if (!kitTickActiveRef.current) {
          player.start(beat);
          kitTickActiveRef.current = true;
        }
        player.tick(beat, spb, sampler.currentTime, null);
      }
      if (raw >= endSec - 0.05) {
        // Fin de boucle (wrap vers L) ou fin naturelle du buffer (Stop).
        if (!win.looping) { doStopRef.current(); return; }
        const wrapped = wrapLoopPositionSec(raw, win.start, win.end);
        const b = (wrapped * tempo) / 60;
        setPlayheadPosition(b);
        refreshLevels(b);
        return;
      }
      const b = (raw * tempo) / 60;
      setPlayheadPosition(b);
      refreshLevels(b);
    }, 40);
    return () => clearInterval(id);
  }, [playState, engine, tempo, loopOn, refreshLevels, locL, locR]);

  // ── 🥁 Kit de batterie perso : lecture par le NAVIGATEUR ───────────────
  // Quand un kit est assigné, la piste batterie/percus est MUTÉE dans le
  // rendu (engine) et jouée ici, en Web Audio, calée sur la tête de lecture.
  const kitPlayerRef = useRef<KitTrackPlayer | null>(null);
  /** 🥁 MULTI-KIT : un sampler PAR kit utilisé par les pistes de percussion. */
  const kitSamplersRef = useRef(new Map<string, { sampler: DrumSampler; pads: Map<number, DrumSample> }>());
  /** Vrai quand les coups du kit sont programmés pour la lecture en cours. */
  const kitTickActiveRef = useRef(false);
  /** Canal → kit de la piste de percussion (lu en LIVE par le déclencheur). */
  const kitMap = useMemo(() => {
    const m = new Map<number, string>();
    for (const t of tracks) if ((t.channel === 9 || t.drums) && t.kit && t.kit.trim()) m.set(t.channel, t.kit.trim());
    return m;
  }, [tracks]);
  const kitMapRef = useRef(kitMap);
  kitMapRef.current = kitMap;
  /** Coupe / réveille TOUS les samplers de kit. */
  const stopAllKits = useCallback(() => {
    for (const e of kitSamplersRef.current.values()) e.sampler.stopAll();
  }, []);
  const resumeAllKits = useCallback(() => {
    for (const e of kitSamplersRef.current.values()) void e.sampler.resume();
  }, []);
  const midiPlayingRef = useRef(midiPlaying);
  midiPlayingRef.current = midiPlaying;
  /** Abonnés aux coups joués (l'éditeur fait clignoter les pads). */
  const hitSubsRef = useRef(new Set<(note: number) => void>());
  const subscribeHits = useCallback((cb: (note: number) => void) => {
    hitSubsRef.current.add(cb);
    return () => { hitSubsRef.current.delete(cb); };
  }, []);
  /** Volume master courant (lu par le déclencheur du kit — chaîne complète). */
  const masterVolRef = useRef(volume);
  masterVolRef.current = volume;

  /** SOLO actif (au moins une piste MIDI **ou** AUDIO en solo) : les pistes
   *  non solo sont coupées au mixage — lanes, mixeur, sampler de batterie et
   *  tous les payloads de son (voir lib/solo.ts). */
  const soloOn = useMemo(() => anySolo(tracks, audioTracks), [tracks, audioTracks]);

  /** 🚩 PISTE REPÈRES : liste courante + repère sélectionné (bandeau
   *  d'édition). Le parent (ChordApp) conserve l'état → sauvegardé. */
  const markerList = useMemo(() => markers ?? [], [markers]);
  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null);
  const selectedMarker = markerList.find(m => m.id === selectedMarkerId) ?? null;
  /** Ajoute un repère d'une mesure à la tête de lecture (bouton ➕). */
  const addMarkerAtPlayhead = useCallback(() => {
    const { markers: next, marker } = addMarkerAt(markerList, getPlayheadPosition(), {
      snapUnit: locSnapUnit, snapEnabled: locSnapEnabled,
      totalBeats, widthBeats: beatsPerBarOf(sig),
    });
    if (marker) { onMarkersChange?.(next); setSelectedMarkerId(marker.id); }
  }, [markerList, locSnapUnit, locSnapEnabled, totalBeats, sig, onMarkersChange]);

  /** Notes de percussion à jouer (piano rolls du DAW, canaux de percussion),
   *  vélocités pondérées par le VOLUME DE PISTE — et piste MUTÉE (ou coupée
   *  par un SOLO) = silencieuse (le sampler doit refléter le mixeur). */
  const kitNotes = useMemo(
    () =>
      kitNotesFromPianoRolls(
        pianoNotes,
        drumChannelsOf(tracks),
        Object.fromEntries(tracks.map(t => [t.channel, { volume: t.volume, mute: effectiveMute(t, soloOn) }])),
      ),
    [pianoNotes, tracks, soloOn],
  );

  // Charge (décode) UN sampler PAR kit utilisé par les pistes de percussion.
  useEffect(() => {
    const names = [...new Set(kitMap.values())];
    // Retire les samplers des kits qui ne sont plus utilisés.
    for (const [name, entry] of kitSamplersRef.current) {
      if (!names.includes(name)) { entry.sampler.stopAll(); kitSamplersRef.current.delete(name); }
    }
    if (names.length === 0) {
      kitPlayerRef.current?.stop();
      setKitBrowserReady(false);
      return;
    }
    let cancelled = false;
    (async () => {
      for (const name of names) {
        if (cancelled) return;
        if (kitSamplersRef.current.has(name)) continue;
        try {
          // ⚠️ MÊME contexte audio que la lecture (même sortie, même horloge).
          const s = new DrumSampler(engine.ensureAudioContext());
          s.onTrigger = (note: number) => { for (const cb of hitSubsRef.current) cb(note); };
          const kit = await loadKit(name);
          if (cancelled) return;
          await s.loadKit(kit, f => kitFileUrl(name, f));
          if (cancelled) return;
          kitSamplersRef.current.set(name, {
            sampler: s,
            pads: new Map(kit.samples.map(x => [x.note, x])),
          });
        } catch {
          /* kit indisponible : rendu serveur conservé (non muté) */
        }
      }
      if (!cancelled) {
        setKitBrowserReady([...kitSamplersRef.current.values()].some(e => e.sampler.loadedPads > 0));
      }
    })();
    return () => { cancelled = true; };
  }, [kitMap, drumKitRev, engine]);

  // Crée le planificateur UNE fois : il route chaque coup vers le sampler du
  // kit de SA piste (multi-kit).
  useEffect(() => {
    if (kitPlayerRef.current) return;
    kitPlayerRef.current = new KitTrackPlayer((n, when) => {
      const name = kitMapRef.current.get(n.channel);
      if (!name) return;
      const entry = kitSamplersRef.current.get(name);
      if (!entry) return;
      const pad = entry.pads.get(n.pitch);
      // Volume MASTER appliqué aussi (le sampler reflète toute la chaîne).
      entry.sampler.noteOn(n.pitch, pad, n.velocity / 127, when, masterVolRef.current / 127);
    }, 0.4);
  }, []);

  /** Diagnostic à l'écran du kit (notes / prêt / contexte audio) — visible
   *  à côté du bouton 🥁 pendant la lecture. */
  const [kitDiag, setKitDiag] = useState('');
  useEffect(() => {
    if (!drumKit) { setKitDiag(''); return; }
    const upd = () => {
      const s = kitSamplersRef.current.get(drumKit)?.sampler;
      const n = kitNotes.length;
      const warn = n === 0 || s?.state !== 'running';
      setKitDiag(`${n === 0 ? '⚠️ 0' : n} notes batterie · ${kitBrowserReady ? 'prêt' : 'chargement…'} · audio ${s?.state ?? '—'}${warn ? ' ⚠️' : ''}`);
    };
    upd();
    const id = window.setInterval(upd, 1000);
    return () => clearInterval(id);
  }, [drumKit, kitBrowserReady, kitNotes]);

  // Fournit les notes au planificateur (le ticker du playhead les programme).
  useEffect(() => { kitPlayerRef.current?.setNotes(kitNotes); }, [kitNotes]);

  // 🛡️ FILE DE SÉCURITÉ — le navigateur ne prend la batterie QUE s'il a
  // réellement des coups à jouer (kit chargé ET notes présentes). Sinon le
  // RENDU SERVEUR garde la batterie (kit mixé côté serveur) → **jamais de
  // silence**, même si le piano roll batterie est vide ou en cours de
  // pré-remplissage. Source unique de vérité pour `kitBrowserActive`.
  useEffect(() => {
    const active = kitBrowserReady && kitNotes.length > 0;
    engine.setKitBrowserActive(active);
    engine.setKitBrowserChannels(active ? [...kitMap.keys()] : []);
  }, [engine, kitBrowserReady, kitNotes, kitMap]);
  // Intervalle de boucle (locators) → moteur Web Audio : loopStart/loopEnd
  // des sources locales (mode « Dans le rendu ») + wrap de position.  // Grille EFFECTIVE (tempo MIDI µs arrondi, comme partout ailleurs) : le
  // WAV et le clic sont échantillonnés sur floor(60e6/tempo) µs/noire — une
  // conversion théorique 60/tempo décalerait le repeat [L, R[ de la grille
  // réelle (~26 µs/noire à 133 BPM) et la contrainte de boucle du sample
  // ((R−L)/mesure entier) ne serait jamais exacte.
  useEffect(() => {
    const beatSec = tempoMicrosPerBeat(Math.max(40, tempo)) / 1e6;
    const secL = locL * beatSec;
    const secR = locR * beatSec;
    engine.setLoopInterval(locR > locL ? secL : 0, locR > locL ? secR : 0);
  }, [engine, locL, locR, tempo]);

  // Quand ChordApp arrête la lecture (stop externe, édition…)
  useEffect(() => {
    if (!playing && playState !== 'idle') {
      setPlayState('idle');
      setPlayheadPosition(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  const toggleExpanded = (ch: number) => {
    setExpandedCh(prev => (prev === ch ? null : ch));
  };

  // ── Panneau piano (mode Navig) ─────────────────────────────────────
  /** Piste cible du panneau : celle dont la lane est AGRANDIE (PianoRoll
   * intégré) — « sélectionnée en amont » par l'utilisateur. */
  const targetTrackLabel = expandedCh !== null
    ? tracks.find(t => t.channel === expandedCh)?.label ?? null
    : null;

  /** LivePiano cliquable (mode Navig) : la note part sur le CANAL de la
   * piste cible → elle sonne avec l'instrument de la piste (le serveur
   * applique aussi le mapping drums natif). */
  const navigPlayNote = useCallback((pitch: number, on: boolean) => {
    void sendPianoNote(pitch, on, expandedCh ?? undefined);
  }, [expandedCh]);

  /** Illumination du piano par la piste jouée (activable/désactivable,
   * préférence persistée). */
  const [illumOn, setIllumOn] = useState(() => {
    try { return localStorage.getItem('chordzic_piano_illum') !== 'off'; } catch { return true; }
  });
  const toggleIllum = useCallback(() => {
    setIllumOn(v => {
      const nv = !v;
      try { localStorage.setItem('chordzic_piano_illum', nv ? 'on' : 'off'); } catch { /* stockage indisponible */ }
      return nv;
    });
  }, []);

  /** Pitchs ACTIFS de la piste sélectionnée à la position de lecture —
   * même tête pour la lecture WAV et MIDI → illumination fidèle au contenu
   * joué. Figée à la pause (position courante), vide à l'arrêt. */
  /** Notes de la piste cible (illumination) — stables ; le panneau calcule
   * les pitchs actifs via le store playhead (sans re-render du DAW). */
  // Notes de la piste agrandie pour l'illumination du LivePiano. Tableau
  // STABLE (useMemo + constante module) : une nouvelle référence à chaque
  // render relançait l'effet d'illumination en boucle (« Maximum update
  // depth exceeded »).
  const trackNotes = useMemo(
    () => (expandedCh !== null ? (pianoNotes[expandedCh] ?? EMPTY_NOTES) : EMPTY_NOTES),
    [expandedCh, pianoNotes],
  );

  /** Insère l'accord reconnu en NOTES dans la piste sélectionnée : fin de
   * la piste (beat entier), durée = une mesure de la signature courante.
   * Les notes insérées sont les pitchs RÉELLEMENT joués, dans l'ordre
   * d'appui (pas de réordonnancement par le dictionnaire d'harmonie). */
  const handlePianoInsert = useCallback((_chord: RecognizedChord, pitches: number[]) => {
    if (expandedCh === null || pitches.length === 0) return;
    const existing = pianoNotes[expandedCh] ?? [];
    const lastEnd = existing.reduce((m, n) => Math.max(m, n.startTime + n.duration), 0);
    const start = Math.ceil(lastEnd);
    const beatsPerBar = sig === '3/4' ? 3 : sig === '6/8' ? 6 : 4;
    onNotesChange(expandedCh, [...existing, ...pitchesToPianoNotes(pitches, start, beatsPerBar)]);
  }, [expandedCh, pianoNotes, onNotesChange, sig]);

  // ── Lien MIDI clavier (disconnect / reconnect) ────────────────────────
  // Géré par <MidiLinkButton /> (état /live-input + POST /live-input-link) —
  // présent dans la barre de transport Navig ET dans le mode Live.

  // ── Enregistrement AUDIO (piste audio 🎙️ — mode Navig) ─────────────
  /** Deux modes (règle Eric 04/09) :
   *  - TRANSPORT EN LECTURE → « à la volée » : capture immédiate, AUCUN
   *    précompte, le morceau continue de défiler ;
   *  - À L'ARRÊT → décompte 4 clics puis le morceau démarre au 1er temps de
   *    la mesure en cours (play-along) en même temps que l'enregistrement.
   * La pose du clip applique la compensation de latence matérielle
   * (`audioLatencyMs`, variable serveur /audio-in-latency) : le signal du
   * piano arrive au navigateur avec quelques ms de délai (USB/PipeWire) —
   * le clip est décalé PLUS TÔT pour rester calé sur la grille au zoom. */
  const [audioRecState, setAudioRecState] = useState<'off' | 'countdown' | 'on'>('off');
  const audioRecStateRef = useRef(audioRecState);
  audioRecStateRef.current = audioRecState;
  /** Génération de session : un STOP incrémente → toute startAudioRecSession
   * en attente (play-along async) ABANDONNE au réveil (course STOP/start qui
   * ré-activait l'enregistrement sur un AudioContext fermé — bug 19:19). */
  const audioRecGenRef = useRef(0);
  /** Mode de la session en cours : 'live' (volée) ou 'countdown' (play-along). */
  const audioRecModeRef = useRef<'live' | 'countdown'>('live');
  /** Vrai si le métronome EXTERNE a été lancé par CETTE prise audio (il faut
   * alors l'arrêter avec elle — un métronome lancé à la main n'est pas touché). */
  const audioMetroRef = useRef(false);
  /** Piste audio CIBLE (celle dont le bouton ● REC a été pressé). */
  const [audioRecTarget, setAudioRecTarget] = useState<string | null>(null);
  const audioRecTargetRef = useRef<string | null>(null);
  audioRecTargetRef.current = audioRecTarget;
  /** Compensation de latence d'entrée (ms) — variable SERVEUR (0-500). */
  const [audioLatencyMs, setAudioLatencyMs] = useState(0);
  const [audioRecLevel, setAudioRecLevel] = useState(0);
  const [audioRecSec, setAudioRecSec] = useState(0);
  const [audioRecError, setAudioRecError] = useState<string | null>(null);
  /** Statut du DERNIER arrêt (diagnostic visible : bloc posé ou erreur). */
  const [audioLastStop, setAudioLastStop] = useState<string | null>(null);
  /** Vrai entre la fin du décompte et le démarrage EFFECTIF du play-along
   * (rendu du morceau) — l'UI affiche « ⏳ play-along… ». */
  const [audioRecStarting, setAudioRecStarting] = useState(false);
  /** Waveform EN DIRECT pendant l'enregistrement : min/max par chunk + cumul
   * d'échantillons (l'éditeur de la piste cible dessine le bloc qui grandit). */
  const livePeaksMinRef = useRef<number[]>([]);
  const livePeaksMaxRef = useRef<number[]>([]);
  const livePeaksCumRef = useRef<number[]>([]);
  const [livePeaksVersion, setLivePeaksVersion] = useState(0);
  /** Vumètres de lecture RÉELS par piste audio (0..1) — poll ~8×/s. */
  const [audioLevels, setAudioLevels] = useState<Record<string, number>>({});
  /** Gain d'enregistrement (dB, 0..24) + normalisation −1 dBFS — appliqués
   * numériquement à l'ARRÊT de la prise (fichier + lecture + waveform). */
  const [recGainDb, setRecGainDb] = useState(() => {
    try { return Math.min(REC_GAIN_MAX_DB, Math.max(0, Number(localStorage.getItem('chordzic_rec_gain_db')) || REC_GAIN_DEFAULT_DB)); } catch { return REC_GAIN_DEFAULT_DB; }
  });
  const [recNormalize, setRecNormalize] = useState(() => {
    try { return localStorage.getItem('chordzic_rec_norm') === '1'; } catch { return false; }
  });
  const changeRecGain = (db: number) => {
    const next = Math.max(0, Math.min(REC_GAIN_MAX_DB, db));
    setRecGainDb(next);
    try { localStorage.setItem('chordzic_rec_gain_db', String(next)); } catch { /* ignore */ }
  };
  const toggleRecNormalize = () => {
    setRecNormalize(v => {
      const nv = !v;
      try { localStorage.setItem('chordzic_rec_norm', nv ? '1' : '0'); } catch { /* ignore */ }
      return nv;
    });
  };
  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [audioInDevice, setAudioInDevice] = useState(() => {
    try { return localStorage.getItem('chordzic_audio_in') ?? 'default'; } catch { return 'default'; }
  });
  const audioTracksRef = useRef(audioTracks);
  audioTracksRef.current = audioTracks;

  // ── UNDO/REDO des gestes d'édition audio (blocs) ────────────────────
  /** Snapshot de l'état AVANT le geste en cours (null = pas de geste). */
  const audioBeforeRef = useRef<AudioTrackState[] | null>(null);
  /** Démarre un geste d'édition (drag, scinder, coller, supprimer…). */
  const audioEditStart = useCallback(() => {
    if (audioBeforeRef.current === null) audioBeforeRef.current = audioTracksRef.current;
  }, []);
  /** Termine le geste : pousse l'état d'avant dans l'historique SI l'état a
   * réellement changé (les gestes sans effet ne créent pas d'entrée undo). */
  const audioEditEnd = useCallback(() => {
    const before = audioBeforeRef.current;
    audioBeforeRef.current = null;
    if (before && before !== audioTracksRef.current) onAudioUndoPush(before);
  }, [onAudioUndoPush]);
  /** Commit avec synchronisation IMMÉDIATE du ref (la fin de geste compare
   * les références — le ref doit suivre sans attendre le re-render). */
  const commitAudioTracks = useCallback((next: AudioTrackState[]) => {
    audioTracksRef.current = next;
    onAudioTracksChange(next);
  }, [onAudioTracksChange]);
  /** Annule / rétablit — jamais pendant un geste en cours. */
  const doAudioUndo = useCallback(() => {
    if (audioBeforeRef.current !== null) return;
    onAudioUndo();
  }, [onAudioUndo]);
  const doAudioRedo = useCallback(() => {
    if (audioBeforeRef.current !== null) return;
    onAudioRedo();
  }, [onAudioRedo]);

  /** Réordonne les pistes AUDIO (drag & drop des lanes, panneau des pistes)
   * — même logique que les pistes MIDI : l'ordre du tableau est partagé par
   * le panneau des pistes, les lanes et le mixeur. Geste d'édition : undo/
   * redo audio (Ctrl+Z) le couvre comme les autres manipulations. */
  const reorderAudioTracks = useCallback((from: number, to: number) => {
    const cur = audioTracksRef.current;
    if (from === to || from < 0 || to < 0 || from >= cur.length || to >= cur.length) return;
    audioEditStart();
    commitAudioTracks(moveChord(cur, from, to));
    audioEditEnd();
  }, [audioEditStart, commitAudioTracks, audioEditEnd]);

  // Raccourcis clavier UNDO/REDO audio : Ctrl+Z / Ctrl+Maj+Z / Ctrl+Y.
  // Ignorés quand une piste MIDI est agrandie ou un Piano Roll modal ouvert
  // (ce sont EUX qui répondent à Ctrl+Z — historique des notes) et quand on
  // tape dans un champ (grille, titre…).
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (expandedCh !== null || modalPianoRoll !== null) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      if (mod && k === 'z' && e.shiftKey) { e.preventDefault(); doAudioRedo(); }
      else if (mod && k === 'y') { e.preventDefault(); doAudioRedo(); }
      else if (mod && k === 'z') { e.preventDefault(); doAudioUndo(); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [expandedCh, modalPianoRoll, doAudioUndo, doAudioRedo]);

  // ── Presse-papiers audio (copier/coller de blocs entre pistes) ───────
  const [, setClipboardTick] = useState(0);
  useEffect(() => subscribeProjectClipboard(() => setClipboardTick(n => n + 1)), []);
  const hasAudioClipboard = isAudioClipboard(getProjectClipboard());
  const clipSnapUnit = locSnapEnabled ? locSnapUnit : 0;

  /** Copie TOUS les blocs d'une piste audio (presse-papiers projet). Les
   * buffers décodés voyagent AVEC la copie (audioBuffers par fichier) : un
   * collage dans une AUTRE piste doit garder le contenu, pas seulement les
   * cadres (fix 07/09). */
  const copyWholeAudioTrack = (t: AudioTrackState) => {
    if ((t.clips ?? []).length === 0) return;
    setProjectClipboard(makeAudioClipboard(t.clips, t.id, t.name, true));
  };

  /** Colle le presse-papiers audio dans la piste `t` (en-tête de piste) :
   * même piste d'origine → relatif (à la tête de lecture) ; autre piste →
   * miroir (mêmes emplacements). */
  const pasteAudioTo = (t: AudioTrackState) => {
    const cb = getProjectClipboard();
    if (!isAudioClipboard(cb)) return;
    const mode = cb.sourceTrackId === t.id ? 'relative' : 'mirror';
    const anchorRaw = mode === 'relative' ? getPlayheadPosition() : 0;
    const pasted = pasteAudioClips(t.clips ?? [], cb.audioClips, mode, anchorRaw, clipSnapUnit, makeAudioTrackId);
    if (pasted === (t.clips ?? [])) return;
    audioEditStart();
    // Fix 07/09 : les fichiers inconnus de la piste CIBLE sont transportés
    // par le presse-papiers — avant, seuls les CADRES étaient collés (ni
    // waveform ni son : rebind ne connaissait pas ces fichiers).
    const withBuf = applyCarriedBuffers(pasted, cb.audioBuffers ?? {});
    commitAudioTracks(audioTracksRef.current.map(x =>
      x.id === t.id ? { ...x, clips: rebindClipBuffers(withBuf, x.clips) } : x));
    audioEditEnd();
    // Copie faite pendant l'affichage « chargement… » : rien à transporter
    // (audioBuffers à null) → on re-fetche depuis le serveur.
    const missing = stillUnbuffered(
      cb.audioClips.map(c => c.file),
      audioTracksRef.current.find(x => x.id === t.id)?.clips ?? [],
    );
    if (missing.length > 0) onAttachAudioBuffers(missing);
  };

  // ── Import d'un fichier audio LOCAL (wav/mp3) ─────────────────────────
  /** Input file caché du bouton « 📥 Importer » (barre 🎙️ Entrée). */
  const audioImportRef = useRef<HTMLInputElement | null>(null);
  /** true pendant un import (bouton désactivé + libellé ⏳). */
  const [audioImporting, setAudioImporting] = useState(false);

  /** Importe un fichier audio local (.wav/.mp3) dans une NOUVELLE piste
   * audio : décodage navigateur (wav OU mp3) → ré-encodage WAV PCM 24 bits
   * stéréo → upload serveur (le backend ne stocke que du WAV, pipeline
   * existant inchangé) → piste avec un bloc PLEIN à la tête de lecture
   * (aimanté si Snap actif). Annulable (Ctrl+Z) comme tout geste d'édition
   * audio. */
  const importAudioFile = async (file: File) => {
    const label = file.name || 'fichier';
    window.__audioDbg?.(`📥 import : ${label} (${(file.size / 1024 / 1024).toFixed(1)} Mo)`);
    setAudioRecError(null);
    const lower = label.toLowerCase();
    if (!lower.endsWith('.wav') && !lower.endsWith('.mp3')) {
      setAudioRecError('Import refusé : « ' + label + ' » n\u2019est pas un fichier .wav ou .mp3');
      return;
    }
    if (file.size > 250 * 1024 * 1024) {
      setAudioRecError('Import refusé : fichier > 250 Mo');
      return;
    }
    setAudioImporting(true);
    setAudioLastStop(`📥 Import de « ${label} »… (décodage)`);
    const Ctor = window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctor();
    try {
      void ctx.resume().catch(() => { /* décodage possible même suspendu */ });
      const data = await file.arrayBuffer();
      const buffer = await ctx.decodeAudioData(data);
      const durSec = buffer.duration;
      window.__audioDbg?.(`📥 décodé : ${durSec.toFixed(1)} s · ${buffer.sampleRate} Hz · ${buffer.numberOfChannels} ch`);
      if (!(durSec > 0.01)) throw new Error('fichier vide ou illisible');
      // Ré-encodage WAV 24 bits stéréo (mono → dupliqué) — le serveur ne
      // stocke que du WAV ; le format source (wav/mp3) n'a plus
      // d'importance ensuite.
      const l = buffer.getChannelData(0);
      const r = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : l;
      const blob = encodeWavPcm([l, r], buffer.sampleRate, 24);
      if (blob.size > 250 * 1024 * 1024) {
        throw new Error('fichier trop long une fois encodé en WAV (> 250 Mo) — importez un extrait');
      }
      setAudioLastStop(`📥 Upload de « ${label} »…`);
      // Le backend sanitisé le nom (anti-traversal) et ajoute le timestamp.
      const stem = label.replace(/\.[^.]+$/, '').trim().slice(0, 60) || 'import';
      const resp = await fetch(`${API_BASE}/audio-upload`, {
        method: 'POST',
        headers: { 'x-filename': stem },
        body: blob,
      });
      if (!resp.ok) throw new Error('upload refusé (' + resp.status + ')');
      const j = (await resp.json()) as { name?: unknown };
      const name = typeof j.name === 'string' && j.name ? j.name : stem;
      const anchorRaw = getPlayheadPosition();
      const anchor = clipSnapUnit > 0 ? snapBeatToGrid(anchorRaw, clipSnapUnit) : anchorRaw;
      const track = importedAudioTrack(
        importedTrackName(label),
        name,
        anchor,
        durSec,
        buffer,
      );
      audioEditStart();
      commitAudioTracks([...audioTracksRef.current, track]);
      audioEditEnd();
      const mes = Math.floor(Math.max(0, anchor) / 4) + 1;
      setAudioLastStop(`✅ « ${label} » importé → piste « ${track.name} » (${durSec.toFixed(1)} s @ mesure ${mes})`);
      window.__audioDbg?.(`✅ import OK → ${name}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error('[📥 import]', e);
      window.__audioDbg?.('❌ import : ' + msg);
      setAudioRecError('⚠️ Import impossible : ' + msg);
      setAudioLastStop(null);
    } finally {
      try { void ctx.close(); } catch { /* ignore */ }
      setAudioImporting(false);
      if (audioImportRef.current) audioImportRef.current.value = '';
    }
  };

  // Refs de session
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const audioWorkletRef = useRef<AudioWorkletNode | null>(null);
  const audioAccRef = useRef(new ChunkAccumulator());
  /** Fréquence d'échantillonnage de la session en cours (pour l'aperçu live). */
  const audioRecSrRef = useRef(48000);
  const audioAccStartWallRef = useRef(0);
  /** Beat de l'ANCRE : position du morceau quand la capture « compte » —
   * à la volée : beat au 1er chunk ; play-along : 1er temps de la mesure. */
  const audioAnchorBeatRef = useRef(0);
  /** Murale de l'ancre (performance.now) — le pré-roll avant l'ancre est
   * retiré à l'arrêt (silence de décompte/ouverture). */
  const audioAnchorWallRef = useRef(0);
  const audioTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioCountdownRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audioMeterLastRef = useRef<Float32Array | null>(null);

  /** Charge la compensation de latence serveur (défaut 0). */
  const refreshAudioLatency = useCallback(async () => {
    try {
      const r = await fetch(`${API_BASE}/audio-in-latency`);
      const j = await r.json();
      if (typeof j.ms === 'number') setAudioLatencyMs(j.ms);
    } catch { /* serveur injoignable — on garde la valeur courante */ }
  }, []);
  useEffect(() => { refreshAudioLatency(); }, [refreshAudioLatency]);

  /** Règle la compensation (boutons ±5 ms) — persistée côté serveur. */
  const changeAudioLatency = (delta: number) => {
    setAudioLatencyMs(prev => {
      const next = Math.max(0, Math.min(500, prev + delta));
      fetch(`${API_BASE}/audio-in-latency`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ms: next }),
      }).catch(() => { /* serveur injoignable */ });
      return next;
    });
  };

  const refreshAudioInputs = useCallback(async () => {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      setAudioInputs(all.filter(d => d.kind === 'audioinput'));
    } catch { setAudioInputs([]); }
  }, []);
  useEffect(() => { refreshAudioInputs(); }, [refreshAudioInputs]);

  const changeAudioInDevice = (deviceId: string) => {
    setAudioInDevice(deviceId);
    try { localStorage.setItem('chordzic_audio_in', deviceId); } catch { /* ignore */ }
  };

  /** Ouvre le flux micro avec repli : deviceId exact → défaut → sans
   * contrainte. AGC/annulation/écho coupés : le niveau capté = niveau réel
   * du piano (calibrage fiable — règle Eric 04/09). */
  const openAudioStream = async (deviceId: string): Promise<MediaStream> => {
    const base = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
    const attempts: MediaTrackConstraints[] = [];
    if (deviceId && deviceId !== 'default') attempts.push({ deviceId: { exact: deviceId } });
    if (deviceId !== 'default') attempts.push({ deviceId: 'default' });
    attempts.push({});
    let lastErr: unknown = null;
    for (const a of attempts) {
      try {
        return await navigator.mediaDevices.getUserMedia({ audio: { ...base, ...a } });
      } catch (e) { lastErr = e; }
    }
    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
  };

  /** Met la tête de lecture à `beats` puis démarre le transport (même
   * chemin que le bouton Play — buffer en cache = départ instantané, sinon
   * rendu puis lecture). Résout quand la lecture a EFFECTIVEMENT démarré. */
  const startPlaybackAt = useCallback(async (beats: number): Promise<boolean> => {
    try {
      setPlayheadPosition(beats);
      doPlay();
    } catch (e) {
      setAudioRecError('Play-along impossible : ' + (e instanceof Error ? e.message : String(e)));
      return false;
    }
    if (engine.pianoRollActive) return true; // départ instantané (cache)
    // Rendu en cours (ou lecture serveur) : attendre que la musique démarre.
    return new Promise<boolean>(resolve => {
      const id = setInterval(() => {
        if (engine.pianoRollActive) {
          clearInterval(id);
          resolve(true);
        }
      }, 25);
      setTimeout(() => { clearInterval(id); resolve(engine.pianoRollActive); }, 15000);
    });
  }, [engine, doPlay]);

  /** Démarre la session d'enregistrement réelle (ancre posée) :
   * - live      : ancre = 1er chunk audio (beat = tête de lecture) ;
   * - countdown : ancre = 1er temps de la mesure en cours (play-along). */
  const startAudioRecSession = async (mode: 'live' | 'countdown') => {
    if (audioRecStateRef.current === 'off') return;
    const gen = audioRecGenRef.current;
    audioRecModeRef.current = mode;
    if (mode === 'countdown') {
      // 1er temps de la mesure EN COURS (prochaine barre si on est en
      // milieu de mesure) — le morceau démarre à cet endroit.
      const bpb = beatsPerBarOf(sig);
      const head = getPlayheadPosition();
      const barStart = head % bpb === 0 ? head : Math.ceil(head / bpb) * bpb;
      audioAnchorBeatRef.current = barStart;
      setAudioRecStarting(true);
      const ok = await startPlaybackAt(barStart);
      setAudioRecStarting(false);
      // STOP pendant le démarrage du play-along (rendu ~1-3 s) ? → abandon :
      // le contexte a été fermé par le stop, ne pas ré-activer la session.
      if (gen !== audioRecGenRef.current || audioRecStateRef.current === ('off' as 'off' | 'countdown' | 'on')) {
        window.__audioDbg?.('start annulé : STOP pendant l attente du play-along');
        return;
      }
      if (!ok) {
        // Play-along indisponible : on enregistre QUAND MÊME (décompte seul)
        // avec un avertissement visible — jamais de prise perdue en silence.
        setAudioRecError('⚠️ Play-along non démarré — enregistrement sur le décompte seul.');
      }
    } else {
      audioAnchorBeatRef.current = getPlayheadPosition();
    }
    audioAnchorWallRef.current = performance.now();
    // L'accumulateur repart de l'ancre → l'origine du pré-roll est l'ancre.
    audioAccStartWallRef.current = performance.now();
    audioAccRef.current.reset();
    window.__audioDbg?.(`ancre posée beat=${audioAnchorBeatRef.current.toFixed(2)} (${mode})`);
    // Waveform live : repart de l'ancre (le pré-roll n'est pas dessiné).
    livePeaksMinRef.current = [];
    livePeaksMaxRef.current = [];
    livePeaksCumRef.current = [];
    setLivePeaksVersion(v => v + 1);
    audioMeterLastRef.current = null;
    setAudioRecLevel(0);
    setAudioRecSec(0);
    setAudioRecState('on');
    audioTimerRef.current = setInterval(() => {
      const last = audioMeterLastRef.current;
      if (last) setAudioRecLevel(Math.min(100, Math.round(rmsOf(last) * 400)));
      setAudioRecSec((performance.now() - audioAnchorWallRef.current) / 1000);
      setLivePeaksVersion(v => v + 1); // waveform live (100 ms)
    }, 100);
  };

  /** Arrête la session : retire le pré-roll (jusqu'à l'ancre), applique la
   * compensation de latence, assemble le WAV 24 bits, upload serveur et
   * écrit la prise dans la piste cible. */
  const stopAudioRecRef = useRef<() => Promise<void>>(async () => {});
  const stopAudioRecSession = async () => {
    window.__audioDbg?.(`stopAudioRecSession : étatRef=${audioRecStateRef.current}, mode=${audioRecModeRef.current}`);
    if (audioRecStateRef.current === 'off') return;
    const mode = audioRecModeRef.current;
    const targetId = audioRecTargetRef.current;
    const wasRecording = audioRecStateRef.current === 'on';
    audioRecGenRef.current++; // invalide toute startAudioRecSession en attente
    audioRecStateRef.current = 'off'; // synchrone (pas d'attente de render)
    setAudioRecState('off');
    setAudioRecTarget(null);
    audioRecTargetRef.current = null;
    // Fin de prise : le métronome EXTERNE lancé pour elle s'arrête aussi
    // (décompte + clic de la prise).
    if (audioMetroRef.current) {
      audioMetroRef.current = false;
      void stopMetroRec();
    }
    try {
      if (audioCountdownRef.current) { clearTimeout(audioCountdownRef.current); audioCountdownRef.current = null; }
      if (audioTimerRef.current) { clearInterval(audioTimerRef.current); audioTimerRef.current = null; }
      const node = audioWorkletRef.current; audioWorkletRef.current = null;
      if (node) { try { node.disconnect(); } catch (e) { window.__audioDbg?.('⚠️ disconnect : ' + String(e)); } }
      if (audioStreamRef.current) {
        try {
          audioStreamRef.current.getTracks().forEach(t => t.stop());
        } catch (e) { window.__audioDbg?.('⚠️ stop tracks : ' + String(e)); }
        audioStreamRef.current = null;
      }
    } catch (e) { window.__audioDbg?.('⚠️ cleanup : ' + String(e)); }
    window.__audioDbg?.('nettoyage ok — assemblage…');
    const ctx = audioCtxRef.current;
    audioCtxRef.current = null;
    if (!wasRecording) {
      window.__audioDbg?.(`arrêt avant capture (wasRecording=${wasRecording})`);
      setAudioLastStop('⏹ Arrêt avant capture (rien à poser)');
      if (ctx) { try { ctx.close(); } catch { /* ignore */ } }
      if (mode === 'countdown') doStop();
      return;
    }
    // ⚠️ Le contexte n'est fermé qu'APRÈS l'assemblage. S'il a déjà été fermé
    // (course STOP/start), un contexte JETABLE sert à créer le buffer : la
    // prise n'est JAMAIS perdue.
    try {
      {
        const { chL, chR } = audioAccRef.current.toChannels();
        window.__audioDbg?.(`éch capturés : ${chL.length}`);
        if (chL.length > 0) {
          const sr = ctx ? ctx.sampleRate : audioRecSrRef.current;
          // Pré-roll : tout ce qui précède l'ANCRE (décompte / ouverture du
          // flux) est du silence — retiré pour que le clip commence pile à
          // l'ancre (sinon le clip démarre avec des secondes de vide).
          // ⚠️ performance.now() est en MILLISECONDES : conversion en secondes
          // avant × sr (bug 19:33 : ms×sr → pré-roll « infini » → clip vidé).
          const leadMs = Math.max(0, audioAnchorWallRef.current - audioAccStartWallRef.current);
          const lead = Math.max(0, Math.min(chL.length, Math.round((leadMs / 1000) * sr)));
          const srcL = lead > 0 ? chL.subarray(lead) : chL;
          const srcR = lead > 0 ? chR.subarray(lead) : chR;
          if (lead > 0) window.__audioDbg?.(`pré-roll retiré : ${(leadMs / 1000).toFixed(2)} s (${lead} éch)`);
          if (srcL.length === 0) {
            window.__audioDbg?.('⚠️ rien après le pré-roll — prise ignorée');
            setAudioLastStop('⚠️ Prise vide après pré-roll (réessaie)');
          }
          if (srcL.length > 0) {
            // Gain d'enregistrement + normalisation (numériques, à l'arrêt) :
            // la capture reste brute, le traitement est appliqué ICI (fichier,
            // lecture et waveform cohérents). Crête cible −1 dBFS.
            applyRecordGain([srcL, srcR], { gainDb: recGainDb, normalize: recNormalize });
            // Compensation de latence matérielle : le clip est posé PLUS TÔT
            // de `audioLatencyMs` (le signal arrive en retard au navigateur).
            const latencyBeats = ((audioLatencyMs || 0) / 1000) * (tempo / 60);
            const startBeat = Math.max(0, audioAnchorBeatRef.current - latencyBeats);
            const bufCtx = ctx ?? (() => {
              const Ctor = window.AudioContext ||
                (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
              const t = new Ctor();
              void t.resume().catch(() => {});
              return t;
            })();
            const buffer = bufCtx.createBuffer(2, srcL.length, sr);
            buffer.copyToChannel(srcL, 0);
            buffer.copyToChannel(srcR, 1);
            if (!ctx) { try { bufCtx.close(); } catch { /* ignore */ } }
            window.__audioDbg?.(`buffer créé (${srcL.length} éch) — encodage…`);
            const blob = encodeWavPcm([srcL, srcR], sr, 24);
            const fname = `prise_${Date.now()}.wav`;
            const existing = audioTracksRef.current.find(t => t.id === targetId);
            if (existing) {
              const durationSec = samplesToDurationSec(srcL.length, sr);
              // ✅ NOUVELLE PRISE = un bloc AJOUTÉ (règle Eric 19:40 : les
              // prises précédentes RESTENT — plus de remplacement).
              const clip = withClipBuffer(takeClip('', startBeat, durationSec), buffer);
              const clipId = clip.id;
              const updated: AudioTrackState = {
                ...existing,
                volume: existing.volume ?? 100,
                clips: [...existing.clips, clip],
              };
              // COMMIT OPTIMISTE : le bloc apparaît IMMÉDIATEMENT — l'upload
              // suit en arrière-plan et renseigne le fichier du clip.
              window.__audioDbg?.(`commit prise : dur=${durationSec.toFixed(2)} s, startBeat=${startBeat.toFixed(2)}, clips=${updated.clips.length}`);
              commitAudioTracks(audioTracksRef.current.map(t => (t.id === targetId ? updated : t)));
              const mes = Math.floor(startBeat / 4) + 1;
              setAudioLastStop(`✅ Prise posée : ${durationSec.toFixed(1)} s @ mesure ${mes} (upload en cours…)`);
              window.__audioDbg?.('✅ prise commitée — statut posé');
              void (async () => {
                try {
                  const resp2 = await fetch(`${API_BASE}/audio-upload`, {
                    method: 'POST',
                    headers: { 'x-filename': fname },
                    body: blob,
                  });
                  if (!resp2.ok) throw new Error(`Upload refusé (${resp2.status})`);
                  const j2 = await resp2.json();
                  const name2 = typeof j2.name === 'string' ? j2.name : fname;
                  commitAudioTracks(audioTracksRef.current.map(t =>
                    t.id === targetId
                      ? { ...t, clips: t.clips.map(c => (c.id === clipId ? { ...c, file: name2 } : c)) }
                      : t,
                  ));
                  setAudioLastStop(prev => prev ? prev.replace('(upload en cours…)', `(fichier ${name2})`) : prev);
                } catch (e2) {
                  const msg = e2 instanceof Error ? e2.message : String(e2);
                  console.error('[🎙️ stop] upload :', e2);
                  setAudioRecError('⚠️ Prise conservée mais NON sauvegardée : ' + msg);
                  setAudioLastStop('⚠️ Bloc posé (non sauvegardé : ' + msg + ')');
                }
              })();
            }
            refreshAudioInputs();
          }
        }
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error('[🎙️ stop] erreur assemblage :', e);
      window.__audioDbg?.('❌ assemblage : ' + msg);
      setAudioRecError(msg);
      setAudioLastStop('❌ ' + msg);
    } finally {
      if (ctx) { try { ctx.close(); } catch { /* ignore */ } }
      // Play-along lancé par le Rec (à l'arrêt) → on coupe la lecture ;
      // à la volée, le morceau défilait déjà → on le laisse tourner.
      if (mode === 'countdown') doStop();
    }
    return;
  };

  /** Bascule REC ↔ STOP d'une piste audio :
   *  - transport en lecture → enregistrement À LA VOLÉE (aucun précompte) ;
   *  - à l'arrêt → décompte 4 clics puis play-along au 1er temps de la mesure.
   * Le bouton d'une piste alterne donc ● REC / ■ STOP (ergonomie Eric 04/09). */
  stopAudioRecRef.current = stopAudioRecSession;

  const toggleAudioRecFor = async (trackId: string) => {
    window.__audioDbg?.(`●/■ cliqué piste ${trackId} (état=${audioRecState})`);
    if (audioRecState !== 'off') {
      window.__audioDbg?.('→ STOP : stopAudioRecSession');
      try {
        await stopAudioRecSession();
      } catch (e) {
        window.__audioDbg?.('❌ stop a levé : ' + (e instanceof Error ? e.message : String(e)));
      }
      return;
    }
    setAudioRecError(null);
    audioRecTargetRef.current = trackId;
    setAudioRecTarget(trackId);
    const liveMode = playState === 'playing';
    audioRecModeRef.current = liveMode ? 'live' : 'countdown';
    audioRecGenRef.current++;
    window.__audioDbg?.(`→ REC démarré (mode ${liveMode ? 'volée' : 'play-along'}, gen=${audioRecGenRef.current})`);
    setAudioRecState('countdown'); // transitoire : devient 'on' à l'ancre
    // ── PRÉPARATION (mode play-along) : on CHAUFFE LE RENDU du morceau avant
    // le décompte. Sans ça, le morceau ne démarrait qu'après le rendu (1-3 s
    // APRÈS la fin du décompte) → musique et métronome désalignés.
    if (!liveMode && onPrepare && contentSig !== renderSigRef.current) {
      setAudioRecStarting(true); // indicateur « préparation… » de la piste
      try {
        await onPrepare();
        // Cache chaud : le play-along démarrera instantanément (doPlay ne
        // relancera pas de rendu — même signature de contenu).
        renderSigRef.current = contentSig;
        renderClickSigRef.current = getClickSig();
        window.__audioDbg?.('préparation du play-along terminée (cache chaud)');
      } catch (e) {
        window.__audioDbg?.('⚠️ préparation du play-along : ' + String(e));
      }
      setAudioRecStarting(false);
      // STOP demandé pendant la préparation → abandon propre.
      if (audioRecStateRef.current === ('off' as 'off' | 'countdown' | 'on')) return;
    }
    try {
      const Ctor = window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctor();
      audioCtxRef.current = ctx;
      audioRecSrRef.current = ctx.sampleRate || 48000;
      const stream = await openAudioStream(audioInDevice);
      audioStreamRef.current = stream;
      await ctx.audioWorklet.addModule('recorder-worklet.js');
      const src = ctx.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(ctx, 'chordzic-recorder');
      node.port.onmessage = (ev: MessageEvent<{ ch0: Float32Array; ch1: Float32Array }>) => {
        // À LA VOLÉE : dès le 1er chunk on pose l'ancre et on démarre la
        // session (reset de l'accumulateur) AVANT de pousser ce chunk — le
        // 1er bloc n'est pas perdu et la waveform live part de l'ancre.
        if (liveMode && audioRecStateRef.current === 'countdown') {
          audioAccStartWallRef.current = performance.now();
          audioAnchorBeatRef.current = getPlayheadPosition();
          void startAudioRecSession('live');
        }
        if (audioAccStartWallRef.current === 0) {
          // 1er chunk (mode play-along) : l'accumulation commence ICI
          // (l'ouverture du flux a pris quelques centaines de ms).
          audioAccStartWallRef.current = performance.now();
          audioAccRef.current.reset();
        }
        audioAccRef.current.push(ev.data.ch0, ev.data.ch1);
        // Waveform LIVE (min/max par chunk + cumul d'échantillons) — seuls
        // les chunks APRÈS l'ancre sont gardés (reset dans la session).
        if (audioRecStateRef.current === 'on') {
          const d = ev.data.ch0;
          let mn = 1, mx = -1;
          for (let i = 0; i < d.length; i++) {
            const v = d[i];
            if (v < mn) mn = v;
            if (v > mx) mx = v;
          }
          const prev = livePeaksCumRef.current.length > 0
            ? livePeaksCumRef.current[livePeaksCumRef.current.length - 1]
            : 0;
          livePeaksMinRef.current.push(mn);
          livePeaksMaxRef.current.push(mx);
          livePeaksCumRef.current.push(prev + d.length);
        }
        audioMeterLastRef.current = ev.data.ch0;
      };
      // Sortie sur gain 0 : le worklet est PROCESSÉ sans monitorer le micro
      // sur les enceintes (retour/écho). Le pianiste s'entend via le piano.
      const mute = ctx.createGain();
      mute.gain.value = 0;
      src.connect(node);
      node.connect(mute);
      mute.connect(ctx.destination);
      audioWorkletRef.current = node;
      // ⚠️ resume() AVANT de planifier les clics : sur un contexte suspendu,
      // currentTime est GELÉ → tous les clics partiraient en même temps
      // (bug « le décompte ne fonctionne pas »). On l'attend explicitement.
      await ctx.resume().catch(() => {});
      if (liveMode) {
        // À la volée : pas de précompte (déclenché au 1er chunk ci-dessus),
        // mais le MÉTRONOME EXTERNE clique pendant toute la prise.
        const t = epochPourDecompte(300);
        if (await startMetroRec({ tempo, sig, targetEpochMs: t })) audioMetroRef.current = true;
        return;
      }
      // À l'arrêt : DÉCOMPTE par le MÉTRONOME EXTERNE (metro1.2.py), puis
      // play-along au 1er temps de la mesure en cours. Le premier clic est
      // demandé à une date ABSOLUE (pré-roll = temps de démarrage du script) :
      // le script s'aligne dessus au ms près et continue de cliquer pendant
      // toute la prise. Repli : clics Web Audio si le métronome ne démarre pas.
      const beatMs = tempoMicrosPerBeat(Math.max(40, tempo)) / 1000;
      const t0 = epochPourDecompte(METRO_PREROLL_MS);
      const metroOk = await startMetroRec({ tempo, sig, targetEpochMs: t0 });
      if (metroOk) {
        audioMetroRef.current = true;
        const echeance = t0 + METRO_COUNT_IN_BEATS * beatMs;
        audioCountdownRef.current = setTimeout(
          () => { void startAudioRecSession('countdown'); },
          Math.max(0, echeance - Date.now()),
        );
      } else {
        const clicks = countdownClicks(tempo, 4);
        clicks.forEach((ms, i) => {
          const t = ctx.currentTime + ms / 1000;
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.frequency.value = i === 0 ? 1200 : 800;
          g.gain.setValueAtTime(0.5, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.1);
        });
        const afterLast = clicks[clicks.length - 1] + tempoMicrosPerBeat(Math.max(40, tempo)) / 1000;
        audioCountdownRef.current = setTimeout(() => { void startAudioRecSession('countdown'); }, afterLast);
      }
    } catch (e) {
      if (audioStreamRef.current) {
        audioStreamRef.current.getTracks().forEach(t => t.stop());
        audioStreamRef.current = null;
      }
      if (audioCtxRef.current) {
        try { audioCtxRef.current.close(); } catch { /* ignore */ }
        audioCtxRef.current = null;
      }
      audioWorkletRef.current = null;
      audioAccStartWallRef.current = 0;
      setAudioRecState('off');
      setAudioRecTarget(null);
      audioRecTargetRef.current = null;
      setAudioRecError(e instanceof Error ? e.message : String(e));
    }
  };

  /** Polling des vumètres audio (lecture réelle via l'analyseur du moteur).
   * Décroissance ~0,85/tick comme les vumètres MIDI (notes actives). */
  useEffect(() => {
    const id = setInterval(() => {
      const cur = engine.getAudioTrackLevels();
      setAudioLevels(prev => {
        if (Object.keys(cur).length === 0 && Object.keys(prev).length === 0) return prev;
        const keys = new Set([...Object.keys(prev), ...Object.keys(cur)]);
        const out: Record<string, number> = {};
        for (const k of keys) out[k] = Math.max(cur[k] ?? 0, (prev[k] ?? 0) * 0.85);
        return out;
      });
    }, 120);
    return () => clearInterval(id);
  }, [engine]);

  /** Sécurité au démontage : coupe tout (stream, worklet, timers). */
  useEffect(() => () => {
    if (audioCountdownRef.current) clearTimeout(audioCountdownRef.current);
    if (audioTimerRef.current) clearInterval(audioTimerRef.current);
    if (audioStreamRef.current) audioStreamRef.current.getTracks().forEach(t => t.stop());
    if (audioCtxRef.current) { try { audioCtxRef.current.close(); } catch { /* ignore */ } }
  }, []);

  // ── Enregistrement MIDI (Rec) — mode Navig ───────────────────────────
  /** État : off / décompte de 4 temps / enregistrement en cours. */
  const [recState, setRecState] = useState<'off' | 'countdown' | 'on'>('off');
  /** Canal cible (la piste du piano roll où le bouton REC a été cliqué). */
  const [recTarget, setRecTarget] = useState<number | null>(null);
  /** Ref synchronisée : le setTimeout du décompte capture la startRecSession
   * du render du CLIC (recTarget pas encore à jour — setState asynchrone).
   * Sans ref, la garde `recTarget !== null` du play-along échouait TOUJOURS
   * → les autres pistes ne démarraient jamais (bug signalé 03:00). */
  const recTargetRef = useRef<number | null>(null);
  recTargetRef.current = recTarget;
  /** Vrai si le décompte + le play-along sont portés par le SERVEUR (rec_after_beats)
   * : le métronome Web Audio est alors inutile (le clic serveur continue). */
  const recServerModeRef = useRef(false);
  /** Position de la tête de lecture au début de l'enregistrement. */
  const [recStartPos, setRecStartPos] = useState(0);
  /** Notes en cours (affichage direct, cyan). */
  const [recNotes, setRecNotes] = useState<PianoNote[]>([]);
  const recTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recAudioRef = useRef<AudioContext | null>(null);
  const recMetronomeRef = useRef<ReturnType<typeof setInterval> | null>(null);
  /** Ref de l'état (pour le cleanup de démontage sans fermer la session à
   * chaque transition — bug « rec ne démarre pas » : le cleanup de l'effet
   * [recState] envoyait enabled:false juste après enabled:true). */
  const recStateRef = useRef<'off' | 'countdown' | 'on'>('off');
  recStateRef.current = recState;

  /** Joue un clic de métronome à un temps audio donné (défaut : maintenant). */
  const playClick = useCallback((ctx: AudioContext, freq: number, when?: number) => {
    const t = when ?? ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.5, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.1);
  }, []);

  /** Arrête la session : récupère les notes, les insère dans la piste cible
   * (à la position de la tête au démarrage + offsets), remet l'état à zéro. */
  const stopRecSession = useCallback(async () => {
    if (recTimerRef.current) { clearTimeout(recTimerRef.current); recTimerRef.current = null; }
    if (recMetronomeRef.current) { clearInterval(recMetronomeRef.current); recMetronomeRef.current = null; }
    try { recAudioRef.current?.close(); } catch { /* ignore */ }
    recAudioRef.current = null;
    try {
      const resp = await fetch(`${API_BASE}/rec-midi`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: false }),
      });
      const j = await resp.json();
      const events = Array.isArray(j.notes) ? (j.notes as RecMidiEvent[]) : [];
      if (recTarget !== null && events.length > 0) {
        const notes = recEventsToNotes(events, recStartPos, tempo);
        const existing = pianoNotes[recTarget] ?? [];
        onNotesChange(recTarget, [...existing, ...notes]);
      }
    } catch { /* backend injoignable */ }
    setRecNotes([]);
    setRecState('off');
    setRecTarget(null);
  }, [recTarget, recStartPos, tempo, pianoNotes, onNotesChange]);

  /** Démarre la session serveur (l'enregistrement commence réellement) et
   * poursuit le MÉTRONOME pendant l'enregistrement (clic par temps). */
  const startRecSession = useCallback(() => {
    fetch(`${API_BASE}/rec-midi`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true }),
    }).catch(() => { /* backend injoignable */ });
    setRecStartPos(getPlayheadPosition());
    setRecState('on');
    // Métronome continu : UNIQUEMENT en mode secours (pas de play-along
    // serveur) — le clic du serveur prend le relais sinon (même horloge que
    // le décompte et le play-along, aucun décalage).
    if (!recServerModeRef.current) {
      const ctx = recAudioRef.current;
      if (ctx) {
        // Scheduler LOOKAHEAD sur l'horloge Web Audio (échantillon-exact) : le
        // setInterval direct dérivait avec le throttling du navigateur → « le
        // clic n'est plus calé à partir d'un certain temps ». Pas = grille
        // EFFECTIVE du rendu (tempo MIDI µs arrondi), la même que le WAV.
        const beatSec = tempoMicrosPerBeat(Math.max(40, tempo)) / 1e6;
        playClick(ctx, 800); // beat 0 immédiat (temps 1)
        const st = { next: ctx.currentTime + beatSec, beat: 1 };
        if (recMetronomeRef.current) clearInterval(recMetronomeRef.current);
        recMetronomeRef.current = setInterval(() => {
          const horizon = ctx.currentTime + 0.25;
          while (st.next < horizon) {
            playClick(ctx, st.beat % 4 === 0 ? 1200 : 800, st.next);
            st.next += beatSec;
            st.beat++;
          }
        }, 60);
      }
    }
  }, [tempo, playClick]);

  /** Métronome de pré-roll : 4 clics (1er accentué) au tempo courant. */
  const playCountdown = useCallback((bpm: number) => {
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      recAudioRef.current = ctx;
      countdownClicks(bpm, 4).forEach((ms, i) => {
        const t = ctx.currentTime + ms / 1000;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = i === 0 ? 1200 : 800;
        gain.gain.setValueAtTime(0.5, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.1);
      });
      void ctx.resume();
    } catch { /* audio indisponible */ }
  }, []);

  /** Décompte REC en beats (voie serveur : clic + activation intégrés). */
const REC_COUNTDOWN_BEATS = 4;

/** Bascule Rec : off → décompte (4 temps) puis enregistrement ; sinon arrêt. */
  const toggleRec = useCallback((channel: number) => {
    if (recState === 'off') {
      setRecTarget(channel);
      setRecState('countdown');
      recServerModeRef.current = false;
      // VOIE SERVEUR (par défaut) : le play-along démarre immédiatement avec
      // le DÉCOMPTE intégré (rec_after_beats = 4) — le serveur joue le clic
      // puis active l'enregistrement sur la MÊME horloge (aucun décalage
      // entre le décompte et les notes d'accompagnement).
      void startMidi(getPlayheadPosition(), channel, REC_COUNTDOWN_BEATS).then(ok => {
        if (!ok) {
          // SECOURS : rien à jouer (pas d'accompagnement possible) → décompte
          // Web Audio classique + enregistrement simple.
          stopMidi();
          playCountdown(tempo);
        } else {
          recServerModeRef.current = true;
        }
        const clicks = countdownClicks(tempo, 4);
        const afterLast = clicks[clicks.length - 1] + 60000 / tempo;
        recTimerRef.current = setTimeout(() => startRecSession(), afterLast);
      });
    } else {
      void stopRecSession();
    }
  }, [recState, tempo, playCountdown, startRecSession, stopRecSession, startMidi, stopMidi]);

  /** Polling : notes jouées en direct → affichage temps réel (cyan). */
  useEffect(() => {
    if (recState !== 'on') return;
    const id = setInterval(async () => {
      try {
        const resp = await fetch(`${API_BASE}/rec-midi-state`);
        const j = await resp.json();
        const events = Array.isArray(j.notes) ? (j.notes as RecMidiEvent[]) : [];
        setRecNotes(recEventsToNotes(events, recStartPos, tempo));
      } catch { /* ignore */ }
    }, 40);
    return () => clearInterval(id);
  }, [recState, recStartPos, tempo]);

  /** Sécurité : ferme la session serveur et le métronome au DÉMONTAGE
   * uniquement (via la ref — pas à chaque transition d'état, ce qui tuait
   * la session dès son démarrage). */
  useEffect(() => () => {
    if (recMetronomeRef.current) clearInterval(recMetronomeRef.current);
    if (recAudioRef.current) { try { recAudioRef.current.close(); } catch { /* ignore */ } }
    if (recStateRef.current !== 'off') {
      fetch(`${API_BASE}/rec-midi`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: false }),
      }).catch(() => { /* ignore */ });
    }
  }, []);

  /** Piste sélectionnée (objet complet — pour le son à renvoyer au Roland). */
  const selTrack = expandedCh !== null
    ? tracks.find(t => t.channel === expandedCh)
    : undefined;

  /** Écho MIDI (mode Navig, ✨ ON + piste sélectionnée) : le Roland reçoit
   * le program change de la piste et les notes du pianiste lui sont
   * renvoyées sur son canal → il sonne avec l'instrument de la piste.
   * Désactivé dès qu'on quitte Navig / la piste / ✨ (cleanup). */
  useEffect(() => {
    const active = illumOn && expandedCh !== null;
    const body = JSON.stringify({ enabled: active, channel: active ? expandedCh : null });
    fetch(`${API_BASE}/live-echo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    }).catch(() => { /* serveur indisponible */ });
    return () => {
      fetch(`${API_BASE}/live-echo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: false, channel: null }),
      }).catch(() => { /* serveur indisponible */ });
    };
  }, [illumOn, expandedCh, selTrack?.program, selTrack?.bankMsb, selTrack?.bankLsb]);

  // ── Ports MIDI / Audio (réglages) ───────────────────────────────────
  const [showPorts, setShowPorts] = useState(false);
  const [midiPorts, setMidiPorts] = useState<string[]>([]);
  const [midiCurrent, setMidiCurrent] = useState('');
  const [audioDevices, setAudioDevices] = useState<{ name: string; channels: number }[]>([]);
  const [audioCurrent, setAudioCurrent] = useState('');

  const refreshPorts = useCallback(async () => {
    try {
      const mp = await (await fetch(`${API_BASE}/midi-ports`)).json();
      setMidiPorts(mp.ports ?? []);
      setMidiCurrent(mp.current ?? '');
      const ad = await (await fetch(`${API_BASE}/audio-devices`)).json();
      setAudioDevices(ad.devices ?? []);
      setAudioCurrent(ad.current ?? '');
    } catch (e) {
      console.error('Ports indisponibles :', e);
    }
  }, []);

  useEffect(() => {
    if (showPorts) refreshPorts();
  }, [showPorts, refreshPorts]);

  const changeMidiPort = async (index: number) => {
    try {
      await fetch(`${API_BASE}/midi-port`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ index }),
      });
    } catch (e) { console.error(e); }
    refreshPorts();
  };

  const changeAudioDevice = async (device: string) => {
    try {
      await fetch(`${API_BASE}/audio-device`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ device }),
      });
    } catch (e) { console.error(e); }
    refreshPorts();
  };

  /** Lecture MIDI : envoie les notes (même fraîchement insérées) sur le port
   * MIDI choisi, via /note (note-on → durée → note-off côté serveur). */
  const playMidiViaPort = useCallback((notes: PianoNote[], channel: number) => {
    if (!notes.length) return;
    const tempoMs = (60 / tempo) * 1000;
    const sorted = [...notes].sort((a, b) => a.startTime - b.startTime);
    const t0 = sorted[0].startTime;
    for (const n of sorted) {
      const delay = Math.max(0, (n.startTime - t0) * tempoMs);
      const dur = Math.max(80, Math.round(n.duration * tempoMs));
      setTimeout(() => {
        fetch(`${API_BASE}/note`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ channel, pitch: n.pitch, velocity: n.velocity || 100, duration_ms: dur }),
        }).catch(() => {});
      }, delay);
    }
  }, [tempo]);


  // ── Styles transport (style « studio » harmonisé avec la toolbar PianoRoll) ──
  const tBtn = 'w-7 h-7 flex items-center justify-center rounded-md text-[#9aa3b2] hover:text-white hover:bg-[#1a2230] transition-colors disabled:opacity-30 shrink-0';
  const tBtnPlay = 'w-8 h-8 flex items-center justify-center rounded-md bg-[#2f6ba8] text-white border border-[#3a7ab8] hover:bg-[#3a7ab8] transition-colors disabled:opacity-40 shrink-0';
  const tSep = 'w-px h-5 bg-[#242c3a] shrink-0';
  const tLcd = 'flex flex-col items-center justify-center px-2 py-0.5 bg-[#0a0c10] border border-[#1f2733] rounded-md min-w-[3.2rem] shrink-0';
  const tLcdLabel = 'text-[8px] uppercase tracking-widest text-[#5c6472] leading-none';
  const tLcdVal = 'font-mono text-[12px] text-[#d9b25f] leading-tight';
  /** Séparateur de zones (react-resizable-panels) : barre fine glissable. */
  const hSep = 'my-0.5 h-1.5 shrink-0 rounded bg-[#1f2733] hover:bg-[#2f6ba8] transition-colors cursor-row-resize';
  /** Idem mais VERTICAL (split horizontal : noms de pistes ⇄ lanes). */
  const vSep = 'mx-0.5 w-1.5 shrink-0 rounded bg-[#1f2733] hover:bg-[#2f6ba8] transition-colors cursor-col-resize';

  // ── Zones du cœur (ORDRE personnalisable, phase 2) ────────────────────
  // Les nœuds sont construits ICI puis insérés dans les <Panel> par leur id :
  // réordonner ne change QUE l'ordre des panneaux (clés stables) → AUCUN
  // démontage, les états internes (zoom des Piano Rolls, scroll, onglets,
  // sélections) sont préservés.
  const zoneNodes: Record<string, React.ReactNode> = {
    transport: (
      <>
      {/* ── Barre de transport STICKY — rangée 1 seule : transport
          (play/stop/pause), lecture MIDI, LED, compteurs, locators L/R,
          tempo, retour Live. Reste visible en haut de l'écran au scroll ;
          les rangées 2-3 (clic, boucles, réglages, fichiers) défilent dans
          le panneau dédié ci-dessous (demande Eric 08/09). ── */}
      <div data-testid="zone-transport" className="h-full overflow-y-auto flex flex-col gap-1.5 py-1.5 px-2 bg-[#0d1117] border border-[#1f2733] rounded-lg">
        {/* Rangée 1 — transport & position */}
        <div className="flex flex-wrap items-center gap-1.5">
        {/* Transport : begin / play / stop / pause */}
        <button onClick={doBegin} title="Revenir au début (Begin)" className={tBtn}><SkipBack className="w-3.5 h-3.5" /></button>
        <button
          onClick={doPlay}
          disabled={playState === 'playing'}
          className={playState === 'paused' ? `${tBtn} bg-amber-800/70 border-amber-700 text-amber-100 hover:bg-amber-700` : tBtnPlay}
          title={playState === 'paused' ? 'Reprendre la lecture' : 'Lire depuis la tête de lecture (Play)'}
        >
          <Play className="w-4 h-4" />
        </button>
        <button onClick={doStop} title="Arrêter (Stop)" className={`${tBtn} hover:bg-[#8f3b3b] hover:border-[#a84a4a] hover:text-white`}><Square className="w-3 h-3" /></button>
        <button onClick={doPause} disabled={playState !== 'playing'} title="Pause (la tête se fige)" className={tBtn}><Pause className="w-3.5 h-3.5" /></button>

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
      </div>

      </>
    ),
    controle: (
      <>
      {/* ── Panneau de contrôle (rangées 2-3) : clic & boucles, réglages
          musicaux, fichiers & vues — défile normalement sous la barre
          sticky de transport ── */}
      <div className="h-full overflow-y-auto flex flex-col gap-1.5 py-1.5 px-2 bg-[#0d1117] border border-[#1f2733] rounded-lg">
        {/* Rangée 2 — clic & boucles */}
        <div className="flex flex-wrap items-center gap-1.5">
        {/* Piste de clic (métronome + sortie dédiée + rendu) */}
        <ClickControl />

        {/* Métronome EXTERNE (script metro1.2.py d'Eric) — tempo + signature du
            morceau, lancé/arrêté d'un clic (voir MetroButton). */}
        <MetroButton tempo={tempo} sig={sig} />

        {/* Boucle sample (répétée pendant la lecture, offset en direct) */}
        <LoopControl tempo={tempo} sig={sig} cfg={sampleLoop} onChange={onSampleLoopChange} />

        <div className={tSep} />

        {/* Boucle + extraction WAV */}
        <button
          onClick={() => {
            onSetLoop(!loopOn);
            // La lecture MIDI tourne déjà avec l'ancien réglage → relance à
            // la position courante pour appliquer le repeat immédiatement
            // (le serveur n'applique loop_enabled qu'au démarrage).
            if (midiPlaying) startMidi(getPlayheadPosition());
          }}
          disabled={playState === 'playing'}
          className={loopOn ? `${tBtn} bg-purple-900/40 border-purple-500 text-purple-400` : tBtn}
          title="Lecture en boucle"
        >
          <Repeat className="w-3.5 h-3.5" />
        </button>
        <button onClick={onExtractWav} disabled={!hasWav} title="Extraire le dernier rendu WAV" className={tBtn}>
          <Download className="w-3.5 h-3.5" />
        </button>

        {/* Export de la section entre les locators [L, R[ */}
        <button
          onClick={onExportSection}
          disabled={!(locR > locL)}
          className={`${tBtn} text-[#c9a45c] hover:bg-[#3a2e12] hover:border-[#6a552a]`}
          title={`Exporter la section entre les locators [${locL} – ${locR}[ en WAV (re-rendu de la portion exacte)`}
        >
          <Scissors className="w-3.5 h-3.5" />
        </button>

        {/* Lien MIDI clavier : disconnect/reconnect — comme débrancher le
            câble : le pianiste s'entraîne avec ses propres sons (local
            control on) sans envoyer de données au PC. */}
        <MidiLinkButton />

        <div className={tSep} />

        {/* Menu MPE Modules (bouton unique : Seaboard, Push, futurs…) */}
        <MpeMenu onSelect={onSelectMpe} active={mpeActive} />

        </div>
        {/* Rangée 2b — réglages musicaux (volume master, 432Hz, WB, pattern,
            mesure) — partagés avec le mode Live, style affiné */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 mt-1 border-t border-[#1c2430]/80">
          <LiveSettingsBar
            volume={volume} onSetVolume={onSetVolume}
            use432={use432} onSet432={onSet432}
            loopOn={loopOn} onSetLoop={onSetLoop}
            walkingBass={walkingBass} onSetWalkingBass={onSetWalkingBass}
            diatonicExt={diatonicExt} onSetDiatonicExt={onSetDiatonicExt}
            drumPattern={drumPattern} onSetDrumPattern={onSetDrumPattern}
            groove={groove} onSetGroove={onSetGroove}
            sig={sig} onSetSig={onSetSig}
            playing={playState === 'playing'}
            showLoop={false}
          />
        </div>
        {/* Variabilité du style reggae — même panneau qu'en mode Live. */}
        <CollapsiblePanel
          title="🥁 Variabilité reggae"
          open={reggaeVarsOpen}
          onToggle={() => setReggaeVarsOpen(v => !v)}
        >
          <ReggaeVarsPanel vars={reggaeVars} onChange={onReggaeVarsChange} />
        </CollapsiblePanel>
        {/* 🧱 Grille d'accords en capsules — accessible aussi en mode Navig. */}
        <CollapsiblePanel
          title="🧱 Accords (capsules)"
          open={chordGridOpen}
          onToggle={() => setChordGridOpen(v => !v)}
        >
          <ChordGrid
            chords={chords} input={input} highlighted={navChordIdx} playing={playState === 'playing'}
            dragIdx={dragIdx} tempo={tempo}
            onClickChord={onClickChord} onDragStart={onDragStart} onDragOver={onDragOver}
            onDrop={onDrop} onDragEnd={onDragEnd} onDeleteRun={onDeleteRun}
          />
        </CollapsiblePanel>
        {/* 📝 Éditeur d'accords & structure (champ texte) — aussi en Navig. */}
        <CollapsiblePanel
          title="📝 Accords & structure"
          open={chordInputOpen}
          onToggle={() => setChordInputOpen(v => !v)}
        >
          <div className="flex items-center justify-end gap-2 mb-1">
            {reorgMsg && <span className="text-[10px] text-blue-300">{reorgMsg}</span>}
            <button
              onClick={() => {
                const out = reorganizeStructure(input);
                if (out === input) setReorgMsg('Déjà bien formée');
                else { onInputChange(out); setReorgMsg('✓ Réorganisée'); }
                window.setTimeout(() => setReorgMsg(''), 2500);
              }}
              className="px-2 py-0.5 rounded text-[11px] border border-gray-700 bg-gray-800/60 text-gray-300 hover:border-gray-500 hover:text-white transition-colors"
              title="Reformater pour la lisibilité : indentation des imbrications, fermeture explicite des annotations encadrantes et au plus 8 accords par ligne"
            >
              🪄 Réorganiser la structure
            </button>
          </div>
          {/* 🏷️ ANNOTATIONS du générateur — rappel cliquable (insertion au
              curseur sous forme de paire de balises). Le catalogue vient du
              SERVEUR (source unique de vérité côté moteur). */}
          <AnnotationsPanel
            open={annotationsOpen}
            onToggle={() => setAnnotationsOpen(v => !v)}
            onInsert={(label) => onInsertAnnotation?.(label)}
          />
          <ChordInput
            input={input}
            onChange={onInputChange}
            cursorRef={inputCursorRef}
            caretRequestRef={inputCaretRef}
            onFocus={() => setAnnotationsOpen(true)}
          />
          {/* 🎼 Assistant d'harmonie : tonalité + suites probables (Eric 15/09). */}
          <HarmonyAssistant chords={chords} onInsert={(label) => onGridInsert?.({ label })} />
        </CollapsiblePanel>
        {/* Accord en cours pendant la lecture : rendu UNE SEULE FOIS dans
            ChordApp (highlight du moteur) — plus ici (doublon). */}
        {/* Rangée 3 — fichiers & vues */}
        <div className="flex flex-wrap items-center gap-1.5">
        {/* Fichiers */}
        <button onClick={onSave} title="Sauvegarder la grille (Save)" className={tBtn}><Save className="w-3.5 h-3.5" /></button>
        <button onClick={onLoad} title="Charger une grille (Load)" className={tBtn}><FolderOpen className="w-3.5 h-3.5" /></button>
        <button
          onClick={onPresets}
          title="Presets de session — mémorise kit de batterie, instruments, pattern, groove, variabilité reggae et FX (Reggae Cool, Jazz Trio…), et les réapplique au projet courant"
          className={tBtn}
        >
          🎛
        </button>
        <button onClick={onExport} title="Exporter en JSON" className={tBtn}><Upload className="w-3.5 h-3.5" /></button>
        <button onClick={onExportPdf} title="Générer le PDF du morceau (lyrics + accords + structure)" className={tBtn}>📄</button>
        <button
          onClick={onMidiExport}
          title="Exporter l'arrangement en MIDI — un fichier multi-pistes (format 1, une piste nommée par piste) ou une piste à part"
          className={tBtn}
        >
          🎼
        </button>
        <button onClick={onImport} title="Importer un fichier JSON" className={tBtn}><Download className="w-3.5 h-3.5" /></button>

        <div className="ml-auto flex items-center gap-1.5">
          <button
            onClick={onPostProd}
            disabled={bouncing}
            className="px-2.5 h-7 flex items-center gap-1.5 rounded-md bg-[#1d2118] text-[#c9a45c] border border-[#c9a45c]/40 hover:bg-[#2a2a1e] text-[10.5px] font-semibold transition-colors shrink-0 disabled:opacity-50"
            title="Bouncer les pistes MIDI en audio (WAV, avec leurs effets) et ouvrir le mode PostProd"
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
      </div>

      </>
    ),
    superieur: (
      <>
      {/* ── Panneau supérieur rétractable : 🎹 Piano (défaut, à la place de
          la table de mixage) ou 🎚 Mixer — deux onglets ── */}
      {/* Panneau supérieur = flex column : le contenu (LivePiano/Mixer) défile,
          la BARRE D'OUTILS du PianoRoll intégré (portal) reste VISIBLE en bas
          — sans ça elle était écrasée hors du panneau (child en h-full). */}
      <div className="h-full flex flex-col min-h-0">
      <div className="flex-1 min-h-0 overflow-y-auto pb-3">
        <div className="flex items-center gap-2 mb-2">
          <button
            onClick={() => setPanelOpen(v => !v)}
            className="p-1 rounded hover:bg-gray-800 text-gray-400 hover:text-gray-200 transition-colors"
            title={panelOpen ? 'Rétracter le panneau' : 'Déployer le panneau'}
          >
            {panelOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          <button
            onClick={() => {
              resetLayoutPrefs();
              // Largeur de colonne + ordre des zones (phases 1b/2) : remis aux
              // valeurs par défaut (l'effet réapplique la largeur en pixels).
              resetPanelLayouts(['chordzic_core_v1']);
              setTimelineNamesPx(TIMELINE_NAMES_PX);
              setZoneOrder(ZONE_ORDER_DEFAULT);
              setPanelOpen(LAYOUT_DEFAULTS.panelOpen);
              setPanelTab(LAYOUT_DEFAULTS.panelTab);
              setReggaeVarsOpen(LAYOUT_DEFAULTS.reggaeVarsOpen);
              setChordGridOpen(LAYOUT_DEFAULTS.chordGridOpen);
              setChordInputOpen(LAYOUT_DEFAULTS.chordInputOpen);
            }}
            className="p-1 rounded hover:bg-gray-800 text-gray-500 hover:text-gray-200 transition-colors"
            title="Réinitialiser la disposition : panneaux ouverts/repliés + largeur de la colonne des pistes (168 px)"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <div className="flex gap-1">
            <button
              onClick={() => setPanelTab('live')}
              className={`text-[10px] px-2 py-1 rounded font-bold uppercase tracking-wider transition-colors ${panelTab === 'live' ? 'bg-violet-900/50 text-violet-300 border border-violet-700/50' : 'text-gray-500 hover:text-gray-300 border border-transparent'}`}
              title="Live : reconnaissance d'accords au clavier → insertion dans la GRILLE (le morceau), pré-écoute GraphChord"
            >
              🎼 Live
            </button>
            <button
              onClick={() => setPanelTab('piano')}
              className={`text-[10px] px-2 py-1 rounded font-bold uppercase tracking-wider transition-colors ${panelTab === 'piano' ? 'bg-sky-900/50 text-sky-300 border border-sky-700/50' : 'text-gray-500 hover:text-gray-300 border border-transparent'}`}
              title="Piano Live : reconnaissance d'accords + insertion dans la piste sélectionnée"
            >
              🎹 Piano
            </button>
            <button
              onClick={() => setPanelTab('mixer')}
              className={`text-[10px] px-2 py-1 rounded font-bold uppercase tracking-wider transition-colors ${panelTab === 'mixer' ? 'bg-gray-700 text-gray-100 border border-gray-600' : 'text-gray-500 hover:text-gray-300 border border-transparent'}`}
              title="Table de mixage : faders, instruments, mute"
            >
              🎚 Mixer
            </button>
          </div>
        </div>
        {panelOpen && panelTab === 'live' && (
          <PianoLivePanel
            mode="live"
            onInsert={onGridInsert ?? (() => {})}
            onPlayNote={navigPlayNote}
            live={live}
            onOpenInstruments={() => setShowInstruments(true)}
            liveBusy={liveBusy}
            liveError={liveError}
            playing={playState === 'playing'}
            onPreviewChord={onPreviewChord}
            onPreviewStopChord={onPreviewStopChord}
          />
        )}
        {panelOpen && panelTab === 'piano' && (
          <PianoLivePanel
            mode="navig"
            onInsert={handlePianoInsert}
            targetTrackLabel={targetTrackLabel}
            trackNotes={trackNotes}
            illuminationEnabled={illumOn}
            onToggleIllumination={toggleIllum}
            onPlayNote={navigPlayNote}
            onPreviewChord={onPreviewChord}
            onPreviewStopChord={onPreviewStopChord}
            live={live}
            onOpenInstruments={() => setShowInstruments(true)}
            liveBusy={liveBusy}
            liveError={liveError}
          />
        )}
        {panelOpen && panelTab === 'mixer' && (
        <div className="flex gap-2 overflow-x-auto pb-1 items-stretch">
          {tracks.map(t => (
            <div
              key={t.channel}
              className={`shrink-0 ${mixerWideOf(`midi-${t.channel}`) ? 'w-40' : 'w-[72px]'} h-[320px] rounded-xl border flex flex-col overflow-hidden ${effectiveMute(t, soloOn) ? 'border-gray-800 bg-gray-900/40 opacity-60' : 'border-gray-700/80 bg-gradient-to-b from-gray-800/70 to-gray-900/80'}`}
            >
              {/* En-tête : nom + instrument */}
              {mixerWideOf(`midi-${t.channel}`) && (
              <div className="px-2 pt-2 pb-1.5 border-b border-gray-800/80 flex flex-col gap-1.5 bg-black/20">
                <div className="flex items-center gap-1">
                  {/* 🎹 Piano Roll intégré — ICÔNE SEULE, à gauche du titre
                      (l'espace symétrique à droite est un cale invisible :
                      le titre reste centré). */}
                  <button
                    onClick={() => toggleExpanded(t.channel)}
                    className={`shrink-0 w-[18px] h-[18px] flex items-center justify-center text-[11px] leading-none rounded ${expandedCh === t.channel ? 'bg-yellow-900/40 text-yellow-300' : 'bg-gray-700/70 text-gray-300 hover:bg-gray-600'}`}
                    title={expandedCh === t.channel ? 'Réduire la piste (fermer le Piano Roll intégré)' : 'Ouvrir le Piano Roll intégré de cette piste'}
                    aria-label="Piano Roll intégré"
                  >
                    🎹
                  </button>
                  <input
                    value={t.label}
                    onChange={(e) => onUpdateTrack(t.channel, { label: e.target.value })}
                    className="flex-1 min-w-0 bg-transparent text-center text-xs font-bold outline-none border-b border-transparent focus:border-gray-500 truncate"
                    style={{ color: trackColor(t.channel) }}
                    title="Renommer la piste"
                    spellCheck={false}
                  />
                  {/* BOUTON « … » : replie la piste (forme condensée : nom + volume).
                      Même largeur que l'icône 🎹 à gauche → le titre reste centré. */}
                  <button
                    onClick={() => toggleMixerWide(`midi-${t.channel}`)}
                    className="shrink-0 w-[18px] h-[18px] flex items-center justify-center text-[11px] leading-none rounded bg-gray-700/70 text-gray-200 hover:bg-gray-600"
                    title="Replier la piste (forme condensée : nom + volume)"
                    aria-label="Réduire la piste"
                  >
                    …
                  </button>
                </div>
                {/* 🎛️ CANAL MIDI de la piste (16 canaux) — les canaux déjà
                    pris par une autre piste sont désactivés. Une piste de
                    PERCUSSION (drums) n'a pas de canal de son : ses notes
                    partent TOUJOURS sur le canal 10 (9, kit GM) — on affiche
                    donc le ROUTAGE, pas le canal porteur. */}
                {isPercussion(t) ? (
                  <div
                    className="w-full text-[10px] rounded border border-gray-700/60 bg-gray-900/60 px-1 py-0.5 text-amber-300/90 text-center truncate"
                    title={`Piste de percussion : son porteur est le canal ${t.channel + 1}, mais ses notes sortent sur le canal 10 (percussion GM — le kit). Le canal porteur sert uniquement à garder cette piste indépendante (volume, mute, kit).`}
                  >
                    🥁 Percussion → canal 10 (kit)
                  </div>
                ) : (
                  <select
                    value={t.channel}
                    onChange={(e) => {
                      const to = parseInt(e.target.value, 10);
                      if (to !== t.channel) onTrackChannelChange?.(t.channel, to);
                    }}
                    disabled={!onTrackChannelChange}
                    className="w-full bg-gray-900 text-[10px] rounded border border-gray-700 outline-none px-1 py-0.5 text-gray-400 disabled:opacity-50"
                    title="Canal MIDI de la piste (0-15) — les canaux déjà occupés sont indisponibles"
                  >
                    {ALL_MIDI_CHANNELS.map(c => (
                      <option
                        key={c}
                        value={c}
                        disabled={c !== t.channel && isChannelTaken(tracks, c, t.channel)}
                      >
                        {channelLabel(c)}{c !== t.channel && isChannelTaken(tracks, c, t.channel) ? ' — occupé' : ''}
                      </option>
                    ))}
                  </select>
                )}
                {(t.channel === 9 || !!t.drums) && (
                  <>
                    <button
                      onClick={() => { onKitTargetChange?.(t.channel); setShowDrumKit(true); }}
                      className="mx-auto text-[9px] text-amber-300 truncate max-w-full hover:underline"
                      title="Kit de batterie perso de CETTE piste — cliquer pour l'éditer"
                    >
                      🥁 {t.kit ? t.kit : 'Aucun kit perso'}
                    </button>
                    <select
                      value={t.kit ?? ''}
                      onChange={(e) => onTrackKitChange?.(t.channel, e.target.value || null)}
                      className="w-full bg-gray-900 text-[10px] rounded border border-gray-700 outline-none px-1 py-0.5 text-gray-300"
                      title="Kit de batterie perso de cette piste (parmi tes kits sauvegardés)"
                    >
                      <option value="">— Kit GM (FluidSynth) —</option>
                      {drumKitNames.map(n => (
                        <option key={n} value={n}>{n}</option>
                      ))}
                    </select>
                  </>
                )}
                {t.channel === 9 || !!t.drums ? (
                  <select
                    value={(() => {
                      const m = t.bankMsb ?? 0, l = t.bankLsb ?? 0, p = t.program;
                      const k = JUNO_DRUM_KITS.find(x => x.msb === m && x.lsb === l && x.program === p);
                      return k ? k.key : 'default';
                    })()}
                    onChange={(e) => {
                      if (e.target.value === 'default') {
                        onUpdateTrack(t.channel, { bankMsb: 0, bankLsb: 0, program: 1 });
                        return;
                      }
                      const k = JUNO_DRUM_KITS.find(x => x.key === e.target.value);
                      if (k) onUpdateTrack(t.channel, { bankMsb: k.msb, bankLsb: k.lsb, program: k.program });
                    }}
                    className="w-full bg-gray-900 text-[10px] rounded border border-gray-700 outline-none px-1 py-0.5 text-gray-300"
                    title="Kit de percussion — banque (MSB/LSB) + program envoyés au synthé MIDI (ex. JUNO-D)"
                  >
                    <option value="default">🥁 Kit standard</option>
                    {JUNO_DRUM_KITS.map(k => (
                      <option key={k.key} value={k.key}>{k.label}</option>
                    ))}
                  </select>
                ) : (
                <select
                  value={t.program}
                  onChange={(e) => onUpdateTrack(t.channel, { program: parseInt(e.target.value) })}
                  className="w-full bg-gray-900 text-[10px] rounded border border-gray-700 outline-none px-1 py-0.5 text-gray-300"
                  title="Instrument GM"
                >
                  {AudioEngine.INSTRUMENTS.map((name, i) => (
                    <option key={i} value={i}>{name}</option>
                  ))}
                </select>
                )}
              </div>
              )}

              {/* Forme RÉDUITE (par défaut) : nom + bouton « … » + volume */}
              {!mixerWideOf(`midi-${t.channel}`) && (
                <div className="px-1 pt-1.5 pb-1 border-b border-gray-800/80 flex flex-col items-center gap-1 bg-black/20">
                  <span
                    className="text-[9px] font-bold truncate max-w-full leading-tight"
                    style={{ color: trackColor(t.channel) }}
                    title={t.label}
                  >
                    {t.label}
                  </span>
                  <button
                    onClick={() => toggleMixerWide(`midi-${t.channel}`)}
                    className="text-[11px] leading-none px-1.5 py-0.5 rounded bg-gray-700/70 text-gray-200 hover:bg-gray-600"
                    title="Afficher la piste en grand (instrument, kit, canal MIDI, FX, mute, solo, duplication…)"
                    aria-label="Élargir la piste"
                  >
                    …
                  </button>
                </div>
              )}

              {/* Fader-vumètre pleine hauteur, entouré des potards FX */}
              <div className="flex-1 min-h-0 flex items-stretch justify-center gap-1 py-2 bg-black/10">
                {mixerWideOf(`midi-${t.channel}`) && (
                <div className="flex flex-col items-center justify-center gap-1">
                  <Knob label="Rv" value={t.fx?.reverb ?? 0} onChange={(v) => onUpdateTrack(t.channel, { fx: { ...(t.fx ?? FX_ZERO), reverb: v } })} />
                  <Knob label="Ch" value={t.fx?.chorus ?? 0} onChange={(v) => onUpdateTrack(t.channel, { fx: { ...(t.fx ?? FX_ZERO), chorus: v } })} />
                </div>
                )}
                <FaderVU
                  volume={t.volume}
                  level={levels[t.channel] ?? 0}
                  onVolume={(v) => onUpdateTrack(t.channel, { volume: v })}
                />
                {mixerWideOf(`midi-${t.channel}`) && (
                <div className="flex flex-col items-center justify-center gap-1">
                  <Knob label="Dl" value={t.fx?.delay ?? 0} onChange={(v) => onUpdateTrack(t.channel, { fx: { ...(t.fx ?? FX_ZERO), delay: v } })} />
                  <Knob label="Dr" value={t.fx?.drive ?? 0} onChange={(v) => onUpdateTrack(t.channel, { fx: { ...(t.fx ?? FX_ZERO), drive: v } })} />
                </div>
                )}
              </div>

              {/* Bas : mute / supprimer */}
              {mixerWideOf(`midi-${t.channel}`) && (
              <div className="px-2 pb-2 pt-1.5 border-t border-gray-800/80 bg-black/20 flex flex-col gap-1.5">
                <div className="flex items-center justify-center gap-1">
                  <button
                    onClick={() => onUpdateTrack(t.channel, { mute: !t.mute })}
                    className={`text-[10px] px-2 py-0.5 rounded font-bold ${t.mute ? 'bg-red-900/40 text-red-400' : 'bg-gray-700 text-gray-400'}`}
                  >
                    {t.mute ? 'MUTE' : 'On'}
                  </button>
                  {/* SOLO — coupe toutes les autres pistes (MIDI ET audio) */}
                  <button
                    onClick={() => onUpdateTrack(t.channel, { solo: !t.solo })}
                    className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${t.solo ? 'bg-amber-400 text-black' : 'bg-gray-700 text-gray-400 hover:bg-gray-600'}`}
                    title={t.solo
                      ? 'Couper le solo de cette piste MIDI'
                      : 'Solo : n’écouter que cette piste MIDI — coupe TOUTES les autres pistes (MIDI et audio)'}
                  >
                    S
                  </button>
                  <button
                    onClick={() => onDuplicateTrack(t.channel)}
                    className="text-[10px] px-1.5 py-0.5 rounded font-bold bg-gray-800 text-gray-500 hover:bg-blue-900/30 hover:text-blue-300"
                    title="Dupliquer cette piste (instrument, effets et notes) sur un canal libre"
                  >
                    ⧉
                  </button>
                  <button
                    onClick={() => onRemoveTrack(t.channel)}
                    className="text-[10px] px-1.5 py-0.5 rounded font-bold bg-gray-800 text-gray-500 hover:bg-red-900/30 hover:text-red-400"
                    title="Supprimer cette piste"
                  >
                    🗑
                  </button>
                </div>
              </div>
              )}
            </div>
          ))}
          {/* Pistes AUDIO — colonnes du mixeur (fader, mute, suppression) */}
          {audioTracks.map(t => {
            const clips = t.clips ?? [];
            const totalSec = clips.reduce((a, c) => a + Math.max(0, c.srcEndSec - c.srcStartSec), 0);
            const vol127 = Math.round((t.volume ?? 80) * 127 / 100);
            const isRec = audioRecTarget === t.id && audioRecState === 'on';
            return (
              <div
                key={t.id}
                className={`shrink-0 ${mixerWideOf(`audio-${t.id}`) ? 'w-40' : 'w-[72px]'} h-[320px] rounded-xl border flex flex-col overflow-hidden ${effectiveMute(t, soloOn) ? 'border-gray-800 bg-gray-900/40 opacity-60' : 'border-cyan-900/60 bg-gradient-to-b from-gray-800/70 to-gray-900/80'}`}
              >
                {/* En-tête : nom + résumé */}
                {mixerWideOf(`audio-${t.id}`) && (
                <div className="px-2 pt-2 pb-1.5 border-b border-gray-800/80 flex flex-col gap-1 bg-black/20">
                  <div className="flex items-center gap-1">
                    <span className="shrink-0 w-[18px]" aria-hidden="true" />
                    <input
                      value={t.name}
                      onChange={(e) => onUpdateAudioTrack(t.id, { name: e.target.value })}
                      className="flex-1 min-w-0 bg-transparent text-center text-xs font-bold outline-none border-b border-transparent focus:border-gray-500 truncate"
                      style={{ color: t.mute ? '#375061' : '#26d3ff' }}
                      title="Renommer la piste audio"
                      spellCheck={false}
                    />
                    {/* BOUTON « … » : replie la piste audio (nom + volume) */}
                    <button
                      onClick={() => toggleMixerWide(`audio-${t.id}`)}
                      className="shrink-0 w-[18px] h-[18px] flex items-center justify-center text-[11px] leading-none rounded bg-gray-700/70 text-gray-200 hover:bg-gray-600"
                      title="Replier la piste audio (forme condensée : nom + volume)"
                      aria-label="Réduire la piste"
                    >
                      …
                    </button>
                  </div>
                  <span className="text-center text-[9px] text-gray-500">
                    {clips.length > 0
                      ? `🎙️ ${clips.length} prise${clips.length > 1 ? 's' : ''} · ${totalSec.toFixed(1)} s${clips.some(c => !c.file) ? ' ⚠️' : ''}`
                      : clips.some(c => c.file && !c.buffer) ? '🎙️ chargement…' : '🎙️ vierge — ● REC'}
                  </span>
                </div>
                )}

                {/* Forme RÉDUITE (par défaut) : nom + bouton « … » + volume */}
                {!mixerWideOf(`audio-${t.id}`) && (
                  <div className="px-1 pt-1.5 pb-1 border-b border-cyan-950/60 flex flex-col items-center gap-1 bg-black/20">
                    <span
                      className="text-[9px] font-bold truncate max-w-full leading-tight"
                      style={{ color: t.mute ? '#375061' : '#26d3ff' }}
                      title={t.name}
                    >
                      {t.name}
                    </span>
                    <button
                      onClick={() => toggleMixerWide(`audio-${t.id}`)}
                      className="text-[11px] leading-none px-1.5 py-0.5 rounded bg-gray-700/70 text-gray-200 hover:bg-gray-600"
                      title="Afficher la piste audio en grand (pan, compresseur, mute, solo, suppression…)"
                      aria-label="Élargir la piste audio"
                    >
                      …
                    </button>
                  </div>
                )}

                {/* Fader (volume 0-100) + panoramique + compresseur/limiteur */}
                <div className="flex-1 min-h-0 flex items-center justify-center gap-1 py-2 bg-black/10">
                  {/* Pan potentiomètre — visible en forme ÉLARGIE */}
                  {mixerWideOf(`audio-${t.id}`) && (
                  <div className="flex flex-col items-center gap-0.5 shrink-0">
                    <Knob
                      label="Pan"
                      value={Math.round(((normalizePan(t.pan) + 1) / 2) * 100)}
                      onChange={(v) => onUpdateAudioTrack(t.id, { pan: Math.round(((v / 100) * 2 - 1) * 100) / 100 })}
                      fmt={(v) => (v === 50 ? 'C' : v > 50 ? `R${v - 50}` : `L${50 - v}`)}
                    />
                  </div>
                  )}
                  {mixerWideOf(`audio-${t.id}`) && t.compressor?.enabled && (
                    <div className="flex flex-col items-center gap-0.5 shrink-0">
                      <Knob
                        label="Seuil"
                        value={Math.round(((t.compressor?.threshold ?? -24) + 60) * (100 / 60))}
                        onChange={(v) => onUpdateAudioTrack(t.id, {
                          compressor: {
                            enabled: true,
                            threshold: Math.round((-60 + v * 0.6) * 10) / 10,
                            ratio: t.compressor?.ratio ?? 4,
                          },
                        })}
                      />
                    </div>
                  )}
                  <FaderVU
                    volume={vol127}
                    level={isRec ? (audioRecLevel || 0) / 100 : (audioLevels[t.id] ?? 0)}
                    onVolume={(v) => onUpdateAudioTrack(t.id, { volume: Math.max(0, Math.min(100, Math.round(v * 100 / 127))) })}
                  />
                  {mixerWideOf(`audio-${t.id}`) && t.compressor?.enabled && (
                    <div className="flex flex-col items-center gap-0.5 shrink-0">
                      <Knob
                        label="Ratio"
                        value={Math.round((((t.compressor?.ratio ?? 4) - 1) / 19) * 100)}
                        onChange={(v) => onUpdateAudioTrack(t.id, {
                          compressor: {
                            enabled: true,
                            threshold: t.compressor?.threshold ?? -24,
                            ratio: Math.round((1 + (v / 100) * 19) * 10) / 10,
                          },
                        })}
                      />
                    </div>
                  )}
                </div>
                {/* Bas : mute / supprimer */}
                {mixerWideOf(`audio-${t.id}`) && (
                <div className="px-2 pb-2 pt-1.5 border-t border-gray-800/80 bg-black/20 flex flex-col gap-1.5">
                  <div className="flex items-center justify-center gap-1">
                    <button
                      onClick={() => {
                        const cur = t.compressor ?? { enabled: false, threshold: -24, ratio: 4 };
                        onUpdateAudioTrack(t.id, { compressor: { ...cur, enabled: !cur.enabled } });
                      }}
                      className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${t.compressor?.enabled ? 'bg-cyan-900/50 text-cyan-300 border border-cyan-700/60' : 'bg-gray-800 text-gray-500 hover:bg-gray-700'}`}
                      title={t.compressor?.enabled ? 'Compresseur/limiteur ACTIF — cliquer pour couper' : 'Activer le compresseur/limiteur de la piste (seuil −24 dB, ratio 4)'}
                    >
                      🧴
                    </button>
                    <button
                      onClick={() => onUpdateAudioTrack(t.id, { mute: !t.mute })}
                      className={`text-[10px] px-2 py-0.5 rounded font-bold ${t.mute ? 'bg-red-900/40 text-red-400' : 'bg-gray-700 text-gray-400'}`}
                    >
                      {t.mute ? 'MUTE' : 'On'}
                    </button>
                    {/* SOLO — coupe toutes les autres pistes (MIDI ET audio) */}
                    <button
                      onClick={() => onUpdateAudioTrack(t.id, { solo: !t.solo })}
                      className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${t.solo ? 'bg-amber-400 text-black' : 'bg-gray-700 text-gray-400 hover:bg-gray-600'}`}
                      title={t.solo
                        ? 'Couper le solo de cette piste audio'
                        : 'Solo : n’écouter que cette piste audio — coupe TOUTES les autres pistes (MIDI et audio)'}
                    >
                      S
                    </button>
                    <button
                      onClick={() => onRemoveAudioTrack(t.id)}
                      className="text-[10px] px-1.5 py-0.5 rounded font-bold bg-gray-800 text-gray-500 hover:bg-red-900/30 hover:text-red-400"
                      title="Supprimer cette piste audio"
                    >
                      🗑
                    </button>
                  </div>
                </div>
                )}
              </div>
            );
          })}
          {/* Ajouter une piste */}
          <button
            onClick={onAddTrack}
            className="shrink-0 w-24 h-[320px] rounded-xl border border-dashed border-gray-700 hover:border-gray-500 hover:bg-gray-800/40 text-gray-500 hover:text-gray-300 text-xs font-bold flex flex-col items-center justify-center gap-1"
            title="Ajouter une piste instrument (canal MIDI libre)"
          >
            <span className="text-lg">➕</span>
            Piste
          </button>
        </div>
        )}
      </div>

      {/* Slot de la barre d'outils du PianoRoll intégré (rempli par portal
          quand une piste est agrandie) — EN DESSOUS du LivePiano : accès
          rapide aux outils de sélection/édition, collés à la piste agrandie */}
      <div
        id="pianoroll-toolbar-slot"
        className={expandedCh !== null ? 'border-b border-gray-800 bg-[#0e1016]' : 'hidden'}
      />
      </div>

      </>
    ),
    timeline: (
      <>
      {/* ── Pistes horizontales (lanes) ── */}
      {/* Timeline = flex column : les pistes défilent, la ligne de STATUT du
          dernier enregistrement reste visible en bas du panneau. */}
      <div className="h-full flex flex-col min-h-0">
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="text-[10px] text-gray-600 uppercase tracking-wider mb-1 flex items-center gap-2">
          <span>🎹 Pistes</span>
          <span className="text-gray-700 normal-case">— clic sur la piste : tête de lecture · clic sur le nom : Piano Roll intégré · chevron : hauteur · glisser le nom : réordonner</span>
        </div>
        {/* Entrée audio — source des pistes 🎙️ (Roland USB par défaut) */}
        <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 rounded-md border border-gray-800/70 bg-[#0a0e13] px-2 py-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300/90">🎙️ Entrée</span>
          <button
            onClick={onAddAudioTrack}
            className="px-2 py-0.5 rounded text-[10px] font-bold bg-cyan-950/70 text-cyan-300 border border-cyan-800/60 hover:bg-cyan-900/70"
            title="Créer une piste audio vierge (puis ● REC sur sa lane)"
          >
            ➕ Piste audio
          </button>
          <button
            onClick={() => audioImportRef.current?.click()}
            disabled={audioImporting}
            className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-950/70 text-indigo-300 border border-indigo-800/60 hover:bg-indigo-900/70 disabled:opacity-50 disabled:hover:bg-indigo-950/70"
            title="Importer un fichier audio local (.wav ou .mp3) → crée une piste audio avec le bloc posé à la tête de lecture (décodé + ré-encodé WAV 24 bits)"
          >
            {audioImporting ? '⏳ Import…' : '📥 Importer (wav/mp3)'}
          </button>
          <input
            ref={audioImportRef}
            type="file"
            accept=".wav,.mp3,audio/wav,audio/x-wav,audio/mpeg,audio/mp3"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importAudioFile(f);
            }}
          />
          {/* UNDO/REDO de l'édition des blocs audio (déplacer, trims,
              scinder, coller, couper, supprimer) — Ctrl+Z / Ctrl+Maj+Z
              quand aucune piste MIDI n'est agrandie (sinon c'est le Piano
              Roll des notes qui répond). */}
          <span className="flex items-center gap-0.5 border-l border-cyan-900/60 pl-2" title="Historique d'édition des blocs audio — Annuler (Ctrl+Z) / Rétablir (Ctrl+Maj+Z ou Ctrl+Y). Les actions du Piano Roll (notes) ont leur propre historique.">
            <button
              onClick={doAudioUndo}
              disabled={!audioCanUndo}
              className="px-1.5 py-0.5 rounded text-[11px] bg-gray-800/80 text-gray-300 hover:bg-cyan-900/60 hover:text-cyan-200 disabled:opacity-30 disabled:hover:bg-gray-800/80 disabled:hover:text-gray-300"
              title="Annuler le dernier geste d'édition audio (Ctrl+Z)"
            >
              ↩️
            </button>
            <button
              onClick={doAudioRedo}
              disabled={!audioCanRedo}
              className="px-1.5 py-0.5 rounded text-[11px] bg-gray-800/80 text-gray-300 hover:bg-cyan-900/60 hover:text-cyan-200 disabled:opacity-30 disabled:hover:bg-gray-800/80 disabled:hover:text-gray-300"
              title="Rétablir le geste annulé (Ctrl+Maj+Z / Ctrl+Y)"
            >
              ↪️
            </button>
          </span>
          <select
            value={audioInDevice}
            onChange={(e) => changeAudioInDevice(e.target.value)}
            className="max-w-[230px] bg-gray-900 text-[10px] rounded border border-gray-700 outline-none px-1 py-0.5 text-gray-300"
            title="Source d'entrée — défaut : Roland Digital Piano (USB)"
          >
            {audioInputs.length === 0 && <option value="default">🎹 Défaut (Roland)</option>}
            {audioInputs.map(d => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label && d.label.trim() ? d.label : 'Entrée (autorise le micro pour voir le nom)'}
              </option>
            ))}
          </select>
          {audioRecState !== 'off' && (
            <span className={`font-mono text-[10px] ${audioRecStarting ? 'text-amber-300' : audioRecState === 'on' ? 'text-red-400' : 'text-amber-400'}`}>
              {audioRecStarting
                ? '⏳ play-along…'
                : audioRecState === 'countdown'
                  ? 'décompte…'
                  : `REC ${audioRecSec.toFixed(1)} s`}
            </span>
          )}
          <div className="h-1.5 w-20 bg-black/60 rounded overflow-hidden border border-gray-800">
            <div
              className="h-full bg-gradient-to-r from-green-500 via-yellow-400 to-red-500 transition-[width] duration-100"
              style={{ width: `${audioRecLevel}%` }}
            />
          </div>
          {/* Compensation de latence d'entrée (variable serveur) — le ● REC
              en lecture = à la volée (sans précompte) ; à l'arrêt = 4 clics
              puis play-along au 1er temps de la mesure. */}
          <span className="flex items-center gap-1 text-[10px] text-gray-500" title="Compensation de latence matérielle : le signal du piano arrive au navigateur avec quelques ms de retard (USB/PipeWire). Ajuste jusqu'à ce que la waveform soit calée sur la grille (visible en zoomant).">
            Latence
            <button onClick={() => changeAudioLatency(-5)} className="px-1 rounded bg-gray-800 hover:bg-gray-700 text-gray-300" title="−5 ms">−</button>
            <span className="w-8 text-center font-mono text-gray-300">{audioLatencyMs} ms</span>
            <button onClick={() => changeAudioLatency(5)} className="px-1 rounded bg-gray-800 hover:bg-gray-700 text-gray-300" title="+5 ms">+</button>
          </span>
          <span className="flex items-center gap-1 text-[10px] text-gray-500" title="Aimant de grille des BLOCS AUDIO (déplacement + réduction/élargissement) — partagé avec les locators/notes ; décocher pour un placement libre.">
            <label className="flex items-center gap-1 cursor-pointer">
              <input type="checkbox" checked={locSnapEnabled} onChange={() => handleLocSnap(locSnapUnit, !locSnapEnabled)} className="accent-cyan-400" />
              Snap
            </label>
            <select
              value={locSnapUnit}
              onChange={(e) => handleLocSnap(Number(e.target.value), locSnapEnabled)}
              disabled={!locSnapEnabled}
              className="bg-gray-900 text-[10px] rounded border border-gray-700 outline-none px-0.5 py-0 text-gray-300 disabled:opacity-40"
              title="Unité d'aimant (1 = temps, 1/2 = noire…)"
            >
              {SNAP_UNITS.map(u => (
                <option key={u} value={u}>
                  {u >= 1 ? `${u} tps` : `1/${Math.round(1 / u)} tps`}
                </option>
              ))}
            </select>
          </span>
          <span className="flex items-center gap-1 text-[10px] text-gray-500" title="Gain numérique appliqué à la prise à l'ARRÊT (la capture reste brute — pas de saturation) ; la normalisation ramène la crête à −1 dBFS.">
            Gain
            <button onClick={() => changeRecGain(recGainDb - 6)} className="px-1 rounded bg-gray-800 hover:bg-gray-700 text-gray-300" title="−6 dB">−</button>
            <span className="w-8 text-center font-mono text-gray-300">{recGainDb > 0 ? `+${recGainDb}` : '0'} dB</span>
            <button onClick={() => changeRecGain(recGainDb + 6)} className="px-1 rounded bg-gray-800 hover:bg-gray-700 text-gray-300" title="+6 dB">+</button>
            <label className="flex items-center gap-1 cursor-pointer" title="Normaliser la prise (crête −1 dBFS)">
              <input type="checkbox" checked={recNormalize} onChange={toggleRecNormalize} className="accent-cyan-400" />
              Norm.
            </label>
          </span>
          <span className="text-[9px] text-gray-600">
            ● REC : en lecture = à la volée · à l'arrêt = 4 clics + play-along · AGC off · WAV 24 bits
          </span>
          {import.meta.env.DEV && (
            <span className="text-[8px] text-gray-700" title="Build audio (diagnostic, dev uniquement)">{AUDIO_BUILD_TAG}</span>
          )}
          {audioRecError && <span className="text-[10px] text-red-400" title={audioRecError}>{audioRecError}</span>}
        </div>
        {(audioLastStop || audioRecError) && (
          <div className="mb-1 flex flex-wrap items-center gap-x-2 rounded-md border border-gray-800/70 bg-[#0a0e13] px-2 py-0.5 font-mono text-[10px]">
            {audioLastStop && <span className={audioLastStop.startsWith('✅') ? 'text-green-400' : 'text-amber-300'}>{audioLastStop}</span>}
            {audioLastStop && audioRecError && <span className="text-gray-600">·</span>}
            {audioRecError && <span className="text-red-400">{audioRecError}</span>}
          </div>
        )}
        {/* SPLIT HORIZONTAL redimensionnable (phase 1b) : colonne des NOMS
            (168 px par défaut, réglable) ⇄ zone des LANES. La largeur de la
            colonne est une préférence en PIXELS (stable quand la fenêtre
            change de taille) → convertie en % pour la lib (voir namesPct).
            `height:auto` : le groupe s'adapte à la hauteur des pistes (sinon
            `height:100%` de la lib écraserait le défilement vertical). */}
        <div ref={timelineGroupRef}>
        <PanelGroup
          ref={timelineSplitRef}
          direction="horizontal"
          className="flex items-stretch"
          style={{ height: 'auto' }}
          onLayout={handleTimelineLayout}
        >
        <Panel
          id="timeline-names"
          defaultSize={namesPct()}
          minSize={panelPctFromPx(TIMELINE_NAMES_MIN_PX, timelineGroupW, { fallbackPct: 8 })}
          maxSize={panelPctFromPx(TIMELINE_NAMES_MAX_PX, timelineGroupW, { fallbackPct: 45 })}
          className="min-w-0"
        >
          <div className="h-full border-r border-gray-800/80">
            {/* Espace de tête = hauteur de la barre des locators : sans lui,
                les NOMS de pistes seraient alignés sur la barre des locators
                (colonne droite) au lieu de leur lane (bug « locators sur la
                ligne de la piste Lead »). */}
            <div className="border-b border-gray-800/60" style={{ height: LOC_BAR_H }} />
            {/* 🚩 PISTE REPÈRES (en amont des pistes) — nom + ajout à la tête
                de lecture. Les bandes colorées défilent avec les lanes. */}
            <div
              className="flex items-center gap-1 pl-1 pr-1 border-b border-gray-800/60"
              style={{ height: MARKER_LANE_H }}
              title="Piste Repères — double-clic dans la piste (à droite) pour créer un repère · glisser les bords pour ajuster · glisser le nom pour déplacer · ➕ = repère d'une mesure à la tête de lecture"
            >
              <span className="text-[10px] font-bold text-gray-400 flex-1 truncate">🚩 Repères</span>
              <button
                onClick={addMarkerAtPlayhead}
                className="w-4 h-4 shrink-0 rounded text-[9px] font-bold bg-gray-800 text-gray-500 hover:bg-amber-900/40 hover:text-amber-300"
                title="Ajouter un repère d'une mesure à la tête de lecture"
              >
                ➕
              </button>
            </div>
            {tracks.map((t, i) => {
              const isExpanded = expandedCh === t.channel;
              const h = isExpanded ? LANE_PIANOROLL_H : LANE_COMPACT_H;
              const isDragging = dragTrackIdx === i;
              return (
                <div
                  key={t.channel}
                  className={`flex items-center gap-1 pl-1 pr-1 border-b border-gray-800/40 select-none group ${isDragging ? 'opacity-40' : ''}`}
                  style={{ height: h + 4 }}
                  draggable
                  onDragStart={(e) => {
                    setDragTrackIdx(i);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
                  onDragEnter={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragTrackIdx !== null && dragTrackIdx !== i) onReorderTracks(dragTrackIdx, i);
                    setDragTrackIdx(null);
                  }}
                  onDragEnd={() => setDragTrackIdx(null)}
                  title="Glisser pour réordonner la piste (table de mixage et pistes synchronisées)"
                >
                  {/* Chevron agrandir/réduire */}
                  <button
                    onClick={() => toggleExpanded(t.channel)}
                    className="w-5 h-5 shrink-0 text-[10px] text-gray-500 hover:text-yellow-300 rounded"
                    title={isExpanded ? 'Réduire la piste (mode aperçu)' : 'Agrandir la piste (mode détail, hauteur complète)'}
                  >
                    {isExpanded ? '▼' : '▶'}
                  </button>
                  {/* Nom + mini-vumètre (clic sur le nom = Piano Roll intégré) */}
                  <div
                    className="flex-1 min-w-0 cursor-pointer hover:opacity-80"
                    onClick={() => toggleExpanded(t.channel)}
                    title={`${isExpanded ? 'Réduire' : 'Agrandir'} : Piano Roll intégré de ${t.label}`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold truncate flex-1" style={{ color: trackColor(t.channel), opacity: effectiveMute(t, soloOn) ? 0.45 : 1 }}>
                        {trackIcon(t.channel)} {t.label}
                      </span>
                      <MiniVU level={levels[t.channel] ?? 0} />
                    </div>
                    {/* Mention notes/état : seulement quand le PianoRoll intégré
                        de CETTE piste est ouvert (sinon : noms épurés) */}
                    {isExpanded && (
                      <span className="text-[9px] text-gray-600">
                        {(pianoNotes[t.channel] ?? []).length} note{(pianoNotes[t.channel] ?? []).length > 1 ? 's' : ''} · {effectiveMute(t, soloOn) ? (t.mute ? 'MUTE' : 'coupé par un solo') : 'On'}
                      </span>
                    )}
                  </div>
                  {/* SOLO — toujours visible (coupe TOUTES les autres pistes,
                      MIDI comme audio) */}
                  <button
                    onClick={(e) => { e.stopPropagation(); onUpdateTrack(t.channel, { solo: !t.solo }); }}
                    className={`w-4 h-4 shrink-0 rounded text-[8px] font-bold ${t.solo ? 'bg-amber-400 text-black' : 'bg-gray-800 text-gray-500 hover:bg-gray-700'}`}
                    title={t.solo
                      ? 'Couper le solo de cette piste MIDI'
                      : 'Solo : n’écouter que cette piste MIDI — coupe TOUTES les autres pistes (MIDI et audio)'}
                  >
                    S
                  </button>
                  {/* Dupliquer la piste (visible au survol de la lane) */}
                  <button
                    onClick={(e) => { e.stopPropagation(); onDuplicateTrack(t.channel); }}
                    className="w-5 h-5 shrink-0 text-[11px] text-gray-600 hover:text-blue-300 rounded opacity-0 group-hover:opacity-100 transition-opacity"
                    title="Dupliquer cette piste (instrument, effets et notes) sur un canal libre"
                  >
                    ⧉
                  </button>
                </div>
              );
            })}
            {tracks.length === 0 && (
              <div className="text-center text-gray-600 text-xs py-8">
                Aucune piste — utilisez « ➕ Piste » pour en créer une.
              </div>
            )}
            {/* Pistes AUDIO — à la suite des pistes MIDI (mêmes lanes).
                Drag & drop de réordonnancement comme les pistes MIDI
                (demande Eric 08/09). */}
            {audioTracks.map((t, i) => {
              const armed = audioRecTarget === t.id && audioRecState !== 'off';
              const busyOther = audioRecState !== 'off' && !armed;
              const isDragging = dragAudioIdx === i;
              return (
                <div
                  key={t.id}
                  draggable
                  onDragStart={(e) => {
                    setDragAudioIdx(i);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
                  onDragEnter={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragAudioIdx !== null && dragAudioIdx !== i) reorderAudioTracks(dragAudioIdx, i);
                    setDragAudioIdx(null);
                  }}
                  onDragEnd={() => setDragAudioIdx(null)}
                  className={`flex items-center gap-1 pl-1 pr-1 border-b border-cyan-950/60 bg-[#0a1016] select-none group ${isDragging ? 'opacity-40' : ''}`}
                  style={{ height: AUDIO_LANE_H }}
                  title="Glisser pour réordonner la piste audio (mixeur et lanes synchronisés)"
                >
                  {/* REC ↔ STOP alterné (ergonomie : le même bouton) */}
                  <button
                    onClick={() => void toggleAudioRecFor(t.id)}
                    disabled={busyOther}
                    className={`w-5 h-5 shrink-0 rounded-full text-[10px] leading-none font-bold transition-colors ${armed
                      ? 'bg-red-600 text-white animate-pulse'
                      : busyOther
                        ? 'bg-gray-800 text-gray-600 cursor-not-allowed'
                        : 'bg-red-950 text-red-300 hover:bg-red-800'}`}
                    title={armed
                      ? 'Arrêter l’enregistrement (STOP)'
                      : (t.clips ?? []).length > 0
                        ? 'Ajouter une NOUVELLE prise à cette piste (les blocs précédents restent)'
                        : 'Enregistrer une prise audio dans cette piste — décompte 4 temps'}
                  >
                    {armed ? '■' : '●'}
                  </button>
                  <div
                    className="flex-1 min-w-0 cursor-default flex flex-col justify-center"
                    title={`${t.name}${(t.clips ?? []).length > 0 ? ` — ${t.clips.length} prise(s), ${t.clips.reduce((a, c) => a + (c.srcEndSec - c.srcStartSec), 0).toFixed(1)} s${t.clips.some(c => !c.file) ? ' (non sauvegardé)' : ''}` : ' — vierge : ● REC pour enregistrer'} — glisser un bloc = déplacer · bords = réduire/élargir · ✂️ = couper · chaque REC ajoute une prise`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold truncate flex-1" style={{ color: t.mute ? '#375061' : '#26d3ff', opacity: soloOn && !t.solo ? 0.45 : 1 }}>
                        🎙️ {t.name}
                      </span>
                    </div>
                    {/* ⚠️ truncate OBLIGATOIRE : sans lui le statut passe sur
                        plusieurs lignes dans l'espace étroit (après les boutons
                        📋📥M✕) et fait DÉBORDER l'en-tête sur la piste du dessus. */}
                    <span className="text-[8.5px] text-gray-600 truncate">
                      {(t.clips ?? []).length > 0
                        ? `${(t.clips ?? []).length} prise${(t.clips ?? []).length > 1 ? 's' : ''} · ${t.clips.reduce((a, c) => a + (c.srcEndSec - c.srcStartSec), 0).toFixed(1)} s${t.clips.some(c => !c.file) ? ' ⚠️ non sauvegardé' : ''}${effectiveMute(t, soloOn) ? (t.mute ? ' · MUTE' : ' · coupé par un solo') : ''}`
                        : (t.clips ?? []).some(c => c.file && !c.buffer)
                          ? 'chargement…'
                          : 'vierge — ● REC'}
                    </span>
                  </div>
                  <button
                    onClick={() => copyWholeAudioTrack(t)}
                    disabled={(t.clips ?? []).length === 0}
                    className="w-4 h-4 shrink-0 rounded text-[9px] bg-gray-800 text-gray-500 hover:bg-cyan-900/50 hover:text-cyan-300 disabled:opacity-30 disabled:hover:bg-gray-800 disabled:hover:text-gray-500"
                    title={(t.clips ?? []).length > 0 ? 'Copier TOUS les blocs de cette piste (presse-papiers)' : 'Piste vierge — rien à copier'}
                  >
                    📋
                  </button>
                  <button
                    onClick={() => pasteAudioTo(t)}
                    disabled={!hasAudioClipboard}
                    className="w-4 h-4 shrink-0 rounded text-[9px] bg-gray-800 text-gray-500 hover:bg-cyan-900/50 hover:text-cyan-300 disabled:opacity-30 disabled:hover:bg-gray-800 disabled:hover:text-gray-500"
                    title={hasAudioClipboard ? 'Coller le presse-papiers audio dans cette piste (même piste : à la tête de lecture · autre piste : mêmes emplacements)' : 'Presse-papiers audio vide — copiez un bloc d’abord'}
                  >
                    📥
                  </button>
                  <button
                    onClick={() => onUpdateAudioTrack(t.id, { mute: !t.mute })}
                    className={`w-4 h-4 shrink-0 rounded text-[8px] font-bold ${t.mute ? 'bg-red-900/60 text-red-300' : 'bg-gray-800 text-gray-500 hover:bg-gray-700'}`}
                    title={t.mute ? 'Démuter la piste' : 'Muter la piste audio'}
                  >
                    M
                  </button>
                  {/* SOLO — coupe TOUTES les autres pistes (MIDI comme audio) */}
                  <button
                    onClick={() => onUpdateAudioTrack(t.id, { solo: !t.solo })}
                    className={`w-4 h-4 shrink-0 rounded text-[8px] font-bold ${t.solo ? 'bg-amber-400 text-black' : 'bg-gray-800 text-gray-500 hover:bg-gray-700'}`}
                    title={t.solo
                      ? 'Couper le solo de cette piste audio'
                      : 'Solo : n’écouter que cette piste audio — coupe TOUTES les autres pistes (MIDI et audio)'}
                  >
                    S
                  </button>
                  <button
                    onClick={() => onRemoveAudioTrack(t.id)}
                    className="w-4 h-4 shrink-0 rounded text-[9px] bg-gray-800 text-gray-500 hover:bg-red-900/40 hover:text-red-400"
                    title="Supprimer cette piste audio"
                  >
                    ✕
                  </button>
                </div>
              );
            })}
            {audioTracks.length === 0 && (
              <button
                onClick={onAddAudioTrack}
                className="w-full flex items-center justify-center gap-1 border-b border-dashed border-cyan-900/50 text-cyan-700 hover:text-cyan-300 hover:bg-cyan-950/30 text-[9px] select-none"
                style={{ height: AUDIO_LANE_H }}
                title="Créer une piste audio vierge — enregistre le clavier (Roland)"
              >
                ➕ Piste audio
              </button>
            )}
          </div>
        </Panel>
        <PanelResizeHandle className={vSep} />
        <Panel
          id="timeline-lanes"
          defaultSize={100 - panelPctFromPx(TIMELINE_NAMES_PX, timelineGroupW, { minPx: 120, maxPx: 460 })}
          className="min-w-0"
        >
          {/* Panneau DROIT : contenu des pistes (seul le contenu est zoomé/défilé) */}
          <div className="relative min-w-0">
            {/* Barre des LOCATORS [L, R[ — au-dessus de la zone de contenu :
                intervalle de boucle du repeat, draggable avec snap-to-grid,
                synchronisée au scroll horizontal des lanes. */}
            <div ref={locBarRef} className="relative z-30 overflow-hidden border-b border-gray-800/60 select-none" style={{ height: LOC_BAR_H }}>
              <div
                ref={locContentRef}
                className="absolute inset-y-0 left-0"
                style={{ width: locContentW, transform: `translateX(${-lanesScrollLeft}px)` }}
              >
                {locR > locL && (
                  <div
                    className="absolute inset-y-0 bg-sky-500/15 border-x border-sky-400/40"
                    style={{ left: (locL * locContentW) / Math.max(1, totalBeats), width: ((locR - locL) * locContentW) / Math.max(1, totalBeats) }}
                  />
                )}
                {/* Règle graduée des mesures — traits + numéros alignés sur
                    l'échelle réelle (derrière les poignées, sans interaction) */}
                <LocatorRuler totalBeats={totalBeats} contentW={locContentW} beatsPerBar={beatsPerBar} />
                <LocatorHandle side="L" beat={locL} contentW={locContentW} totalBeats={totalBeats} color="#7dd3fc" onMove={(x) => moveLocator('L', x)} />
                <LocatorHandle side="R" beat={locR} contentW={locContentW} totalBeats={totalBeats} color="#fbbf24" onMove={(x) => moveLocator('R', x)} />
              </div>
            </div>
            {/* 🚩 PISTE REPÈRES — en amont de toutes les pistes : bandes
                colorées d'intervalles, mêmes échelle/zoom/scroll que les
                lanes (double-clic dans une zone libre = nouveau repère). */}
            <div
              className="relative overflow-hidden border-b border-gray-800/60 select-none"
              style={{ height: MARKER_LANE_H }}
            >
              <div
                className="absolute inset-y-0 left-0"
                style={{ width: locContentW, transform: `translateX(${-lanesScrollLeft}px)` }}
              >
                <MarkerTrack
                  markers={markerList}
                  totalBeats={totalBeats}
                  contentWidthPx={locContentW}
                  beatsPerBar={beatsPerBar}
                  snapUnit={locSnapUnit}
                  snapEnabled={locSnapEnabled}
                  onChange={(m) => onMarkersChange?.(m)}
                  selectedId={selectedMarkerId}
                  onSelect={setSelectedMarkerId}
                />
              </div>
            </div>
            {/* Bandeau d'édition du repère sélectionné — flottant (ne décale
                PAS les lanes : l'alignement gauche/droite reste parfait). */}
            {selectedMarker && (
              <div
                className="absolute z-40 left-1 right-1"
                style={{ top: LOC_BAR_H + MARKER_LANE_H + 2, padding: '2px' }}
              >
                <MarkerEditor
                  marker={selectedMarker}
                  markers={markerList}
                  totalBeats={totalBeats}
                  beatsPerBar={beatsPerBar}
                  snapUnit={locSnapUnit}
                  snapEnabled={locSnapEnabled}
                  onChange={(m) => onMarkersChange?.(m)}
                  onClose={() => setSelectedMarkerId(null)}
                />
              </div>
            )}
            <div ref={lanesScrollRef} className="overflow-x-auto" onScroll={(e) => setLanesScrollLeft(e.currentTarget.scrollLeft)}>
              <div ref={lanesContentRef} style={{ width: Math.max(totalBeats * lanePpb, 1), minWidth: '100%' }}>
                {tracks.map(t => {
                  const isExpanded = expandedCh === t.channel;
                  const h = isExpanded ? LANE_PIANOROLL_H : LANE_COMPACT_H;
                  return (
                    <div key={t.channel} className="border-b border-gray-800/40" style={{ height: h + 4 }}>
                      {isExpanded ? (
                        <PianoRoll
                          embedded
                          notes={pianoNotes[t.channel] ?? []}
                          onNotesChange={onNotesChange}
                          trackLabel={t.label}
                          channel={t.channel}
                          isDrum={t.channel === 9 || !!t.drums}
                          drumNames={drumMap}
                          pixelsPerBeat={laneEffectivePpb}
                          totalBeats={totalBeats}
                          height={LANE_PIANOROLL_H}
                          tempo={tempo}
                          engine={engine}
                          onPreviewNote={(pitch) => engine.playPreviewNote(t.channel, pitch)}
                          onPlayMidi={(notes) => playMidiViaPort(notes, t.channel)}
                          onSnapChange={handleLocSnap}
                          onExpand={() => setModalPianoRoll(t.channel)}
                          keysVisible={keysVisible}
                          onToggleKeys={toggleKeys}
                          recState={recState}
                          onToggleRec={toggleRec}
                          recordingNotes={recNotes}
                          locL={locL}
                          locR={locR}
                          onGoToBeats={doScrub}
                          onPlayAudio={doPlay}
                          onToggleMidi={toggleMidiPlay}
                        />
                      ) : (
                        <TrackLane
                          track={t}
                          notes={pianoNotes[t.channel] ?? []}
                          totalBeats={totalBeats}
                          compact
                          onScrub={doScrub}
                          scrollLeft={lanesScrollLeft}
                          viewportW={lanesViewportW}
                        />
                      )}
                    </div>
                  );
                })}
                {/* Pistes AUDIO — lanes à la suite des pistes MIDI (même
                    échelle/zoom/scroll que les notes) */}
                {audioTracks.map(t => (
                  <div key={t.id} className="border-b border-cyan-950/60 bg-[#0a1016]" style={{ height: AUDIO_LANE_H }}>
                    <AudioClipEditor
                      track={t}
                      tempo={tempo}
                      totalBeats={totalBeats}
                      contentWidthPx={locContentW}
                      height={AUDIO_LANE_H}
                      onScrub={doScrub}
                      getPlayheadBeat={getPlayheadPosition}
                      onClipsChange={(clips) => commitAudioTracks(
                        audioTracksRef.current.map(x => (x.id === t.id
                          ? { ...x, clips: rebindClipBuffers(clips ?? [], x.clips) }
                          : x)),
                      )}
                      snapUnit={locSnapEnabled ? locSnapUnit : 0}
                      scrollLeft={lanesScrollLeft}
                      viewportW={lanesViewportW}
                      onGestureStart={audioEditStart}
                      onGestureEnd={audioEditEnd}
                      preview={audioRecState === 'on' && audioRecTarget === t.id
                        ? {
                            active: true,
                            version: livePeaksVersion,
                            startBeat: audioAnchorBeatRef.current,
                            min: livePeaksMinRef.current,
                            max: livePeaksMaxRef.current,
                            cum: livePeaksCumRef.current,
                            sampleRate: audioRecSrRef.current,
                          }
                        : null}
                    />
                  </div>
                ))}
                {audioTracks.length === 0 && (
                  <div
                    className="flex items-center justify-center border-b border-dashed border-cyan-900/50 text-cyan-800 text-[9px]"
                    style={{ height: AUDIO_LANE_H }}
                  >
                    Zone des pistes audio — « ➕ Piste audio » (barre ci-dessus) puis ● REC
                  </div>
                )}
              </div>
            </div>
            {/* Slot du CLAVIER de piano (rempli par portal depuis le PianoRoll
                agrandi) : calque fixe à droite de l'ÉCRAN — immobile au scroll
                horizontal, aligné sur la piste agrandie. TOUJOURS rendu (la
                marge ne sort jamais du cadre) : replié, il ne garde que le
                bouton 🎹 (rétracter/réafficher). */}
            {expandedCh !== null && (
              <div
                id="pianoroll-keys-slot"
                className="absolute right-0 z-20 border-l border-gray-800/60"
                style={{
                  top: laneTop(expandedIndex, LANE_COMPACT_H, 4, LOC_BAR_H + MARKER_LANE_H),
                  width: keysVisible ? PIANO_KEYBOARD_WIDTH : 20,
                  height: LANE_PIANOROLL_H + 4,
                }}
              >
                {/* Bouton toggle SUR la marge — toujours visible */}
                <button
                  onClick={toggleKeys}
                  className="absolute top-1 left-1/2 -translate-x-1/2 z-30 p-0.5 rounded bg-[#0d1117]/90 border border-[#1f2733] text-[#9aa3b2] hover:text-white"
                  title={keysVisible ? 'Masquer le clavier de piano (marge)' : 'Afficher le clavier de piano (marge)'}
                >
                  <Piano className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        </Panel>
        </PanelGroup>
        </div>
      </div>

      {/* Statut du dernier enregistrement audio (diagnostic visible) */}
      {(audioLastStop || audioRecError) && (
        <div className="mt-1 px-2 py-1 rounded-md border text-[10px] font-mono bg-[#0a0e13] border-gray-800">
          {audioLastStop && <span className={audioLastStop.startsWith('✅') ? 'text-green-400' : 'text-amber-300'}>{audioLastStop}</span>}
          {audioLastStop && audioRecError && <span className="text-gray-600"> · </span>}
          {audioRecError && <span className="text-red-400">{audioRecError}</span>}
        </div>
      )}
      </div>
      </>
    ),
  };
  return (
    <div className="bg-gray-900 rounded-xl border border-gray-800 p-2 sm:p-3 flex flex-col h-full min-h-0">
      {/* ZONES REDIMENSIONNABLES (23/09 — phases 1a → 2) : transport / panneau
          de contrôle / panneau supérieur / timeline, séparés par des poignées
          glissables ; tailles mémorisées (autoSaveId) ; chaque zone défile EN
          INTERNE. L'ORDRE est PERSONNALISABLE : glisser la poignée ⠿ du bord
          gauche d'une zone, la déposer sur une autre zone (ex. transport en
          bas). */}
      <PanelGroup direction="vertical" autoSaveId="chordzic_core_v1" className="flex-1 min-h-0">
        {orderedZones.map((zid, i) => (
          <React.Fragment key={zid}>
            {i > 0 && <PanelResizeHandle className={hSep} />}
            <Panel
              id={zid}
              order={i}
              defaultSize={ZONE_META[zid].defaultSize}
              minSize={ZONE_META[zid].minSize}
              collapsible={ZONE_META[zid].collapsible}
              className="min-h-0"
              onDragOver={onZoneDragOver}
              onDrop={(e) => onZoneDrop(zid, e)}
            >
              {/* Rail de réordonnancement (bord GAUCHE, largeur RÉSERVÉE : il
                  ne recouvre aucun contrôle) + contenu de la zone. Le rail
                  n'apparaît qu'au survol de SA zone. */}
              <div className="flex h-full min-h-0 group/zone">
                <div
                  draggable
                  onDragStart={(e) => onZoneDragStart(zid, e)}
                  onDragEnd={onZoneDragEnd}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowUp') { e.preventDefault(); moveZoneBy(zid, -1); }
                    else if (e.key === 'ArrowDown') { e.preventDefault(); moveZoneBy(zid, 1); }
                  }}
                  aria-label={`Réordonner la zone « ${ZONE_META[zid].label} »`}
                  title={`Glisser pour réordonner la zone « ${ZONE_META[zid].label} » (ou ↑/↓ au clavier)`}
                  className="w-3 shrink-0 flex items-start justify-center pt-1 rounded-l-lg cursor-grab active:cursor-grabbing select-none text-[10px] leading-none text-[#4b5563] hover:text-[#9aa3b2] hover:bg-[#141a24] focus:outline-none focus-visible:ring-1 focus-visible:ring-[#2f6ba8] focus-visible:opacity-100 group-hover/zone:opacity-100 opacity-0 transition-opacity"
                >
                  ⠿
                </div>
                <div className="flex-1 min-w-0 h-full min-h-0">{zoneNodes[zid]}</div>
              </div>
            </Panel>
          </React.Fragment>
        ))}
      </PanelGroup>

      {/* ── Modal réglages : ports MIDI & Audio ── */}
      {showPorts && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60"
          onClick={() => setShowPorts(false)}
        >
          <div
            className="bg-gray-900 rounded-xl border border-gray-700 shadow-2xl p-5 w-[460px] max-w-[92vw]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-white flex items-center gap-2"><Settings className="w-4 h-4 text-gray-400" /> Ports MIDI & Audio</h3>
              <button onClick={() => setShowPorts(false)} className="text-gray-500 hover:text-white text-xs px-2 py-1 rounded hover:bg-gray-800">✕ Fermer</button>
            </div>

            {/* Sortie MIDI */}
            <label className="block text-[10px] uppercase tracking-wider text-gray-500 mb-1">Sortie MIDI — instrument branché</label>
            <select
              value={midiCurrent}
              onChange={(e) => changeMidiPort(midiPorts.indexOf(e.target.value))}
              className="w-full bg-gray-800 text-gray-200 text-xs rounded border border-gray-700 px-2 py-2 mb-4"
              title="Port MIDI vers lequel l'application envoie les notes (FluidSynth, Roland, …)"
            >
              {midiPorts.length === 0 && <option value="">Aucun port MIDI disponible</option>}
              {midiPorts.map((p, i) => (
                <option key={i} value={p}>{p.split(':')[0]}</option>
              ))}
            </select>

            {/* Sortie audio */}
            <label className="block text-[10px] uppercase tracking-wider text-gray-500 mb-1">Sortie Audio — device de lecture</label>
            <select
              value={audioCurrent}
              onChange={(e) => changeAudioDevice(e.target.value)}
              className="w-full bg-gray-800 text-gray-200 text-xs rounded border border-gray-700 px-2 py-2 mb-4"
              title="Device de sortie audio (lecture du rendu, clic)"
            >
              <option value="">Défaut système</option>
              {audioDevices.map((d) => (
                <option key={d.name} value={d.name}>{d.name}{d.channels > 2 ? ` (${d.channels} ch)` : ''}</option>
              ))}
            </select>

            <p className="text-[10px] text-gray-600 leading-relaxed">
              💡 Le port MIDI est utilisé par la <b className="text-gray-400">lecture « ▶ MIDI »</b> du PianoRoll intégré :
              les notes (même les dernières insérées) partent sur l'instrument choisi. Le changement est appliqué immédiatement.
            </p>
          </div>
        </div>
      )}

      {/* ── Piano Roll MODAL (grande échelle) — ouvert depuis ⛶ de la
          toolbar du PianoRoll intégré. Partage les MÊMES notes (pianoNotes)
          → cohérence totale et instantanée entre intégré et modal. ── */}
      {modalPianoRoll !== null && (() => {
        const track = tracks.find(t => t.channel === modalPianoRoll);
        const channelNotes = pianoNotes[modalPianoRoll] ?? [];
        const label = track?.label ?? `Canal ${modalPianoRoll}`;
        return (
          <div
            className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-3 sm:p-6"
            onClick={() => setModalPianoRoll(null)}
          >
            <div
              className="bg-[#0d1117] rounded-xl border border-gray-800 shadow-2xl w-full max-w-6xl h-[85vh] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* En-tête */}
              <div className="flex items-center justify-between px-3 py-2 border-b border-gray-800 shrink-0">
                <div className="text-xs font-bold flex items-center gap-2" style={{ color: trackColor(modalPianoRoll) }}>
                  🎹 {label} — Piano Roll
                  <span className="text-[9px] text-gray-500 font-normal">(synchronisé avec le Piano Roll intégré)</span>
                </div>
                <button
                  onClick={() => setModalPianoRoll(null)}
                  className="px-2 py-1 text-[10px] font-bold rounded-md bg-gray-800 text-gray-400 border border-gray-700 hover:text-white transition-colors"
                  title="Fermer (Échap)"
                >
                  ✕ Fermer
                </button>
              </div>
              {/* Piano Roll plein format */}
              <div className="flex-1 min-h-0">
                <PianoRoll
                  notes={channelNotes}
                  onNotesChange={onNotesChange}
                  trackLabel={label}
                  channel={modalPianoRoll}
                  isDrum={track?.channel === 9 || !!track?.drums}
                  drumNames={drumMap}
                  totalBeats={totalBeats}
                  tempo={tempo}
                  engine={engine}
                  onClose={() => setModalPianoRoll(null)}
                  onPreviewNote={(pitch) => engine.playPreviewNote(modalPianoRoll, pitch)}
                  onPlayMidi={(notes) => playMidiViaPort(notes, modalPianoRoll)}
                  trackOptions={tracks.map(t => ({ channel: t.channel, label: t.label ?? `Piste ${t.channel}` }))}
                  onSelectTrack={ch => setModalPianoRoll(ch)}
                  keysVisible={keysVisible}
                  onToggleKeys={toggleKeys}
                  recState={recState}
                  onToggleRec={toggleRec}
                  recordingNotes={recNotes}
                  locL={locL}
                  locR={locR}
                  onGoToBeats={doScrub}
                  onPlayAudio={doPlay}
                  onToggleMidi={toggleMidiPlay}
                />
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal 🎛️ Instruments (moteur live + rendu par piste) */}
      {showInstruments && (
        <InstrumentPicker
          channels={tracks.map(t => ({ channel: t.channel, label: t.label ?? `Piste ${t.channel}` }))}
          value={renderInstruments}
          onChange={onRenderInstrumentsChange}
          live={live}
          onLiveChange={onLiveChange}
          onClose={() => setShowInstruments(false)}
          liveBusy={liveBusy}
          liveError={liveError}
        />
      )}

      {/* Modal 🥁 Kit de batterie perso (sampler maison) */}
      {showDrumKit && (
        <DrumKitEditor
          key={kitTarget}
          currentKit={drumKit ?? null}
          onKitChange={onDrumKitChange}
          subscribeHits={subscribeHits}
          onClose={() => setShowDrumKit(false)}
        />
      )}
    </div>
  );
}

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
import {
  API_BASE, AUDIO_BUILD_TAG, LANE_PPB, LANE_ZOOM_MAX, MIN_BEATS, TIMELINE_NAMES_PX,
  TIMELINE_NAMES_MIN_PX, TIMELINE_NAMES_MAX_PX, ZONE_META, ZONE_ORDER_DEFAULT,
  AUDIO_LANE_H, LANE_COMPACT_H, LANE_PIANOROLL_H, LOC_BAR_H, PITCH_PX, EMPTY_NOTES, JUNO_DRUM_KITS,
  REC_COUNTDOWN_BEATS, laneHeightFor, trackColor, trackIcon,
} from './daw/dawLayout';
import { Knob } from './daw/Knob';
import { FaderVU } from './daw/FaderVU';
import { MiniVU } from './daw/MiniVU';
import { TrackLane } from './daw/TrackLane';
import { LaneResizeHandle } from './daw/LaneResizeHandle';
import {
  blockAtBeat, deriveBlocks, growBlocksToInclude, insertBlock, moveBlock, moveNotesInRange, normalizeBlocks,
  notesInRange, pasteNotes, removeBlockAt, removeNotesInRange, repeatNotesInRange,
  resizeBlockEdge, splitBlockAt, splitNotesAt, cutBeatForBlock,
} from '../lib/midiBlocks';
import type { MidiBlockDoc, MidiBlocksByChannel } from '../lib/midiBlocks';
import {
  canGroup, clampGroupDelta, clickSelection, expandSelectionWithGroups,
  groupSelection, hasGrouped, ungroupSelection,
} from '../lib/blockGroups';
import { useLaneZoom } from './daw/useLaneZoom';
import { useLevels } from './daw/useLevels';
import type { PlayState } from './daw/dawTypes';
import AutomationLane from './daw/AutomationLane';
import DrumPatternModal from './DrumPatternModal';
import { midiStart } from '../lib/midiStart';
import { recWavEnabled, playAccompaniment } from '../lib/recAccompaniment';
import { automationToDoc, type AutomationByChannel, type AutomationCurve } from '../lib/automation';
import ControlZone from './daw/ControlZone';
import TransportZone from './daw/TransportZone';
import TimelineLocatorBar from './daw/TimelineLocatorBar';
import TimelineMarkerLane from './daw/TimelineMarkerLane';
import LearningTab from './daw/tabs/LearningTab';
import CapsulesTab from './daw/tabs/CapsulesTab';
import PianoTab from './daw/tabs/PianoTab';
import VarsTab from './daw/tabs/VarsTab';
import StructureTab from './daw/tabs/StructureTab';
import MixerTab from './daw/tabs/MixerTab';
import { useMidiTransport } from './daw/useMidiTransport';
import { useAudioRecording } from './daw/useAudioRecording';
import { useKitPlayers } from './daw/useKitPlayers';
import { useDawPanels } from './daw/useDawPanels';
import { useDrumKit } from './daw/useDrumKit';
import { useMarkers } from './daw/useMarkers';
import { useNavigTransport } from './daw/useNavigTransport';
import { useLocators } from './daw/useLocators';
import { useWorkMinHeight } from './daw/useWorkMinHeight';
import { useTimelineSplit } from './daw/useTimelineSplit';
import { useZoneOrder } from './daw/useZoneOrder';
import { Play, Square, SkipBack, ChevronUp, ChevronDown, Settings, Piano, Scissors, RotateCcw } from 'lucide-react';
import { useLayoutPref, resetLayoutPrefs, resetPanelLayouts, LAYOUT_DEFAULTS, panelPctFromPx, normalizePanelTab } from '../lib/layoutPrefs';
import { modeAtCursor } from '../lib/modes';
import { clampLanePpb, minLanePpb } from '../lib/laneScale';
import { Panel, PanelGroup, PanelResizeHandle, type ImperativePanelGroupHandle } from 'react-resizable-panels';
import MidiLinkButton from './MidiLinkButton';
import InstrumentPicker from './InstrumentPicker';
import DrumKitEditor from './DrumKitEditor';
import { DrumSampler } from '../lib/drumSampler';
import { KitTrackPlayer, drumChannelsOf, kitNotesFromPianoRolls } from '../lib/kitPlayback';
import { kitFileUrl, listKits, loadKit } from '../lib/drumKitApi';
import type { DrumSample } from '../lib/drumKit';
import PianoRoll from './PianoRoll';
import PianoLivePanel from './PianoLivePanel';
import AudioClipEditor from './AudioClipEditor';
import IsolateAudioModal from './IsolateAudioModal';
import { detectTempoForFile } from '../lib/detectTempo';
import { sendPianoNote } from '../lib/pianoNote';
import { fetchDrumMap } from '../lib/drumNames';
import CollapsiblePanel from './CollapsiblePanel';
import ReggaeVarsPanel from './ReggaeVarsPanel';
import HarmonyAssistant from './HarmonyAssistant';
import ChordInput from './ChordInput';
import AnnotationsPanel from './AnnotationsPanel';
import { chordIndexAtBeat } from '../lib/chordUtils';
import { ALL_MIDI_CHANNELS, channelLabel, isChannelTaken, isPercussion } from '../lib/trackChannels';import { reorganizeStructure } from '../lib/structureFormat';
import type { ReggaeVarsCatalog, ReggaeVarsVals } from '../lib/reggaeVars';
import PlayheadLine from './PlayheadLine';
import { onSync, sendSync, applyRemote, setClientInfo } from '../lib/stateSync';
import { getProjectClipboard, isAudioClipboard, makeAudioClipboard, setProjectClipboard, subscribeProjectClipboard } from '../lib/projectClipboard';
import { getPlayheadPosition, playheadScrollLeft, setPlayheadPosition, subscribePlayhead } from '../lib/playhead';
import { AudioEngine, TrackConfig, FX_ZERO } from '../lib/audioEngine';
import { buildDawRows, createFolder, FOLDER_ROW_H, type ProjectFolder } from '../lib/folders';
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
import { MarkerEditor, MARKER_LANE_H } from './MarkerTrack';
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
interface DawViewProps {
  tracks: TrackConfig[];
  pianoNotes: Record<number, PianoNote[]>;
  /** BLOCS MIDI par canal (régions éditables, Option A 30/10/2026). */
  midiBlocks?: MidiBlocksByChannel;
  onMidiBlocksChange?: (
    m: MidiBlocksByChannel | ((prev: MidiBlocksByChannel) => MidiBlocksByChannel),
  ) => void;
  /** Pousse l'état AVANT un geste MIDI dans l'historique (undo/redo). */
  onMidiUndoPush?: (before: { notes: Record<number, PianoNote[]>; blocks: MidiBlocksByChannel }) => void;
  /** Pistes AUDIO (enregistrements d'instrument) — v1 : un clip par piste. */
  audioTracks: AudioTrackState[];
  /** Manifeste des prises du projet (purge par projet). */
  audioTakes?: string[];
  onAudioTracksChange: (tracks: AudioTrackState[]) => void;
  /** Pousse l'état AVANT un geste d'édition audio terminé (historique). */
  onAudioUndoPush: (before: AudioTrackState[]) => void;
  /** Une prise vient d'être uploadée (nom du WAV) — manifeste `audioTakes`. */
  onAudioTakeStored?: (name: string) => void;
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
  /** MODE musical global (auto/ionian…locrian). */
  mode?: string;
  onSetMode?: (v: string) => void;
  groove: 'ternaire' | 'binaire';
  onSetGroove: (v: 'ternaire' | 'binaire') => void;
  /** Prépare l'accompagnement WAV d'une prise (mêmes instruments que la lecture). */
  onRecAccompaniment?: (channel: number) => Promise<{ buffer: AudioBuffer; offsetSec: number } | null>;
  /** Courbes de contrôle (pitch/volume) par canal MIDI. */
  automation?: AutomationByChannel;
  onAutomationChange?: (ch: number | string, kind: 'pitch' | 'volume', curve: AutomationCurve) => void;
  /** Répertoires (dossiers de pistes MIDI/audio) — persistés dans le projet. */
  folders?: ProjectFolder[];
  onFoldersChange?: (folders: ProjectFolder[]) => void;
  /** VARIABILITÉ du style reggae (panneau UI). */
  reggaeVars: ReggaeVarsVals;
  onReggaeVarsChange: (v: ReggaeVarsVals) => void;
  /** Catalogue du moteur (champs/groupes/défauts/presets) — null tant qu'il
   *  n'est pas chargé : le panneau n'est alors pas affiché. */
  reggaeCatalog?: ReggaeVarsCatalog | null;
  /** VARIABILITÉ du style SALSA (panneau UI, 18/10/2026). */
  salsaVars?: ReggaeVarsVals;
  onSalsaVarsChange?: (v: ReggaeVarsVals) => void;
  salsaCatalog?: ReggaeVarsCatalog | null;
  /** VARIABILITÉ du style JAZZ (panneau UI, 18/10/2026). */
  jazzVars?: ReggaeVarsVals;
  onJazzVarsChange?: (v: ReggaeVarsVals) => void;
  jazzCatalog?: ReggaeVarsCatalog | null;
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
  /** 🔊 Son sur le serveur (multi-poste) — désactivé par défaut. */
  serverAudio?: boolean;
  onServerAudioChange?: (v: boolean) => void;
  onExtractWav: () => void;
  onTempoChange: (t: number) => void;
  onSetLoop: (v: boolean) => void;
  onSave: () => void;
  onLoad: () => void;
  onExport: () => void;
  onImport: () => void;
  /** Importe une GRILLE depuis un PDF : métadonnées chordZIC (restitution
   *  exacte), couche texte (accords récupérés, durées à ajuster), ou scan
   *  signalé (les accords sont des pixels : lecture visuelle requise). */
  onImportPdf: () => void;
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
  /** Mesures VERROUILLÉES par une édition utilisateur, par canal (règle du
   *  10/09 : le générateur ne remplit plus ces mesures). Sert à l'afficher
   *  dans l'en-tête de la lane quand son Piano Roll est ouvert. */
  lockedBars?: Record<number, number[]>;
  /** « ♻ Régénérer ces mesures » : libère les mesures verrouillées d'une piste
   *  et relance le pré-remplissage (les notes utilisateur y sont remplacées). */
  onRegenerateBars?: (channel: number) => void;
  /** Lecture MIDI globale (mode Navig) : toutes les pistes sur le port MIDI choisi. */
  onPlayMidiAll: (startAtBeats?: number, excludeChannel?: number, recAfterBeats?: number) => Promise<boolean>;
  onHelp: () => void;
  /** Ouvre la modal « accord en cours » (fermée par défaut). */
  onShowNow?: () => void;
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
  /** EXPORT4MUSICIANS — un MP3 par piste cochée (le morceau SANS cette
   *  piste), pour qu'un musicien travaille sa partie en accompagnement. */
  onExport4Musicians?: () => void;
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
   *  que le mode Live : l'accord est joué EN BOUCLE avec toute
   *  l'instrumentation. `measures` = nombre de mesures bouclées
   *  (défaut 4 ; le Tonnetz demande 2). Sans ces callbacks, le graphe
   *  s'ouvre mais reste muet en mode Navig. */
  onPreviewChord?: (label: string, measures?: number) => void;
  /** Coupe la pré-écoute GraphChord (fin du survol / rollDown / fermeture). */
  onPreviewStopChord?: () => void;
  /** Vue Live : un accord reconnu au clavier est inséré dans la GRILLE
   *  (champ d'édition) au lieu de la piste sélectionnée. */
  onGridInsert?: (chord: { label: string }) => void;
  /** Insère une cadence ENTIÈRE (texte multi-accords) au curseur. */
  onInsertCadence?: (text: string) => void;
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

export default function DawView({
  tracks, pianoNotes, midiBlocks = {}, onMidiBlocksChange, onMidiUndoPush,
  audioTracks, onAudioTracksChange, audioTakes = [],
  onAudioUndoPush, onAudioTakeStored, onAudioUndo, onAudioRedo, audioCanUndo, audioCanRedo,
  onUpdateAudioTrack, onRemoveAudioTrack,
  onAddAudioTrack, onAttachAudioBuffers, playing, hasWav, tempo, loopOn, locL, locR, onLocatorsChange, sig, input, engine,
  onExportPdf,
  onPresets,
  onMidiExport,
  onExport4Musicians,
  volume, onSetVolume, use432, onSet432, walkingBass, onSetWalkingBass, drumPattern, onSetDrumPattern,
  mode = 'auto', onSetMode,
  groove, onSetGroove,
  reggaeVars, onReggaeVarsChange, reggaeCatalog = null,
  salsaVars = {}, onSalsaVarsChange = () => {}, salsaCatalog = null,
  jazzVars = {}, onJazzVarsChange = () => {}, jazzCatalog = null,
  chords, highlighted, dragIdx,
  onClickChord, onDragStart, onDragOver, onDrop, onDragEnd, onDeleteRun,
  onInputChange, inputCursorRef,
  onSetSig,
  onPlay, onExtractWav, onTempoChange, onSetLoop,
  serverAudio = false, onServerAudioChange = () => {},
  onSave, onLoad, onExport, onImport, onImportPdf,
  sampleLoop, onSampleLoopChange,
  onAddTrack, onRemoveTrack, onDuplicateTrack, onUpdateTrack, onReorderTracks, onNotesChange, onPlayMidiAll, onHelp, onShowNow = () => {},
  lockedBars, onRegenerateBars,
  onSelectMpe, mpeActive, onExportSection,
  onPostProd, bouncing,
  renderInstruments, onRenderInstrumentsChange,
  live, onLiveChange, liveBusy = false, liveError = null,
  onPreviewChord, onPreviewStopChord, onGridInsert, onInsertCadence,
  drumKit, onDrumKitChange, drumKitRev = 0, kitTarget = 9, onKitTargetChange, onTrackKitChange,
  onTrackChannelChange,
  status = '', statusColor = 'text-gray-400', lastAutosaveAt = null,
  markers, onMarkersChange,
  onInsertAnnotation, inputCaretRef,
  diatonicExt = false, onSetDiatonicExt, automation, onAutomationChange, folders = [], onFoldersChange, onRecAccompaniment,
  onPrepare,
}: DawViewProps) {
  // ── Transport local (Play/Pause/Stop/Begin + tête de lecture) ──
  const [playState, setPlayState] = useState<PlayState>('idle');
  /** Canal dont la lane est AGRANDIE (PianoRoll intégré). Une seule à la
   * fois : la barre d'outils (dans la zone transport) pilote cette piste. */
  const [expandedCh, setExpandedCh] = useState<number | null>(null);

  // ── Sync inter-postes : piste sélectionnée + tête de lecture ──────────
  // Poste unique : nos propres messages reviennent avec notre origine et
  // sont ignorés → aucun changement de comportement.
  const trackSyncReadyRef = useRef(false);
  useEffect(() => {
    const t = window.setTimeout(() => { trackSyncReadyRef.current = true; }, 0);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => {
    if (trackSyncReadyRef.current) sendSync('track', { channel: expandedCh });
  }, [expandedCh]);
  useEffect(() => {
    const off = onSync((m) => {
      if (m.type === 'track' && (typeof m.channel === 'number' || m.channel === null)) {
        applyRemote(() => setExpandedCh(m.channel as number | null));
      } else if (m.type === 'playhead' && typeof m.beat === 'number' && playState !== 'playing') {
        setPlayheadPosition(m.beat);
      } else if (m.type === 'transport' && m.action === 'stop' && playState !== 'playing') {
        setPlayheadPosition(0);
      }
    });
    return off;
  }, [playState]);
  useEffect(() => {
    if (playState !== 'playing') return;
    const id = window.setInterval(() => {
      sendSync('playhead', { beat: getPlayheadPosition() });
    }, 250);
    return () => window.clearInterval(id);
  }, [playState]);
  /** Canal ouvert dans le Piano Roll MODAL (grande échelle) — ouvert depuis
   * le bouton ⛶ de la toolbar du PianoRoll intégré. Les deux partagent les
   * MÊMES notes (pianoNotes) : cohérence totale et instantanée. */
  const [modalPianoRoll, setModalPianoRoll] = useState<number | null>(null);

  /**
   * COLONNES DU MIXEUR DÉPLIÉES (bouton « … ») — demande Eric 19/09/2026 :
   * les pistes s'affichent par défaut en forme RÉDUITE (nom + volume) et le
   * bouton « … » élargit la colonne pour retrouver la carte complète
   * (instrument, kit, canal MIDI, FX, mute, solo, duplication…). */
  // ── PANNEAUX & MIXEUR (état d'UI) : voir `daw/useDawPanels.ts`.
  const {
    mixerWideOf, toggleMixerWide, reggaeVarsOpen, setReggaeVarsOpen,
    salsaVarsOpen, setSalsaVarsOpen, jazzVarsOpen, setJazzVarsOpen, chordGridOpen,
    setChordGridOpen, chordInputOpen, setChordInputOpen, annotationsOpen, setAnnotationsOpen,
    filesPanelOpen, setFilesPanelOpen,
    panelOpen, setPanelOpen, panelTab, setPanelTab, showInstruments, setShowInstruments,
    showDrumKit, setShowDrumKit,
  } = useDawPanels();
  const [reorgMsg, setReorgMsg] = useState('');
  /** Dernier texte AVANT réorganisation — permet d'annuler. */
  const [lastReorg, setLastReorg] = useState<string | null>(null);
  /** Menu ⚙ Transport (contrôles rares). */
  const [transportMenuOpen, setTransportMenuOpen] = useState(false);
  // Panneau d'automatisation : état mémorisé (sinon, après un rechargement,
  // le panneau se referme et le sélecteur revient sur Pitch — la courbe de
  // volume paraît alors « non enregistrée »).
  const [drumLabOpen, setDrumLabOpen] = useState(false);
  const [autoOpen, setAutoOpen] = useState(() => {
    try { return localStorage.getItem('chordzic_auto_open') === '1'; } catch { return false; }
  });
  const [visualizeAutomations, setVisualizeAutomations] = useState(() => {
    try { return localStorage.getItem('chordzic_auto_visualize') === '1'; } catch { return false; }
  });
  useEffect(() => {
    try { localStorage.setItem('chordzic_auto_visualize', visualizeAutomations ? '1' : '0'); } catch { /* stockage indisponible */ }
  }, [visualizeAutomations]);
  const [autoKind, setAutoKind] = useState<'pitch' | 'volume'>(() => {
    try { return localStorage.getItem('chordzic_auto_kind') === 'volume' ? 'volume' : 'pitch'; } catch { return 'pitch'; }
  });
  useEffect(() => {
    try { localStorage.setItem('chordzic_auto_open', autoOpen ? '1' : '0'); } catch { /* stockage indisponible */ }
  }, [autoOpen]);
  useEffect(() => {
    try { localStorage.setItem('chordzic_auto_kind', autoKind); } catch { /* stockage indisponible */ }
  }, [autoKind]);
  // Hauteur PROPRE À CHAQUE PISTE (une piste agrandie ne doit pas agrandir
  // les autres) — mémorisée par canal.
  const [autoHeights, setAutoHeights] = useState<Record<number, number>>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem('chordzic_auto_h_by_track') || '{}');
      return raw && typeof raw === 'object' ? raw : {};
    } catch { return {}; }
  });
  useEffect(() => {
    try { localStorage.setItem('chordzic_auto_h_by_track', JSON.stringify(autoHeights)); } catch { /* stockage indisponible */ }
  }, [autoHeights]);
  const autoHFor = (ch: number) => Math.max(28, Math.min(200, autoHeights[ch] ?? 44));
  const setAutoHFor = (ch: number, h: number) => setAutoHeights(prev => ({ ...prev, [ch]: Math.max(28, Math.min(200, h)) }));
  const [cursorPos, setCursorPos] = useState(0);

  useEffect(() => {
    if (!transportMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!(e.target as Element | null)?.closest('[data-transport-menu]')) setTransportMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setTransportMenuOpen(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [transportMenuOpen]);
  /** Ouverture du panneau « 🎓 Apprentissage » (panneau autonome local). */
  const [learningOpen, setLearningOpen] = useState(false);
  /** Courbe de volume de la piste MASTER (automation, sous les pistes). */
  const [masterAutoOpen, setMasterAutoOpen] = useState(true);
  /** Courbes de volume des pistes AUDIO (volume de PISTE, choix Eric). */
  const [audioAutoOpen, setAudioAutoOpen] = useState(false);
  /** Sous-onglet de VARIABILITÉS (salsa / reggae / jazz). */
  const [varsTab, setVarsTab] = useState<'salsa' | 'reggae' | 'jazz'>('salsa');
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
   * place de la table de mixage) ou 🎚 Mixer. L'onglet 🎼 Live a été SUPPRIMÉ
   * le 24/09/2026 (la vue Piano fait désormais aussi l'insertion dans la
   * grille) : la préférence persistée est normalisée par `normalizePanelTab`. */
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

  // ── Zoom molette des lanes + viewport + fit-to-width : `daw/useLaneZoom.ts`.
  const { lanePpb, lanesScrollRef, lanesViewportW, zoomToFit } = useLaneZoom(totalBeats);
  /** Mode DÉPLACEMENT (tactile) : glisser la vue horizontale sans dessiner. */
  const [panMode, setPanMode] = useState(false);

  // Fiche « Postes connectés » : onglet, piste, transport.
  useEffect(() => {
    setClientInfo({ tab: panelTab, track: expandedCh, transport: playState });
  }, [panelTab, expandedCh, playState]);

  const panRef = useRef<{ x: number; left: number; active: boolean } | null>(null);
  const onPanDown = (e: React.PointerEvent) => {
    const el = lanesScrollRef.current;
    if (!el) return;
    // L'en-tête (règle des locators, repères) vit dans le conteneur défilant
    // pour suivre le scroll natif : en mode ✋, ne pas lui voler ses gestes
    // (poignées de locators, sélection de repère).
    const t = e.target as HTMLElement | null;
    if (t?.closest?.('[data-testid="timeline-locators"], [data-testid="timeline-markers"]')) return;
    panRef.current = { x: e.clientX, left: el.scrollLeft, active: true };
    try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  };
  const onPanMove = (e: React.PointerEvent) => {
    const p = panRef.current;
    const el = lanesScrollRef.current;
    if (!p?.active || !el) return;
    el.scrollLeft = p.left - (e.clientX - p.x);
  };
  const onPanUp = () => { panRef.current = null; };

  /** 🎯 Recentre la vue des pistes sur la TÊTE DE LECTURE (demande Eric
   * 27/10) : défilement horizontal doux, tête au centre du viewport.
   * La position vient du store playhead (aucun re-render nécessaire), et le
   * `scrollTo` déclenche `onScroll` → locators et piste Repères restent
   * synchronisés. */
  const scrollToPlayhead = useCallback(() => {
    const el = lanesScrollRef.current;
    if (!el) return;
    const left = playheadScrollLeft(
      getPlayheadPosition(), totalBeats, el.scrollWidth, el.clientWidth,
    );
    el.scrollTo({ left, behavior: 'smooth' });
  }, [totalBeats, lanesScrollRef]);
  // Recentrer demandé depuis un autre poste.
  useEffect(() => {
    const h = () => scrollToPlayhead();
    window.addEventListener('chordzic:recenter', h);
    return () => window.removeEventListener('chordzic:recenter', h);
  }, [scrollToPlayhead]);

  /** ⇥ SUIVI de la tête de lecture : déplacement CONTINU et fluide.
   *
   * À chaque image (`requestAnimationFrame`), on recale le défilement sur la
   * position réelle de la tête (lue dans le store playhead) avec la MÊME
   * formule de centrage que le bouton 🎯 : la vue glisse donc régulièrement,
   * sans à-coups ni recadrages par paliers. Le `scrollLeft` est écrit
   * directement (pas de `scrollTo` animé, qui entrerait en conflit avec la
   * cadence de la tête) ; la position de la tête ne change pas d'un pixel à
   * l'écran, c'est le contenu qui défile. */
  /** Cible de défilement pour le suivi : on part de la position **réelle**
   * de la tête à l'écran (géométrie DOM), pas d'un calcul en temps.
   *
   * ⚠️ Correctif 15/11 : l'ancien calcul `beat/totalBeats × scrollWidth`
   * supposait que le contenu vaut exactement `totalBeats × pixelsParTemps`.
   * Dès qu'un projet a du contenu qui déborde (piste audio plus longue que
   * la grille, par ex. AngelEys), `scrollWidth` est plus grand → la vue
   * défilait trop tôt et la tête restait décalée vers la gauche. La
   * géométrie de la ligne est juste par construction, quel que soit le
   * projet. */
  const cibleSuivi = useCallback((el: HTMLElement): number => {
    const max = Math.max(0, el.scrollWidth - el.clientWidth);
    const line = el.querySelector<HTMLElement>('[data-playhead-line]');
    if (line) {
      const lr = line.getBoundingClientRect();
      const er = el.getBoundingClientRect();
      const xContenu = lr.left - er.left + el.scrollLeft;
      return Math.max(0, Math.min(max, xContenu - el.clientWidth / 2));
    }
    return playheadScrollLeft(
      getPlayheadPosition(), totalBeats, el.scrollWidth, el.clientWidth,
    );
  }, [totalBeats]);

  const [followPlayhead, setFollowPlayhead] = useState(false);
  useEffect(() => {
    if (!followPlayhead) return;
    // ⚠️ Le conteneur est RELU À CHAQUE IMAGE : capturé une seule fois, il
    // devenait obsolète dès que la vue des pistes était re-montée (changement
    // d'onglet/zone) — le suivi restait alors actif à l'écran mais ne faisait
    // plus défiler quoi que ce soit (régression signalée le 15/11).
    let raf = 0;
    /* La position de la tête n'est publiée que ~25 fois par seconde par le
     * moteur audio : recaler `scrollLeft` sur la valeur brute donnerait un
     * défilement en escalier (paliers de 2-4 px, ~25 i/s). On LISSE donc la
     * poursuite à chaque image (interpolation exponentielle) : le contenu
     * glisse en continu, avec un retard constant imperceptible (≈ 5-8 px). */
    const LISSE = 0.22;
    const step = () => {
      const el = lanesScrollRef.current;
      if (el) {
        const target = cibleSuivi(el);
        const cur = el.scrollLeft;
        const diff = target - cur;
        if (Math.abs(diff) > 0.05) el.scrollLeft = cur + diff * LISSE;
      }
      raf = requestAnimationFrame(step);
    };
    // Recadrage IMMÉDIAT à l'activation : la tête vient au centre tout de
    // suite (sinon il fallait attendre qu'elle atteigne le milieu de l'écran).
    const el0 = lanesScrollRef.current;
    if (el0) {
      el0.scrollTo({ left: cibleSuivi(el0), behavior: 'smooth' });
    }
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [followPlayhead, totalBeats, lanesScrollRef, cibleSuivi]);

  // ── Split NOMS ⇄ LANES et ORDRE des zones : hooks dédiés (voir
  //    `daw/useTimelineSplit.ts` et `daw/useZoneOrder.ts`).
  const { timelineGroupRef, timelineSplitRef, namesPct, handleTimelineLayout, setTimelineNamesPx, timelineGroupW } = useTimelineSplit();
  const { orderedZones, setZoneOrder, moveZone, onZoneDragStart, onZoneDragEnd, onZoneDragOver, onZoneDrop, moveZoneBy } = useZoneOrder();

  // ── Locators [L, R[ (barre, snap, drag) : voir `daw/useLocators.ts`.
  const {
    lanesScrollLeft, setLanesScrollLeft, locContentRef, lanesContentRef,
    locContentW,
    laneEffectivePpb, locSnapUnit, locSnapEnabled, handleLocSnap, moveLocator,
  } = useLocators(totalBeats, lanePpb, locL, locR, onLocatorsChange);

  // ── Hauteur minimale du plan de travail (phase 3) : voir `daw/useWorkMinHeight.ts`.
  const workMinH = useWorkMinHeight(tracks, audioTracks, expandedCh);






  // ── Afficheurs (compteurs) ─────────────────────────────────────
  const beatsPerBar = (() => {
    const n = parseInt(sig.split('/')[0] ?? '', 10);
    return Number.isFinite(n) && n > 0 ? n : 4;
  })();

  // ── Vumètres par piste (énergie des notes actives à la position courante) ──
  // ── Niveaux des pistes (vumètres, ~10 fps) : voir `daw/useLevels.ts`.
  const { levels, setLevels, refreshLevels } = useLevels(tracks, pianoNotes);

  // ── Lecture MIDI globale (transport) : voir `daw/useMidiTransport.ts`.
  const { midiPlaying, startMidi, stopMidi, toggleMidiPlay } = useMidiTransport({
    engine, playState, setPlayState, setLevels, onPlayMidiAll,
    getPlayheadPosition, setPlayheadPosition, tempo, totalBeats, loopOn, locL, locR,
  });

  // ── 🥁 Kit de batterie perso : lecteurs/samplers par kit : voir `daw/useKitPlayers.ts`.
  const kit = useKitPlayers(tracks, midiPlaying, volume);
  const {
    kitPlayerRef, kitSamplersRef, kitTickActiveRef, kitMap, kitMapRef, stopAllKits,
    resumeAllKits, midiPlayingRef, hitSubsRef, subscribeHits, masterVolRef,
  } = kit;

  /** SOLO actif (au moins une piste MIDI **ou** AUDIO en solo) : les pistes
   *  non solo sont coupées au mixage — lanes, mixeur, sampler de batterie et
   *  tous les payloads de son (voir lib/solo.ts). */
  const soloOn = useMemo(() => anySolo(tracks, audioTracks), [tracks, audioTracks]);

  // ── 🥁 ÉTAT ET EFFETS DU KIT (chargement des samplers, notes, diagnostic,
  //    file de sécurité serveur/navigateur) : voir `daw/useDrumKit.ts`.
  const { kitBrowserReady, drumKitNames, kitNotes, kitDiag } = useDrumKit({
    pianoNotes, tracks, soloOn, kit, drumKit, drumKitRev, engine,
  });

  const contentSig = useMemo(
    () => JSON.stringify({
      input, tempo,
      notes: pianoNotes,
      tracks: tracks.map(t => `${t.channel}:${t.program}:${t.volume}:${t.mute}:${t.label}:${JSON.stringify(t.fx ?? FX_ZERO)}:${t.solo ?? false}:${t.transpose ?? 0}:${t.bankMsb ?? ''}:${t.bankLsb ?? ''}:${t.kit ?? ''}`),
      // ⚠️ COURBES D'AUTOMATION (MIDI, audio a:<id>, master) : sans elles dans
      // la signature, ▶ Play prenait la branche CACHE (playNavigFrom) et
      // rejouait le buffer rendu AVANT l'édition → courbe ignorée jusqu'à un
      // rechargement. Toute édition de courbe doit forcer un nouveau rendu.
      automation: automationToDoc(automation ?? {}),
      // Pistes AUDIO (clips, volumes, mutes, solo, pan, compresseur) : un
      // changement de mixage/clip doit aussi re-rendre/rafraîchir la lecture.
      audioTracks: audioTracks.map(t => ({
        id: t.id, v: t.volume, m: t.mute, s: t.solo ?? null, p: t.pan ?? 0,
        c: t.compressor ?? null,
        clips: t.clips.map(c => [
          c.id, c.file, Math.round(c.startBeat * 1000),
          Math.round(c.srcStartSec * 1000), Math.round(c.srcEndSec * 1000),
          c.muted ? 1 : 0, c.buffer ? 1 : 0,
        ]),
      })),
      master: volume, use432, sig, drumPattern, groove,
      walkingBass, diatonicExt,
      reggae: reggaeVars, salsa: salsaVars, jazz: jazzVars,
      sampleLoop, renderInstruments: renderInstruments ?? {},
      // ⚠️ LE KIT DOIT ÊTRE DANS LA SIGNATURE : sinon le buffer déjà rendu (avec
      // les drums GM) est RÉUTILISÉ au ▶ Play alors que le sampler navigateur
      // joue aussi le kit → DOUBLE batterie (charley décalé de quelques ms).
      kit: drumKit ?? '',
      kitRev: drumKitRev,
      kitAudio: kitBrowserReady,
    }),
    [input, tempo, pianoNotes, tracks, automation, audioTracks, volume, use432, sig, drumPattern, groove, walkingBass, diatonicExt, reggaeVars, salsaVars, jazzVars, sampleLoop, renderInstruments, drumKit, drumKitRev, kitBrowserReady],
  );

  // ── Transport local : Play/Pause/Stop/Begin + scrub + ticker : voir
  //    `daw/useNavigTransport.ts`.
  const { doPlay, doPause, doStop, doBegin, doScrub } = useNavigTransport({
    engine, playState, setPlayState, setLevels, refreshLevels,
    midiPlaying, startMidi, stopMidi, onPlay, getPlayheadPosition, setPlayheadPosition,
    tempo, totalBeats, loopOn, locL, locR, contentSig, renderSigRef, renderClickSigRef, serverAudio,
    getClickSig, kit,
    audioRecIsOn: () => audioRecStateRef.current !== 'off',
    stopAudioRec: () => { void stopAudioRecRef.current(); },
  });

  /** 🥁 Position pour le lancement MANUEL du métronome (bouton du transport) :
   *  si le morceau JOUE, on fournit la position (en temps) ET l'instant
   *  correspondant → le premier clic du métronome (son temps FORT) est posé sur
   *  le prochain temps 1 de la mesure. À l'arrêt : null (clic immédiat). */
  const positionMetro = useCallback(
    () => (playState === 'playing' ? { beats: getPlayheadPosition(), epochMs: Date.now() } : null),
    [playState],
  );



  // ── 🚩 Piste Repères : voir `daw/useMarkers.ts`.
  const { markerList, selectedMarkerId, setSelectedMarkerId, selectedMarker, addMarkerAtPlayhead } =
    useMarkers({ markers, onMarkersChange, locSnapUnit, locSnapEnabled, totalBeats, sig });

  /** Notes de percussion à jouer (piano rolls du DAW, canaux de percussion),
   *  vélocités pondérées par le VOLUME DE PISTE — et piste MUTÉE (ou coupée
   *  par un SOLO) = silencieuse (le sampler doit refléter le mixeur). */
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

  // ── Hauteur des pistes (demande Eric 30/10/2026) ────────────────────
  /** Hauteurs PERSONNALISÉES des lanes, par clé `m:<canal>` (MIDI) ou
   *  `a:<id>` (audio). Absente = hauteur par défaut (compact / Piano Roll
   *  pour une piste MIDI agrandie, AUDIO_LANE_H pour l'audio). Persistée
   *  (localStorage) : le réglage survit au rechargement. Toutes les pistes
   *  du panel sont redimensionnables — pas seulement celle dont le Piano
   *  Roll est ouvert. */
  const LANE_H_STORE = 'chordzic_lane_heights';
  const LANE_H_MIN = 26;
  const LANE_H_MAX = 900;
  const [laneHeights, setLaneHeights] = useState<Record<string, number>>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(LANE_H_STORE) || '{}') as Record<string, unknown>;
      const out: Record<string, number> = {};
      for (const [k, v] of Object.entries(raw)) if (typeof v === 'number' && v > 0) out[k] = v;
      return out;
    } catch { return {}; }
  });
  // Persistance par EFFET (jamais dans l'updater : StrictMode l'appelle deux fois).
  useEffect(() => {
    try { localStorage.setItem(LANE_H_STORE, JSON.stringify(laneHeights)); } catch { /* stockage indisponible */ }
  }, [laneHeights]);
  const setLaneHeight = useCallback((key: string, px: number) => {
    const h = Math.max(LANE_H_MIN, Math.min(LANE_H_MAX, Math.round(px)));
    setLaneHeights(prev => (prev[key] === h ? prev : { ...prev, [key]: h }));
  }, []);
  const resetLaneHeight = useCallback((key: string) => {
    setLaneHeights(prev => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);
  /** Hauteur effective d'une lane MIDI (canal) — défaut : compact, ou
   *  hauteur Piano Roll quand la piste est agrandie. */
  const midiHeight = useCallback(
    (ch: number) => laneHeights[`m:${ch}`]
      ?? (expandedCh === ch ? LANE_PIANOROLL_H : LANE_COMPACT_H),
    [laneHeights, expandedCh],
  );
  /** Hauteur effective d'une lane audio. */
  const audioHeight = useCallback(
    (id: string) => laneHeights[`a:${id}`] ?? AUDIO_LANE_H,
    [laneHeights],
  );

  // ── BLOCS MIDI (Option A validée le 30/10/2026) ──────────────────────
  /** État AVANT un geste MIDI — poussé dans l'historique (undo/redo) à la
   *  fin du geste, exactement comme les gestes audio. */
  const midiBeforeRef = useRef<{ notes: Record<number, PianoNote[]>; blocks: MidiBlocksByChannel } | null>(null);
  /** État MIDI du DERNIER rendu — un geste peut partir d'un callback créé
   *  avant une modification voisine : l'instantané d'undo doit malgré tout
   *  refléter ce qui est réellement affiché (sinon l'annulation ressuscite
   *  des blocs disparus sur d'autres pistes). */
  const midiLatestRef = useRef({ notes: pianoNotes, blocks: midiBlocks });
  useEffect(() => { midiLatestRef.current = { notes: pianoNotes, blocks: midiBlocks }; }, [pianoNotes, midiBlocks]);
  const midiEditStart = useCallback(() => {
    if (midiBeforeRef.current === null) midiBeforeRef.current = midiLatestRef.current;
  }, []);
  const midiEditEnd = useCallback(() => {
    const before = midiBeforeRef.current;
    midiBeforeRef.current = null;
    if (before) onMidiUndoPush?.(before);
  }, [onMidiUndoPush]);

  /** Sélection MULTIPLE de blocs (un seul canal à la fois) + ancre Maj. */
  const [blockSel, setBlockSel] = useState<{ ch: number; ids: Set<string> } | null>(null);
  const [blockAnchor, setBlockAnchor] = useState<string | null>(null);
  /** Piste survolée (`m:<canal>` / `a:<id>`) — allume ENSEMBLE la colonne des
   *  noms et la lane, sur toute la largeur (demande Eric 30/10/2026). */
  const [hoverLane, setHoverLane] = useState<string | null>(null);
  const [blockMenu, setBlockMenu] = useState<{ ch: number; beat: number; rawBeat: number; x: number; y: number } | null>(null);
  /** Presse-papier MIDI interne (durée + notes relatives au début du bloc). */
  const midiClipRef = useRef<{ len: number; notes: PianoNote[] } | null>(null);

  /** Blocs EFFECTIFS d'un canal : explicites s'ils existent, sinon DÉRIVÉS
   *  du contenu (projet antérieur au 30/10/2026 — aucune migration). */
  /** Cache par canal : éditer les notes d'un canal ne recrée pas les blocs
   *  (et donc les tableaux de props) des AUTRES pistes → TrackLane memoïssé
   *  peut ignorer les pistes inchangées. */
  const blocksCacheRef = useRef(new Map<number, {
    notes: PianoNote[];
    explicit: MidiBlockDoc[] | undefined;
    totalBeats: number;
    beatsPerBar: number;
    blocks: MidiBlockDoc[];
  }>());
  const blocksOf = useCallback((ch: number): MidiBlockDoc[] => {
    const explicit = midiBlocks[ch];
    const notes = pianoNotes[ch] ?? EMPTY_NOTES;
    const cached = blocksCacheRef.current.get(ch);
    if (cached && cached.notes === notes && cached.explicit === explicit
      && cached.totalBeats === totalBeats && cached.beatsPerBar === beatsPerBar) {
      return cached.blocks;
    }
    // Liste PRÉSENTE (même VIDE) = choix explicite : ne pas re-dériver.
    const blocks = explicit
      ? normalizeBlocks(explicit, totalBeats)
      : deriveBlocks(notes, totalBeats, beatsPerBar, 'c' + ch + '-');
    blocksCacheRef.current.set(ch, { notes, explicit, totalBeats, beatsPerBar, blocks });
    return blocks;
  }, [midiBlocks, pianoNotes, totalBeats, beatsPerBar]);

  const commitBlocks = useCallback((ch: number, next: MidiBlockDoc[]) => {
    // ⚠️ Mise à jour FONCTIONNELLE : un `{ ...midiBlocks }` capturé dans une
    // closure périmée écrasait les blocs modifiés sur les AUTRES pistes
    // (bug « dupliquer/étirer une piste casse les autres »).
    const span = next.reduce((m, b) => Math.max(m, b.endBeat), totalBeats);
    onMidiBlocksChange?.(prev => ({ ...prev, [ch]: normalizeBlocks(next, span) }));
  }, [onMidiBlocksChange, totalBeats]);

  /** Applique une édition de bloc : notes + blocs dans UN SEUL geste undo. */
  const midiApply = useCallback((ch: number, nextNotes: PianoNote[], nextBlocks?: MidiBlockDoc[]) => {
    midiEditStart();
    onNotesChange(ch, nextNotes);
    commitBlocks(ch, nextBlocks ?? blocksOf(ch));
    midiEditEnd();
  }, [midiEditStart, onNotesChange, commitBlocks, blocksOf, midiEditEnd]);

  /** Édition dans un Piano Roll : on transmet les notes, puis on AGRANDIT les
   *  blocs pour contenir toute note qui tomberait hors fenêtre (demande Eric
   *  30/10/2026 : « si elles sont réactivées ou que d'autres notes les
   *  remplacent, il faut ré-agrandir le bloc »). Un seul geste undo. */
  const handleRollNotesChange = useCallback((ch: number, next: PianoNote[]) => {
    onNotesChange(ch, next);
    const blocks = blocksOf(ch);
    if (blocks.length === 0) return;
    let grown = blocks;
    for (const n of next) grown = growBlocksToInclude(grown, n, totalBeats, beatsPerBar);
    if (grown === blocks) return;
    midiEditStart();
    commitBlocks(ch, grown);
    midiEditEnd();
  }, [onNotesChange, blocksOf, totalBeats, beatsPerBar, midiEditStart, commitBlocks, midiEditEnd]);

  /** Clic droit dans une lane MIDI → sélectionne le bloc sous le curseur. */
  const openBlockMenu = useCallback((ch: number, beat: number, x: number, y: number) => {
    // AIMANTAGE : une coupure/un collage doit tomber sur la grille (sinon un
    // beat à 8.0244 arrive dans le document — mesuré le 30/10).
    const snapped = locSnapEnabled && locSnapUnit > 0 ? snapToGrid(beat, locSnapUnit) : beat;
    const list = blocksOf(ch);
    const b = blockAtBeat(list, snapped);
    if (b) {
      const already = blockSel?.ch === ch && blockSel.ids.has(b.id);
      if (!already) {
        const r = clickSelection(list.map(x => x.id), new Set(), b.id, {});
        setBlockSel({ ch, ids: expandSelectionWithGroups(list, r.selected) });
        setBlockAnchor(r.anchor);
      }
    } else {
      setBlockSel(null);
    }
    // `rawBeat` = clic non aimanté : sert au repli de la COUPE (cf.
    // `cutBeatForBlock`) quand l'aimant tombe sur la borne du bloc.
    setBlockMenu({ ch, beat: snapped, rawBeat: beat, x, y });
  }, [blocksOf, locSnapEnabled, locSnapUnit, blockSel]);

  /** Clic (simple / Ctrl / Maj) sur la bande d'un bloc. */
  const selectBlock = useCallback((ch: number, id: string, mods: { ctrl: boolean; shift: boolean }) => {
    const list = blocksOf(ch);
    const current = blockSel?.ch === ch ? blockSel.ids : new Set<string>();
    const r = clickSelection(list.map(b => b.id), current, id, mods, blockAnchor);
    setBlockSel({ ch, ids: expandSelectionWithGroups(list, r.selected) });
    setBlockAnchor(r.anchor);
  }, [blocksOf, blockSel, blockAnchor]);

  /** Actions du menu des blocs MIDI (mêmes gestes que les blocs audio). */
  const blockAction = useCallback((action: 'split' | 'copy' | 'cut' | 'paste' | 'dup2' | 'dup4' | 'del' | 'mute' | 'group' | 'ungroup') => {
    const m = blockMenu;
    if (!m) return;
    const ch = m.ch;
    const notes = pianoNotes[ch] ?? [];
    const blocks = blocksOf(ch);
    const b = blockAtBeat(blocks, m.beat);
    const selIds = blockSel?.ch === ch && blockSel.ids.size > 0
      ? blockSel.ids
      : (b ? new Set([b.id]) : new Set<string>());
    const selBlocks = blocks.filter(x => selIds.has(x.id));
    if (action === 'copy' || action === 'cut') {
      if (selBlocks.length === 0) { setBlockMenu(null); return; }
      const from = Math.min(...selBlocks.map(x => x.startBeat));
      const to = Math.max(...selBlocks.map(x => x.endBeat));
      midiClipRef.current = { len: to - from, notes: notesInRange(notes, from, to) };
      if (action === 'copy') { setBlockMenu(null); return; }
      let nextNotes = notes;
      for (const x of selBlocks) nextNotes = removeNotesInRange(nextNotes, x.startBeat, x.endBeat);
      midiApply(ch, nextNotes, blocks.filter(x => !selIds.has(x.id)));
      setBlockSel(null);
      setBlockMenu(null);
      return;
    }
    if (action === 'paste') {
      const clip = midiClipRef.current;
      if (clip) {
        midiApply(ch, pasteNotes(notes, clip.notes, m.beat), insertBlock(blocks, m.beat, m.beat + clip.len));
      }
      setBlockMenu(null);
      return;
    }
    if (action === 'group' || action === 'ungroup') {
      midiEditStart();
      commitBlocks(ch, action === 'group'
        ? groupSelection(blocks, selIds)
        : ungroupSelection(blocks, selIds));
      midiEditEnd();
      setBlockMenu(null);
      return;
    }
    if (!b) { setBlockMenu(null); return; }
    if (action === 'mute') {
      midiEditStart();
      commitBlocks(ch, blocks.map(x => (selIds.has(x.id) ? { ...x, muted: !x.muted } : x)));
      midiEditEnd();
      setBlockMenu(null);
      return;
    }
    if (action === 'split') {
      // ⚠️ Point de coupe : la grille seulement si elle tombe DANS le bloc,
      // sinon le clic brut borné — sinon « Scinder ici » était un no-op muet
      // sur les blocs alignés sur la mesure (mesuré le 22/11/2026).
      const cut = cutBeatForBlock(b, m.rawBeat ?? m.beat, locSnapEnabled ? locSnapUnit : 0);
      midiApply(ch, splitNotesAt(notes, cut), splitBlockAt(blocks, cut));
    } else if (action === 'dup2' || action === 'dup4') {
      const times = action === 'dup2' ? 2 : 4;
      const len = b.endBeat - b.startBeat;
      const r = repeatNotesInRange(notes, b.startBeat, b.endBeat, times);
      // ⚠️ Le bloc des COPIES est DISTINCT de l'original (règle Eric) :
      // on l'ouvre à la fin du bloc source, pas au début — sinon la
      // normalisation fusionnait les deux et « rien ne changeait ».
      midiApply(ch, r.notes, insertBlock(blocks, b.endBeat, b.startBeat + len * times));
    } else if (action === 'del') {
      let nextNotes = notes;
      for (const x of selBlocks) nextNotes = removeNotesInRange(nextNotes, x.startBeat, x.endBeat);
      midiApply(ch, nextNotes, blocks.filter(x => !selIds.has(x.id)));
      setBlockSel(null);
    }
    setBlockMenu(null);
  }, [blockMenu, blockSel, pianoNotes, blocksOf, midiApply, commitBlocks, midiEditStart, midiEditEnd, locSnapEnabled, locSnapUnit]);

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

  /** Illumination MULTI-PISTES du LivePiano (29/10/2026) : toutes les pistes
   * MIDI qui ont des notes, avec leur COULEUR de piste — les notes communes
   * à plusieurs pistes sont mélangées dans le piano (cf. `activePitchColorsAt`
   * + `blendColors`). Les pistes effectivement muettes (MUTE, ou coupées par
   * un SOLO) sont exclues : leurs notes ne SONNENT pas, elles n'allument pas.
   * Mémoïsé sur `tracks`/`pianoNotes`/`soloOn` : une nouvelle référence à
   * chaque render relancerait l'effet d'illumination en boucle. */
  const pianoTrackSources = useMemo(
    () => tracks
      .filter(t => !effectiveMute(t, soloOn) && (pianoNotes[t.channel]?.length ?? 0) > 0)
      .map(t => ({ channel: t.channel, color: trackColor(t.channel), notes: pianoNotes[t.channel] as PianoNote[] })),
    [tracks, pianoNotes, soloOn],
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
  // ── ENREGISTREMENT AUDIO (piste) : état, périphériques, VU, prises et
  //    commit des clips. Voir `daw/useAudioRecording.ts`.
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

  // REC_APPEL_DEBUT
  const REC_DEPS = {
  audioTracksRef,
  commitAudioTracks,
  contentSig,
  doPlay,
  doStop,
  engine,
  onPrepare,
  onTakeStored: onAudioTakeStored,
  playState,
  renderClickSigRef,
  renderSigRef,
  sig,
  tempo,
  };
  const REC = useAudioRecording(REC_DEPS);
  const { audioAnchorBeatRef, audioCountdownRef, audioCtxRef, audioInDevice, audioInputs, audioLastStop, audioLatencyMs, audioLevels, audioRecError, audioRecLevel, audioRecSec, audioRecSrRef, audioRecStarting, audioRecState, audioRecStateRef, audioRecTarget, audioStreamRef, audioTimerRef, changeAudioInDevice, changeAudioLatency, changeRecGain, livePeaksCumRef, livePeaksMaxRef, livePeaksMinRef, livePeaksVersion, recGainDb, recNormalize, setAudioLastStop, setAudioLevels, setAudioRecError, stopAudioRecRef, toggleAudioRecFor, toggleRecNormalize } = REC;
  // REC_APPEL_FIN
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

  // P1 (télémétrie : Play+Stop = 54,5 % de l'usage) — ESPACE = Play/Stop.
  useEffect(() => {
    const onSpace = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      const t = e.target as HTMLElement | null;
      const tag = (t?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || t?.isContentEditable) return;
      if (document.querySelector('[role="dialog"]')) return; // pas dans une modale
      e.preventDefault();
      if (playState === 'playing') doStop(); else doPlay();
    };
    window.addEventListener('keydown', onSpace);
    return () => window.removeEventListener('keydown', onSpace);
  }, [playState, doPlay, doStop]);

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
  /** Piste audio SÉLECTIONNÉE (clic sur son nom/lane) — cible du bouton 🪄 Isoler. */
  const [selectedAudioId, setSelectedAudioId] = useState<string | null>(null);
  /** Modale 🪄 Isoler les éléments audio (Demucs Studio) ouverte. */
  const [isolateOpen, setIsolateOpen] = useState(false);
  const selectedAudioTrack = audioTracks.find(t => t.id === selectedAudioId) ?? null;
  /** Piste audio dont la détection de tempo (beat_this) est en cours (id) — bouton ⏱. */
  const [tempoDetecting, setTempoDetecting] = useState<string | null>(null);
  /** Détecte le tempo d'un fichier audio stocké côté serveur (beat_this) et
   *  préremplit le tempo du projet. Utilisé par le bouton ⏱ d'une piste audio
   *  et automatiquement à l'import d'un fichier. */
  const runTempoDetection = async (file: string, label: string, opts: { fromTrackId?: string; silent?: boolean } = {}) => {
    if (opts.fromTrackId) setTempoDetecting(opts.fromTrackId);
    setAudioLastStop(`⏱ Détection du tempo (beat_this) sur « ${label} »…`);
    try {
      const res = await detectTempoForFile(file);
      if (typeof res.bpmRounded === 'number' && res.bpmRounded > 0) {
        onTempoChange(res.bpmRounded);
        setAudioLastStop(`⏱ Tempo détecté : ${res.bpmRounded} BPM (beat_this · « ${label} ») — tempo du projet mis à jour`);
      } else if (!opts.silent) {
        setAudioLastStop('⚠️ Tempo introuvable dans cette piste');
      }
    } catch (e) {
      if (!opts.silent) {
        setAudioLastStop('⚠️ Détection du tempo impossible : ' + (e instanceof Error ? e.message : String(e)));
      }
    } finally {
      if (opts.fromTrackId) setTempoDetecting((cur) => (cur === opts.fromTrackId ? null : cur));
    }
  };

  /** Bouton ⏱ d'une piste audio : détecte le tempo depuis son premier fichier. */
  const detectTempoFromTrack = (t: AudioTrackState) => {
    const clip = (t.clips ?? []).find(c => c && c.file);
    if (!clip || !clip.file) {
      setAudioLastStop('⏱ Aucun fichier audio à analyser sur cette piste');
      return;
    }
    if (tempoDetecting) return;
    void runTempoDetection(clip.file, t.name || 'Audio', { fromTrackId: t.id });
  };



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
      // Préremplit le tempo du projet : détection beat_this en arrière-plan.
      void runTempoDetection(name, label, { silent: true });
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
  }, [engine, setAudioLevels]);

  /** Sécurité au démontage : coupe tout (stream, worklet, timers). */
  useEffect(() => () => {
    if (audioCountdownRef.current) clearTimeout(audioCountdownRef.current);
    if (audioTimerRef.current) clearInterval(audioTimerRef.current);
    if (audioStreamRef.current) audioStreamRef.current.getTracks().forEach(t => t.stop());
    if (audioCtxRef.current) { try { audioCtxRef.current.close(); } catch { /* ignore */ } }
  }, [audioCountdownRef, audioCtxRef, audioStreamRef, audioTimerRef]);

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
  /** Événements accumulés (incrémental) + index de reprise du polling. */
  const recEventsRef = useRef<RecMidiEvent[]>([]);
  const recSinceRef = useRef(0);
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
  const playCountdown = useCallback((bpm: number, startDelaySec = 0) => {
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      recAudioRef.current = ctx;
      countdownClicks(bpm, 4).forEach((ms, i) => {
        const t = ctx.currentTime + startDelaySec + ms / 1000;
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

/** Bascule Rec : off → décompte (4 temps) puis enregistrement ; sinon arrêt. */
  const toggleRec = useCallback(async (channel: number) => {
    if (recState === 'off') {
      setRecTarget(channel);
      setRecState('countdown');
      // ── OPTION 2 (flag `chordzic_rec_wav`) : accompagnement WAV rendu avec
      //    les MÊMES instruments que la lecture. Cache chaud si possible ;
      //    sinon « ⏳ Préparation… » (le bouton REC affiche ⏳) le temps du
      //    rendu, puis décompte et démarrage du WAV sur la même horloge.
      if (recWavEnabled() && onRecAccompaniment) {
        const prep = await onRecAccompaniment(channel).catch(() => null);
        if (prep) {
          playCountdown(tempo);
          const clicks = countdownClicks(tempo, 4);
          const lastClickMs = clicks[clicks.length - 1];
          recTimerRef.current = setTimeout(() => {
            playAccompaniment(prep.buffer, prep.offsetSec, 0);
            fetch(`${API_BASE}/rec-midi`, {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ enabled: true }),
            }).catch(() => { /* serveur indisponible */ });
            setRecState('on');
          }, lastClickMs);
          return;
        }
        // Rendu impossible → repli sur le chemin MIDI historique ci-dessous.
      }
      recServerModeRef.current = false;
      // DÉCOMPTE TOUJOURS LOCAL (Web Audio, échantillon-exact) : le clic est
      // audible même si le serveur n'a rien à jouer ou si son clic est
      // désactivé (c'était la cause du « pas de décompte »). Le play-along
      // et l'enregistrement démarrent à la FIN du décompte, sur la même
      // position de tête.
      // DÉCOMPTE CALÉ SUR L'HORLOGE SERVEUR : on attend la réponse de
      // `startMidi` (qui renvoie `started_at_ms`), puis on programme les 4
      // clics à `started_at_ms + k·temps`. Le dernier clic tombe donc
      // EXACTEMENT quand le serveur commence à enregistrer et à jouer
      // l'accompagnement — plus de retard, plus de décalage.
      // COUNT-IN DE 4 CLICS DONT LE DERNIER EST LE « 1 » DU MORCEAU :
      // le serveur démarre l'accompagnement après `countIn` temps ; on lui
      // passe donc countIn = 3 pour que le 4e clic tombe EXACTEMENT sur la
      // première note (plus de blanc d'un temps après les clics).
      const countIn = REC_COUNTDOWN_BEATS; // décompte COMPLET (4 temps)
      void startMidi(getPlayheadPosition(), channel, countIn).then(ok => {
        recServerModeRef.current = !!ok;
        const at = ok ? (midiStart.musicAtMs || midiStart.atMs) : 0;
        const clicks = countdownClicks(tempo, 4);
        const lastClickMs = clicks[clicks.length - 1];
        if (at > 0) {
          // La musique démarre à `at` (pré-roll métronome + rec_after_beats
          // inclus). Le DERNIER clic doit tomber sur cette première note :
          // base = at − durée des 3 intervalles précédents.
          // 4 clics = 4 temps PLEINS avant la musique : le dernier clic est
          // un temps AVANT la première note (décompte standard, pas 3 temps).
          const beatMs = 60000 / Math.max(40, tempo);
          const baseMs = at - countIn * beatMs;
          const delaySec = Math.max(0, (baseMs - Date.now()) / 1000);
          playCountdown(tempo, delaySec);
          recTimerRef.current = setTimeout(() => setRecState('on'), Math.max(0, at - Date.now()));
        } else {
          playCountdown(tempo);
          recTimerRef.current = setTimeout(() => startRecSession(), lastClickMs);
        }
      });
    } else {
      void stopRecSession();
    }
  }, [recState, tempo, playCountdown, startRecSession, stopRecSession, startMidi, onRecAccompaniment]);

  /** Polling : notes jouées en direct → affichage temps réel (cyan). */
  useEffect(() => {
    if (recState !== 'on') return;
    // POLLING ÉCONOME : 8 Hz au lieu de 25 Hz, et on ne déclenche un rendu
    // que si le contenu a réellement changé (sinon React re-rendait toutes
    // les lanes 25 fois par seconde → lenteurs et blocages d'affichage).
    // ÉVÉNEMENTS INCRÉMENTAUX : /rec-midi-state?since=n ne renvoie que les
    // nouveaux events. Avant, chaque poll clonait TOUT le tableau sous verrou
    // (8 Hz) : le thread d'entrée MIDI attendait ce verrou pour écrire les
    // note-off → notes qui ne s'arrêtaient plus (« brouaah ») et ralentissements.
    recEventsRef.current = [];
    recSinceRef.current = 0;
    let lastPaint = 0;
    const id = setInterval(async () => {
      try {
        const resp = await fetch(`${API_BASE}/rec-midi-state?since=${recSinceRef.current}`);
        const j = await resp.json();
        const fresh = Array.isArray(j.notes) ? (j.notes as RecMidiEvent[]) : [];
        if (fresh.length > 0) recEventsRef.current.push(...fresh);
        const total = Number(j.total);
        if (Number.isFinite(total)) recSinceRef.current = total;
        const now = performance.now();
        if (fresh.length > 0 && now - lastPaint >= 300) {
          lastPaint = now;
          setRecNotes(recEventsToNotes(recEventsRef.current, recStartPos, tempo));
        }
      } catch { /* ignore */ }
    }, 120);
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
    // PENDANT UNE PRISE, l'écho ✨ est COUPÉ : il renvoie les notes du
    // pianiste sur le canal de la piste en même temps que l'accompagnement,
    // et un note-off manqué y laisse des notes qui ne s'arrêtent plus
    // (« brouaah »). Le clavier s'entend déjà (Local Control) ou via
    // l'accompagnement ; l'écho n'est utile qu'en dehors de la prise.
    const active = illumOn && expandedCh !== null && recState === 'off';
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
  }, [illumOn, expandedCh, selTrack?.program, selTrack?.bankMsb, selTrack?.bankLsb, recState]);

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


  // ── Répertoires (pistes-dossiers) ───────────────────────────────────
  const [folderEditId, setFolderEditId] = useState<string | null>(null);
  const [folderDraft, setFolderDraft] = useState('');
  const folderList = folders ?? [];
  const dawRows = useMemo(() => buildDawRows(folderList, tracks, audioTracks), [folders, tracks, audioTracks]);
  const setFolderPatch = (id: string, patch: Partial<ProjectFolder>) => {
    onFoldersChange?.(folderList.map(f => (f.id === id ? { ...f, ...patch } : f)));
  };
  const addFolder = () => {
    const f = createFolder(folderList);
    onFoldersChange?.([...folderList, f]);
    setFolderEditId(f.id);
    setFolderDraft(f.name);
  };
  const commitFolderName = (id: string) => {
    const name = folderDraft.trim();
    setFolderEditId(null);
    if (name) setFolderPatch(id, { name });
  };
  const removeFolder = (id: string) => {
    onFoldersChange?.(folderList.filter(f => f.id !== id));
    for (const t of tracks) if (t.folderId === id) onUpdateTrack(t.channel, { folderId: null });
    for (const a of audioTracks) if (a.folderId === id) onUpdateAudioTrack(a.id, { folderId: null });
  };
  const dropTrackOnFolder = (folderId: string) => {
    if (dragTrackIdx !== null) {
      const t = tracks[dragTrackIdx];
      if (t) onUpdateTrack(t.channel, { folderId });
      setDragTrackIdx(null);
      return;
    }
    if (dragAudioIdx !== null) {
      const a = audioTracks[dragAudioIdx];
      if (a) onUpdateAudioTrack(a.id, { folderId });
      setDragAudioIdx(null);
    }
  };
  const clearDraggedFolder = () => {
    if (dragTrackIdx !== null) {
      const t = tracks[dragTrackIdx];
      if (t) onUpdateTrack(t.channel, { folderId: null });
      setDragTrackIdx(null);
      return;
    }
    if (dragAudioIdx !== null) {
      const a = audioTracks[dragAudioIdx];
      if (a) onUpdateAudioTrack(a.id, { folderId: null });
      setDragAudioIdx(null);
    }
  };

  // ── Styles transport (style « studio » harmonisé avec la toolbar PianoRoll) ──
  const tBtn = 'w-7 h-7 flex items-center justify-center rounded-md text-[var(--c-muted-2)] hover:text-white hover:bg-[var(--c-raise)] transition-colors disabled:opacity-30 shrink-0';
  const tBtnPlay = 'w-8 h-8 flex items-center justify-center rounded-md bg-[#2f6ba8] text-white border border-[#3a7ab8] hover:bg-[#3a7ab8] transition-colors disabled:opacity-40 shrink-0';
  const tSep = 'w-px h-5 bg-[var(--c-line)] shrink-0';
  const tLcd = 'flex flex-col items-center justify-center px-2 py-0.5 bg-[var(--c-bg)] border border-[var(--c-line-2)] rounded-md min-w-[3.2rem] shrink-0';
  const tLcdLabel = 'text-[8px] uppercase tracking-widest text-[var(--c-muted)] leading-none';
  const tLcdVal = 'font-mono text-[12px] text-[#d9b25f] leading-tight';
  /** Séparateur de zones (react-resizable-panels) : barre fine glissable. */
  const hSep = 'my-0.5 h-1.5 shrink-0 rounded bg-[var(--c-line-2)] hover:bg-[#2f6ba8] transition-colors cursor-row-resize';
  /** Idem mais VERTICAL (split horizontal : noms de pistes ⇄ lanes). */
  const vSep = 'mx-0.5 w-1.5 shrink-0 rounded bg-[var(--c-line-2)] hover:bg-[#2f6ba8] transition-colors cursor-col-resize';

  /** Tableau vide partagé : évite de recréer [] à chaque rendu pour les
   *  pistes sans bloc sélectionné (mémoïsation TrackLane). */
  const NO_BLOCK_IDS: string[] = [];

  /** Handlers AudioClipEditor stables par piste : éditer des notes MIDI ne
   *  ré-rafraîchit plus les 32 blocs audio (canvas/waveforms) de la piste. */
  const audioClipsHandlersRef = useRef(new Map<string, (clips: import('../lib/audioClip').AudioClipDoc[]) => void>());
  const audioClipsChangeFor = useCallback((id: string) => {
    let h = audioClipsHandlersRef.current.get(id);
    if (!h) {
      h = (clips) => {
        commitAudioTracks(audioTracksRef.current.map(x => (x.id === id
          ? { ...x, clips: rebindClipBuffers(clips ?? [], x.clips) }
          : x)));
      };
      audioClipsHandlersRef.current.set(id, h);
    }
    return h;
  }, [commitAudioTracks]);

  /** Handlers TrackLane stables par canal (lisent l'état frais via la ref). */
  const midiLiveRef = useRef<{
    selectBlock: typeof selectBlock;
    openBlockMenu: typeof openBlockMenu;
    blocksOf: typeof blocksOf;
    midiEditStart: () => void;
    commitBlocks: (ch: number, next: MidiBlockDoc[]) => void;
    midiEditEnd: () => void;
    blockSel: typeof blockSel;
    totalBeats: number;
    pianoNotes: typeof pianoNotes;
    midiApply: typeof midiApply;
  }>({
    selectBlock, openBlockMenu, blocksOf,
    midiEditStart: () => {}, commitBlocks: () => {}, midiEditEnd: () => {},
    blockSel: null, totalBeats, pianoNotes, midiApply,
  });
  midiLiveRef.current = {
    selectBlock, openBlockMenu, blocksOf,
    midiEditStart, commitBlocks, midiEditEnd,
    blockSel, totalBeats, pianoNotes, midiApply,
  };
  const midiHandlersRef = useRef(new Map<number, {
    onBlockSelect: (id: string, mods: { ctrl: boolean; shift: boolean }) => void;
    onBlockMenu: (beat: number, x: number, y: number) => void;
    onBlockTrim: (id: string, edge: 'left' | 'right', beat: number) => void;
    onBlockMove: (id: string, delta: number) => void;
  }>());
  const midiHandlersFor = useCallback((ch: number) => {
    let h = midiHandlersRef.current.get(ch);
    if (!h) {
      h = {
        onBlockSelect: (id, mods) => midiLiveRef.current.selectBlock(ch, id, mods),
        onBlockMenu: (beat, x, y) => midiLiveRef.current.openBlockMenu(ch, beat, x, y),
        onBlockTrim: (id, edge, beat) => {
          const L = midiLiveRef.current;
          const list = L.blocksOf(ch);
          const next = resizeBlockEdge(list, id, edge, beat);
          if (next === list) return;
          L.midiEditStart();
          L.commitBlocks(ch, next);
          L.midiEditEnd();
        },
        onBlockMove: (id, delta) => {
          const L = midiLiveRef.current;
          const list = L.blocksOf(ch);
          const sel = L.blockSel?.ch === ch && L.blockSel.ids.has(id)
            ? L.blockSel.ids
            : expandSelectionWithGroups(list, new Set([id]));
          const selBlocks = list.filter(x => sel.has(x.id));
          if (selBlocks.length === 0) return;
          const real = clampGroupDelta(
            selBlocks.map(x => ({ start: x.startBeat, end: x.endBeat })),
            delta,
            L.totalBeats,
          );
          if (!real) return;
          let nextNotes = L.pianoNotes[ch] ?? [];
          for (const x of selBlocks) nextNotes = moveNotesInRange(nextNotes, x.startBeat, x.endBeat, real);
          const nextBlocks = list.map(x => sel.has(x.id)
            ? { ...x, startBeat: x.startBeat + real, endBeat: x.endBeat + real }
            : x);
          L.midiApply(ch, nextNotes, nextBlocks);
        },
      };
      midiHandlersRef.current.set(ch, h);
    }
    return h;
  }, []);

  // ── Rendu des lignes (répertoires + pistes, ordre unifié) ─────────────
  const renderFolderNameRow = (folder: ProjectFolder, count: number, collapsed: boolean) => {
    const editing = folderEditId === folder.id;
    return (
      <div
        key={'folder-name-' + folder.id}
        data-testid={'lane-name-folder-' + folder.id}
        className="relative flex items-center gap-1 pl-1 pr-1 border-b border-violet-900/50 bg-violet-950/20 select-none group"
        style={{ height: FOLDER_ROW_H }}
        onDragOver={(e) => {
          if (dragTrackIdx !== null || dragAudioIdx !== null) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }
        }}
        onDrop={(e) => { e.preventDefault(); dropTrackOnFolder(folder.id); }}
        title="Répertoire de pistes — glisser une piste ici pour la ranger"
      >
        <button
          onClick={() => setFolderPatch(folder.id, { collapsed: !folder.collapsed })}
          className="w-4 h-4 shrink-0 rounded text-[10px] text-violet-300 hover:bg-violet-900/50"
          title={collapsed ? 'Déplier le répertoire' : 'Replier le répertoire'}
        >{collapsed ? '▶' : '▼'}</button>
        <span className="text-[11px] shrink-0">📁</span>
        {editing ? (
          <input
            autoFocus
            value={folderDraft}
            onChange={(e) => setFolderDraft(e.target.value)}
            onBlur={() => commitFolderName(folder.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              else if (e.key === 'Escape') setFolderEditId(null);
            }}
            className="min-w-0 flex-1 bg-[var(--c-bg)] border border-violet-600 rounded px-1 text-[11px] text-violet-100 outline-none"
          />
        ) : (
          <span
            className="flex-1 min-w-0 truncate text-[11px] font-bold text-violet-200 cursor-text"
            onDoubleClick={() => { setFolderEditId(folder.id); setFolderDraft(folder.name); }}
            title="Double-clic pour renommer"
          >{folder.name}</span>
        )}
        <span className="text-[9px] text-violet-400/80 shrink-0" title={count + ' piste(s) dans ce répertoire'}>{count}</span>
        <button
          onClick={(e) => { e.stopPropagation(); setFolderEditId(folder.id); setFolderDraft(folder.name); }}
          className="w-4 h-4 shrink-0 text-[10px] text-gray-500 hover:text-violet-200 rounded opacity-0 group-hover:opacity-100"
          title="Renommer le répertoire"
        >✏</button>
        <button
          onClick={(e) => { e.stopPropagation(); removeFolder(folder.id); }}
          className="w-4 h-4 shrink-0 text-[10px] text-gray-500 hover:text-red-300 rounded opacity-0 group-hover:opacity-100"
          title="Supprimer le répertoire (les pistes sont conservées, hors répertoire)"
        >✕</button>
      </div>
    );
  };

  const renderFolderLaneRow = (folder: ProjectFolder, count: number, collapsed: boolean) => (
    <div
      key={'folder-lane-' + folder.id}
      data-testid={'lane-folder-' + folder.id}
      className="relative border-b border-violet-900/40 bg-violet-950/10"
      style={{ height: FOLDER_ROW_H }}
      onDragOver={(e) => {
        if (dragTrackIdx !== null || dragAudioIdx !== null) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }
      }}
      onDrop={(e) => { e.preventDefault(); dropTrackOnFolder(folder.id); }}
      title="Répertoire — glisser une piste ici pour la ranger"
    >
      <button
        onClick={() => setFolderPatch(folder.id, { collapsed: !folder.collapsed })}
        className="absolute left-2 top-1/2 -translate-y-1/2 text-[9px] font-bold text-violet-300/80 hover:text-violet-100"
      >{collapsed ? '▶' : '▼'} 📁 {folder.name} ({count})</button>
    </div>
  );

  const renderMidiNameRow = (t: TrackConfig, i: number) => {
              const isExpanded = expandedCh === t.channel;
              const h = midiHeight(t.channel);
              const isDragging = dragTrackIdx === i;
              /* Piste DUPLIQUÉE ? (ses notes portent l'id `dup-…`) — le libellé
                 « éditée par toi » serait trompeur : régénérer REMPLACE la
                 copie (revue C1). */
              const isDuplicate = (pianoNotes[t.channel] ?? []).some(n => n.id.startsWith('dup-'));
              return (
                <div
                  key={t.channel}
                  className={`relative flex items-center gap-1 pl-1 pr-1 border-b border-gray-800/40 select-none group transition-colors ${isDragging ? 'opacity-40' : ''} ${hoverLane === `m:${t.channel}` ? 'bg-sky-400/10 ring-1 ring-inset ring-sky-400/30' : ''}`}
                  style={{ height: h + 4 + (autoOpen ? autoHFor(t.channel) : 0) }}
                  onMouseEnter={() => setHoverLane(`m:${t.channel}`)}
                  onMouseLeave={() => setHoverLane(null)}
                  data-testid={`lane-name-m-${t.channel}`}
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
                    className="flex-1 min-w-0 overflow-hidden cursor-pointer hover:opacity-80"
                    onClick={() => toggleExpanded(t.channel)}
                    title={`${isExpanded ? 'Réduire' : 'Agrandir'} : Piano Roll intégré de ${t.label}`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold truncate flex-1 track-color-label" style={{ color: trackColor(t.channel), opacity: effectiveMute(t, soloOn) ? 0.45 : 1 }}>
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
                    {/* Mesures VERROUILLÉES par une édition (règle du 10/09) :
                        le générateur ne remplit plus ces mesures, la piste peut
                        paraître presque vide sans explication — on le dit, et on
                        offre de les rendre au générateur. */}
                    {isExpanded && (lockedBars?.[t.channel]?.length ?? 0) > 0 && (
                      /* `flex-wrap` + `overflow-hidden` + `min-w-0` : quand la
                         colonne des noms est à sa largeur MINIMALE (120 px), le
                         bouton passe à la ligne au lieu de déborder sur les
                         boutons S / ⧉ de la lane (revue C4, 15/10/2026). */
                      <div className="flex flex-wrap items-center gap-1 mt-0.5 min-w-0 max-w-full overflow-hidden">
                        <span
                          className="min-w-0 text-[9px] text-amber-500/90 truncate"
                          title={`Mesures ${lockedBars![t.channel]!.map(b => b + 1).join(', ')} — ${isDuplicate ? 'piste DUPLIQUÉE : la copie est protégée comme une édition' : 'éditée(s) par toi'} : le générateur ne les remplit pas (règle du 10/09).`}
                        >
                          🔒 {lockedBars![t.channel]!.length} mesure{lockedBars![t.channel]!.length > 1 ? 's' : ''} verrouillée{lockedBars![t.channel]!.length > 1 ? 's' : ''}
                        </span>
                        {onRegenerateBars && (
                          <button
                            onClick={(e) => { e.stopPropagation(); onRegenerateBars(t.channel); }}
                            className="shrink-0 max-w-full text-[9px] px-1 py-0.5 rounded bg-gray-800 text-amber-300 hover:bg-gray-700"
                            title={isDuplicate
                              ? '⚠️ Piste DUPLIQUÉE : régénérer REMPLACE la copie par la génération — tes modifications de la copie seront perdues'
                              : 'Régénérer ces mesures : tes notes y seront remplacées par le générateur'}
                          >
                            ♻ Régénérer
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  {t.folderId && (
                    <button
                      onClick={(e) => { e.stopPropagation(); onUpdateTrack(t.channel, { folderId: null }); }}
                      className="w-4 h-4 shrink-0 rounded text-[9px] bg-violet-950/60 text-violet-300 hover:bg-violet-900"
                      title="Sortir du répertoire"
                    >⤴</button>
                  )}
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
                  {/* Redimensionnement en HAUTEUR de la piste (30/10/2026) */}
                  <LaneResizeHandle
                    height={h}
                    min={LANE_H_MIN}
                    max={LANE_H_MAX}
                    onResize={(px) => setLaneHeight(`m:${t.channel}`, px)}
                    onReset={() => resetLaneHeight(`m:${t.channel}`)}
                  />
                </div>
              );
  };

  const renderAudioNameRow = (t: AudioTrackState, i: number) => {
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
                  className={`relative flex items-center gap-1 pl-1 pr-1 border-b border-cyan-950/60 bg-[var(--c-panel-3)] select-none group transition-colors cursor-pointer ${isDragging ? 'opacity-40' : ''} ${selectedAudioId === t.id ? 'ring-1 ring-inset ring-fuchsia-400/70' : hoverLane === `a:${t.id}` ? 'ring-1 ring-inset ring-sky-400/30' : ''}`}
                  onClick={() => setSelectedAudioId(t.id)}
                  style={{ height: audioHeight(t.id) + (audioAutoOpen ? 64 : 0) }}
                  onMouseEnter={() => setHoverLane(`a:${t.id}`)}
                  onMouseLeave={() => setHoverLane(null)}
                  data-testid={`lane-name-a-${t.id}`}
                  title="Glisser pour réordonner la piste audio — clic : sélectionner la piste pour 🪄 Isoler (mixeur et lanes synchronisés)"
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
                  <button
                    onClick={(e) => { e.stopPropagation(); setAudioAutoOpen(v => !v); }}
                    className={`w-4 h-4 shrink-0 rounded text-[9px] font-bold border transition-colors ${audioAutoOpen ? 'bg-cyan-950 text-cyan-300 border-cyan-800' : 'bg-gray-800 text-gray-500 border-gray-700'}`}
                    title="Afficher/masquer la courbe de VOLUME de cette piste audio"
                  >🎚</button>
                  <button
                    onClick={(e) => { e.stopPropagation(); detectTempoFromTrack(t); }}
                    disabled={tempoDetecting !== null || !(t.clips ?? []).some(c => c?.file)}
                    className="w-4 h-4 shrink-0 rounded text-[9px] font-bold bg-gray-800 text-gray-400 hover:bg-amber-900/50 hover:text-amber-300 disabled:opacity-30 disabled:hover:bg-gray-800 disabled:hover:text-gray-400"
                    title="Détecter le tempo de cette piste audio (beat_this) → préremplit le tempo du projet"
                    data-testid={`audio-detect-tempo-${t.id}`}
                  >{tempoDetecting === t.id ? '…' : '⏱'}</button>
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
                  {t.folderId && (
                    <button
                      onClick={(e) => { e.stopPropagation(); onUpdateAudioTrack(t.id, { folderId: null }); }}
                      className="w-4 h-4 shrink-0 rounded text-[9px] bg-violet-950/60 text-violet-300 hover:bg-violet-900"
                      title="Sortir du répertoire"
                    >⤴</button>
                  )}
                  {/* Redimensionnement en HAUTEUR de la piste (30/10/2026) */}
                  <LaneResizeHandle
                    height={audioHeight(t.id)}
                    min={LANE_H_MIN}
                    max={LANE_H_MAX}
                    onResize={(px) => setLaneHeight(`a:${t.id}`, px)}
                    onReset={() => resetLaneHeight(`a:${t.id}`)}
                  />
                </div>
              );
  };

  const renderMidiLaneRow = (t: TrackConfig) => {
                  const isExpanded = expandedCh === t.channel;
                  const h = midiHeight(t.channel);
                  return (
                    <div
                      key={t.channel}
                      className="relative border-b border-gray-800/40"
                      style={{ height: h + 4 + (autoOpen ? autoHFor(t.channel) : 0) }}
                      onMouseEnter={() => setHoverLane(`m:${t.channel}`)}
                      onMouseLeave={() => setHoverLane(null)}
                      data-testid={`lane-m-${t.channel}`}
                    >
                      {isExpanded ? (
                        <PianoRoll
                          embedded
                          notes={pianoNotes[t.channel] ?? EMPTY_NOTES}
                          onNotesChange={handleRollNotesChange}
                          blocks={blocksOf(t.channel)}
                          trackLabel={t.label}
                          channel={t.channel}
                          isDrum={t.channel === 9 || !!t.drums}
                          drumNames={drumMap}
                          pixelsPerBeat={laneEffectivePpb}
                          totalBeats={totalBeats}
                          height={Math.max(120, h - 4)}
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
                          notes={pianoNotes[t.channel] ?? EMPTY_NOTES}
                          totalBeats={totalBeats}
                          compact
                          height={h}
                          blocks={blocksOf(t.channel)}
                          selectedBlockIds={blockSel?.ch === t.channel ? [...blockSel.ids] : NO_BLOCK_IDS}
                          {...midiHandlersFor(t.channel)}
                          onScrub={doScrub}
                          scrollLeft={lanesScrollLeft}
                          viewportW={lanesViewportW}
                          hovered={hoverLane === `m:${t.channel}`}
                          snapUnit={locSnapEnabled ? locSnapUnit : 0}
                        />
                      )}
                      {/* Piano Roll agrandi : voile de survol (le canvas du
                          roll masquerait un fond sur le conteneur). En vue
                          compacte, c'est `TrackLane` qui le dessine — sinon
                          deux voiles se superposaient (mesuré : 2). */}
                      {isExpanded && hoverLane === `m:${t.channel}` && (
                        <div className="absolute inset-0 pointer-events-none border-y border-sky-400/35 bg-sky-400/10" data-testid="lane-hover-tint" />
                      )}
                      {autoOpen && (
                        <div className="absolute left-0 right-0" style={{ top: h + 4, height: autoHFor(t.channel) }}>
                          <AutomationLane
                            kind={autoKind}
                            curve={automation?.[String(t.channel)]?.[autoKind]}
                            totalBeats={totalBeats}
                            sx={laneEffectivePpb}
                            scrollLeft={lanesScrollLeft}
                            viewportW={lanesViewportW}
                            height={autoHFor(t.channel)}
                            color={trackColor(t.channel)}
                            onChange={(c) => onAutomationChange?.(t.channel, autoKind, c)}
                          />
                          <div
                            className="absolute left-0 right-0 bottom-0 h-1.5 cursor-ns-resize bg-transparent hover:bg-sky-500/30"
                            title="Glisser pour agrandir/réduire la lane (hauteur mémorisée)"
                            onPointerDown={(e) => {
                              e.preventDefault();
                              const y0 = e.clientY;
                              const h0 = autoHFor(t.channel);
                              const move = (ev: PointerEvent) => {
                                setAutoHFor(t.channel, h0 + ev.clientY - y0);
                              };
                              const up = () => {
                                window.removeEventListener('pointermove', move);
                                window.removeEventListener('pointerup', up);
                              };
                              window.addEventListener('pointermove', move);
                              window.addEventListener('pointerup', up);
                            }}
                          />
                        </div>
                      )}
                    </div>
                  );
  };

  const renderAudioLaneRow = (t: AudioTrackState) => (
                  <div
                    key={t.id}
                    className={`relative border-b border-cyan-950/60 bg-[var(--c-panel-3)] ${selectedAudioId === t.id ? 'ring-1 ring-inset ring-fuchsia-400/50' : ''}`}
                    style={{ height: audioHeight(t.id) + (audioAutoOpen ? 64 : 0) }}
                    onMouseEnter={() => setHoverLane(`a:${t.id}`)}
                    onMouseLeave={() => setHoverLane(null)}
                    data-testid={`lane-a-${t.id}`}
                  >
                    <AudioClipEditor
                      track={t}
                      tempo={tempo}
                      totalBeats={totalBeats}
                      contentWidthPx={locContentW}
                      height={audioHeight(t.id)}
                      onScrub={doScrub}
                      getPlayheadBeat={getPlayheadPosition}
                      onClipsChange={audioClipsChangeFor(t.id)}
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
                    {audioAutoOpen && (
                      <div className="absolute left-0 right-0" style={{ top: audioHeight(t.id), height: 64 }}>
                        <AutomationLane
                          kind="volume"
                          curve={automation?.[`a:${t.id}`]?.volume}
                          totalBeats={totalBeats}
                          sx={laneEffectivePpb}
                          scrollLeft={lanesScrollLeft}
                          viewportW={lanesViewportW}
                          height={64}
                          color="#22d3ee"
                          snapBeats={1}
                          onChange={(c) => onAutomationChange?.(`a:${t.id}`, 'volume', c)}
                        />
                      </div>
                    )}
                  </div>
  );

  // ── Zones du cœur (ORDRE personnalisable, phase 2) ────────────────────
  // Les nœuds sont construits ICI puis insérés dans les <Panel> par leur id :
  // réordonner ne change QUE l'ordre des panneaux (clés stables) → AUCUN
  // démontage, les états internes (zoom des Piano Rolls, scroll, onglets,
  // sélections) sont préservés.
  const zoneNodes: Record<string, React.ReactNode> = {
    transport: (
      <TransportZone
        playState={playState} midiPlaying={midiPlaying}
        doPlay={doPlay} doPause={doPause} doStop={doStop} doBegin={doBegin}
        toggleMidiPlay={toggleMidiPlay}
        tempo={tempo} onTempoChange={onTempoChange} sig={sig}
        beatsPerBar={beatsPerBar} totalBeats={totalBeats}
        locL={locL} locR={locR} onLocatorsChange={onLocatorsChange} playing={playing}
        tracks={tracks} chords={chords} engine={engine} hasWav={hasWav} bouncing={bouncing}
        live={live} renderInstruments={renderInstruments}
        drumKit={drumKit} kitTarget={kitTarget} onKitTargetChange={onKitTargetChange}
        kitNotes={kitNotes} kitDiag={kitDiag}
        mpeActive={mpeActive} onSelectMpe={onSelectMpe}
        filesPanelOpen={filesPanelOpen} setFilesPanelOpen={setFilesPanelOpen}
        transportMenuOpen={transportMenuOpen} setTransportMenuOpen={setTransportMenuOpen}
        setShowDrumKit={setShowDrumKit} setShowInstruments={setShowInstruments} setShowPorts={setShowPorts}
        lastAutosaveAt={lastAutosaveAt} status={status} statusColor={statusColor}
        onSave={onSave} onLoad={onLoad} onImport={onImport} onImportPdf={onImportPdf}
        onExport={onExport} onExportPdf={onExportPdf} onExportSection={onExportSection}
        onExtractWav={onExtractWav} onMidiExport={onMidiExport}
        onExport4Musicians={onExport4Musicians} onPresets={onPresets}
        onPostProd={onPostProd} onShowNow={onShowNow} onHelp={onHelp}
        serverAudio={serverAudio} onServerAudioChange={onServerAudioChange}
        tBtn={tBtn} tBtnPlay={tBtnPlay} tSep={tSep}
        tLcd={tLcd} tLcdLabel={tLcdLabel} tLcdVal={tLcdVal}
      />
    ),
    controle: (
      <ControlZone
        tempo={tempo} sig={sig} positionMetro={positionMetro}
        midiPlaying={midiPlaying} startMidi={startMidi}
        getPlayheadPosition={getPlayheadPosition} playState={playState}
        loopOn={loopOn} onSetLoop={onSetLoop}
        sampleLoop={sampleLoop} onSampleLoopChange={onSampleLoopChange}
        volume={volume} onSetVolume={onSetVolume}
        use432={use432} onSet432={onSet432}
        walkingBass={walkingBass} onSetWalkingBass={onSetWalkingBass}
        diatonicExt={diatonicExt} onSetDiatonicExt={onSetDiatonicExt}
        drumPattern={drumPattern} onSetDrumPattern={onSetDrumPattern}
        mode={mode} onSetMode={onSetMode}
        groove={groove} onSetGroove={onSetGroove}
        onSetSig={onSetSig}
        tBtn={tBtn} tSep={tSep}
        autoOpen={autoOpen} onToggleAuto={() => setAutoOpen(v => !v)}
        onOpenDrumLab={() => setDrumLabOpen(true)}
        autoKind={autoKind} onSetAutoKind={setAutoKind}
        visualizeAutomations={visualizeAutomations}
        onToggleVisualizeAutomations={() => setVisualizeAutomations(v => !v)}
      />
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
              setFilesPanelOpen(LAYOUT_DEFAULTS.filesPanelOpen);
            }}
            className="p-1 rounded hover:bg-gray-800 text-gray-500 hover:text-gray-200 transition-colors"
            title="Réinitialiser la disposition : panneaux ouverts/repliés + largeur de la colonne des pistes (168 px)"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <div className="flex gap-1">
            <button
              onClick={() => setPanelTab('piano')}
              className={`text-[10px] px-2 py-1 rounded font-bold uppercase tracking-wider transition-colors ${panelTab === 'piano' ? 'bg-sky-900/50 text-sky-300 border border-sky-700/50' : 'text-gray-500 hover:text-gray-300 border border-transparent'}`}
              title="Piano Live : reconnaissance d'accords + insertion dans la piste sélectionnée"
            >
              🎹 Piano
            </button>
            <button
              onClick={() => setPanelTab('structure')}
              className={`text-[10px] px-2 py-1 rounded font-bold uppercase tracking-wider transition-colors ${panelTab === 'structure' ? 'bg-emerald-900/50 text-emerald-200 border border-emerald-700/50' : 'text-gray-500 hover:text-gray-300 border border-transparent'}`}
              title="Accords & structure : édition du texte, réorganisation, annotations, tonalité"
            >📝 Structure</button>
            <button
              onClick={() => setPanelTab('capsules')}
              className={`text-[10px] px-2 py-1 rounded font-bold uppercase tracking-wider transition-colors ${panelTab === 'capsules' ? 'bg-amber-900/50 text-amber-200 border border-amber-700/50' : 'text-gray-500 hover:text-gray-300 border border-transparent'}`}
              title="Accords en capsules"
            >🧱 Capsules</button>
            <button
              onClick={() => setPanelTab('vars')}
              className={`text-[10px] px-2 py-1 rounded font-bold uppercase tracking-wider transition-colors ${panelTab === 'vars' ? 'bg-violet-900/50 text-violet-200 border border-violet-700/50' : 'text-gray-500 hover:text-gray-300 border border-transparent'}`}
              title="Variabilités des styles (salsa, reggae, jazz)"
            >🎛 Variabilités</button>
            <button
              onClick={() => setPanelTab('learn')}
              className={`text-[10px] px-2 py-1 rounded font-bold uppercase tracking-wider transition-colors ${panelTab === 'learn' ? 'bg-sky-900/50 text-sky-200 border border-sky-700/50' : 'text-gray-500 hover:text-gray-300 border border-transparent'}`}
              title="Apprentissage : corpus d'exemples et règles affinées"
            >🎓 Apprentissage</button>
            <button
              onClick={() => setPanelTab('mixer')}
              className={`text-[10px] px-2 py-1 rounded font-bold uppercase tracking-wider transition-colors ${panelTab === 'mixer' ? 'bg-gray-700 text-gray-100 border border-gray-600' : 'text-gray-500 hover:text-gray-300 border border-transparent'}`}
              title="Table de mixage : faders, instruments, mute"
            >
              🎚 Mixer
            </button>
          </div>
        </div>
        {panelOpen && panelTab === 'piano' && (
          <PianoTab
            handlePianoInsert={handlePianoInsert}
            onGridInsert={onGridInsert}
            targetTrackLabel={targetTrackLabel}
            trackNotes={trackNotes}
            pianoTrackSources={pianoTrackSources}
            illumOn={illumOn}
            toggleIllum={toggleIllum}
            navigPlayNote={navigPlayNote}
            onPreviewChord={onPreviewChord}
            onPreviewStopChord={onPreviewStopChord}
            live={live}
            setShowInstruments={setShowInstruments}
            liveBusy={liveBusy}
            liveError={liveError}
            playState={playState}
          />
        )}
        {panelOpen && panelTab === 'structure' && (
          <StructureTab
            input={input} onInputChange={onInputChange} chords={chords}
            cursorPos={cursorPos} setCursorPos={setCursorPos}
            inputCaretRef={inputCaretRef} inputCursorRef={inputCursorRef}
            mode={mode}
            annotationsOpen={annotationsOpen} setAnnotationsOpen={setAnnotationsOpen}
            setChordInputOpen={setChordInputOpen}
            lastReorg={lastReorg} setLastReorg={setLastReorg}
            reorgMsg={reorgMsg} setReorgMsg={setReorgMsg}
            onGridInsert={onGridInsert}
            onInsertAnnotation={onInsertAnnotation}
            onInsertCadence={onInsertCadence}
          />
        )}
        {panelOpen && panelTab === 'capsules' && (
          <CapsulesTab
            chords={chords} input={input} navChordIdx={navChordIdx}
            playState={playState} dragIdx={dragIdx} tempo={tempo}
            onClickChord={onClickChord} onDragStart={onDragStart}
            onDragOver={onDragOver} onDrop={onDrop} onDragEnd={onDragEnd}
            onDeleteRun={onDeleteRun} setChordGridOpen={setChordGridOpen}
          />
        )}
        {panelOpen && panelTab === 'learn' && (
          <LearningTab setLearningOpen={setLearningOpen} />
        )}
        {panelOpen && panelTab === 'vars' && (
          <VarsTab
            varsTab={varsTab} setVarsTab={setVarsTab}
            salsaVars={salsaVars} salsaCatalog={salsaCatalog}
            onSalsaVarsChange={onSalsaVarsChange} setSalsaVarsOpen={setSalsaVarsOpen}
            reggaeVars={reggaeVars} reggaeCatalog={reggaeCatalog}
            onReggaeVarsChange={onReggaeVarsChange} setReggaeVarsOpen={setReggaeVarsOpen}
            jazzVars={jazzVars} jazzCatalog={jazzCatalog}
            onJazzVarsChange={onJazzVarsChange} setJazzVarsOpen={setJazzVarsOpen}
          />
        )}
        {panelOpen && panelTab === 'mixer' && (
          <MixerTab
            tracks={tracks} soloOn={soloOn} effectiveMute={effectiveMute}
            mixerWideOf={mixerWideOf} toggleMixerWide={toggleMixerWide}
            levels={levels} audioLevels={audioLevels}
            audioRecState={audioRecState} audioRecTarget={audioRecTarget}
            audioRecLevel={audioRecLevel} audioTracks={audioTracks}
            audioTakes={audioTakes}
            expandedCh={expandedCh} toggleExpanded={toggleExpanded}
            drumKitNames={drumKitNames} trackColor={trackColor}
            setShowDrumKit={setShowDrumKit}
            onAddTrack={onAddTrack} onDuplicateTrack={onDuplicateTrack}
            onRemoveTrack={onRemoveTrack} onUpdateTrack={onUpdateTrack}
            onTrackChannelChange={onTrackChannelChange} onTrackKitChange={onTrackKitChange}
            onKitTargetChange={onKitTargetChange}
            onAddAudioTrack={onAddAudioTrack} onRemoveAudioTrack={onRemoveAudioTrack}
            onUpdateAudioTrack={onUpdateAudioTrack}
            masterVolume={volume} onMasterVolume={onSetVolume}
            automation={automation}
            visualizeAutomation={visualizeAutomations}
          />
        )}
      </div>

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
        <div
          className="text-[10px] text-gray-600 uppercase tracking-wider mb-1 flex flex-wrap items-center gap-2"
          onDragOver={(e) => {
            if (dragTrackIdx !== null || dragAudioIdx !== null) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }
          }}
          onDrop={(e) => { e.preventDefault(); clearDraggedFolder(); }}
        >
          <span>🎹 Pistes</span>
          {onFoldersChange && (
            <button
              onClick={addFolder}
              data-tel="timeline:add-folder"
              className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-violet-950/70 text-violet-300 border border-violet-800/60 hover:bg-violet-900/70 normal-case tracking-normal"
              title="Créer une piste RÉPERTOIRE (dossier) : glissez ensuite des pistes dedans et repliez-la"
            >📁 ➕ Répertoire</button>
          )}
          <span className="text-gray-700 normal-case">— clic sur la piste : tête de lecture · clic sur le nom : Piano Roll intégré · chevron : hauteur · glisser le nom : réordonner · glisser sur un répertoire : ranger dedans · glisser ici : sortir</span>
        </div>
        {/* Slot de la barre d'outils du PianoRoll (rempli par portal) :
            DANS le panneau des pistes, entre la ligne des repères et la
            ligne 🎙️ ENTRÉE (demande Eric 26/10). */}
        <div
          id="pianoroll-toolbar-slot"
          className={expandedCh !== null ? 'mb-1 rounded-md border border-gray-800 bg-[#0e1016]' : 'hidden'}
        />
        {/* Entrée audio — source des pistes 🎙️ (Roland USB par défaut) */}
        <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 rounded-md border border-gray-800/70 bg-[var(--c-bg-2)] px-2 py-1">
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
          <button
            type="button"
            onClick={() => {
              if (!selectedAudioTrack) {
                setAudioLastStop('🎙️ Sélectionnez une piste audio (cliquez sur son nom) avant de l’isoler');
                return;
              }
              if ((selectedAudioTrack.clips ?? []).every(c => !c.file)) {
                setAudioLastStop('🎙️ La piste audio sélectionnée n’a aucun bloc enregistré à isoler');
                return;
              }
              setIsolateOpen(true);
            }}
            disabled={!selectedAudioTrack || (selectedAudioTrack.clips ?? []).every(c => !c.file) || audioRecState !== 'off'}
            className="px-2 py-0.5 rounded text-[10px] font-bold bg-fuchsia-950/70 text-fuchsia-300 border border-fuchsia-800/60 hover:bg-fuchsia-900/70 disabled:opacity-50 disabled:hover:bg-fuchsia-950/70"
            title="Isoler les éléments audio de la piste audio sélectionnée avec Demucs (voix, batterie, basse, autres, guitare, piano…)"
            data-testid="isolate-audio-btn"
          >
            🪄 Isoler la piste sélectionnée
          </button>
          {/* UNDO/REDO de l'édition des blocs audio (déplacer, trims,
              scinder, coller, couper, supprimer) — Ctrl+Z / Ctrl+Maj+Z
              quand aucune piste MIDI n'est agrandie (sinon c'est le Piano
              Roll des notes qui répond). */}
          <span className="flex items-center gap-0.5 border-l border-cyan-900/60 pl-2" title="Historique d'édition des blocs audio — Annuler (Ctrl+Z) / Rétablir (Ctrl+Maj+Z ou Ctrl+Y). Les actions du Piano Roll (notes) ont leur propre historique.">
            <button
              onClick={doAudioUndo}
              disabled={!audioCanUndo}
              className="px-1.5 py-0.5 rounded text-[11px] bg-gray-800/80 text-gray-300 hover:bg-cyan-900/60 hover:text-cyan-200 disabled:opacity-30 disabled:hover:bg-gray-800/80 disabled:hover:text-gray-300"
              title="Annuler le dernier geste d'édition (audio ou blocs MIDI) — Ctrl+Z"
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
          <div className="mb-1 flex flex-wrap items-center gap-x-2 rounded-md border border-gray-800/70 bg-[var(--c-bg-2)] px-2 py-0.5 font-mono text-[10px]">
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
            {/* Bandeau au-dessus de la piste Repères (même hauteur que la
                barre des locators) : 🎯 recentrer + ⇥ suivre la tête de
                lecture (demande Eric 27/10). */}
            <div
              className="flex items-center gap-1 px-1 border-b border-gray-800/60 overflow-hidden"
              style={{ height: LOC_BAR_H }}
            >
              <button
                onClick={scrollToPlayhead}
                data-tel="timeline:goto-playhead"
                className="shrink-0 rounded px-1 text-[9px] leading-none bg-gray-800 text-gray-400 hover:bg-sky-900/50 hover:text-sky-200"
                style={{ height: 15 }}
                title="Recentrer la vue des pistes sur la tête de lecture"
              >
                🎯 Tête
              </button>
              <button
                onClick={() => setFollowPlayhead(v => !v)}
                data-tel="timeline:follow-playhead"
                aria-pressed={followPlayhead}
                className={`shrink-0 rounded px-1 text-[9px] leading-none ${followPlayhead ? 'bg-sky-600 text-white' : 'bg-gray-800 text-gray-400 hover:bg-gray-700'}`}
                style={{ height: 15 }}
                title={followPlayhead
                  ? 'Suivi ACTIF : la vue défile automatiquement pour suivre la tête de lecture — cliquer pour arrêter'
                  : 'Suivre la tête de lecture : la vue défile automatiquement pendant la lecture'}
              >
                ⇥ Suivre
              </button>
              <button
                onClick={zoomToFit}
                data-tel="timeline:zoom-fit"
                className="shrink-0 rounded px-1 text-[9px] leading-none bg-gray-800 text-gray-400 hover:bg-sky-900/50 hover:text-sky-200"
                style={{ height: 15 }}
                title="Dézoomer tout le projet (ajuster à la largeur)"
              >
                ⤢ Tout
              </button>
              <button
                onClick={() => setPanMode(v => !v)}
                data-tel="timeline:pan-mode"
                aria-pressed={panMode}
                className={`shrink-0 rounded px-1 text-[9px] leading-none ${panMode ? 'bg-sky-600 text-white' : 'bg-gray-800 text-gray-400 hover:bg-gray-700'}`}
                style={{ height: 15 }}
                title={panMode
                  ? 'Mode déplacement ACTIF : glisser la vue horizontalement (la saisie des notes est suspendue)'
                  : 'Mode déplacement : glisser la vue horizontale (tactile)'}
              >
                ✋
              </button>
            </div>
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
            {dawRows.map((row) => {
              if (row.kind === 'folder') return renderFolderNameRow(row.folder, row.count, row.collapsed);
              if (row.kind === 'midi') return renderMidiNameRow(row.track, tracks.findIndex(x => x.channel === row.track.channel));
              return renderAudioNameRow(row.track, audioTracks.findIndex(x => x.id === row.track.id));
            })}
            {tracks.length === 0 && audioTracks.length === 0 && (
              <div className="text-center text-gray-600 text-xs py-8">
                Aucune piste — utilisez « ➕ Piste » pour en créer une.
              </div>
            )}
            {/* PISTE MASTER — nom aligné avec la courbe (colonne des noms) */}
            <div
              className="relative flex items-center gap-1 pl-1 pr-1 border-b border-[#c9a45c55] bg-[#141a12] select-none"
              style={{ height: 96 }}
              data-testid="lane-name-master"
            >
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#c9a45c]">Master</span>
              <button
                onClick={() => setMasterAutoOpen(v => !v)}
                className={`px-1 py-0.5 rounded text-[9px] font-bold border transition-colors ${masterAutoOpen ? 'bg-[#2a2a1e] text-[#c9a45c] border-[#c9a45c66]' : 'bg-gray-800 text-gray-500 border-gray-700'}`}
                title="Afficher/masquer la courbe de volume du bus master"
              >🎚</button>
            </div>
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
            <div ref={lanesScrollRef} className="overflow-x-auto"
              style={panMode ? { touchAction: 'pan-x' } : undefined}
              onPointerDownCapture={panMode ? onPanDown : undefined}
              onPointerMoveCapture={panMode ? onPanMove : undefined}
              onPointerUpCapture={panMode ? onPanUp : undefined}
              onPointerCancel={panMode ? onPanUp : undefined}
              onScroll={(e) => setLanesScrollLeft(e.currentTarget.scrollLeft)}>
              <div ref={lanesContentRef} style={{ width: Math.max(totalBeats * lanePpb, 1), minWidth: '100%' }}>
                {/* Barre des LOCATORS [L, R[ — DANS le conteneur défilant :
                    elle suit ainsi le scroll natif, image par image, sans
                    retard d'état React pendant le suivi de la tête. */}
                <TimelineLocatorBar
                  locContentRef={locContentRef}
                  locContentW={locContentW}
                  locL={locL} locR={locR}
                  totalBeats={totalBeats} beatsPerBar={beatsPerBar}
                  moveLocator={moveLocator}
                />
                {/* 🚩 PISTE REPÈRES — en amont de toutes les pistes : bandes
                    colorées d'intervalles, mêmes échelle/zoom/scroll que les
                    lanes (double-clic dans une zone libre = nouveau repère). */}
                <TimelineMarkerLane
                  markerList={markerList}
                  totalBeats={totalBeats}
                  beatsPerBar={beatsPerBar}
                  locContentW={locContentW}
                  locSnapEnabled={locSnapEnabled}
                  locSnapUnit={locSnapUnit}
                  selectedMarkerId={selectedMarkerId}
                  setSelectedMarkerId={setSelectedMarkerId}
                  onMarkersChange={onMarkersChange}
                />
                {dawRows.map((row) => {
                  if (row.kind === 'folder') return renderFolderLaneRow(row.folder, row.count, row.collapsed);
                  if (row.kind === 'midi') return renderMidiLaneRow(row.track);
                  return renderAudioLaneRow(row.track);
                })}
                {/* PISTE MASTER — courbe de volume, MÊME échelle/zoom que les pistes */}
                <div className="relative border-b border-[#c9a45c55]" style={{ height: 96 }} data-testid="lane-master">
                  {masterAutoOpen && (
                    <AutomationLane
                      kind="volume"
                      curve={automation?.['master']?.volume}
                      totalBeats={totalBeats}
                      sx={laneEffectivePpb}
                      scrollLeft={lanesScrollLeft}
                      viewportW={lanesViewportW}
                      height={96}
                      color="#c9a45c"
                      snapBeats={1}
                      onChange={(c) => onAutomationChange?.('master', 'volume', c)}
                    />
                  )}
                </div>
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
                  // Somme des hauteurs RÉELLES des pistes précédentes : les
                  // hauteurs sont désormais réglables piste par piste, donc
                  // `laneTop` (index × hauteur compacte) ne peut plus servir.
                  top: LOC_BAR_H + MARKER_LANE_H
                    + tracks.slice(0, Math.max(0, expandedIndex)).reduce(
                      (a, tr) => a + midiHeight(tr.channel) + 4 + (autoOpen ? autoHFor(tr.channel) : 0), 0),
                  width: keysVisible ? PIANO_KEYBOARD_WIDTH : 20,
                  height: (expandedCh !== null ? midiHeight(expandedCh) : LANE_PIANOROLL_H) + 4,
                }}
              >
                {/* Bouton toggle SUR la marge — toujours visible */}
                <button
                  onClick={toggleKeys}
                  className="absolute top-1 left-1/2 -translate-x-1/2 z-30 p-0.5 rounded bg-[var(--c-bg-2)]/90 border border-[var(--c-line-2)] text-[var(--c-muted-2)] hover:text-white"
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
        <div className="mt-1 px-2 py-1 rounded-md border text-[10px] font-mono bg-[var(--c-bg-2)] border-gray-800">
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
    <div className="bg-gray-900 rounded-xl border border-gray-800 p-2 sm:p-3 flex flex-col w-full">
      {/* ZONES REDIMENSIONNABLES (23/09 — phases 1a → 2) : transport / panneau
          de contrôle / panneau supérieur / timeline, séparés par des poignées
          glissables ; tailles mémorisées (autoSaveId) ; chaque zone défile EN
          INTERNE. L'ORDRE est PERSONNALISABLE : glisser la poignée ⠿ du bord
          gauche d'une zone, la déposer sur une autre zone (ex. transport en
          bas). */}
      {/* ZONES EN FLUX DE DOCUMENT (choix Eric 26/10) : chaque zone prend la
          hauteur de SON CONTENU, aucun défilement interne — c'est la PAGE qui
          défile. L'ordre reste personnalisable via le rail ⠿. */}
      <div className="flex flex-col w-full">
        {orderedZones.map((zid, i) => (
          <React.Fragment key={zid}>
            {i > 0 && <div className={hSep} />}
            <div
              data-zone={zid}
              onDragOver={onZoneDragOver}
              onDrop={(e) => onZoneDrop(zid, e)}
              className="w-full"
            >
              <div className="flex w-full group/zone">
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
                  className="w-3 shrink-0 flex items-start justify-center pt-1 rounded-l-lg cursor-grab active:cursor-grabbing select-none text-[10px] leading-none text-[#4b5563] hover:text-[var(--c-muted-2)] hover:bg-[var(--c-panel-2)] focus:outline-none focus-visible:ring-1 focus-visible:ring-[#2f6ba8] focus-visible:opacity-100 group-hover/zone:opacity-100 opacity-0 transition-opacity"
                >
                  ⠿
                </div>
                <div className="flex-1 min-w-0">{zoneNodes[zid]}</div>
              </div>
            </div>
          </React.Fragment>
        ))}
      </div>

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
      {/* ── MENU CONTEXTUEL DES BLOCS MIDI (clic droit dans une lane MIDI) ──
          Mêmes gestes que les blocs audio : Scinder, Copier, Couper, Coller
          ici, Dupliquer ×N, Supprimer. Chaque action est UN geste undo. */}
      {blockMenu && (() => {
        const blocks = blocksOf(blockMenu.ch);
        const b = blockAtBeat(blocks, blockMenu.beat);
        const selIds = blockSel?.ch === blockMenu.ch && blockSel.ids.size > 0
          ? blockSel.ids
          : (b ? new Set([b.id]) : new Set<string>());
        const Item = ({ onClick, disabled, children, title }: {
          onClick: () => void; disabled?: boolean; children: React.ReactNode; title?: string;
        }) => (
          <button
            onClick={onClick}
            disabled={disabled}
            title={title}
            className={`w-full text-left px-3 py-1.5 transition-colors ${disabled
              ? 'text-gray-600 cursor-not-allowed'
              : 'text-gray-200 hover:bg-sky-900/50'}`}
          >
            {children}
          </button>
        );
        return (
          <div
            className="fixed inset-0 z-[70]"
            onPointerDown={() => setBlockMenu(null)}
            onContextMenu={(e) => { e.preventDefault(); setBlockMenu(null); }}
          >
            <div
              className="absolute w-52 rounded-md border border-gray-600 bg-gray-900 shadow-2xl text-[11px] py-1"
              style={{
                left: Math.max(4, Math.min(blockMenu.x, window.innerWidth - 220)),
                top: Math.max(4, Math.min(blockMenu.y, window.innerHeight - 230)),
              }}
              onPointerDown={(e) => e.stopPropagation()}
              data-testid="midi-block-menu"
            >
              <div className="px-3 py-1 text-[9px] uppercase tracking-wider text-gray-500">
                {b ? `Bloc ${Math.round(b.startBeat)} → ${Math.round(b.endBeat)} temps` : 'Aucun bloc ici'}
              </div>
              <Item onClick={() => blockAction('group')} disabled={!canGroup(selIds)}
                title="Lier les blocs sélectionnés : ils se déplacent ensemble">⛓ Grouper la sélection</Item>
              <Item onClick={() => blockAction('ungroup')} disabled={!hasGrouped(blocks, selIds)}
                title="Délier le groupe des blocs sélectionnés">⛓ Dégrouper</Item>
              <Item onClick={() => blockAction('split')} disabled={!b}
                title="Scinder le bloc à l'endroit cliqué (les notes à cheval sont coupées)">
                ✂️ Scinder ici
              </Item>
              <Item onClick={() => blockAction('copy')} disabled={!b}
                title="Copier les notes du bloc">📋 Copier le bloc</Item>
              <Item onClick={() => blockAction('cut')} disabled={!b}
                title="Copier puis retirer les notes du bloc">✂ Copier + supprimer (couper)</Item>
              <Item onClick={() => blockAction('paste')} disabled={!midiClipRef.current}
                title="Coller le bloc copié à l'endroit cliqué">📥 Coller ici</Item>
              <Item onClick={() => blockAction('dup2')} disabled={!b}
                title="Dupliquer le bloc 2 fois à la suite">⧉ Dupliquer ×2</Item>
              <Item onClick={() => blockAction('dup4')} disabled={!b}
                title="Dupliquer le bloc 4 fois à la suite">⧉ Dupliquer ×4</Item>
              <Item onClick={() => blockAction('mute')} disabled={!b}
                title="Le bloc reste visible et éditable mais ses notes ne sont ni jouées ni exportées">
                {b?.muted ? '🔊 Rétablir le son du bloc' : '🔇 Rendre muet le bloc'}
              </Item>
              <Item onClick={() => blockAction('del')} disabled={!b}
                title="EFFACE définitivement les notes du bloc (le document est modifié — Ctrl+Z pour revenir)">🗑 Supprimer le bloc et ses notes</Item>
            </div>
          </div>
        );
      })()}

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
              className="bg-[var(--c-bg-2)] rounded-xl border border-gray-800 shadow-2xl w-full max-w-6xl h-[85vh] flex flex-col overflow-hidden"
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
                  onNotesChange={handleRollNotesChange}
                  blocks={blocksOf(modalPianoRoll)}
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

      {/* Modale 🪄 Isoler les éléments audio (Demucs Studio) */}
      {isolateOpen && selectedAudioTrack && (
        <IsolateAudioModal
          open={isolateOpen}
          track={selectedAudioTrack}
          tempo={tempo}
          onClose={() => setIsolateOpen(false)}
          onTakeStored={(name) => onAudioTakeStored?.(name)}
          onApply={(r) => {
            const srcName = selectedAudioTrack.name;
            audioEditStart();
            let next = audioTracksRef.current;
            if (r.muteSource) next = next.map(t => (t.id === r.sourceTrackId ? { ...t, mute: true } : t));
            next = [...next, ...r.newTracks];
            commitAudioTracks(next);
            audioEditEnd();
            setSelectedAudioId(r.newTracks[r.newTracks.length - 1]?.id ?? r.sourceTrackId);
            setAudioLastStop(`🪄 ${r.newTracks.length} piste(s) isolée(s) depuis « ${srcName} » (Demucs) — pensez à 💾`);
          }}
        />
      )}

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
      {drumLabOpen && (
        <DrumPatternModal
          onClose={() => setDrumLabOpen(false)}
          onInsert={(notes) => {
            // Insertion dans la piste Drums (canal 9), à la tête de lecture.
            // `onNotesChange` déclenche l'auto-sauvegarde du projet.
            const at = getPlayheadPosition();
            const stamp = Date.now().toString(36);
            const added = notes.map((n, i) => ({
              ...n,
              id: `dp-${stamp}-${i}`,
              startTime: n.startTime + at,
              edited: true,
            }));
            const existing = pianoNotes[9] ?? [];
            onNotesChange(9, [...existing, ...added]);
          }}
        />
      )}
    </div>
  );
}

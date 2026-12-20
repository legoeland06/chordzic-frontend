/**
 * ChordApp — composant principal de l'application chordZIC.
 *
 * Orchestre la grille d'accords, le moteur audio, la lecture synchrone,
 * la sauvegarde/chargement, l'export/import JSON et les modals.
 *
 * État géré entièrement via useState/useRef, l'AudioEngine est une instance
 * unique dans un useRef.
 */
import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { Music, FilePlus2 } from 'lucide-react';

import { parseChord, parseGrille, parseRepeat, ChordData, GrilleEvent } from '../types/chord';
import { downloadGrillePdf } from '../lib/grillePdf';
import { importGrillePdf } from '../lib/importGrillePdf';
import { insertTokenAt } from '../lib/autocomplete';
import { annotationTagPair } from '../lib/annotations';
import { reorganizeStructure } from '../lib/structureFormat';
import { hasPlayableContent, hasSaveableContent } from '../lib/playGuard';
import type { PianoNote } from '../lib/pianoRollTypes';
import { applyTransposeToNotes } from '../lib/transpose';
import { AudioEngine, TrackConfig, createTrack } from '../lib/audioEngine';
import { nappesProgramFromStructure, nappesSoundLabel } from '../lib/nappesTrack';
import type { Renderer } from '../lib/renderMode';
import type { SampleLoopCfg } from '../lib/browserSynth';
import { deriveRenderEngine } from '../lib/browserSynth';
import { DEFAULT_SAMPLE_VOLUME } from '../lib/sampleLoop';
import { normalizeTempo } from '../lib/tempo';
import { NEW_PROJECT_SETTINGS, newProjectReggaeVars } from '../lib/newProject';
import { audioTracksOnLoadAction, type AudioTracksLoadMode } from '../lib/audioDocLoad';
import { normalizeFolders, type ProjectFolder } from '../lib/folders';
import { useLayoutPref } from '../lib/layoutPrefs';
import {
  EMPTY_REGGAE_VARS, clampReggaeVars, loadReggaeCatalog,
  type ReggaeVarsCatalog, type ReggaeVarsVals,
} from '../lib/reggaeVars';
import { loadStyleCatalog } from '../lib/styleVars';
import { getPlayheadPosition, subscribePlayhead } from '../lib/playhead';
import { sectionAtChord } from '../lib/nowSection';
import { onSync, sendSync, applyRemote, setClientInfo, syncOrigin, stopSync } from '../lib/stateSync';
import { clampNotesToBlocks, midiBlocksFromDoc, midiBlocksToDoc, dropNotesInMutedBlocks } from '../lib/midiBlocks';
import { automationFromDoc, automationToDoc, valueAt as automationValueAt } from '../lib/automation';
import { midiStart } from '../lib/midiStart';
import { prepareAccompaniment, getAccompaniment } from '../lib/recAccompaniment';
import type { AutomationByChannel } from '../lib/automation';
import type { MidiBlockDoc } from '../lib/midiBlocks';
import type { MidiBlocksByChannel } from '../lib/midiBlocks';
import { missingOnlyTracks, missingStyleTracks, styleTagsFromStructure } from '../lib/styleTags';
import { prefillFreshnessKey, ensurePrefillFresh, type PrefillRefs } from '../lib/prefill';
import ChordNowModal from './ChordNowModal';
import { getMpeModule } from './mpe/registry';
import ChordDetailModal from './ChordDetailModal';
import { SaveModal, LoadModal, NewProjectModal } from './SaveLoadModal';
import { SessionPresetModal } from './SessionPresetModal';
import { MidiExportModal } from './MidiExportModal';
import { Export4MusiciansModal } from './Export4MusiciansModal';
import {
  excludeAudioClips,
  export4FileName,
  exportableTracks,
  mutedAudioTrackIds,
  mutedMidiChannels,
  selectAll as selectAllExport4,
  toggleItem,
  withMutedChannels,
} from '../lib/export4musicians';
import { EXPORT_COUNT_IN_BARS, type CountInKind } from '../lib/countIn';
import { downloadBlob, exportMidi as exportMidiApi } from '../lib/midiExport';
import { tonalityPayload } from '../lib/harmony';
import { metroRecPayload } from '../lib/metroPrefs';
import ThemeToggle from './ThemeToggle';
// Vues lourdes chargées à la demande : le bundle initial ne les embarque plus.
const HelpModal = React.lazy(() => import('./HelpModal'));
const DawView = React.lazy(() => import('./DawView'));
const PostProdView = React.lazy(() => import('./PostProdView'));
import { PostProdEngine } from '../lib/postProdEngine';
import { PostProdSession, PostProdTrack, createFullClip, trackColorForChannel } from '../lib/postProdTypes';
import { backendUrl, chordToNoteNames, chordIndexAtBeat } from '../lib/chordUtils';
import { wavBlobToMp3, sanitizeFileName } from '../lib/wavToMp3';
import {
  buildGrilleDoc,
  parseAutosave,
  parseImportedGrille,
  planMigration,
  legacyToV3,
  normalizeSampleLoop,
  beatsPerBarOf,
  fileNameOf,
  isLightEntry,
  GrilleEntry,
  GrilleDoc,
} from '../lib/grilleDoc';
import {
  buildSessionPreset,
  mergePresetTracks,
  type PresetEntry,
  type SessionPreset,
} from '../lib/sessionPreset';
import {
  listPresets as listPresetsApi,
  loadPreset as loadPresetApi,
  savePreset as savePresetApi,
  deletePreset as deletePresetApi,
} from '../lib/presetApi';
import { moveRange, structuredInputFromChords } from '../lib/grilleInput';
import { runBounds } from '../lib/chordCapsule';
import { changeTrackChannel, nextChannel, duplicateTrackConfig } from '../lib/trackChannels';
import {
  PERCUS_CHANNEL,
  REGGAE_PERCUS_PATCH,
  REGGAE_TRACK_PATCHES,
  shouldAddReggaePercus,
} from '../lib/reggaeAutoConfig';
import { beatsPerBarFromSig, lockedBarsOf, mergeSeedNotes, ownedBars, releaseBars, sameNotes, touchedBars } from '../lib/seedBars';
import { tracksToApi } from '../lib/backendRequests';
import { anySolo } from '../lib/solo';
import {
  markerAtBeat,
  markersFromDoc,
  markersToDoc,
  markerTotalBeats,
  normalizeMarkers,
  syncMarkers,
  type MarkerDoc,
} from '../lib/markers';
import {
  attachBuffersByFile,
  audioTracksFromDoc,
  audioTrackToDoc,
  clipsForEngine,
  clipDurationSec,
  startSecFromBeats,
  makeAudioTrackId,
  withClipBuffer,
  type AudioClipState,
  type AudioTrackDoc,
  type AudioTrackState,
} from '../lib/audioClip';
import {
  fetchLiveInstrument,
  loadSavedLiveInstrument,
  saveLiveInstrument,
  setLiveInstrument as setLiveInstrumentApi,
  LiveInstrumentState,
  LiveSource,
} from '../lib/liveInstrument';

const API_BASE = backendUrl();
/** Retire les notes des blocs MIDI marqués muets (lecture ET export). */
function notesWithMutes(
  notes: Record<number, PianoNote[]>,
  blocks: Record<string, MidiBlockDoc[]>,
): Record<number, PianoNote[]> {
  const out: Record<number, PianoNote[]> = {};
  for (const [ch, arr] of Object.entries(notes)) {
    out[Number(ch)] = dropNotesInMutedBlocks(arr, blocks[ch] ?? []);
  }
  return out;
}


// Clé localStorage des ANCIENNES grilles (migration unique vers le serveur)
const STORAGE_KEY = 'chordjava_saved_grilles';

/** Clé localStorage de l'AUTO-SAUVEGARDE locale (anti-perte à l'actualisation). */
const AUTOSAVE_KEY = 'chordzic_autosave_v1';
/** Délai (ms) avant écriture de l'auto-sauvegarde après un changement. */
const AUTOSAVE_DEBOUNCE_MS = 800;

/** URL du backend (serveur Rust) — même origine en standalone, localhost:4000 en dev. */

/** Nom proposé par défaut pour un projet jamais sauvegardé. */
const DEFAULT_PROJECT_NAME = 'sansTitre';

export default function ChordApp() {
  // ── État : grille d'accords ──────────────────────────────────────
  const [input, setInput] = useState('1:Fm9 1:Cm9 1:Gm9 1:Dm7');
  const [chords, setChords] = useState<ChordData[]>([]);
  const [highlighted, setHighlighted] = useState(-1);
  /** Dernier accord réellement surligné — conservé après Stop pour que la
   *  modal « accord en cours » puisse l'afficher à la demande. */
  const lastHighlightedRef = useRef(-1);

  // L'accord courant suit la MÊME position que la tête de lecture (tempo map,
  // boucle, horloge audio) — plus de dérive entre le son et le modal.
  useEffect(() => subscribePlayhead(beats => {
    if (chords.length === 0) return;
    const idx = chordIndexAtBeat(chords, beats);
    lastHighlightedRef.current = idx;
    setHighlighted(prev => (prev === idx ? prev : idx));
  }), [chords]);
  const [playing, setPlaying] = useState(false);

  // ── État : paramètres audio ──────────────────────────────────────
  const [tempo, setTempo] = useState(120);
  const [volume, setVolume] = useState(127);
  const [use432, setUse432] = useState(false);
  // Mode UNIQUE (fusion 14/09) : l'application EST la vue Navig/DAW ;
  // le « Live » est devenu une VUE (onglet) à l'intérieur — plus de bascule de mode.
  const browserAudio = true;
  /** Vrai dès qu'un WAV a été rendu (bouton Extract actif). */
  const [hasWav, setHasWav] = useState(false);
  /** Session audio du mode PostProd (bounce multitrack) — null tant qu'aucun bounce. */
  const [postProdSession, setPostProdSession] = useState<PostProdSession | null>(null);
  /** Vrai quand la vue PostProd est affichée (bascule depuis Navig). */
  const [showPostProd, setShowPostProd] = useState(false);
  /** Vrai pendant le bounce multitrack (bouton PostProd désactivé). */
  const [bouncing, setBouncing] = useState(false);
  /** Pistes par défaut d'un nouveau projet — référence stable (le reset
   * « Nouveau projet » repart toujours de cette liste). */
  const DEFAULT_TRACKS: TrackConfig[] = [
    { channel: 0, label: 'Lead',    program: 51, volume: 60, mute: false },
    { channel: 2, label: 'Bass',    program: 33, volume: 70, mute: false },
    { channel: 3, label: 'Nappes',  program: 48, volume: 60, mute: false },
    { channel: 9, label: 'Drums',   program: 1,  volume: 90, mute: false },
    { channel: 4, label: 'Accent',  program: 2,  volume: 50, mute: false },
    // PERCUS (canal 1, kit drums) : générée automatiquement en reggae/jazz
    // (cycle de 8 mesures ternaire/binaire — bongos, congas, cabasa,
    // cowbell, vibraslap, agogo), comme la drums. Le son sort par le kit.
    // Volume aligné sur la basse (70).
    { channel: 1, label: 'Percus',  program: 0,  volume: 80, mute: false, drums: true },
  ];

  const [tracks, setLocalTracks] = useState<TrackConfig[]>(DEFAULT_TRACKS);
  /** Vue FRAÎCHE des pistes pour les effets qui ne doivent PAS en dépendre
   *  (sinon ils se relancent à chaque réglage et écrasent les choix de
   *  l'utilisateur — ex. auto-config Reggae). */
  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;
  /** TRANSPOSITION GLOBALE — niveau de transposition DÉJÀ appliqué aux notes
   *  Piano Roll, par canal. Mis à jour de façon SYNCHRONE à chaque tour du
   *  potentiomètre (indépendamment du re-render) : un drag rapide reste juste.
   *  Resynchronisé sur la liste des pistes au chargement / changement de canal. */
  const transposeAppliedRef = useRef<Record<number, number>>({});
  /** Instruments du rendu par canal (SFZ/VST3) — vide = FluidSynth (GM).
   * Persisté en localStorage (préférence de session, comme le piano ✨). */
  const [renderInstruments, setRenderInstruments] = useState<
    Record<number, import('../lib/liveInstrument').RenderInstrument>
  >(() => {
    try {
      const raw = localStorage.getItem('chordzic_render_instruments');
      if (raw) return JSON.parse(raw);
    } catch { /* stockage indisponible */ }
    return {};
  });
  const handleRenderInstrumentsChange = useCallback(
    (v: Record<number, import('../lib/liveInstrument').RenderInstrument>) => {
      setRenderInstruments(v);
      try { localStorage.setItem('chordzic_render_instruments', JSON.stringify(v)); } catch { /* ignore */ }
    },
    [],
  );

  /** Moteur live (ce que le pianiste entend en jouant) : thru Roland /
   * Surge XT (audio USB → Roland) / FluidSynth (son PC). État serveur +
   * préférence persistée (réactivée au chargement si le serveur a redémarré). */
  const [live, setLive] = useState<LiveInstrumentState>({
    source: 'thru',
    vst3: { enabled: false, preset: null, error: null },
    fluid: { program: null, soundfont: null },
  });
  /** Changement du moteur live en cours (badge LivePiano : ⏳). */
  const [liveBusy, setLiveBusy] = useState(false);
  /** Dernière erreur du moteur live (badge LivePiano : ⚠️ + message). */
  const [liveError, setLiveError] = useState<string | null>(null);

  const handleLiveChange = useCallback(async (
    source: LiveSource,
    preset?: string | null,
    program?: number | null,
    soundfont?: string | null,
  ) => {
    // ⚠️ Le chargement du moteur (ex: preset Surge .fxp, redémarrage
    // FluidSynth avec une autre banque ~1-2 s) peut prendre quelques
    // secondes : l'état busy est exposé partout (badge, picker) et les
    // erreurs (FluidSynth indisponible, preset introuvable…) sont
    // affichées sans faire planter le flux.
    setLiveBusy(true);
    setLiveError(null);
    try {
      const state = await setLiveInstrumentApi(source, { preset, program, soundfont });
      setLive(state);
      saveLiveInstrument({
        source: state.source,
        preset: state.vst3.preset?.path ?? null,
        program: state.fluid.program,
        soundfont: state.fluid.soundfont,
      });
    } catch (e) {
      setLiveError(e instanceof Error ? e.message : String(e));
    } finally {
      setLiveBusy(false);
    }
  }, []);

  // Synchronisation au chargement : l'état serveur fait foi ; si la
  // préférence persistée dit autre chose que thru mais que le serveur a
  // redémarré (moteur coupé), on réactive la source avec le preset/program
  // sauvegardés.
  //
  // ⚠️ ROLAND ABSENT (éteint ou débranché) : AUCUNE source ne peut sonner à
  // travers lui (thru = renvoi au Roland, vst3 = audio USB du Roland) — les
  // notes partent dans le vide et le son peut boucler sans qu'on puisse
  // l'arrêter (bug « inarrêtable sans chordj stop »). À l'ouverture, la
  // sélection des sons du LivePiano bascule donc sur FluidSynth, le seul
  // moteur qui sonne sans le Roland.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Clavier MIDI détecté par le serveur ? (device null = aucun)
        let rolandDetected = true;
        try {
          const li = await fetch(`${API_BASE}/live-input`);
          const j = await li.json();
          rolandDetected = j.device != null;
        } catch { /* serveur injoignable — on ne force rien */ }
        if (cancelled) return;

        const saved = loadSavedLiveInstrument();
        if (!rolandDetected) {
          // Roland absent → FluidSynth (program GM + banque sauvegardés).
          try {
            const state = await setLiveInstrumentApi('fluid', {
              program: saved.program ?? null,
              soundfont: saved.soundfont ?? null,
            });
            if (!cancelled) setLive(state);
            saveLiveInstrument({
              source: 'fluid',
              preset: null,
              program: state.fluid.program,
              soundfont: state.fluid.soundfont,
            });
          } catch {
            /* FluidSynth indisponible — l'état reste thru */
          }
          return;
        }

        const server = await fetchLiveInstrument();
        if (cancelled) return;
        if (server.source !== 'thru') {
          setLive(server);
          saveLiveInstrument({
            source: server.source,
            preset: server.vst3.preset?.path ?? null,
            program: server.fluid.program,
            soundfont: server.fluid.soundfont,
          });
          return;
        }
        if (saved.source !== 'thru') {
          try {
            const state = await setLiveInstrumentApi(saved.source, {
              preset: saved.preset,
              program: saved.program,
              soundfont: saved.soundfont ?? null,
            });
            if (!cancelled) setLive(state);
          } catch {
            /* moteur indisponible (Roland débranché…) — silencieux */
          }
        }
      } catch {
        /* serveur injoignable — l'état reste thru */
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const updateTrack = (channel: number, cfg: Partial<TrackConfig>) => {
    // TRANSPOSITION GLOBALE : les notes de la piste SUIVENT le potentiomètre
    // (elles se déplacent verticalement dans le Piano Roll). On décale les
    // notes STOCKÉES du DELTA de transposition — la valeur de référence vient
    // du ref (synchrone) pour rester juste pendant un drag rapide.
    // Le serveur, lui, ne transposera QUE les canaux régénérés : les notes du
    // Piano Roll (une fois décalées ici) lui sont envoyées déjà transposées.
    if (cfg.transpose !== undefined) {
      const prev = transposeAppliedRef.current[channel]
        ?? (tracksRef.current.find(t => t.channel === channel)?.transpose ?? 0);
      const delta = cfg.transpose - prev;
      if (delta !== 0) {
        transposeAppliedRef.current[channel] = cfg.transpose;
        setPianoNotes(pn => applyTransposeToNotes(pn, channel, delta));
      }
    }
    setLocalTracks(prev => {
      if (prev.some(t => t.channel === channel)) {
        return prev.map(t => t.channel === channel ? { ...t, ...cfg } : t);
      }
      // Piste inconnue (ex: grille chargée avec des pistes ajoutées) → l'ajouter
      return [...prev, createTrack(channel, cfg)];
    });
    engineRef.current?.setTrack(channel, cfg);
  };

  /** CHANGE LE CANAL MIDI d'une piste depuis le MIXEUR (demande Eric
   * 19/09/2026) : la config, les NOTES et l'instrument de rendu suivent le
   * canal ; le moteur est resynchronisé (retrait de l'ancien canal, pose du
   * nouveau). Refusé si le canal cible est déjà occupé par une autre piste. */
  const changeChannel = (from: number, to: number) => {
    const res = changeTrackChannel(tracks, pianoNotes, renderInstruments, from, to);
    if (!res) {
      setStatus(`⚠️ Canal ${to + 1} déjà utilisé par une autre piste`);
      setStatusColor('text-amber-400');
      return;
    }
    engineRef.current?.removeTrack(from);
    const moved = res.tracks.find(t => t.channel === to);
    if (moved) engineRef.current?.setTrack(to, moved);
    setLocalTracks(res.tracks);
    setPianoNotes(res.pianoNotes);
    setRenderInstruments(res.renderInstruments);
    transposeAppliedRef.current = Object.fromEntries(res.tracks.map(t => [t.channel, t.transpose ?? 0]));
    // Le marqueur « piste éditée à la main » suit la piste
    if (editedChannelsRef.current.has(from)) {
      editedChannelsRef.current.delete(from);
      editedChannelsRef.current.add(to);
    }
    // …et les MESURES verrouillées aussi : sans ça, un déplacement de piste
    // faisait perdre le verrou des mesures simplement VIDÉES (le badge ne les
    // annonçait plus et le générateur les regarnissait — revue A2, 15/10/2026).
    const movedBars = editedBarsRef.current.get(from);
    if (movedBars) {
      editedBarsRef.current.delete(from);
      editedBarsRef.current.set(
        to,
        new Set([...(editedBarsRef.current.get(to) ?? []), ...movedBars]),
      );
    }
    setStatus(`🎛️ Piste déplacée sur le canal MIDI ${to + 1}${to === 9 ? ' (percussion GM)' : ''}`);
    setStatusColor('text-cyan-300');
  };

  /** REMPLACE la liste des pistes par celle d'une grille chargée (Load /
   * Import / restauration autosave) : les pistes du projet courant absentes
   * de la grille sont retirées (plus de pistes orphelines vides), et le
   * moteur AudioEngine est synchronisé (canaux retirés + pistes appliquées). */
  const applyLoadedTracks = (loaded: Array<Partial<TrackConfig> & { channel: number }>) => {
    const nextTracks = loaded.map(tc => createTrack(tc.channel, tc));
    const nextChannels = new Set(nextTracks.map(t => t.channel));
    // Retirer du moteur les canaux qui ne sont plus dans la grille
    for (const t of tracks) {
      if (!nextChannels.has(t.channel)) engineRef.current?.removeTrack(t.channel);
    }
    setLocalTracks(nextTracks);
    // Les notes chargées sont DÉJÀ à la transposition enregistrée → le niveau
    // de référence suit les pistes chargées (sinon un tour du potentiomètre
    // calculerait un delta faux).
    transposeAppliedRef.current = Object.fromEntries(nextTracks.map(t => [t.channel, t.transpose ?? 0]));
    for (const t of nextTracks) engineRef.current?.setTrack(t.channel, t);
  };

  /** Vrai pendant un chargement de grille : l'auto-config Reggae est suspendue
   * (elle écraserait les instruments sauvegardés — bug « Load 2 fois »). */
  const suppressAutoConfigRef = useRef(false);
  /** Pattern DÉJÀ configuré par le document chargé : tant que l'effet
   *  d'auto-config n'a pas vu ce pattern, il ne doit RIEN appliquer (sinon il
   *  réécrit les volumes/instruments du projet avec le preset du style). */
  const autoConfigSkipPatternRef = useRef<string | null>(null);

  // ── Pistes dynamiques : ajout / suppression ────────────────────────
  /** Canaux MIDI proposés pour une nouvelle piste instrument (le 9 est réservé aux drums).
   * (défini dans lib/trackChannels.ts — testé unitairement) */
  /** Choix affiché à l'ajout de piste (null = modale fermée). */
  const [showAddTrack, setShowAddTrack] = useState(false);

  /** Ajoute une nouvelle piste — l'utilisateur choisit le type :
   * 'inst'  = instrument mélodique (canaux 1, 5-8, 10-15)
   * 'drums' = percussion / kit drums (canal 9 s'il est libre, sinon canaux
   *           libres — le backend programme la banque percussion GM2).
   * 'audio' = piste AUDIO (vierge) : on y enregistre l'instrument (Roland)
   *           via le ● REC de sa lane (décompte 4 temps, WAV 24 bits). */
  const addTrack = (kind: 'inst' | 'drums' | 'audio') => {
    if (kind === 'audio') {
      const empty: AudioTrackState = {
        id: makeAudioTrackId(),
        name: `Audio ${audioTracks.length + 1}`,
        volume: 100,
        mute: false,
        clips: [],
      };
      setAudioTracks(prev => [...prev, empty]);
      setShowAddTrack(false);
      setStatus('🎙️ Piste audio créée — clique ● REC sur sa lane pour enregistrer une prise');
      setStatusColor('text-cyan-400');
      return;
    }
    // Canal drums GM (9) prioritaire s'il est libre, sinon canal libre
    const ch = nextChannel(tracks.map(t => t.channel), kind);
    if (ch === undefined) {
      setStatus('❌ Tous les canaux MIDI sont utilisés'); setStatusColor('text-red-400');
      setShowAddTrack(false);
      return;
    }
    const isDrum = kind === 'drums';
    const newTrack = createTrack(ch, {
      drums: isDrum,
      label: isDrum ? `Drums ${ch}` : `Piste ${ch}`,
    });
    setLocalTracks(prev => [...prev, newTrack]);
    engineRef.current?.addTrack(newTrack);
    setShowAddTrack(false);
    setStatus(`➕ Piste « ${newTrack.label} » ajoutée (canal ${ch}, ${isDrum ? 'drums' : 'instrument'})`);
    setStatusColor('text-blue-400');
  };

  /** DEMANDE la suppression d'une piste : ouvre une confirmation (jamais
   * de suppression directe — trop brutale). */
  const requestRemoveTrack = (channel: number) => {
    const t = tracks.find(tc => tc.channel === channel);
    if (!t) return;
    setPendingDeleteTrack(t);
  };

  /** Réordonne les pistes (drag & drop des lanes). L'ordre est partagé :
   * table de mixage, lanes et mode Live lisent tous le même tableau. */
  const reorderTracks = (from: number, to: number) => {
    setLocalTracks(prev => {
      if (from === to || from < 0 || to < 0 || from >= prev.length || to >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  /** Supprime réellement la piste (appelé après confirmation).
   * UI, moteur, notes du piano roll, backend. */
  const confirmRemoveTrack = () => {
    if (!pendingDeleteTrack) return;
    const channel = pendingDeleteTrack.channel;
    const t = pendingDeleteTrack;
    setLocalTracks(prev => prev.filter(tc => tc.channel !== channel));
    engineRef.current?.removeTrack(channel);
    setPianoNotes(prev => {
      const next = { ...prev };
      delete next[channel];
      return next;
    });
    setPendingDeleteTrack(null);
    setStatus(`🗑 Piste « ${t?.label ?? channel} » supprimée`); setStatusColor('text-blue-400');
  };

  /** Duplique une piste (bouton ⧉ du panneau des pistes) : même instrument,
   * volume, mute, effets et MÊMES NOTES (piano roll) sur un canal libre.
   * Les notes copiées sont marquées éditées → le pré-remplissage seed ne
   * les écrase jamais. Aucune confirmation (geste additif, non destructif). */
  const duplicateTrack = (channel: number) => {
    const src = tracks.find(tc => tc.channel === channel);
    if (!src) return;
    const dup = duplicateTrackConfig(tracks, src);
    if (!dup) {
      setStatus('❌ Tous les canaux MIDI sont utilisés'); setStatusColor('text-red-400');
      return;
    }
    const { track } = dup;
    setLocalTracks(prev => [...prev, track]);
    engineRef.current?.addTrack(track);
    // Copie des notes du piano roll (ids neufs, suffixe « dup- » : elles ne
    // sont plus considérées comme des notes seed → jamais régénérées).
    const srcNotes = pianoNotes[channel] ?? [];
    // La copie est une COPIE EXACTE : la piste dupliquée est entièrement
    // « propriété utilisateur » — le générateur ne la régénère jamais.
    editedChannelsRef.current.add(track.channel);
    setPianoNotes(prev => ({
      ...prev,
      [track.channel]: srcNotes.map((n, i) => ({
        ...n,
        id: `dup-${track.channel}-${i}`,
        edited: true,
      })),
    }));
    // Copie de l'instrument de rendu (SFZ/VST3/SF2) s'il était choisi.
    setRenderInstruments(prev => {
      if (!(channel in prev)) return prev;
      return { ...prev, [track.channel]: prev[channel] };
    });
    setStatus(`⧉ Piste « ${src.label} » dupliquée → canal ${track.channel}`);
    setStatusColor('text-blue-400');
  };

  // ── État : options musicales ─────────────────────────────────────
  const [loopOn, setLoopOn] = useState(false);
  // Locators [L, R[ (beats) — intervalle de boucle du repeat. R ≤ L =
  // pas d'intervalle (boucle complète du morceau).
  const [locL, setLocL] = useState(0);
  const [locR, setLocR] = useState(0);

  const handleLocatorsChange = useCallback((l: number, r: number) => {
    setLocL(l);
    setLocR(r);
  }, []);
  const [walkingBass, setWalkingBass] = useState(false);
  /** 🎶 EXTENSIONS DIATONIQUES 9e/6e des accords (option COMMUTABLE, Eric
   *  18/09/2026) : quand la tonalité est connue, les instruments d'ACCORD
   *  (nappes, comping, appuis Lead/Accent, stab) enrichissent leur voicing de
   *  la 9e (puis la 6e) de la gamme. Décoché = approche standard. */
  const [diatonicExt, setDiatonicExt] = useState(false);
  // Synchronise l'engine (moteur audio + config serveur) avec le toggle WB.
  // Déclaré AVANT le pré-remplissage Navig : les deux effets dépendent de
  // walkingBass et React les exécute dans l'ordre de déclaration — l'engine
  // connaît toujours le walking courant quand les notes sont régénérées.
  useEffect(() => { engineRef.current?.setWalking(walkingBass); }, [walkingBass]);
  /** 🎶 Option « extensions 9e/6e » → moteur (payloads de rendu). */
  useEffect(() => { engineRef.current?.setDiatonicExt(diatonicExt); }, [diatonicExt]);
  const [drumPattern, setDrumPattern] = useState('rock');
  /** MODE musical global (auto = ionien/éolien selon la tonalité). */
  const [mode, setMode] = useState('auto');
  /** GROOVE rythmique : ternaire (triolets) ou binaire (croches) — toggle
   * qui déclenche une régénération complète comme un changement de tempo.
   * Choix LIBRE de l'utilisateur : plus d'auto-bascule à > 180 BPM (le
   * groove effectif est TOUJOURS le groove choisi). */
  const [groove, setGroove] = useState<'ternaire' | 'binaire'>('ternaire');
  /** VARIABILITÉ du style reggae (panneau UI) — défauts = historique. */
  const [reggaeVars, setReggaeVars] = useState<ReggaeVarsVals>({ ...EMPTY_REGGAE_VARS });
  /** Catalogue de variabilité reggae (métadonnées d'UI + défauts + presets) —
   *  SOURCE UNIQUE côté moteur (`GET /reggae-vars`) : le front ne recopie ni
   *  les libellés, ni les bornes, ni les valeurs par défaut. */
  const [reggaeCatalog, setReggaeCatalog] = useState<ReggaeVarsCatalog | null>(null);

  useEffect(() => {
    let annule = false;
    loadReggaeCatalog()
      .then(c => { if (!annule) setReggaeCatalog(c); })
      .catch(() => { /* serveur indisponible : le panneau reste masqué */ });
    return () => { annule = true; };
  }, []);

  /** VARIABILITÉ des styles SALSA et JAZZ (panneaux UI, 18/10/2026).
   *  Même contrat que le reggae : catalogues servis par le moteur. */
  const [salsaVars, setSalsaVars] = useState<ReggaeVarsVals>({});
  const [jazzVars, setJazzVars] = useState<ReggaeVarsVals>({});
  const [salsaCatalog, setSalsaCatalog] = useState<ReggaeVarsCatalog | null>(null);
  const [jazzCatalog, setJazzCatalog] = useState<ReggaeVarsCatalog | null>(null);

  useEffect(() => {
    let annule = false;
    loadStyleCatalog('salsa')
      .then(c => { if (!annule) setSalsaCatalog(c); })
      .catch(() => { /* serveur indisponible : panneau masqué */ });
    loadStyleCatalog('jazz')
      .then(c => { if (!annule) setJazzCatalog(c); })
      .catch(() => { /* serveur indisponible : panneau masqué */ });
    return () => { annule = true; };
  }, []);

  const clampSalsa = useCallback(
    (v: ReggaeVarsVals): ReggaeVarsVals =>
      salsaCatalog ? clampReggaeVars(v, salsaCatalog.fields, salsaCatalog.defaults) : v,
    [salsaCatalog],
  );
  const clampJazz = useCallback(
    (v: ReggaeVarsVals): ReggaeVarsVals =>
      jazzCatalog ? clampReggaeVars(v, jazzCatalog.fields, jazzCatalog.defaults) : v,
    [jazzCatalog],
  );

  useEffect(() => {
    if (salsaCatalog && Object.keys(salsaVars).length === 0) setSalsaVars({ ...salsaCatalog.defaults });
  }, [salsaCatalog, salsaVars]);
  useEffect(() => {
    if (jazzCatalog && Object.keys(jazzVars).length === 0) setJazzVars({ ...jazzCatalog.defaults });
  }, [jazzCatalog, jazzVars]);
  useEffect(() => { engineRef.current?.setSalsaVars(salsaVars); }, [salsaVars]);
  useEffect(() => { engineRef.current?.setJazzVars(jazzVars); }, [jazzVars]);

  /** Borne un jeu de variables avec le catalogue (si chargé). */
  const clampReggae = useCallback(
    (v: ReggaeVarsVals): ReggaeVarsVals =>
      reggaeCatalog ? clampReggaeVars(v, reggaeCatalog.fields, reggaeCatalog.defaults) : v,
    [reggaeCatalog],
  );

  // Amorçage : tant que rien n'a été réglé (objet vide), on adopte les défauts
  // du moteur dès que le catalogue arrive (l'UI n'affiche jamais du vide).
  useEffect(() => {
    if (reggaeCatalog && Object.keys(reggaeVars).length === 0) {
      setReggaeVars({ ...reggaeCatalog.defaults });
    }
  }, [reggaeCatalog, reggaeVars]);
  /** 🥁 MULTI-KIT : canal de la piste de percussion CIBLÉE par l'éditeur de
   *  kit. Le kit est stocké PAR PISTE (`tracks[].kit`) ; `drumKit` ci-dessous
   *  est le kit de la piste ciblée. */
  const [kitTarget, setKitTarget] = useState<number>(9);
  /** Kit de la piste de percussion ciblée (null = kit GM habituel). */
  const drumKit = tracks.find(t => t.channel === kitTarget)?.kit ?? null;
  /** Révision du kit : incrémentée à chaque SAUVEGARDE → force le sampler
   *  navigateur à recharger le mapping (niveaux des pads pris en compte). */
  const [drumKitRev, setDrumKitRev] = useState(0);
  /** Modal « accord en cours » masqué par l'utilisateur (✕) — réapparaît au
   *  prochain démarrage de lecture. */
  const [nowModalClosed, setNowModalClosed] = useState(true);
  // Synchronise l'engine avec la variabilité (déclare APRÈS le state).
  useEffect(() => { engineRef.current?.setReggaeVars(reggaeVars); }, [reggaeVars]);
  /** TONALITÉ (assistant d'harmonie) — calculée localement sur la grille et
   *  transmise au générateur : le motif de RIFF puise dans les degrés de la
   *  gamme et la mesure de BREAK reçoit une approche diatonique. `null` si la
   *  tonalité n'est pas identifiable (aucun changement de comportement). */
  const tonality = useMemo(() => tonalityPayload(chords, mode), [chords, mode]);
  useEffect(() => { engineRef.current?.setTonality(tonality); }, [tonality]);
  // 🥁 MULTI-KIT : assigne un kit perso à UNE piste de percussion.
  const setTrackKit = (channel: number, name: string | null) => {
    setLocalTracks(ts => ts.map(t => (t.channel === channel ? { ...t, kit: name } : t)));
    engineRef.current?.setTrack(channel, { kit: name });
    setDrumKitRev(r => r + 1);
  };
  /** Carte canal→kit des pistes de percussion (multi-kit) — pour les payloads
   *  de rendu qui contournent le moteur (export de section, bounce). */
  const kitsFromTracks = useCallback(() => {
    const out: Record<number, string> = {};
    for (const t of tracks) {
      if ((t.channel === 9 || t.drums) && t.kit && t.kit.trim()) out[t.channel] = t.kit.trim();
    }
    return out;
  }, [tracks]);
  // Synchronise l'engine avec le groove (déclaré APRÈS le state).
  useEffect(() => { engineRef.current?.setGroove(groove); }, [groove]);
  const [sig, setSig] = useState('4/4');
  /** 🔊 Son sur le serveur (multi-poste) — désactivé par défaut. */
  const [serverAudio, setServerAudio] = useLayoutPref('serverAudio', false);
  /** Session partagée (modèle B) : bandeau de mise à jour + révision connue. */
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [sessionName, setSessionName] = useState('');
  const sessionRevRef = useRef(0);

  // ── Sync d'état entre clients (observation seule) ────────────────────
  // Poste unique : le serveur renvoie notre propre message (même origine),
  // il est ignoré → aucun changement de comportement.
  const syncReadyRef = useRef(false);
  useEffect(() => {
    const off = onSync((m) => {
      if (m.type === 'tempo' && typeof m.value === 'number'
          && m.value >= 20 && m.value <= 300) {
        applyRemote(() => setTempo(m.value as number));
      } else if (m.type === 'sig' && typeof m.value === 'string') {
        applyRemote(() => setSig(m.value as string));
      }
    });
    const t = window.setTimeout(() => { syncReadyRef.current = true; }, 0);
    return () => { window.clearTimeout(t); off(); };
  }, []);
  useEffect(() => {
    if (syncReadyRef.current) sendSync('tempo', { value: tempo });
  }, [tempo]);
  useEffect(() => {
    if (syncReadyRef.current) sendSync('sig', { value: sig });
  }, [sig]);

  // ── Boucle sample du mode Navig ──────────────────────────────────
  /** Sample audio (quelques mesures) répété en boucle pendant la lecture
   * Navig, joué par le navigateur (Web Audio) en parallèle du WAV principal.
   * `offsetMs` décale la phase EN DIRECT (vérification à l'oreille).
   * Persisté avec le projet (buildGrilleObject / autosave / Load). */
  const [sampleLoop, setSampleLoopState] = useState<SampleLoopCfg>({
    enabled: false, sample: '', volume: DEFAULT_SAMPLE_VOLUME, offsetMs: 0,
  });
  /** Applique un changement de config (appliqué en direct au moteur Navig).
   * Le contexte grille (tempo + signature) est ajouté à l'appel moteur pour
   * que le sample soit RECADRÉ sur la mesure (coupe / silence) — jamais
   * persisté (le projet stocke déjà tempo et sig séparément). */
  const updateSampleLoop = (patch: Partial<SampleLoopCfg>) => {
    setSampleLoopState(prev => {
      const next = { ...prev, ...patch };
      const beatsPerBar = parseInt((sig.split('/')[0] || '4'), 10) || 4;
      engineRef.current?.setSampleLoop(
        next.enabled && next.sample ? { ...next, tempo, beatsPerBar } : null,
      );
      return next;
    });
  };
  const [status, setStatus] = useState('Prêt');
  const [statusColor, setStatusColor] = useState('text-gray-400');

  // Notification de sauvegarde venue d'un autre poste (aucune action locale).
  useEffect(() => onSync((m) => {
    if (m.type === 'saved' && typeof m.name === 'string') {
      setStatus(`💾 « ${m.name} » enregistré par un autre poste`);
      setStatusColor('text-sky-400');
    }
  }), []);
  const [audioStarted, setAudioStarted] = useState(false);

  // ── Mode réel du clic (mode séparé) : channels / mixed_fallback ──
  useEffect(() => {
    const onClickMode = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (d?.mode === 'mixed_fallback') {
        setStatus(`🥁 ${d.reason ?? 'Clic mélangé au son principal (sortie non multicanal)'}`);
        setStatusColor('text-amber-400');
      } else if (d?.mode === 'channels') {
        setStatus('🥁 Clic séparé : main canaux 1-2, clic 3-4 (synchro parfaite)');
        setStatusColor('text-emerald-400');
      }
    };
    window.addEventListener('chordzic:click-mode', onClickMode);
    return () => window.removeEventListener('chordzic:click-mode', onClickMode);
  }, []);

  // ── Mode tactile : l'appui prolongé (clic droit natif Windows/Android) ne
  // doit PAS ouvrir le menu contextuel du navigateur — sauf dans les champs
  // de saisie (copier/coller) et les zones qui en ont besoin (pads Push :
  // clic droit = assigner un fichier). La capture document-level couvre
  // aussi les portails (modales dans document.body).
  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      if (!t) return;
      if (t.closest('input, textarea, [contenteditable], [data-contextmenu]')) return;
      e.preventDefault();
    };
    document.addEventListener('contextmenu', onContextMenu, true);
    return () => document.removeEventListener('contextmenu', onContextMenu, true);
  }, []);

  // ── Raccourci 🖫 Sauvegarde rapide (Ctrl/Cmd+S) — ouvre la modale Save.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        setShowSaveModal(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ── Auto-sauvegarde locale (anti-perte à l'actualisation) ──────────
  /** Horodatage (ms) du dernier autosave effectif — affiché dans le header. */
  const [lastAutosaveAt, setLastAutosaveAt] = useState<number | null>(null);
  /** Dernier payload sérialisé — écrit SYNCHRONEMENT au beforeunload. */
  const autosavePayloadRef = useRef<string | null>(null);

  // ── Suppression de piste : confirmation avant action ────────────────
  /** Piste en attente de confirmation de suppression (null = aucune). */
  const [pendingDeleteTrack, setPendingDeleteTrack] = useState<TrackConfig | null>(null);

  // ── État : piano roll (notes personnalisées par piste) ───────────
  const [pianoNotes, setPianoNotes] = useState<Record<number, PianoNote[]>>({});

  /** BLOCS MIDI par canal (Option A, 30/10/2026) — régions éditables de la
   *  timeline. Vide pour un canal = blocs DÉRIVÉS du contenu à l'affichage
   *  (`deriveBlocks`) ; dès qu'un bloc est manipulé, la liste explicite est
   *  écrite ici ET dans le document (champ optionnel, rétro-compatible). */
  const [midiBlocks, setMidiBlocks] = useState<MidiBlocksByChannel>({});
  /** Courbes de contrôle (pitch/volume) par canal MIDI — cf. lib/automation. */
  const [automation, setAutomation] = useState<AutomationByChannel>({});
  /** Répertoires (dossiers de pistes MIDI/audio) — contenu du projet. */
  const [folders, setFolders] = useState<ProjectFolder[]>([]);
  /** Ref MIROIR des blocs : `pianoNotesToCustom` est appelée depuis des
   *  `useCallback` mémoïsés (play, exports) qui capturent une ANCIENNE
   *  version de la fonction — donc un ancien `midiBlocks` (mesuré le 30/10 :
   *  payload à 6 notes au lieu de 5 après un trim). La ref, elle, est
   *  toujours à jour. */
  const midiBlocksRef = useRef<MidiBlocksByChannel>({});
  midiBlocksRef.current = midiBlocks;
  /** Canaux ENTIÈREMENT possédés par l'utilisateur (piste vidée
   * volontairement, ou piste dupliquée = copie exacte) — jamais
   * régénérés par le pré-remplissage seed. */
  const editedChannelsRef = useRef<Set<number>>(new Set());
  /** Mesures « propriété utilisateur » par canal — une mesure touchée
   * (écrite ou VIDÉE volontairement) n'est plus remplie par le générateur,
   * qui remplit tout le reste (règle Eric 10/09/2026). */
  const editedBarsRef = useRef<Map<number, Set<number>>>(new Map());

  /** Mesures VERROUILLÉES par une édition, par canal — état DÉRIVÉ pour
   *  l'affichage (« n mesures verrouillées par ton édition » + bouton
   *  « ♻ Régénérer ces mesures »). Les refs ci-dessus ne déclenchent aucun
   *  rendu : ce state les reflète à chaque changement de notes/signature. */
  const [lockedBars, setLockedBars] = useState<Record<number, number[]>>({});

  const handlePianoRollChange = useCallback((channel: number, notes: PianoNote[]) => {
    const bpb = beatsPerBarFromSig(sig);
    setPianoNotes(prev => {
      const before = prev[channel] ?? [];
      const marked = editedBarsRef.current.get(channel) ?? new Set<number>();
      // Mesures touchées par CE geste — y compris une mesure vidée (elle
      // doit rester vide au prochain pré-remplissage).
      for (const b of touchedBars(before, notes, bpb)) marked.add(b);
      editedBarsRef.current.set(channel, marked);
      return { ...prev, [channel]: notes };
    });
    // Piste ENTIÈREMENT vidée → plus jamais regarnie (comportement
    // historique) ; dès qu'elle reçoit des notes, on revient au mode
    // mesure par mesure.
    if (notes.length === 0) editedChannelsRef.current.add(channel);
    else editedChannelsRef.current.delete(channel);
  }, [sig]);

  // ── Pistes AUDIO (enregistrements d'instrument, mode Navig) ──────────
  const [audioTracks, setAudioTracks] = useState<AudioTrackState[]>([]);
  /** Manifeste des prises uploadées POUR ce projet (même si le clip a été
   *  supprimé) — sert à la purge par projet. */
  const [audioTakes, setAudioTakes] = useState<string[]>([]);
  /** Génération du chargement des buffers audio : seul le DERNIER Load gagne
   * (un fetch lent ne doit pas écraser un chargement plus récent). */
  const audioLoadGenRef = useRef(0);
  /** Contexte de décodage des WAV serveur (créé paresseusement). */
  const audioDecodeCtxRef = useRef<AudioContext | null>(null);

  // ── Dernier chiffrage tapé (pour l'autocomplétion de ChordInput) ──
  const [, setLastChiffrage] = useState('');

  // ── État : drag & drop ───────────────────────────────────────────
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  // ── État : modal détail ──────────────────────────────────────────
  const [selectedChord, setSelectedChord] = useState<ChordData | null>(null);
  /** Durée TOTALE (temps) de la capsule cliquée (run fusionné) — le modal
   *  « ▶ Jouer » joue la capsule ENTIÈRE (demande Eric 08/09). */
  const [selectedPreviewBeats, setSelectedPreviewBeats] = useState(4);
  const selectedChordIdx = useMemo(() => {
    if (!selectedChord || chords.length === 0) return -1;
    return chords.findIndex(c =>
      c.time === selectedChord.time &&
      c.chiffrage === selectedChord.chiffrage &&
      c.name === selectedChord.name
    );
  }, [selectedChord, chords]);

  // ── État : sauvegarde / chargement ─────────────────────────────────
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [showLoadModal, setShowLoadModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  /** Modal de confirmation « Nouveau projet » (action destructive). */
  const [showNewProjectModal, setShowNewProjectModal] = useState(false);
  // ── PRESETS DE SESSION (kit, instruments, pattern, groove, variabilité, FX) ──
  const [showPresets, setShowPresets] = useState(false);
  /** Presets enregistrés (liste légère serveur, ~/ChordZIC/presets). */
  const [presets, setPresets] = useState<PresetEntry[]>([]);
  /** Opération preset en cours (chargement/sauvegarde/suppression). */
  const [presetBusy, setPresetBusy] = useState(false);
  /** Message d'état de la modale presets (✓ appliqué, ❌ erreur…). */
  const [presetMsg, setPresetMsg] = useState<string | null>(null);
  // ── EXPORT MIDI (multi-pistes / par piste) ──
  const [showMidiExport, setShowMidiExport] = useState(false);
  const [midiBusy, setMidiBusy] = useState(false);
  const [midiMsg, setMidiMsg] = useState<string | null>(null);
  /** Exporter aussi les pistes muettes ? (défaut : non — on exporte ce qu'on entend). */
  const [midiIncludeMuted, setMidiIncludeMuted] = useState(false);

  // ── Export4Musicians (Eric 26/09/2026) : un MP3 par piste cochée ──
  const [showExport4, setShowExport4] = useState(false);
  const [export4Sel, setExport4Sel] = useState<string[]>([]);
  const [export4Busy, setExport4Busy] = useState(false);
  const [export4Msg, setExport4Msg] = useState<string | null>(null);
  const [export4Progress, setExport4Progress] = useState<{ done: number; total: number; label: string } | null>(null);
  /** Décompte ajouté en tête de chaque fichier exporté (2 mesures). */
  const [export4CountIn, setExport4CountIn] = useState<CountInKind>('metronome');
  /** Nom du projet courant (grille chargée/sauvegardée, sans extension) —
   * affiché à côté du titre. null = aucun projet nommé. */
  const [projectName, setProjectName] = useState<string | null>(null);
  /** Documentation utilisateur (bouton ❓ du header). */
  const [showHelp, setShowHelp] = useState(false);
  /** Modal 🎛 MPE ouverte ? Le module actif (id) — null = fermée. */
  const [activeMpe, setActiveMpe] = useState<string | null>(null);
  const [savedGrilles, setSavedGrilles] = useState<GrilleEntry[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pdfImportRef = useRef<HTMLInputElement>(null);

  // ── 🚩 PISTE REPÈRES (marqueurs d'intervalle colorés du DAW) ──
  /** Intervalles nommés [début, fin[ — persistés avec le projet. Les repères
   *  issus des BALISES de structure (<Intro>, <Couplet>…) sont générés
   *  automatiquement (voir l'effet de synchronisation plus bas). */
  const [markers, setMarkers] = useState<MarkerDoc[]>([]);

  /** Repère dans lequel se trouve la TÊTE DE LECTURE (nom + couleur) —
   *  affiché en titre du modal circulaire « En lecture » (demande Eric
   *  29/10/2026) : on veut savoir dans quelle SECTION on joue, pas seulement
   *  « en lecture ». Même source que les autres afficheurs : la tête de
   *  lecture partagée (tempo map, boucle, horloge audio). */
  const [nowMarker, setNowMarker] = useState<{ label: string; color: string } | null>(null);
  useEffect(() => {
    const update = (beats: number) => {
      const m = markerAtBeat(markers, beats);
      setNowMarker(prev => {
        const next = m ? { label: m.label, color: m.color } : null;
        if (prev === next) return prev;
        if (prev === null || next === null) return next;
        // Garde d'égalité : un re-rendu inutile par tick de lecture (~20/s).
        return prev.label === next.label && prev.color === next.color ? prev : next;
      });
    };
    // ⚠️ Évaluation IMMÉDIATE avant de s'abonner : `subscribePlayhead` ne
    // rappelle que sur CHANGEMENT de position. Sans cet appel, le repère
    // reste vide tant que la lecture n'a pas démarré (mesuré le 29/10 :
    // 4,25 s de « En lecture » alors que la tête était déjà dans « Intro »),
    // et un chargement de projet à l'arrêt n'affichait jamais sa section.
    update(getPlayheadPosition());
    return subscribePlayhead(update);
  }, [markers]);

  /** Index d'accord EFFECTIF du modal : `highlighted` tant que la lecture a
   *  poussé une position, sinon le dernier accord joué, sinon le premier.
   *  ⚠️ `highlighted` vaut −1 avant le premier tick : sans ce repli, la
   *  rubrique restait vide au chargement et ~1,75 s après Play (mesuré le
   *  29/10) alors que le repère, évalué immédiatement, s'affichait déjà. */
  const nowChordIndex = highlighted >= 0
    ? highlighted
    : lastHighlightedRef.current >= 0
      ? lastHighlightedRef.current
      : (chords.length > 0 ? 0 : -1);

  /** RUBRIQUE (balise) de l'accord en cours — affichée sous le repère dans
   *  la modal circulaire (demande Eric 29/10/2026). MÊME index que l'accord
   *  affiché, mêmes sections que la grille (capsules). */
  const nowSection = useMemo(
    () => sectionAtChord(input, chords, nowChordIndex),
    [input, chords, nowChordIndex],
  );

  // ── AudioEngine (instance unique) ─────────────────────────────────
  const engineRef = useRef<AudioEngine>(new AudioEngine());
  // ── PostProdEngine (instance unique — mode PostProd) ──────────────
  const ppEngineRef = useRef<PostProdEngine>(new PostProdEngine());

  const getEngine = useCallback(async () => {
    if (!audioStarted) {
      await engineRef.current.init();
      setAudioStarted(true);
    }
    return engineRef.current;
  }, [audioStarted]);

  // ── Effet : initialisation au montage ─────────────────────────────
  useEffect(() => {
    getEngine();
    // Mode unique : l'application est la vue Navig/DAW (moteur navigateur).
    engineRef.current.browserAudio = true;
    for (const t of tracks) engineRef.current.setTrack(t.channel, t);
    engineRef.current?.set432Hz(use432);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── RESTAURATION automatique de la session (anti-perte à l'actualisation) ──
  // Au démarrage, si une auto-sauvegarde locale existe (même projet, même
  // navigateur), elle est restaurée : grille, tempo, mesure, pistes, notes
  // des piano rolls, pattern, 432 Hz, volume, locators, boucle sample.
  // Plus rien n'est perdu en appuyant F5.

  /** Applique une boucle sample chargée (autosave/Load/Import) : état React
   * + moteur Navig — le contexte grille (tempo/sig) est ajouté à l'appel
   * moteur pour que le sample soit RECADRÉ sur la mesure. */
  const applySampleLoop = (raw: SampleLoopCfg | undefined, sigStr: string, tempoN: number) => {
    const sl = normalizeSampleLoop(raw);
    setSampleLoopState(sl);
    engineRef.current?.setSampleLoop(
      sl.enabled && sl.sample
        ? { ...sl, tempo: tempoN || 120, beatsPerBar: beatsPerBarOf(sigStr) }
        : null,
    );
  };

  // ── Pistes audio : synchronisation moteur + hydratation au chargement ──
  /** SOLO actif (au moins une piste MIDI **ou** AUDIO en solo) : les pistes
   *  non solo sont coupées au mixage — payloads serveur, exports WAV/MP3/MIDI,
   *  clips audio et sampler de batterie (voir lib/solo.ts). */
  const soloOn = useMemo(() => anySolo(tracks, audioTracks), [tracks, audioTracks]);

  /** Le moteur doit connaître l'état de solo : ses payloads (config, /play,
   *  render-wav, navig-play-midi…) envoient alors les mutes EFFECTIFS. */
  useEffect(() => { engineRef.current?.setSoloActive(soloOn); }, [soloOn]);

  /** Synchronise le moteur avec les pistes audio (positions recalculées au
   * tempo courant). Appelé à chaque changement (pistes, tempo) — en lecture,
   * le moteur resynchronise immédiatement les sources (setAudioClips). */
  useEffect(() => {
    engineRef.current?.setAudioClips(clipsForEngine(audioTracks, tempo, { solo: soloOn }));
  }, [audioTracks, tempo, soloOn]);

  // ── Historique UNDO/REDO de l'édition audio (déplacer, trims, scinder,
  // coller, couper, supprimer les blocs…) — vit ICI pour survivre aux
  // changements de mode (Navig ↔ Live) ─────────────────────────────────
  const MAX_AUDIO_HISTORY = 100;
  /** Une entrée d'historique : l'état AVANT un geste, audio OU MIDI.
   *  Une SEULE pile (et une seule paire de boutons ↩️/↪️) : un undo annule
   *  le dernier geste quel qu'il soit — comportement attendu par Eric
   *  (demande du 30/10/2026 : « penser à ajouter le undo/do »). */
  type EditHistEntry =
    | { kind: 'audio'; before: AudioTrackState[] }
    | { kind: 'midi'; before: { notes: Record<number, PianoNote[]>; blocks: MidiBlocksByChannel } };
  const editHistRef = useRef<{ undo: EditHistEntry[]; redo: EditHistEntry[] }>({ undo: [], redo: [] });
  const audioHistRef = editHistRef; // ancien nom conservé pour les drapeaux canUndo/canRedo
  const [, setAudioHistVer] = useState(0);
  const pushHistory = useCallback((e: EditHistEntry) => {
    const h = editHistRef.current;
    h.undo.push(e);
    if (h.undo.length > MAX_AUDIO_HISTORY) h.undo.shift();
    h.redo = [];
    setAudioHistVer(v => v + 1);
  }, []);
  /** État AVANT un geste MIDI (notes + blocs d'un canal ou de tous). */
  const pushMidiUndo = useCallback((before: { notes: Record<number, PianoNote[]>; blocks: MidiBlocksByChannel }) => {
    pushHistory({ kind: 'midi', before });
  }, [pushHistory]);
  /** Pousse l'état AVANT un geste d'édition terminé (appelé par DawView à
   * la fin du geste si l'état a changé). Tout est immuable : les anciens
   * états restent intacts par référence (buffers inclus). */
  const pushAudioUndo = useCallback((before: AudioTrackState[]) => {
    pushHistory({ kind: 'audio', before });
  }, [pushHistory]);
  /** Annule le dernier geste d'édition audio. */
  const audioUndo = useCallback(() => {
    const h = editHistRef.current;
    const prev = h.undo.pop();
    if (!prev) return;
    if (prev.kind === 'audio') {
      h.redo.push({ kind: 'audio', before: audioTracks });
      setAudioTracks(prev.before);
    } else {
      h.redo.push({ kind: 'midi', before: { notes: pianoNotes, blocks: midiBlocks } });
      setPianoNotes(prev.before.notes);
      setMidiBlocks(prev.before.blocks);
    }
    setAudioHistVer(v => v + 1);
  }, [audioTracks, pianoNotes, midiBlocks]);
  /** Rétablit le geste annulé. */
  const audioRedo = useCallback(() => {
    const h = editHistRef.current;
    const next = h.redo.pop();
    if (!next) return;
    if (next.kind === 'audio') {
      h.undo.push({ kind: 'audio', before: audioTracks });
      setAudioTracks(next.before);
    } else {
      h.undo.push({ kind: 'midi', before: { notes: pianoNotes, blocks: midiBlocks } });
      setPianoNotes(next.before.notes);
      setMidiBlocks(next.before.blocks);
    }
    setAudioHistVer(v => v + 1);
  }, [audioTracks, pianoNotes, midiBlocks]);

  /** Met à jour une piste audio (volume, mute, nom… — JAMAIS les clips :
   * ils sont gérés par les opérations d'édition des blocs). */
  const updateAudioTrack = (id: string, patch: Partial<Omit<AudioTrackDoc, 'clips'>>) => {
    setAudioTracks(prev => prev.map(t => (t.id === id ? { ...t, ...patch } : t)));
  };

  /** Supprime une piste audio (l'effet [audioTracks] retire le clip moteur). */
  const removeAudioTrack = (id: string) => {
    setAudioTracks(prev => prev.filter(t => t.id !== id));
  };

  /** Charge et décode un WAV du serveur (~/ChordZIC/audio/) en AudioBuffer.
   * null si le fichier est introuvable ou illisible (piste affichée mais
   * muette — l'utilisateur peut la supprimer). */
  const decodeAudioFile = useCallback(async (file: string): Promise<AudioBuffer | null> => {
    try {
      const resp = await fetch(`${API_BASE}/audio-file/${encodeURIComponent(file)}`);
      if (!resp.ok) return null;
      const data = await resp.arrayBuffer();
      if (!audioDecodeCtxRef.current) audioDecodeCtxRef.current = new AudioContext();
      return await audioDecodeCtxRef.current.decodeAudioData(data);
    } catch {
      return null;
    }
  }, []);

  /** Hydrate les pistes audio d'une grille chargée (Load / Import / autosave) :
   * les lanes apparaissent immédiatement (buffer null), les buffers sont
   * fetchés + décodés en arrière-plan (waveforms au fil de l'eau). */
  const hydrateAudioTracks = useCallback((docs: AudioTrackDoc[]) => {
    const gen = ++audioLoadGenRef.current;
    if (docs.length === 0) {
      setAudioTracks([]);
      return;
    }
    // Chaque CLIP porte son fichier (une prise = un bloc). Les buffers sont
    // fetchés par fichier UNIQUE puis rattachés aux clips correspondants.
    const tracks: AudioTrackState[] = docs.map(d => ({
      ...d,
      clips: d.clips.map(c => withClipBuffer(c, null)),
    }));
    setAudioTracks(tracks);
    const files = [...new Set(tracks.flatMap(t => t.clips.map(c => c.file).filter(f => f)))];
    void Promise.all(files.map(async (f): Promise<[string, AudioBuffer | null]> => {
      const buffer = await decodeAudioFile(f);
      return [f, buffer];
    })).then(entries => {
      if (gen !== audioLoadGenRef.current) return;
      const byFile = new Map(entries);
      setAudioTracks(prev => prev.map(t => ({
        ...t,
        clips: t.clips.map((c: AudioClipState) => ({ ...c, buffer: byFile.get(c.file) ?? null })),
      })));
    });
  }, [decodeAudioFile]);

  /** Re-fetche des fichiers audio manquants après un COLLAGE inter-pistes :
   * les clips collés portent un fichier inconnu de la piste de destination
   * (le presse-papiers transporte les buffers déjà chargés, mais une copie
   * faite pendant l'affichage « chargement… » n'a rien à transporter). Les
   * buffers sont décodés puis rattachés aux clips qui en manquent — sans
   * toucher aux clips déjà bufferisés (fix 07/09 : cadre sans contenu). */
  const attachAudioBuffers = useCallback((files: string[]) => {
    const unique = [...new Set(files.filter(f => !!f))];
    if (unique.length === 0) return;
    void Promise.all(unique.map(async (f): Promise<[string, AudioBuffer | null]> => {
      const buffer = await decodeAudioFile(f);
      return [f, buffer];
    })).then(entries => {
      const byFile = new Map(entries);
      setAudioTracks(prev => attachBuffersByFile(prev, byFile));
    });
  }, [decodeAudioFile]);

  /** Applique un document grille complet à l'état du projet — partagé par la
   * restauration autosave et le Load serveur (les deux doivent restaurer
   * EXACTEMENT les mêmes champs). Le nom du projet est fourni par l'appelant
   * (autosave : projectName du doc ; Load : nom de la grille). */
  const applyGrilleDoc = (
    doc: GrilleEntry | GrilleDoc,
    projectNameValue: string | null,
    mode: AudioTracksLoadMode = 'load',
  ) => {
    // Les instruments/paramètres sauvegardés ont priorité sur l'auto-config
    suppressAutoConfigRef.current = true;
    // Parse AVANT de poser l'état : les accords font partie du MÊME batch
    // React que le reste → le pré-remplissage des pistes ne tourne qu'UNE
    // fois, avec les bons accords. (Avant : setTimeout 50 ms → la
    // régénération partait avec les ANCIENS accords puis se re-déclenchait
    // avec les bons, à chaque fois avec un NOUVEAU seed → les pistes seed
    // « changeaient toutes seules » après le chargement, impression de
    // devoir réactualiser la page.)
    let parsedChords: ChordData[] = [];
    try { parsedChords = parseGrille(doc.input ?? '', doc.tempo || 120).chords; } catch { /* grille invalide : on la garde vide */ }
    setInput(doc.input ?? ''); setTempo(doc.tempo ?? 120); setSig(doc.sig ?? '4/4');
    setChords(parsedChords);
    setPianoNotes(doc.pianoNotes ?? {});
    // Banques par piste du fichier (A) — absentes = aucune (FluidSynth GM).
    setRenderInstruments((doc as { renderInstruments?: Record<number, import('../lib/browserSynth').RenderInstrument> }).renderInstruments ?? {});
    // Blocs MIDI : champ optionnel — absent = blocs dérivés du contenu à
    // l'affichage (aucune migration pour les projets antérieurs).
    setMidiBlocks(midiBlocksFromDoc((doc as GrilleDoc).midiBlocks, 100000));
    // Marques d'édition : restaurées telles quelles — sinon le pré-remplissage
    // regarnissait les mesures volontairement vidées après un F5.
    {
      const eb = (doc as GrilleDoc).editedBars;
      if (eb && typeof eb === 'object') {
        editedBarsRef.current = new Map(
          Object.entries(eb).map(([ch, bars]) => [Number(ch), new Set((bars as number[]) ?? [])]),
        );
      } else if (mode === 'load') {
        editedBarsRef.current = new Map();
      }
      const ec = (doc as GrilleDoc).editedChannels;
      if (Array.isArray(ec)) {
        editedChannelsRef.current = new Set(ec.map(Number));
      } else if (mode === 'load') {
        editedChannelsRef.current = new Set();
      }
    }
    setAutomation(automationFromDoc((doc as GrilleDoc).automation, 100000));
    setFolders(normalizeFolders((doc as GrilleDoc).folders));
    // Pistes audio : les lanes sont posées immédiatement, les buffers audio
    // sont fetchés + décodés en arrière-plan (hydratation asynchrone).
    // ⚠️ RÈGLE (22/11/2026) : CHARGER un projet REMPLACE les pistes audio,
    // même si le document n'a pas de champ `audioTracks` (grille antérieure
    // au v3) — sinon une piste restée en mémoire s'injectait dans le projet
    // chargé. Seule une mise à jour de SESSION du même projet (`mode
    // 'session'`) peut conserver les prises locales.
    if (audioTracksOnLoadAction(Array.isArray((doc as GrilleDoc).audioTracks), mode) === 'replace') {
      hydrateAudioTracks(audioTracksFromDoc(doc as GrilleDoc));
    }
    // MANIFESTE DES PRISES : les projets antérieurs au champ `audioTakes`
    // n'en ont pas → le bouton « Purger » restait désactivé (« la purge ne
    // fonctionne pas »). On l'amorce avec les WAV encore RÉFÉRENCÉS par les
    // clips (l'union, sans doublon).
    {
      const docTakes = (doc as GrilleDoc).audioTakes ?? [];
      const clipFiles = ((doc as GrilleDoc).audioTracks ?? [])
        .flatMap(t => (t.clips ?? []).map(c => c.file))
        .filter((f): f is string => typeof f === 'string' && f.length > 0);
      setAudioTakes(Array.from(new Set([...docTakes, ...clipFiles])));
    }
    // Les pistes de la grille REMPLACENT celles du projet courant (les
    // pistes orphelines de la session précédente sont retirées).
    // 🥁 MULTI-KIT — MIGRATION : l'ancien kit global (`drumKit`) du document
    // s'applique à CHAQUE piste de percussion qui n'a pas de kit propre
    // (rétro-compatibilité des grilles existantes).
    if (doc.tracks && doc.tracks.length > 0) {
      const loaded = doc.tracks.map(tr => ({
        ...tr,
        kit: tr.kit ?? ((tr.channel === 9 || tr.drums) ? (doc.drumKit ?? null) : null),
      }));
      applyLoadedTracks(loaded);
    }
    if (doc.drumKit) setDrumKitRev(r => r + 1);
    if (doc.pattern) setDrumPattern(doc.pattern);
    // Auto-config : le document fait foi (instruments/volumes), le preset du
    // style ne doit pas les réécrire après le chargement.
    autoConfigSkipPatternRef.current = doc.pattern ?? '';
    if (doc.groove) setGroove(doc.groove);
    if (doc.reggaeVars) setReggaeVars(clampReggae(doc.reggaeVars));
    if (doc.salsaVars) setSalsaVars(clampSalsa(doc.salsaVars));
    if (doc.jazzVars) setJazzVars(clampJazz(doc.jazzVars));
    if (doc.use432Hz !== undefined) setUse432(doc.use432Hz);
    if (doc.loopOn !== undefined) setLoopOn(doc.loopOn);
    if (doc.walkingBass !== undefined) setWalkingBass(doc.walkingBass);
    if (doc.diatonicExt !== undefined) setDiatonicExt(doc.diatonicExt);
    if (doc.volume !== undefined) setVolume(doc.volume);
    if (doc.locL !== undefined && doc.locR !== undefined) {
      setLocL(doc.locL); setLocR(doc.locR);
    }
    if (doc.sampleLoop) applySampleLoop(doc.sampleLoop, doc.sig ?? '', doc.tempo ?? 120);
    // 🚩 Piste Repères : repères enregistrés (les repères de structure sont
    // régénérés par l'effet de synchronisation après le chargement).
    setMarkers(markersFromDoc((doc as GrilleDoc).markers));
    setProjectName(projectNameValue);
  };
  /** Version courante de `applyGrilleDoc` — les effets de MONTAGE
   *  (restauration d'autosave, session distante) l'appellent via ce ref pour
   *  ne pas dépendre d'une fonction recréée à chaque rendu. */
  const applyGrilleDocRef = useRef(applyGrilleDoc);
  applyGrilleDocRef.current = applyGrilleDoc;

  /** Convertit les notes des piano rolls au format backend (custom_notes) —
   * partagé par la lecture Navig, l'export de section, le MIDI et le bounce. */
  const pianoNotesToCustom = (notes: Record<number, PianoNote[]>) =>
    Object.entries(notes).flatMap(([ch, chNotes]) =>
      // TRIM NON DESTRUCTIF (Option A, 30/10/2026) : les blocs d'un canal
      // forment une FENÊTRE de lecture — une note qui commence hors bloc ne
      // joue pas, une note qui dépasse est coupée à la borne. Le document
      // garde les notes intactes (rallonger le bloc les fait réentendre).
      clampNotesToBlocks(chNotes as PianoNote[], midiBlocksRef.current[ch] ?? []).map(n => ({
        channel: parseInt(ch),
        start_time: n.startTime,
        pitch: n.pitch,
        duration: n.duration,
        velocity: n.velocity,
      }))
    );

  /** Canaux en mode PianoRoll (ouverts/édités) — les autres canaux
   * continuent de jouer en mode classique. */
  const customChannelsOf = (notes: Record<number, PianoNote[]>) => Object.keys(notes).map(Number);

  useEffect(() => {
    const data = parseAutosave(localStorage.getItem(AUTOSAVE_KEY));
    if (!data) return;
    // ⚠️ NE PAS exiger data.input non vide : un projet mode Navig a une
    // grille vide (contenu dans les notes) — l'autosave doit se restaurer
    // quand même (bug « plus aucune persistance après F5 »).
    const projectName = typeof data.projectName === 'string' && data.projectName ? data.projectName : null;
    applyGrilleDocRef.current(data, projectName, 'session');
    setLastAutosaveAt(data.savedAt ? new Date(data.savedAt).getTime() : Date.now());
    setStatus('♻️ Session restaurée (sauvegarde automatique locale)');
    setStatusColor('text-green-400');
  }, []);

  // ── AUTO-SAUVEGARDE locale : debounce après chaque changement d'état ──
  // Toute modification (grille, tempo, pistes, notes, réglages, volume,
  // locators, nom du projet) est écrite dans localStorage quelques
  // centaines de ms après le dernier changement.
  // ⚠️ Le payload est sérialisé et placé dans le ref IMMÉDIATEMENT (pas dans
  // le timeout) : le flush beforeunload écrit ainsi le DERNIER état connu,
  // même si l'écriture debounce n'a pas encore eu lieu (bug « F5 dans les
  // 800 ms après une modification → modification perdue »).
  useEffect(() => {
    const payload = JSON.stringify(buildGrilleDoc(
      {
        input, tempo, sig, tracks, pattern: drumPattern, groove, use432, loopOn,
        walkingBass, sampleLoop, projectName, volume, locL, locR, pianoNotes,
      diatonicExt,
        audioTracks: audioTracks.map(audioTrackToDoc),
        ...(audioTakes.length > 0 ? { audioTakes } : {}),
        reggaeVars,
        salsaVars,
        jazzVars,
        drumKit: drumKit ?? undefined,
        markers: markersToDoc(markers),
        midiBlocks: midiBlocksToDoc(midiBlocks),
        automation: automationToDoc(automation),
        folders,
      },
      { savedAt: new Date().toISOString(), autosave: true, ...editedMarksDoc() },
    ));
    autosavePayloadRef.current = payload;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(AUTOSAVE_KEY, payload);
        setLastAutosaveAt(Date.now());
      } catch { /* localStorage plein/indisponible : on continue sans autosave */ }
    }, AUTOSAVE_DEBOUNCE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input, tempo, sig, tracks, pianoNotes, audioTracks, audioTakes, drumPattern, groove, use432, loopOn, walkingBass, sampleLoop, projectName, volume, locL, locR, markers, midiBlocks, automation, folders]);

  // ── FLUSH SYNCHRONE à la fermeture/actualisation : même si le debounce
  // n'a pas encore écrit, le dernier état connu est sauvegardé d'un coup. ──
  useEffect(() => {
    const handler = () => {
      try {
        const payload = autosavePayloadRef.current;
        if (payload) localStorage.setItem(AUTOSAVE_KEY, payload);
      } catch {}
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, []);

  // ── Sauvegarde serveur : chargement + migration localStorage ─────
  const refreshGrilles = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/grilles`);
      if (res.ok) setSavedGrilles(await res.json());
    } catch { /* serveur injoignable : on garde l'état courant */ }
  }, []);

  useEffect(() => {
    // La liste serveur est TOUJOURS rafraîchie au démarrage : la migration
    // localStorage ne le fait qu'une fois (grilles locales présentes) — sans
    // cela, après un F5 le modal Load affiche « Aucune grille » alors que le
    // serveur en a (bug « liste vide à chaque actualisation »).
    void refreshGrilles();
  }, [refreshGrilles]);

  useEffect(() => {
    // Migration unique : les anciennes grilles localStorage sont poussées
    // vers le serveur (format v3, contenu COMPLET : pistes, réglages, notes)
    // puis retirées du localStorage — mais UNIQUEMENT si toutes ont pu être
    // migrées. Une grille locale dont le nom sanitisé existe déjà côté
    // serveur ne doit JAMAIS être perdue : elle reste en local.
    const migrateLocalStorage = async () => {
      let local: GrilleEntry[];
      try { local = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); } catch { local = []; }
      if (local.length === 0) return;

      try {
        const res = await fetch(`${API_BASE}/grilles`);
        if (!res.ok) throw new Error('serveur indisponible');
        const remote: GrilleEntry[] = await res.json();
        setSavedGrilles(remote);

        const remoteFiles = new Set(remote.map(g => fileNameOf(g)));
        const { toMigrate, collisions } = planMigration(local, remoteFiles);
        for (const g of toMigrate) {
          // Contenu complet migré (tracks, pattern, 432 Hz, sample loop…) ;
          // les champs legacy v2 (drums/bass/arpeggios/…) sont convertis.
          const doc = legacyToV3({ ...g, type: 'chordJAVA-grille', version: 3 } as GrilleDoc);
          doc.input = g.input ?? '';
          doc.tempo = g.tempo ?? 120;
          doc.sig = g.sig ?? '4/4';
          doc.name = g.name;
          await fetch(`${API_BASE}/save`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...doc, savedAt: new Date().toISOString() }),
          });
        }
        if (toMigrate.length > 0 && collisions.length === 0) {
          // Tout a été migré : purge propre du localStorage.
          localStorage.removeItem(STORAGE_KEY);
          await refreshGrilles();
        } else if (collisions.length > 0) {
          // Migration partielle ou nulle : le localStorage est CONSERVÉ
          // (les collisions n'ont pas été migrées — jamais de perte).
          await refreshGrilles();
          const names = collisions.map(c => c.name).join(', ');
          setStatus(`⚠️ ${collisions.length} grille${collisions.length > 1 ? 's' : ''} locale${collisions.length > 1 ? 's' : ''} non migrée${collisions.length > 1 ? 's' : ''} — nom déjà présent sur le serveur : ${names} (contenu local conservé)`);
          setStatusColor('text-amber-400');
        }
      } catch {
        // Serveur injoignable : repli sur les grilles locales (lecture seule)
        if (local.length) setSavedGrilles(local);
      }
    };
    migrateLocalStorage();
  }, [refreshGrilles]);

  // ── Analyse de l'input ────────────────────────────────────────────
  const parseInput = () => {
    try {
      const grille = parseGrille(input, tempo);
      // `<TEMPO n>` dans le texte : la grille est la source de vérité → on
      // aligne le tempo de l'app sur celui qui est déclaré.
      if (grille.tempo !== tempo) setTempo(grille.tempo);
      // Ne pas re-déclencher le pré-remplissage si la grille est inchangée
      // (sinon : régénération avec un NOUVEAU seed → les pistes seed
      // changent toutes seules après un Load/Import — « il faut
      // réactualiser »).
      if (JSON.stringify(grille.chords) !== JSON.stringify(chords)) {
        setChords(grille.chords);
      }
      if (grille.chords.length > 0) {
        setLastChiffrage(grille.chords[grille.chords.length - 1].chiffrage);
      }
      // CARTE DES TEMPI : le moteur applique les changements de tempo du texte.
      engineRef.current?.setTempoMap(grille.tempoMap ?? []);
      setStatus(`✅ ${grille.chords.length} accords`);
      setStatusColor('text-green-400');
      setHighlighted(-1);
    } catch (e) {
      setStatus(`❌ ${e instanceof Error ? e.message : String(e)}`);
      setStatusColor('text-red-400');
    }
  };

  // ── Analyse automatique de l'input (debounce) ────────────────────
  // Plus besoin de cliquer « Analyser » : la grille est re-parsée
  // automatiquement 600 ms après la dernière modification de l'input
  // (et une fois au montage pour la grille par défaut).
  // ⚠️ `<TEMPO n>` : le tempo déclaré dans le texte PRIME (Eric, 23/10) —
  // parseInput() aligne `tempo` sur `grille.tempo`.
  const lastParsedInput = useRef('');
  useEffect(() => {
    if (input === lastParsedInput.current) return;
    const t = setTimeout(() => {
      lastParsedInput.current = input;
      parseInput();
    }, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input]);

  /** Réaction IMMÉDIATE au `<TEMPO n>` du texte (sans attendre le debounce) :
   *  dès que la balise change, le tempo de l'app suit — le tempo affiché, le
   *  métronome et la génération WAV/MIDI utilisent donc celui du TEXTE. */
  useEffect(() => {
    const m = /<\s*TEMPO\s*[:=]?\s*(\d{2,3}(?:[.,]\d{1,2})?)\s*>/i.exec(input);
    if (!m) return;
    const v = normalizeTempo(parseFloat(m[1].replace(',', '.')));
    if (v >= 20 && v <= 300 && v !== tempo) setTempo(v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input]);

  // ─── Play / Stop / Clear ────────────────────────────────────────


  // ── Pré-remplissage Navig : les pistes seed suivent la grille et les
  // paramètres de génération EN CONTINU (même en mode Live — plus besoin
  // d'actualiser la page pour que les accords ajoutés au piano soient pris
  // en compte au passage en Navig). Les pistes déjà remplies (éditées OU
  // vidées par l'utilisateur) ne sont jamais touchées. Re-déclenché quand
  // la grille change, quand les canaux des pistes changent, et quand un
  // paramètre de GÉNÉRATION change (walking bass, PATTERN jazz/reggae,
  // groove, signature, tempo) — les pistes seed sont alors régénérées pour
  // que le nouveau réglage s'entende SANS avoir à cliquer.
  // ignoreMute : les canaux mutés sont générés quand même (le mute coupe le
  // son, pas l'affichage du contenu — sinon une piste mutée pendant une
  // génération garde l'ancien contenu à l'écran, bug « pistes non
  // rafraîchies »).
  const channelsKey = tracks.map(t => t.channel).join(',');
  // Clé de fraîcheur des pistes seed : la grille + TOUS les paramètres de
  // génération. Le pré-remplissage est à jour si la clé n'a pas changé
  // depuis le dernier fetch réussi.
  const prefillKeyRef = useRef('');
  /** Dernier pré-remplissage en vol : le Play l'attend pour ne jamais
   * jouer des notes seed périmées (« il faut actualiser la page »). */
  const prefillPromiseRef = useRef<Promise<void> | null>(null);
  /** Clé du pré-remplissage EN VOL (une seule requête à la fois pour une clé). */
  const prefillPendingKeyRef = useRef<string | null>(null);
  /** État du contrat de fraîcheur (cf. lib/prefill.ts) : pré-remplissage
   * relancé s'il est périmé, et TOUJOURS attendu avant de lire les notes. */
  const prefillRefs = useRef<PrefillRefs>({
    keyRef: prefillKeyRef,
    promiseRef: prefillPromiseRef,
    pendingKeyRef: prefillPendingKeyRef,
  }).current;
  /** Valeur FRAÎCHE de pianoNotes pour le Play (après l'attente du
   * pré-remplissage, la closure du useCallback serait périmée). */
  const pianoNotesRef = useRef(pianoNotes);
  pianoNotesRef.current = pianoNotes;

  /** Structure (balises + annotations `**`) du champ d'édition, positionnée
   * en beats — le générateur y place ses transitions (fill, crash, break,
   * shot…). SOURCE UNIQUE : TOUT envoi au serveur doit l'inclure (lecture,
   * pré-remplissage, export de section, play-along MIDI, bounce). */
  const structureOfInput = useCallback((): GrilleEvent[] => {
    try { return parseGrille(input, tempo).structure ?? []; } catch { return []; }
  }, [input, tempo]);

  /** 🚩 Durée totale du morceau (beats) — MÊME règle que le DAW : somme des
   *  durées des accords de la grille + fin des notes, minimum 4 mesures.
   *  ⚠️ L'arrondi ABSORBE le dépassement d'humanisation (drums/RIFF qui finissent
   *  une poussière après la dernière mesure) : sans ça, la piste REPÈRES
   *  s'étirait d'un temps de trop dès qu'il y a des notes générées (bug du
   *  20/09/2026, visible après un Play puis une actualisation). */
  const totalBeatsForMarkers = useMemo(() => {
    let sum = 0;
    for (const tok of input.split(/\s+/)) {
      const { base, repeat } = parseRepeat(tok);
      const m = base.match(/^(\d+):/);
      if (m) sum += (4 / parseInt(m[1], 10)) * repeat;
    }
    let lastNoteEnd = 0;
    for (const list of Object.values(pianoNotes)) {
      for (const n of list) lastNoteEnd = Math.max(lastNoteEnd, n.startTime + n.duration);
    }
    return markerTotalBeats(sum, lastNoteEnd);
  }, [input, pianoNotes]);

  /** 🔒 MESURES VERROUILLÉES (état DÉRIVÉ, pour l'affichage du badge) : les
   *  marques d'édition persistent quand la grille RÉTRÉCIT, on ne montre donc
   *  jamais de mesures au-delà de la fin du morceau (revue C2). Défini APRÈS
   *  `totalBeatsForMarkers` (TS : pas d'usage avant déclaration). */
  useEffect(() => {
    const bpb = beatsPerBarFromSig(sig);
    const totalBars = totalBeatsForMarkers > 0
      ? Math.ceil(totalBeatsForMarkers / bpb)
      : Number.POSITIVE_INFINITY;
    const next: Record<number, number[]> = {};
    for (const t of tracks) {
      const bars = lockedBarsOf(
        pianoNotes[t.channel] ?? [],
        editedBarsRef.current.get(t.channel) ?? new Set<number>(),
        bpb,
      ).filter(b => b < totalBars);
      if (bars.length > 0) next[t.channel] = bars;
    }
    setLockedBars(next);
  }, [pianoNotes, sig, tracks, totalBeatsForMarkers]);

  /** 🚩 REPÈRES DE STRUCTURE : dès que la STRUCTURE du morceau change, les
   *  intervalles des balises (`<Intro>`, `<Couplet>`…) sont (re)créés —
   *  l'utilisateur en dispose AVANT même d'en créer lui-même. Ses propres
   *  repères (créés ou édités à la main) ne sont jamais écrasés. */
  const structureSig = useMemo(
    () => JSON.stringify(structureOfInput().filter(e => e.tag).map(e => [e.beat, e.tag])),
    [structureOfInput],
  );
  useEffect(() => {
    setMarkers(prev => syncMarkers(prev, structureOfInput(), totalBeatsForMarkers));
  }, [structureSig, totalBeatsForMarkers, structureOfInput]);

  /** Signature COMPLÈTE de la structure (balises ET annotations) — sert aux
   *  effets qui doivent réagir aux ANNOTATIONS `**`/`<…>` (ex. création de la
   *  piste Nappes par `<NAPPES>`, absent de `structureSig` qui ne garde que
   *  les tags de section). */
  const structureAllSig = useMemo(() => JSON.stringify(structureOfInput()), [structureOfInput]);

  /** 🎻 PISTE NAPPES — la balise `<NAPPES>` demande des nappes tenues
   *  (violons GM 48, ou Pad 2 (warm) GM 89 via `<NAPPES PAD>`). Elle IMPOSE
   *  l'INSTRUMENT de la piste Nappes (canal 3) : si la piste manque, elle est
   *  CRÉÉE (visible/éditable, MUETTE — la balise l'ACTIVE sur sa plage) ; si
   *  elle existe, son PROGRAMME est remplacé par celui demandé (violons / Pad). */
  useEffect(() => {
    const prog = nappesProgramFromStructure(structureOfInput());
    if (prog === null) return;
    const existing = tracks.find(t => t.channel === 3);
    if (existing) {
      // La balise PROVOQUE le changement d'instrument de la piste Nappes.
      if (existing.program !== prog) {
        setLocalTracks(prev => prev.map(t => (t.channel === 3 ? { ...t, program: prog } : t)));
        engineRef.current?.setTrack(3, { program: prog });
        setStatus(`🎻 Balise <NAPPES> : instrument de la piste Nappes → ${nappesSoundLabel(prog)}`);
        setStatusColor('text-purple-300');
      }
      return;
    }
    const t = createTrack(3, { label: 'Nappes', program: prog, volume: 60, mute: true });
    setLocalTracks(prev => (prev.some(x => x.channel === 3) ? prev : [...prev, t]));
    engineRef.current?.addTrack(t);
    setStatus(`🎻 Piste « Nappes » créée (balise <NAPPES>) — son tenu ${nappesSoundLabel(prog)}`);
    setStatusColor('text-purple-300');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structureAllSig, tracks]);
  /** 🎺 STYLES LOCAUX — `<REGGAE>`, `<REGGAE DRUMS>`, `<JAZZ BASSE>`… :
   *  crée les pistes MANQUANTES (drums, basse, ou tous les instruments du
   *  style) pour que la génération soit visible et jouée. Les pistes
   *  existantes ne sont jamais modifiées. */
  useEffect(() => {
    const structure = structureOfInput();
    const tags = styleTagsFromStructure(structure);
    const missingStyle = missingStyleTracks(tags, tracks);
    // Isolations (<BASS ONLY>, <NAPPES ONLY>…) : créer la piste visée.
    const have = new Set([...tracks.map(t => t.channel), ...missingStyle.map(t => t.channel)]);
    const missing = [
      ...missingStyle,
      ...missingOnlyTracks(structure, [...tracks, ...missingStyle]).filter(t => !have.has(t.channel)),
    ];
    if (missing.length === 0) return;
    setLocalTracks(prev => {
      const add = missing.filter(m => !prev.some(t => t.channel === m.channel));
      return add.length > 0 ? [...prev, ...add] : prev;
    });
    for (const t of missing) engineRef.current?.addTrack(t);
    setStatus(`🎼 Balise de style : piste(s) créée(s) — ${missing.map(t => t.label).join(', ')}`);
    setStatusColor('text-cyan-300');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structureAllSig, tracks]);


  /** Clé de fraîcheur pour `chordsFor` — UNE SEULE définition, partagée par
   *  le pré-remplissage, l'effet et la lecture (cf. lib/prefill.ts). Ajouter
   *  un réglage de génération sans l'ajouter ici casserait le contrat : un
   *  test le vérifie (prefill.test.ts). */
  /** Carte des tempi du TEXTE (source de vérité) — sert de clé de cache. */
  const tempoMapOfInput = useCallback(() => {
    try { return parseGrille(input, tempo).tempoMap ?? []; } catch { return []; }
  }, [input, tempo]);

  /** Contexte des courbes de VOLUME pour les mixages HORS-LIGNE (exports
   *  WAV/MP3) : document d'automation complet + tempo + carte de tempo.
   *  Passé explicitement car `_audioAuto` n'est à jour qu'après une lecture. */
  const audioAutoCtx = useCallback(() => ({
    automation: automationToDoc(automation) as Record<string, unknown>,
    tempo,
    map: tempoMapOfInput(),
  }), [automation, tempo, tempoMapOfInput]);

  const prefillKeyFor = useCallback((chordsFor: ChordData[]) => prefillFreshnessKey({
    chords: chordsFor, tempo, walkingBass, drumPattern, groove, sig,
    channelsKey, structure: structureOfInput(), reggae: reggaeVars, salsa: salsaVars, jazz: jazzVars, tonality,
    tempoMap: tempoMapOfInput(),
    automation: JSON.stringify(automationToDoc(automation)),
  }), [tempo, walkingBass, drumPattern, groove, sig, channelsKey, structureOfInput, reggaeVars, salsaVars, jazzVars, tonality, tempoMapOfInput, automation]);

  /** Régénère les pistes seed pour `chordsFor` (une note par temps, idem
   * render-notes). Retourne tôt si la clé de fraîcheur est inchangée. */
  const prefillChords = useCallback(async (chordsFor: ChordData[]) => {
    const structure = structureOfInput();
    const key = prefillKeyFor(chordsFor);
    if (key === prefillKeyRef.current) return;
    const engine = await getEngine();
    // L'engine doit connaître les paramètres de génération courants AVANT
    // de demander les notes.
    engine.setWalking(walkingBass);
    engine.setPattern(drumPattern);
    engine.setGroove(groove);
    engine.setSig(sig);
    // La carte de tempi doit être posée AVANT le rendu des notes (sinon le
    // pré-remplissage — donc le cache joué/exporté — ignore les changements).
    engine.setTempoMap(tempoMapOfInput());
    const fetched = await engine.getPianoNotes({ titre: 'Session', tempo, chords: chordsFor, structure }, { ignoreMute: true });
    if (!fetched) return;
    setPianoNotes(prev => {
      const next = { ...prev };
      let changed = false;
      const bpb = beatsPerBarFromSig(sig);
      for (const t of tracks) {
        const ch = t.channel;
        // Piste ENTIÈREMENT possédée par l'utilisateur (vidée, dupliquée)
        // → jamais régénérée.
        if (editedChannelsRef.current.has(ch)) continue;
        const existing = next[ch] ?? [];
        const chNotes = fetched
          .filter(n => n.channel === ch)
          .map((n, i) => ({
            id: `seed-${ch}-${i}`,
            startTime: n.start_time,
            pitch: n.pitch,
            duration: n.duration,
            velocity: n.velocity,
          }));
        // Règle Eric (10/09/2026) : le générateur remplit toutes les mesures
        // SAUF celles qui sont « propriété utilisateur » — celles qui
        // contiennent des notes écrites par l'utilisateur OU qu'il a vidées
        // volontairement (mesures marquées). Les notes utilisateur sont
        // conservées telles quelles ; les notes seed sont régénérées autour.
        // ⚠️ MÊME POUR VIDER une piste dont la génération ne produit plus
        // rien (ex. JAZZ : Lead/Accent vierges) : sinon les pistes jazz
        // garderaient l'ancien contenu affiché (muet, trompeur).
        const owned = ownedBars(existing, editedBarsRef.current.get(ch) ?? new Set(), bpb);
        const merged = mergeSeedNotes(existing, chNotes, owned, bpb);
        if (!sameNotes(existing, merged)) {
          next[ch] = merged;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    prefillKeyRef.current = key;
  }, [getEngine, tempo, walkingBass, drumPattern, groove, sig, tracks, structureOfInput, prefillKeyFor, tempoMapOfInput]);

  // Effet : pré-remplissage à chaque changement de grille/paramètres — dans
  // TOUS les modes (Live compris), pour que les pistes seed soient toujours
  // prêtes quand on passe en Navig ou qu'on lance une lecture.
  useEffect(() => {
    if (chords.length === 0) return;
    void ensurePrefillFresh(prefillKeyFor(chords), prefillRefs, () => prefillChords(chords));
  }, [chords, prefillChords, prefillKeyFor, prefillRefs]);

  /** « ♻ Régénérer ces mesures » : libère les mesures verrouillées d'une piste
   *  (marques d'édition + notes utilisateur qui s'y trouvent) puis relance le
   *  pré-remplissage — le générateur remplit à nouveau ces mesures.
   *  ⚠️ Défini APRÈS `prefillChords` (TS : pas d'usage avant déclaration). */
  const handleRegenerateBars = useCallback((channel: number) => {
    const bpb = beatsPerBarFromSig(sig);
    const marked = editedBarsRef.current.get(channel) ?? new Set<number>();
    const bars = lockedBars[channel] ?? [];
    if (bars.length === 0) return;
    const label = tracks.find(t => t.channel === channel)?.label ?? `Piste ${channel}`;
    const ok = window.confirm(
      `Régénérer ${bars.length} mesure(s) verrouillée(s) de « ${label} » ?\n\n`
      + `Mesures : ${bars.map(b => b + 1).join(', ')}\n\n`
      + 'Les notes que tu y avais écrites seront remplacées par la génération.',
    );
    if (!ok) return;
    // Libération : plus de marque d'édition, plus de note utilisateur sur ces
    // mesures, et la piste redevient régénérable en entier.
    const nextMarked = new Set(marked);
    for (const b of bars) nextMarked.delete(b);
    if (nextMarked.size === 0) editedBarsRef.current.delete(channel);
    else editedBarsRef.current.set(channel, nextMarked);
    editedChannelsRef.current.delete(channel);
    setPianoNotes(prev => ({
      ...prev,
      [channel]: releaseBars(prev[channel] ?? [], bars, bpb),
    }));
    // Force un nouveau pré-remplissage : on invalide la clé PUIS on repasse par
    // le CONTRAT de fraîcheur (keyRef + pendingKeyRef + promiseRef) — sinon un
    // play() démarré pendant la requête en lancerait une SECONDE en parallèle
    // (revue indépendante A1, 15/10/2026).
    prefillKeyRef.current = '';
    void ensurePrefillFresh(prefillKeyFor(chords), prefillRefs, () => prefillChords(chords));
  }, [sig, tracks, chords, prefillChords, prefillKeyFor, prefillRefs, lockedBars]);

  /** ▶ Jouer du modal détail : GÉNÈRE la capsule entière UNE SEULE FOIS
   *  (pas de boucle) — même algorithme que GraphChord (playChordLoop) : la
   *  séquence de la capsule (N occurrences identiques, ex. 4 rondes de Cm7)
   *  passe par le moteur de génération complet (lead, basse, nappes, drums,
   *  accent, percus, fills) dans le style contextuel, et la lecture
   *  s'arrête seule à la fin de la durée totale (demande Eric 08/09). */
  const playChordPreview = useCallback(async (chord: ChordData, beats?: number) => {
    const engine = await getEngine();
    if (!engine) return;

    // Lookups par CANAL (les index fixes tracks[i] se décale si une piste
    // est supprimée — pistes dynamiques).
    const tLead = tracks.find(t => t.channel === 0);
    const tBass = tracks.find(t => t.channel === 2);
    const tStr = tracks.find(t => t.channel === 3);
    const tDrums = tracks.find(t => t.channel === 9);
    engine.setTrack(0, { program: tLead?.program ?? 0, mute: tLead?.mute ?? true });
    engine.setWalking(walkingBass); engine.set432Hz(use432); engine.setVolume(volume);
    engine.setDrums(!(tDrums?.mute ?? true)); engine.setBass(!(tBass?.mute ?? true));
    engine.setArpeggios(!(tLead?.mute ?? true)); engine.setNappes(!(tStr?.mute ?? true));
    engine.setPattern(drumPattern); engine.setSig(sig);
    // Pas de surlignage : on n'illumine pas la grille derrière le modal.
    engine.onHighlight(() => {});

    // La capsule = `count` occurrences identiques (1 mesure = 4 temps en
    // 4/4) — la durée totale exacte du run, générée mesure par mesure pour
    // que le générateur-hôte déploie ses variations (fills, breath, appuis).
    const beatsTotal = beats && beats > 0 ? beats : 4 / chord.time;
    const count = Math.max(1, Math.round((beatsTotal * chord.time) / 4));
    const seqChords = Array.from({ length: count }, () => chord);
    const grille = { titre: 'Session', tempo, chords: seqChords };

    setPlaying(true);
    setStatus('▶ Génération...'); setStatusColor('text-green-400');

    engine.playGrille(grille, false).then(() => {
      setPlaying(false);
      if (engineRef.current && !engineRef.current.isPlaying) {
        setStatus('✅ Capsule jouée'); setStatusColor('text-gray-400');
      }
    }).catch((e) => {
      setPlaying(false);
      setStatus(`❌ Erreur: ${e.message}`); setStatusColor('text-red-400');
    });
  }, [tempo, volume, tracks, use432, drumPattern, sig, getEngine, walkingBass]);

  /** Pré-écoute GraphChord : survol > 4 s sur un accord → joué EN BOUCLE
   *  avec toute l'instrumentation, dans le style contextuel (moteur MIDI).
   *  Ne touche ni à l'état de lecture ni au highlight — c'est une écoute
   *  ponctuelle ; `stopGraphPreview` coupe la boucle quand le survol cesse. */
  const previewGraphChord = useCallback(async (label: string, measures = 4) => {
    const engine = await getEngine();
    if (!engine) return;
    // Contextualisation : on resynchronise l'engine avec l'état courant
    // (pistes, groove, signature, walking, volume) avant l'envoi.
    const tLead = tracks.find(t => t.channel === 0);
    const tBass = tracks.find(t => t.channel === 2);
    const tStr = tracks.find(t => t.channel === 3);
    const tDrums = tracks.find(t => t.channel === 9);
    engine.setTrack(0, { program: tLead?.program ?? 0, mute: tLead?.mute ?? true });
    engine.setWalking(walkingBass); engine.set432Hz(use432); engine.setVolume(volume);
    engine.setDrums(!(tDrums?.mute ?? true)); engine.setBass(!(tBass?.mute ?? true));
    engine.setArpeggios(!(tLead?.mute ?? true)); engine.setNappes(!(tStr?.mute ?? true));
    engine.setPattern(drumPattern); engine.setSig(sig);
    try {
      const c = parseChord(label);
      await engine.playChordLoop(c, measures);
    } catch (e) {
      console.warn('Pré-écoute GraphChord :', e);
    }
  }, [volume, tracks, use432, drumPattern, sig, getEngine, walkingBass]);

  /** Coupe la pré-écoute GraphChord (le survol s'est terminé). */
  const stopGraphPreview = useCallback(async () => {
    const engine = await getEngine();
    engine?.stop();
  }, [getEngine]);

  const play = useCallback(async (startAtBeats = 0, renderer?: Renderer, prepareOnly = false) => {
    const engine = await getEngine();
    if (!engine) return;
    // CARTE DES TEMPI : TOUJOURS resynchronisée avant de jouer (le parse
    // débounce peut être en retard sur la frappe) — sinon le moteur reçoit
    // une carte VIDE et joue tout au tempo unique (bug constaté 23/10).
    try { engine.setTempoMap(parseGrille(input, tempo).tempoMap ?? []); } catch { /* grille invalide */ }
    // P2 (télémétrie) : la modale ne se rouvre PLUS au départ — 157 fermetures
    // en 6 jours. Elle reste accessible par le bouton dédié.

    let chordsToPlay = chords;
    // Re-parser systématiquement si l'input a changé depuis le dernier
    // parse (debounce ou clic Play avant la fin du délai)
    if (input !== lastParsedInput.current) {
      lastParsedInput.current = input;
      try {
        const grille = parseGrille(input, tempo);
        chordsToPlay = grille.chords;
        setChords(grille.chords);
      } catch {}
    }

    // Les pistes seed doivent refléter la grille et les réglages COURANTS
    // avant la lecture : si un pré-remplissage est en vol, on l'attend ; si
    // la clé de fraîcheur a changé (ex. accords ajoutés en mode Live), on le
    // déclenche — sinon la lecture jouerait les notes d'avant (« il faut
    // actualiser la page »).
    // Structure (balises + annotations `**`) : transmise au pré-remplissage
    // ET à la lecture, sinon les annotations restent sans effet à l'écoute.
    const structure = structureOfInput();
    if (chordsToPlay.length > 0) {
      // Contrat de fraîcheur (lib/prefill.ts) : pré-remplissage relancé s'il
      // est périmé, et TOUJOURS attendu — sinon la lecture joue les notes
      // d'AVANT (« il faut actualiser la page », BUG2 du 26/08).
      try {
        await ensurePrefillFresh(prefillKeyFor(chordsToPlay), prefillRefs,
                                 () => prefillChords(chordsToPlay));
      } catch { /* jamais bloquant : on joue avec les notes disponibles */ }
    }

    // Convertir les pianoNotes (FRAÎCHES après l'attente du pré-remplissage)
    // en customNotes pour le backend (calculé AVANT le garde-fou : la
    // lecture Navig doit marcher avec des notes même si la grille Live est
    // vide).
    const customNotes = pianoNotesToCustom(notesWithMutes(pianoNotesRef.current, midiBlocksRef.current));
    // Rien à jouer : alerte UNIQUEMENT si la grille ET les notes sont vides.
    if (!hasPlayableContent(chordsToPlay.length, customNotes.length)) {
      setStatus('❌ Rien à jouer — entre des accords (Live) ou des notes (Navig)');
      setStatusColor('text-red-400');
      return;
    }

    // Lookups par CANAL (les index fixes tracks[i] se décale si une piste
    // est supprimée — pistes dynamiques).
    const tLead = tracks.find(t => t.channel === 0);
    const tBass = tracks.find(t => t.channel === 2);
    const tStr = tracks.find(t => t.channel === 3);
    const tDrums = tracks.find(t => t.channel === 9);
    engine.setTrack(0, { program: tLead?.program ?? 0, mute: tLead?.mute ?? true });
    engine.setWalking(walkingBass); engine.set432Hz(use432); engine.setVolume(volume);
    engine.setDrums(!(tDrums?.mute ?? true)); engine.setBass(!(tBass?.mute ?? true));
    engine.setArpeggios(!(tLead?.mute ?? true)); engine.setNappes(!(tStr?.mute ?? true));
    engine.setPattern(drumPattern); engine.setSig(sig);
    engine.onHighlight(() => { /* la tête de lecture fait foi */ });

    if (!prepareOnly) {
      setPlaying(true);
      setStatus('▶ Lecture...'); setStatusColor('text-green-400');
    }

    // Canaux en mode PianoRoll (ouverts/édités) — les autres canaux
    // continuent de jouer en mode classique
    const customChannels = customChannelsOf(pianoNotesRef.current);

    const grille = { titre: 'Session', tempo, chords: chordsToPlay, structure };
    // En mode Navig (rendu WAV), le WAV sera disponible à l'extraction
    if (browserAudio && !prepareOnly) setHasWav(true);

    // 🔊 SON SUR LE SERVEUR (multi-poste) : rendu puis lecture sur le PC.
    // Aucun son local. Si le serveur ne répond pas, on retombe sur la lecture
    // locale ci-dessous — jamais de silence surprise.
    const hasAudioClips = audioTracks.some(t => !t.mute && (t.clips ?? []).length > 0);
    if (serverAudio && !prepareOnly) {
      // ⚠️ MODE SERVEUR EXCLUSIF : aucun repli sur le moteur du navigateur.
      // Un repli silencieux faisait sortir le son du Mac de façon imprévisible.
      if (hasAudioClips) {
        setStatus('🔊 Mode serveur : pistes audio non lues (MIDI uniquement)');
        setStatusColor('text-amber-400');
      }
      // Coupe toute lecture locale résiduelle avant de lancer le serveur.
      try { engine.stop(); } catch { /* ignore */ }
      const srvBody = {
        sequence: chordsToPlay.map(c => ({ notes: chordToNoteNames(c), beats: 4.0 / c.time })),
        tempo, sig,
        pattern: drumPattern, walking: walkingBass, diatonic_ext: diatonicExt,
        use432, groove,
        ...(structure.length > 0 ? { structure } : {}),
        reggae: reggaeVars, salsa: salsaVars, jazz: jazzVars,
        ...(tonality ? { tonality } : {}),
        kits: kitsFromTracks(),
        master_vol: volume,
        tracks: tracksToApi(tracks, { banks: true }),
        ...(deriveRenderEngine(renderInstruments) ? { engine: deriveRenderEngine(renderInstruments) } : {}),
        ...(Object.keys(renderInstruments).length > 0 ? { instruments: renderInstruments } : {}),
        // Pistes audio (prises navigateur) → mixées par le serveur.
        audio_clips: audioTracks.flatMap(t => t.mute ? [] : (t.clips ?? [])
          .filter(c => !!c.file)
          .map(c => ({
            file: c.file,
            start_sec: startSecFromBeats(c.startBeat, tempo),
            src_start_sec: c.srcStartSec ?? 0,
            duration_sec: clipDurationSec(c),
            volume: t.volume ?? 1,
            pan: t.pan ?? 0,
          }))),
        ...(customNotes.length > 0 ? { custom_notes: customNotes } : {}),
        ...(customChannels.length > 0 ? { custom_channels: customChannels } : {}),
        automation: automationToDoc(automation),
      };
      try {
        const r = await fetch(`${API_BASE}/render-wav`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(srvBody),
        });
        if (!r.ok) throw new Error(`rendu ${r.status}`);
        const wav = await r.blob();
        const r2 = await fetch(`${API_BASE}/server-play`, {
          method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: wav,
        });
        if (!r2.ok) throw new Error(`lecture serveur ${r2.status}`);
        setPlaying(true);
        setStatus('▶ Lecture sur le serveur'); setStatusColor('text-green-400');
        return;
      } catch {
        setPlaying(false);
        setStatus('❌ Lecture serveur impossible — aucun son local (mode serveur)');
        setStatusColor('text-red-400');
        return;
      }
    }

    if (prepareOnly) {
      // PRÉPARATION SEULE : rendu mis en cache, AUCUN son, aucune tête de
      // lecture (voir engine.prepareNavig) — le démarrage suivant est immédiat.
      await engine.prepareNavig(
        grille, loopOn,
        customNotes.length > 0 ? customNotes : undefined,
        customChannels.length > 0 ? customChannels : undefined,
        locR > locL ? { start: locL, end: locR } : undefined,
        startAtBeats, renderer,
        automationToDoc(automation),
      );
      return;
    }
    engine.playGrille(grille, loopOn, customNotes.length > 0 ? customNotes : undefined, customChannels.length > 0 ? customChannels : undefined,
      locR > locL ? { start: locL, end: locR } : undefined, startAtBeats, renderer, automationToDoc(automation)).then(() => {
      setPlaying(false); setHighlighted(-1);
      setStatus('✅ Lecture terminée'); setStatusColor('text-green-400');
    }).catch((e) => {
      setPlaying(false);
      setStatus(`❌ Erreur: ${e.message}`); setStatusColor('text-red-400');
    });
  }, [chords, tempo, volume, tracks, use432, drumPattern, sig, getEngine, loopOn, input, browserAudio, locL, locR, prefillChords, prefillKeyFor, prefillRefs, groove, structureOfInput, serverAudio, audioTracks, automation, diatonicExt, jazzVars, salsaVars, reggaeVars, tonality, walkingBass, kitsFromTracks]);

  // ── INVALIDATION DU CACHE AUDIO quand les courbes changent ──────────────
  // Le rendu WAV est mémorisé (prepare) et n'était re-déclenché que par un
  // changement de notes : une courbe pitch/volume restait donc INAUDIBLE
  // jusqu'à la prochaine édition de note. On re-prépare (sans jouer) après
  // un court debounce pour couvrir le glisser d'un point.
  const playRef = useRef(play);
  playRef.current = play;

  // ── CLÉ DE FRAÎCHEUR DU RENDU AUDIO ─────────────────────────────────────
  // Tout ce qui change le SON sans changer les notes doit invalider le buffer
  // préparé, sinon le réglage reste inaudible jusqu'à la prochaine édition de
  // note (même classe de bug que l'automatisation).
  // Signature du CONTENU joué : notes (pitch/début/durée/vélocité) et blocs
  // MIDI (fenêtres + mutes). Sans elle, éditer un bloc pendant la lecture ne
  // changeait RIEN au son (le rendu restait celui d'avant l'édition).
  const contentSig = useMemo(() => JSON.stringify({
    n: Object.entries(pianoNotes).map(([ch, ns]) => [
      ch,
      ns.map(n => [n.pitch, Math.round(n.startTime * 1000), Math.round(n.duration * 1000), n.velocity]),
    ]),
    b: midiBlocksToDoc(midiBlocks),
  }), [pianoNotes, midiBlocks]);

  const renderFreshnessKey = JSON.stringify({
    content: contentSig,
    automation: automationToDoc(automation),
    master: volume,
    use432,
    drumKit: drumKit ?? null,
    kit: kitTarget ?? null,
    tracks: tracks.map(t => ({
      c: t.channel, p: t.program, v: t.volume, mute: t.mute, solo: t.solo ?? null,
      drums: t.drums ?? false, tr: t.transpose ?? 0,
      bank: [t.bankMsb ?? null, t.bankLsb ?? null],
      fx: t.fx ?? null, kit: t.kit ?? null,
    })),
  });
  const renderKeyRef = useRef<string | null>(null);
  const playingRef = useRef(false);
  playingRef.current = typeof playing !== 'undefined' ? playing : false;
  const bouncingRef = useRef(false);
  bouncingRef.current = bouncing;
  useEffect(() => {
    if (renderKeyRef.current === null) { renderKeyRef.current = renderFreshnessKey; return; }
    if (renderFreshnessKey === renderKeyRef.current) return;
    renderKeyRef.current = renderFreshnessKey;
    // PENDANT la lecture : le son est un WAV déjà rendu — pour que l'édition
    // (bloc MIDI, note, réglage) soit VRAIMENT entendue, on re-rend puis on
    // reprend à la position courante. Debounce large : un glisser de note ou
    // de fader ne déclenche qu'une reprise, à la fin du geste.
    if (playingRef.current) {
      if (bouncingRef.current) return;
      const pos = getPlayheadPosition();
      const t = setTimeout(() => {
        setStatus('🎛 Modification appliquée — reprise à la position courante…');
        setStatusColor('text-sky-400');
        void playRef.current(pos, undefined, false);
      }, 800);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => { void playRef.current(0, undefined, true); }, 700);
    return () => clearTimeout(t);
  }, [renderFreshnessKey]);

  /** PRÉPARATION du play-along (rendu en cache, SANS lecture) : appelée avant
   * le décompte d'un enregistrement audio pour que la musique démarre PILE
   * après les 4 temps (le rendu FluidSynth de 1-3 s est fait AVANT). */
  const preparePlayAlong = useCallback(() => play(0, undefined, true), [play]);

  const stop = () => {
    if (serverAudio) { fetch(`${API_BASE}/server-stop`, { method: 'POST' }).catch(() => {}); }
    if (engineRef.current) engineRef.current.stop();
    setPlaying(false); setHighlighted(-1);
    setStatus('■ Arrêté'); setStatusColor('text-gray-400');
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps -- helper non mémoïsé, consommé par un handler (découpage de ChordApp à faire)
  const clear = () => { stop(); setChords([]); setHighlighted(-1); setStatus('Prêt'); setStatusColor('text-gray-400'); };

  // ─── Drag & Drop ────────────────────────────────────────────────

  // eslint-disable-next-line react-hooks/exhaustive-deps -- idem : helper non mémoïsé consommé par un handler
  const rebuildInputFromChords = (newChords: ChordData[]) => {
    // Reconstruction STRUCTURÉE (08/09) : les balises/commentaires/lignes du
    // champ d'édition sont préservées — la grille reste groupée après un
    // réordonnancement ou une suppression. Puis RÉ-INDENTATION (14/09) :
    // l'imbrication des balises est remise en forme pour la lisibilité.
    const newInput = reorganizeStructure(structuredInputFromChords(input, chords, newChords));
    setInput(newInput); setChords(newChords);
    if (newChords.length > 0) setLastChiffrage(newChords[newChords.length - 1].chiffrage);
    setStatus('🔀 Grille réordonnée'); setStatusColor('text-blue-400');
  };

  const handleDragStart = (idx: number) => setDragIdx(idx);
  const handleDragOver = (e: React.DragEvent) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; };
  const handleDrop = (targetIdx: number) => {
    if (dragIdx === null) { setDragIdx(null); return; }
    // La capsule glissée = un RUN entier (accords identiques fusionnés) :
    // le drop déplace toute la plage avant le run cible.
    const { start, end } = runBounds(chords, dragIdx);
    const newChords = moveRange(chords, start, end, targetIdx);
    setDragIdx(null);
    if (newChords === chords) return; // drop sans effet (sur le run lui-même)
    rebuildInputFromChords(newChords);
  };

  /** Supprime un RUN d'accords depuis la grille en capsules (Live ET Navig). */
  const handleDeleteRun = useCallback((indices: number[]) => {
    const gone = new Set(indices);
    const newChords = chords.filter((_, i) => !gone.has(i));
    if (newChords.length === 0) clear(); else rebuildInputFromChords(newChords);
  }, [chords, clear, rebuildInputFromChords]);

  // ─── Sauvegarder / Charger ─────────────────────────────────────

  /** Construit l'objet grille complet (format v3) — partagé save/export/autosave.
   * Inclut désormais volume + locators [L, R[ (restaurés au chargement/F5)
   * et la piste REPÈRES. */
  /** Marques d'édition utilisateur (mesures + pistes possédées) — écrites
   *  dans le document pour survivre à un rafraîchissement. */
  const editedMarksDoc = () => ({
    editedBars: Object.fromEntries(
      [...editedBarsRef.current.entries()]
        .filter(([, bars]) => bars.size > 0)
        .map(([ch, bars]) => [String(ch), [...bars].sort((a, b) => a - b)]),
    ),
    editedChannels: [...editedChannelsRef.current].sort((a, b) => a - b),
  });

  const buildGrilleObject = (extra: Record<string, unknown>) => buildGrilleDoc(
    {
      input, tempo, sig, tracks, pattern: drumPattern, groove, use432, loopOn,
      walkingBass, sampleLoop, projectName, volume, locL, locR, pianoNotes,
      diatonicExt,
      audioTracks: audioTracks.map(audioTrackToDoc),
      ...(audioTakes.length > 0 ? { audioTakes } : {}),
      reggaeVars,
      markers: markersToDoc(markers),
      midiBlocks: midiBlocksToDoc(midiBlocks),
      automation: automationToDoc(automation),
      folders,
    },
    {
      ...editedMarksDoc(),
      // A (23/11) : banques par piste exportées AVEC le projet (elles ne
      // vivaient que dans le preset de session → le player ne les voyait pas).
      ...(Object.keys(renderInstruments).length > 0 ? { renderInstruments } : {}),
      ...extra,
    },
  );

  const handleSave = async (saveName: string) => {
    const hasNotes = Object.values(pianoNotes).some(n => n.length > 0);
    // Mode Navig : l'input (grille texte) peut être vide — le contenu est
    // dans les notes des piano rolls (bug « sauvegarde impossible en Navig »).
    if (!saveName.trim() || !hasSaveableContent(input, hasNotes ? 1 : 0)) return;
    const name = saveName.trim();
    try {
      const res = await fetch(`${API_BASE}/save`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildGrilleObject({ name, savedAt: new Date().toISOString() })),
      });
      if (!res.ok) throw new Error('échec serveur');
      await refreshGrilles();
      setShowSaveModal(false);
      setProjectName(name);
      setStatus(`💾 Grille « ${name} » sauvegardée (fichier JSON)`); setStatusColor('text-green-400');
      sendSync('saved', { name });
      try {
        const sr = await fetch(`${API_BASE}/session/open`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name }),
        });
        if (sr.ok) {
          const sj = await sr.json();
          sessionRevRef.current = sj.revision;
          setSessionNotice(null);
        }
      } catch { /* sauvegarde locale OK même si la session n'est pas publiée */ }
    } catch {
      setStatus('❌ Sauvegarde impossible (serveur injoignable)'); setStatusColor('text-red-400');
    }
  };

  /** Recharge la session partagée courante (document serveur). */
  const reloadSession = async () => {
    try {
      const r = await fetch(`${API_BASE}/session`);
      const d = await r.json();
      if (d && !d.empty) {
        applyGrilleDoc(d.doc, d.name, 'session');
        sessionRevRef.current = d.revision;
        setSessionNotice(null);
        setSessionName(d.name);
        setStatus(`📡 Session « ${d.name} » rechargée`); setStatusColor('text-sky-400');
      }
    } catch {
      setStatus('❌ Session indisponible'); setStatusColor('text-red-400');
    }
  };

  /** Publie un DOCUMENT comme session courante (ouverture/import/save). */
  const publishSession = async (doc: unknown, name: string) => {
    try {
      const r = await fetch(`${API_BASE}/session/set`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, doc }),
      });
      if (r.ok) {
        const j = await r.json();
        sessionRevRef.current = j.revision;
        setSessionName(name);
        setSessionNotice(null);
      }
    } catch { /* publication non bloquante */ }
  };

  // ── Fiche « Postes connectés » : état envoyé au serveur ────────────
  useEffect(() => {
    setClientInfo({
      audio_mode: serverAudio ? 'server' : 'local',
      session: sessionName,
      revision: sessionRevRef.current,
      tempo,
      transport: playing ? 'playing' : 'idle',
      audio_tracks: audioTracks.filter(t => (t.clips ?? []).length > 0).length,
      volume,
    });
  }, [serverAudio, sessionName, tempo, playing, audioTracks, volume, automation]);

  // ── Actions ciblées reçues d'un autre poste ─────────────────────────
  useEffect(() => onSync((m) => {
    if (m.type !== 'client-action' || m.target !== syncOrigin()) return;
    const payload = (m.payload ?? {}) as { message?: string };
    switch (m.action) {
      case 'become-master':
        setServerAudio(false);
        setStatus('🔊 Ce poste est maître du son'); setStatusColor('text-emerald-400');
        break;
      case 'mute':
        setServerAudio(true);
        setStatus('🔇 Ce poste est muet (son sur le serveur)'); setStatusColor('text-amber-400');
        break;
      case 'reload-session':
        void reloadSession();
        break;
      case 'recenter':
        window.dispatchEvent(new CustomEvent('chordzic:recenter'));
        break;
      case 'toast':
        if (payload.message) { setStatus(`💬 ${payload.message}`); setStatusColor('text-sky-400'); }
        break;
      case 'disconnect':
        stopSync();
        setStatus('🔌 Déconnecté par un autre poste'); setStatusColor('text-red-400');
        break;
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- abonnement monté une seule fois (session partagée)
  }), []);

  // Au montage : rejoindre la session si le projet local est vide, sinon
  // proposer de la recharger (jamais d'écrasement silencieux).
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch(`${API_BASE}/session`);
        const d = await r.json();
        if (!alive || !d || d.empty) return;
        sessionRevRef.current = d.revision;
        setSessionName(d.name);
        const emptyLocal = !input.trim()
          && !Object.values(pianoNotes).some(n => n.length > 0)
          && audioTracks.length === 0;
        if (emptyLocal) {
          applyGrilleDoc(d.doc, d.name, 'session');
          setStatus(`📡 Session « ${d.name} » rejointe`); setStatusColor('text-sky-400');
        } else {
          setSessionNotice(d.name);
        }
      } catch { /* pas de session : comportement local inchangé */ }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Notification de session venue d'un autre poste.
  useEffect(() => onSync((m) => {
    if (m.type === 'session' && typeof m.name === 'string' && typeof m.revision === 'number') {
      if (m.revision <= sessionRevRef.current) return;
      sessionRevRef.current = m.revision;
      setSessionName(m.name);
      if (m.action === 'open') {
        // Ouverture explicite depuis un autre poste : on SUIT automatiquement.
        void (async () => {
          try {
            const r = await fetch(`${API_BASE}/session`);
            const d = await r.json();
            if (d && !d.empty) {
              applyGrilleDocRef.current(d.doc, d.name, 'session');
              setSessionNotice(null);
              setStatus(`📡 Projet « ${d.name} » ouvert depuis un autre poste`);
              setStatusColor('text-sky-400');
            }
          } catch { /* on garde le projet courant */ }
        })();
        return;
      }
      setSessionNotice(m.name);
      setStatus(`📡 Session « ${m.name} » mise à jour (autre poste)`); setStatusColor('text-sky-400');
    }
  }), []);

  const handleLoad = async (entry: GrilleEntry) => {
    // La liste des grilles est LÉGÈRE (métadonnées + aperçu tronqué, SANS le
    // contenu) : le document complet est chargé au clic via GET /grilles/<nom>.
    // ⚠️ Ne PAS se fier à `doc.input` : la liste renvoie `inputPreview`
    // (tronqué + « … ») — le charger ferait atterrir l'aperçu dans le champ
    // texte (bug). Une entrée COMPLÈTE (repli local / autosave) porte
    // pianoNotes ou tracks → utilisée telle quelle.
    let doc: GrilleEntry = entry;
    if (isLightEntry(doc) && entry.file) {
      try {
        const res = await fetch(`${API_BASE}/grilles/${encodeURIComponent(fileNameOf(entry))}`);
        if (res.ok) doc = await res.json();
      } catch { /* repli : on garde l'entrée (aperçu) */ }
    }
    // Même application que la restauration autosave (tous les champs :
    // grille, tempo, mesure, pistes, notes, réglages, volume, locators…).
    applyGrilleDoc(doc, doc.name || null);
    void publishSession(doc, doc.name || entry.name || 'session');
    setShowLoadModal(false);
    setStatus(`📂 Grille « ${doc.name} » chargée`); setStatusColor('text-blue-400');
  };

  const handleDeleteSave = async (id: string) => {
    try {
      // ⚠️ La liste renvoie `file` AVEC l'extension (« grille.json ») ; le
      // backend sanitise le nom du chemin (le point deviendrait « _ ») →
      // retirer l'extension AVANT l'appel, comme le GET (fileNameOf). Sans
      // ça, le DELETE cherchait « grille_json.json » → 404 → le fichier
      // restait (bug signalé par Eric 08/09 : « le fichier est toujours là »).
      const safe = id.replace(/\.json$/i, '');
      const res = await fetch(`${API_BASE}/grilles/${encodeURIComponent(safe)}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      await refreshGrilles();
      setStatus('🗑️ Grille supprimée'); setStatusColor('text-amber-300');
    } catch {
      setStatus('❌ Suppression impossible (serveur)'); setStatusColor('text-red-400');
    }
  };

  /** Ouvre le modal Load — la liste serveur est rafraîchie à chaque
   * ouverture (une grille sauvegardée depuis un autre onglet/serveur doit
   * apparaître immédiatement, et la liste n'est plus jamais vide). */
  const handleOpenLoad = () => {
    void refreshGrilles();
    setShowLoadModal(true);
  };

  // ─── PRESETS DE SESSION (chantier Eric 15/09/2026) ──────────────

  /** Session COURANTE → document de preset (kit par piste, instruments,
   * pattern, groove, walking, signature, 432 Hz, variabilité, FX, volume). */
  const currentSessionPreset = (name: string): SessionPreset => buildSessionPreset(
    { pattern: drumPattern, groove, walkingBass, sig, use432, volume, reggaeVars, salsaVars, jazzVars, tracks, renderInstruments },
    { name },
  );

  /** Rafraîchit la liste des presets enregistrés (serveur). */
  const refreshPresets = async () => {
    try {
      setPresets(await listPresetsApi());
    } catch {
      setPresetMsg('❌ Liste des presets indisponible (serveur injoignable)');
    }
  };

  const handleOpenPresets = () => {
    setPresetMsg(null);
    setShowPresets(true);
    void refreshPresets();
  };

  /** Applique un preset à la SESSION courante. Les paramètres de GÉNÉRATION
   * (pattern, groove, signature, walking, variabilité, pistes) sont posés
   * d'abord : le pré-remplissage réagit à ces states et régénère les pistes
   * seed dans le nouveau style (piège « il faut actualiser la page »).
   * La GRILLE et les NOTES ne sont jamais touchées ; les pistes absentes du
   * preset sont conservées (fusion par canal). */
  const applySessionPreset = (preset: SessionPreset) => {
    stop();
    if (preset.pattern) setDrumPattern(preset.pattern);
    if (preset.groove) setGroove(preset.groove);
    if (preset.sig) setSig(preset.sig);
    if (preset.walkingBass !== undefined) setWalkingBass(preset.walkingBass);
    if (preset.use432Hz !== undefined) {
      setUse432(preset.use432Hz);
      engineRef.current?.set432Hz(preset.use432Hz);
    }
    if (preset.volume !== undefined) {
      setVolume(preset.volume);
      engineRef.current?.setVolume(preset.volume);
    }
    if (preset.reggaeVars) setReggaeVars(clampReggae(preset.reggaeVars));
    if (preset.salsaVars) setSalsaVars(clampSalsa(preset.salsaVars));
    if (preset.jazzVars) setJazzVars(clampJazz(preset.jazzVars));
    if (preset.tracks && preset.tracks.length > 0) {
      // Les presets mémorisent l'instrument/volume/mute/kit — PAS le solo
      // (état de mixage transitoire) : l'application d'un preset REMET les
      // solos à zéro (sinon le projet resterait coupé sur une seule piste).
      applyLoadedTracks(mergePresetTracks(tracks, preset.tracks).map(t => ({ ...t, solo: false })));
    }
    // Même règle pour les pistes AUDIO (le solo est global MIDI + audio).
    setAudioTracks(prev => prev.some(t => t.solo) ? prev.map(t => ({ ...t, solo: false })) : prev);
    if (preset.renderInstruments) handleRenderInstrumentsChange(preset.renderInstruments);
    // Force le sampler navigateur à recharger les kits mémorisés.
    setDrumKitRev(r => r + 1);
    setPresetMsg(`✓ Preset « ${preset.name} » appliqué — pistes régénérées dans le style.`);
    setStatus(`🎛 Preset « ${preset.name} » appliqué`); setStatusColor('text-cyan-300');
  };

  /** Applique un preset SERVEUR (liste légère → chargement du document). */
  const handleApplyPresetEntry = async (entry: PresetEntry) => {
    setPresetBusy(true);
    setPresetMsg(null);
    try {
      const doc = await loadPresetApi(entry.file ?? entry.name);
      if (!doc) { setPresetMsg(`❌ Preset « ${entry.name} » illisible`); return; }
      applySessionPreset(doc);
    } catch {
      setPresetMsg('❌ Chargement du preset impossible (serveur)');
    } finally {
      setPresetBusy(false);
    }
  };

  /** Enregistre la session courante sous un nom (crée/écrase le preset). */
  const handleSavePresetAs = async (name: string) => {
    setPresetBusy(true);
    setPresetMsg(null);
    try {
      await savePresetApi(name, currentSessionPreset(name));
      await refreshPresets();
      setPresetMsg(`💾 Preset « ${name} » enregistré`);
      setStatus(`💾 Preset de session « ${name} » enregistré`); setStatusColor('text-green-400');
    } catch {
      setPresetMsg('❌ Enregistrement du preset impossible (serveur)');
    } finally {
      setPresetBusy(false);
    }
  };

  /** Supprime un preset enregistré (confirmation gérée par la modale). */
  const handleDeletePreset = async (file: string) => {
    setPresetBusy(true);
    setPresetMsg(null);
    try {
      await deletePresetApi(file);
      await refreshPresets();
      setPresetMsg('🗑️ Preset supprimé');
    } catch {
      setPresetMsg('❌ Suppression du preset impossible (serveur)');
    } finally {
      setPresetBusy(false);
    }
  };

  // ─── EXPORT MIDI (chantier Eric 15/09/2026) ─────────────

  /** Corps de rendu commun à l'export MIDI (même génération que la lecture). */
  const midiBody = () => {
    let chordsToExport = chords;
    if (input !== lastParsedInput.current) {
      lastParsedInput.current = input;
      try { chordsToExport = parseGrille(input, tempo).chords; } catch { /* grille conservée */ }
    }
    const customNotes = pianoNotesToCustom(notesWithMutes(pianoNotes, midiBlocks));
    const customChannels = customChannelsOf(pianoNotes);
    const structure = structureOfInput();
    const renderEngine = deriveRenderEngine(renderInstruments);
    return {
      sequence: chordsToExport.map(c => ({ notes: chordToNoteNames(c), beats: 4.0 / c.time })),
      tempo, sig,
      pattern: drumPattern, walking: walkingBass, diatonic_ext: diatonicExt, use432, groove,
      ...(structure.length > 0 ? { structure } : {}),
      reggae: reggaeVars, salsa: salsaVars, jazz: jazzVars, ...(tonality ? { tonality } : {}),
      kits: kitsFromTracks(),
      master_vol: volume,
      tracks: tracksToApi(tracks, { banks: true, solo: soloOn }),
      ...(customNotes.length > 0 ? { custom_notes: customNotes } : {}),
      ...(customChannels.length > 0 ? { custom_channels: customChannels } : {}),
      // A (23/11) : banques par piste rétablies (identité Play/export).
      ...(renderEngine ? { engine: renderEngine } : {}),
      ...(Object.keys(renderInstruments).length > 0 ? { instruments: renderInstruments } : {}),
      automation: automationToDoc(automation),
    };
  };

  const midiSongName = () => projectName ?? 'morceau';

  /** Export MULTI-PISTES (SMF format 1 : une piste MTrk nommée par piste). */
  const handleExportMidiAll = async () => {
    setMidiBusy(true);
    setMidiMsg(null);
    try {
      const { blob, filename } = await exportMidiApi(midiBody(), {
        includeMuted: midiIncludeMuted,
        filename: midiSongName(),
      });
      downloadBlob(blob, filename);
      setMidiMsg(`✓ ${filename} téléchargé (multi-pistes)`);
      setStatus('🎼 Export MIDI multi-pistes téléchargé'); setStatusColor('text-green-400');
    } catch (e) {
      setMidiMsg(`❌ ${(e as Error).message}`);
    } finally {
      setMidiBusy(false);
    }
  };

  /** Export d'UNE piste (format 0) — le mute de la piste n'empêche pas l'export. */
  const handleExportMidiTrack = async (channel: number) => {
    const label = tracks.find(t => t.channel === channel)?.label;
    setMidiBusy(true);
    setMidiMsg(null);
    try {
      const { blob, filename } = await exportMidiApi(midiBody(), {
        channel,
        includeMuted: true,
        filename: midiSongName(),
      });
      downloadBlob(blob, filename);
      setMidiMsg(`✓ ${filename} téléchargé${label ? ` (piste « ${label} »)` : ''}`);
      setStatus('🎼 Export MIDI de la piste téléchargé'); setStatusColor('text-green-400');
    } catch (e) {
      setMidiMsg(`❌ ${(e as Error).message}`);
    } finally {
      setMidiBusy(false);
    }
  };

  /** Ouvre le modal Export MIDI. */
  const handleOpenMidiExport = () => {
    setMidiMsg(null);
    setShowMidiExport(true);
  };

  // ─── EXPORT4MUSICIANS (chantier Eric 26/09/2026) ────────────────
  // Pour chaque piste cochée : rendu du morceau SANS cette piste → MP3
  // `<morceau>_<tempo>_<piste>_LESS.mp3`. Séquentiel, en arrière-plan.

  /** Pistes proposées au choix (pistes MIDI puis pistes audio). */
  const export4Items = useMemo(
    () => exportableTracks(tracks, audioTracks),
    [tracks, audioTracks],
  );

  /** Ouvre la modale : sélection remise à zéro (l'utilisateur part de rien). */
  const handleOpenExport4 = () => {
    setExport4Msg(null);
    setExport4Progress(null);
    setExport4Sel([]);
    setShowExport4(true);
  };

  const toggleExport4 = (id: string) => setExport4Sel(prev => toggleItem(prev, id));
  const toggleAllExport4 = (selectAll: boolean) => setExport4Sel(selectAllExport4(export4Items, selectAll));

  /** Exporte un MP3 par piste cochée (mix privé de cette piste). Chaque
   *  étape est asynchrone (fetch serveur, mix Web Audio hors-ligne,
   *  encodage MP3 par tranches) : l'application reste fluide. */
  const handleExport4Musicians = async () => {
    const selected = export4Items.filter(i => export4Sel.includes(i.id));
    if (selected.length === 0) { setExport4Msg('❌ Coche au moins une piste'); return; }
    // Grille à jour (même règle que les autres exports : re-parse si la frappe
    // n'a pas encore déclenché le debounce).
    let chordsToExport = chords;
    if (input !== lastParsedInput.current) {
      lastParsedInput.current = input;
      try { chordsToExport = parseGrille(input, tempo).chords; } catch { /* grille conservée */ }
    }
    const customNotes = pianoNotesToCustom(notesWithMutes(pianoNotes, midiBlocks));
    if (!hasPlayableContent(chordsToExport.length, customNotes.length)) {
      setExport4Msg('❌ Rien à exporter — entre des accords (Live) ou des notes (Navig)');
      return;
    }
    setExport4Busy(true);
    setExport4Msg(null);
    // Corps de rendu commun (hors mutes) — réutilisé pour chaque piste.
    const body = midiBody();
    const autoForExport = audioAutoCtx();
    const masterCurve = automation['master']?.volume;
    const masterActive = !!(masterCurve?.enabled && (masterCurve.points?.length ?? 0) > 0);
    const sampleActive = sampleLoop.enabled && !!sampleLoop.sample;
    // Clips audio du mix courant : on en exclura la piste audio cochée.
    const baseClips = clipsForEngine(audioTracks, tempo, { solo: soloOn });
    const songStem = projectName ?? (sanitizeFileName(input.slice(0, 24)) || 'grille');
    const written: string[] = [];
    try {
      for (let i = 0; i < selected.length; i++) {
        const item = selected[i];
        setExport4Progress({ done: i, total: selected.length, label: item.label });
        setExport4Msg(`⏳ ${i + 1}/${selected.length} — « ${item.label} » : rendu…`);
        // 1) Rendu WAV complet SANS cette piste (mute forcé sur son canal).
        const tracksApi = withMutedChannels(body.tracks, mutedMidiChannels([item]));
        const clips = excludeAudioClips(baseClips, mutedAudioTrackIds([item]));
        // Si des clips audio/sample sont mixés APRÈS le rendu serveur, la courbe
        // master ne doit pas être appliquée par le serveur (elle ne couvrirait
        // pas les clips) : retirée du payload, puis appliquée au buffer FINAL.
        const stripMaster = masterActive && (clips.length > 0 || sampleActive);
        let bodyItem: typeof body = body;
        if (stripMaster) {
          const auto = { ...(body.automation as Record<string, unknown>) };
          delete (auto as Record<string, unknown>).master;
          bodyItem = { ...body, automation: auto as typeof body.automation };
        }
        const resp = await fetch(`${API_BASE}/render-wav`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...bodyItem, tracks: tracksApi }),
        });
        if (!resp.ok) throw new Error(`rendu échoué (${resp.status}) — piste « ${item.label} »`);
        let wav: Blob = await resp.blob();
        // 2) Boucle sample + pistes audio mixées (sans la piste audio cochée),
        //    courbes de volume des pistes audio (a:<id>) comprises.
        wav = (await engineRef.current?.mixForExport(wav, clips, autoForExport)) ?? wav;
        if (stripMaster && masterCurve?.points?.length) {
          wav = (await engineRef.current?.applyMasterCurve(wav, masterCurve.points, tempo, tempoMapOfInput(), 0)) ?? wav;
        }
        // 2bis) DÉCOMPTE de tête (2 mesures, métronome ou charley) — le morceau
        //     ne démarre pas pile sur le premier temps à l'écoute.
        wav = (await engineRef.current?.prependCountIn(wav, {
          bars: EXPORT_COUNT_IN_BARS, tempo, sig, kind: export4CountIn,
        })) ?? wav;
        // 3) Encodage MP3 par tranches : l'event loop respire (non bloquant).
        const mp3 = await wavBlobToMp3(wav, {
          yieldEvery: 64,
          onProgress: r => setExport4Msg(
            `⏳ ${i + 1}/${selected.length} — « ${item.label} » : encodage ${Math.round(r * 100)} %`,
          ),
        });
        // 4) Téléchargement : `<morceau>_<tempo>_<piste>_LESS.mp3`.
        const name = export4FileName(songStem, tempo, item.label);
        downloadBlob(mp3, name);
        written.push(name);
        setExport4Progress({ done: i + 1, total: selected.length, label: item.label });
      }
      setExport4Msg(`✅ ${written.length} fichier(s) exporté(s) : ${written.join(' · ')}`);
      setStatus(`🎧 Export4Musicians : ${written.length} fichier(s) téléchargé(s)`);
      setStatusColor('text-green-400');
    } catch (e) {
      setExport4Msg(`❌ ${(e as Error).message}`);
      setStatus('❌ Export4Musicians échoué'); setStatusColor('text-red-400');
    } finally {
      setExport4Busy(false);
      setExport4Progress(null);
    }
  };

  // ─── Nouveau projet ─────────────────────────────────────────────

  /** Vrai si le projet courant ne contient rien (grille vide, aucune note
   * de piano roll, aucun nom) — dans ce cas pas besoin de confirmation. */
  const projectIsEmpty =
    input.trim() === '' &&
    Object.values(pianoNotes).every(notes => notes.length === 0) &&
    projectName === null;

  /** Demande la création d'un nouveau projet : confirmation si le projet
   * courant contient des données, sinon action directe. La lecture est
   * arrêtée dès l'ouverture (une modal + de la musique = brouhaha). */
  const requestNewProject = () => {
    stop();
    if (projectIsEmpty) { confirmNewProject(); return; }
    setShowNewProjectModal(true);
  };

  /** Réinitialise COMPLÈTEMENT le projet : grille, tempo, mesure, pistes
   * (retour aux 5 par défaut, moteur synchronisé), notes des piano rolls,
   * réglages audio/musicaux, nom du projet, lecture et modals.
   * L'auto-sauvegarde locale est PURGÉE : un F5 après « Nouveau projet »
   * ne doit PAS restaurer l'ancien projet (le debounce réécrira ensuite
   * un autosave vierge puisque l'état a changé). */
  const confirmNewProject = () => {
    setShowNewProjectModal(false);
    stop();
    // Grille & lecture
    setInput('');
    setChords([]);
    setHighlighted(-1);
    setPlaying(false);
    setSelectedChord(null);
    setLastChiffrage('');
    // Réglages d'un projet VIERGE — SOURCE UNIQUE `lib/newProject.ts` :
    // ajouter un réglage au projet = le déclarer là (garde-fou :
    // `newProject.test.ts` + `tsc` sur la classification des champs).
    setTempo(NEW_PROJECT_SETTINGS.tempo);
    setVolume(NEW_PROJECT_SETTINGS.volume);
    setSig(NEW_PROJECT_SETTINGS.sig);
    setGroove(NEW_PROJECT_SETTINGS.groove);
    setUse432(NEW_PROJECT_SETTINGS.use432);
    engineRef.current?.set432Hz(NEW_PROJECT_SETTINGS.use432);
    // Pistes par défaut (remplace la liste ET synchronise le moteur)
    applyLoadedTracks(DEFAULT_TRACKS);
    // Piano rolls & édition
    setPianoNotes({});
    setMidiBlocks({});   // blocs MIDI : contenu du projet → purgés
    setAutomation({});   // courbes pitch/volume : contenu du projet → purgées
    setFolders([]);      // répertoires de pistes : contenu du projet → purgés
    setAudioTracks([]); // pistes audio : tout est purgé avec le projet
    setAudioTakes([]);  // manifeste des prises du projet : purgé aussi
    setMarkers([]);     // piste Repères : purgée aussi
    setDragIdx(null);
    // Options musicales + variabilité reggae (preset « sobre » du catalogue moteur)
    setDrumPattern(NEW_PROJECT_SETTINGS.pattern);
    setLoopOn(NEW_PROJECT_SETTINGS.loopOn);
    setWalkingBass(NEW_PROJECT_SETTINGS.walkingBass);
    setDiatonicExt(NEW_PROJECT_SETTINGS.diatonicExt);
    setReggaeVars(newProjectReggaeVars(reggaeCatalog));
    // Boucle sample
    setSampleLoopState({ ...NEW_PROJECT_SETTINGS.sampleLoop });
    engineRef.current?.setSampleLoop(null);
    // Modes & sessions — on RESTE dans le mode courant (Live ou Navig) :
    // seul le contenu est remis à zéro.
    setHasWav(false);
    setPostProdSession(null);
    setShowPostProd(false);
    setBouncing(false);
    // Projet & modals
    setProjectName(NEW_PROJECT_SETTINGS.projectName);
    // Locators [L, R[ d'un projet vierge (1.1 → 2.1)
    setLocL(NEW_PROJECT_SETTINGS.locL);
    setLocR(NEW_PROJECT_SETTINGS.locR);
    setPendingDeleteTrack(null);
    setShowAddTrack(false);
    // Auto-sauvegarde : purge pour ne pas restaurer l'ancien projet au F5
    try { localStorage.removeItem(AUTOSAVE_KEY); } catch { /* localStorage indisponible */ }
    autosavePayloadRef.current = null;
    setLastAutosaveAt(null);
    setStatus('✨ Nouveau projet — repartez de zéro'); setStatusColor('text-green-400');
  };

  const handleExport = () => setShowExportModal(true);

  const doExport = (name: string) => {
    const data = buildGrilleObject({ exportedAt: new Date().toISOString() });
    // Nom de fichier lisible : sanitisation du nom choisi par l'utilisateur
    const safeName = name.trim().replace(/[^\w-]+/g, '_').replace(/_+/g, '_') || 'grille';
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `${safeName}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setShowExportModal(false);
    setStatus('📤 Grille exportée en JSON'); setStatusColor('text-green-400');
  };

  /** Extrait le dernier rendu WAV (mode Navig) en fichier téléchargeable.
   * Si la boucle sample est active, le sample est MIXÉ au morceau avant
   * l'encodage (mêmes volume/offset que la lecture) — l'extraction reflète
   * exactement ce qu'on entend. */
  const handleExtractWav = async () => {
    const clips = clipsForEngine(audioTracks, tempo, { solo: soloOn });
    const sampleActive = sampleLoop.enabled && !!sampleLoop.sample;
    const masterCurve = automation['master']?.volume;
    const masterActive = !!(masterCurve?.enabled && (masterCurve.points?.length ?? 0) > 0);
    let blob: Blob | null = null;
    if ((clips.length > 0 || sampleActive) && masterActive) {
      // Le WAV du dernier rendu porte déjà la courbe master sur la partie MIDI
      // (appliquée par le serveur) : pour que les clips/sample mixés reçoivent
      // AUSSI la courbe master, on re-rend sans elle, on mixe (courbes de piste
      // a:<id> comprises), puis on applique master au buffer FINAL.
      setStatus('⏳ Rendu du WAV avec les courbes de volume…'); setStatusColor('text-yellow-400');
      try {
        const base = midiBody();
        const auto = { ...(base.automation as Record<string, unknown>) };
        delete (auto as Record<string, unknown>).master;
        const resp = await fetch(`${API_BASE}/render-wav`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...base, automation: auto }),
        });
        if (!resp.ok) throw new Error(`rendu ${resp.status}`);
        blob = await resp.blob();
        blob = (await engineRef.current?.mixForExport(blob, clips, audioAutoCtx())) ?? blob;
        if (masterCurve) {
          blob = (await engineRef.current?.applyMasterCurve(blob, masterCurve.points, tempo, tempoMapOfInput(), 0)) ?? blob;
        }
      } catch (e) {
        setStatus(`❌ Rendu WAV échoué : ${e instanceof Error ? e.message : String(e)}`); setStatusColor('text-red-400');
        return;
      }
    } else {
      blob = (await engineRef.current?.getExtractWavBlob(audioAutoCtx())) ?? null;
    }
    if (!blob) {
      setStatus('❌ Aucun WAV à extraire — lance une lecture d\'abord'); setStatusColor('text-red-400');
      return;
    }
    // Nom de fichier : début de la grille + horodatage
    const base = (input.slice(0, 24).replace(/[^\w-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '')) || 'grille';
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${base}_${Date.now()}.wav`;
    a.click();
    URL.revokeObjectURL(url);
    const sampleInclus = sampleLoop.enabled && !!sampleLoop.sample;
    const audioInclus = audioTracks.some(t => !t.mute && (t.clips ?? []).length > 0 && t.clips.some(c => !!c.buffer || !!c.file));
    setStatus(`📥 WAV extrait (${(blob.size / 1048576).toFixed(1)} Mo${sampleInclus ? ' · sample inclus' : ''}${audioInclus ? ' · pistes audio incluses' : ''})`);
    setStatusColor('text-green-400');
  };

  /** Export de section [L, R[ (locators) : re-rend la portion exacte entre
   * les deux locators (le serveur limite le rendu à R puis coupe avant L)
   * et télécharge le WAV — la musique pure, sans le clic métronome. */
  const exportSection = useCallback(async () => {
    if (!(locR > locL)) {
      setStatus("❌ Place d'abord les locators L et R (intervalle valide)"); setStatusColor('text-red-400');
      return;
    }
    let chordsToExport = chords;
    if (input !== lastParsedInput.current) {
      lastParsedInput.current = input;
      try { chordsToExport = parseGrille(input, tempo).chords; } catch { /* grille conservée */ }
    }
    const customNotes = pianoNotesToCustom(notesWithMutes(pianoNotes, midiBlocks));
    if (!hasPlayableContent(chordsToExport.length, customNotes.length)) {
      setStatus('❌ Rien à exporter — entre des accords (Live) ou des notes (Navig)');
      setStatusColor('text-red-400');
      return;
    }
    const customChannels = customChannelsOf(pianoNotes);
    // Moteur instruments libres : dérivé de la sélection (SFZ prioritaire
    // si les deux types sont mélangés — chaque canal porte son propre moteur).
    const renderEngine = deriveRenderEngine(renderInstruments);
    const structure = structureOfInput();
    // COURBE MASTER : si des clips audio seront mixés APRÈS le rendu serveur,
    // la courbe est retirée du payload (le serveur ne l'applique qu'aux
    // instruments) et appliquée au BUFFER FINAL après le mixage.
    const masterCurve = automation['master']?.volume;
    const willMixAudio = clipsForEngine(audioTracks, tempo, { solo: soloOn }).length > 0;
    const serverAuto = automationToDoc(automation);
    if (willMixAudio && masterCurve?.enabled) {
      delete (serverAuto as Record<string, unknown>).master;
    }
    const body = {
      sequence: chordsToExport.map(c => ({ notes: chordToNoteNames(c), beats: 4.0 / c.time })),
      tempo, sig,
      pattern: drumPattern, walking: walkingBass, diatonic_ext: diatonicExt, use432, groove,
      ...(structure.length > 0 ? { structure } : {}),
      reggae: reggaeVars, salsa: salsaVars, jazz: jazzVars, ...(tonality ? { tonality } : {}),
      kits: kitsFromTracks(),
      master_vol: volume,
      tracks: tracksToApi(tracks, { banks: true, solo: soloOn }),
      ...(customNotes.length > 0 ? { custom_notes: customNotes } : {}),
      ...(customChannels.length > 0 ? { custom_channels: customChannels } : {}),
      section_start: locL,
      section_end: locR,
      ...(renderEngine ? { engine: renderEngine } : {}),
      ...(Object.keys(renderInstruments).length > 0 ? { instruments: renderInstruments } : {}),
      automation: serverAuto,
    };

    setStatus(`⏳ Rendu de la section [${locL} – ${locR}[ (beats)...`); setStatusColor('text-yellow-400');
    let blob: Blob;
    // Pistes audio mixées dans la section (retour visuel dans le statut)
    let audioIncluded = false;
    try {
      const resp = await fetch(`${API_BASE}/render-wav`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!resp.ok) {
        setStatus('❌ Rendu de section échoué'); setStatusColor('text-red-400');
        return;
      }
      blob = await resp.blob();
      // 🎙️ Les pistes AUDIO sont MIXÉES dans la section : le WAV serveur
      // (pistes MIDI de [L, R[) est rejoué tel quel, les clips audio sont
      // calés dans la fenêtre par le moteur (OfflineAudioContext — mêmes
      // volume/compresseurs que la lecture).
      try {
        const spb = 60 / Math.max(1, tempo);
        const mixed = await engineRef.current?.mixAudioClipsOnWindow(blob, locL * spb, locR * spb, audioAutoCtx()) ?? null;
        if (mixed) { blob = mixed; audioIncluded = true; }
      if (audioIncluded && masterCurve?.enabled && (masterCurve.points?.length ?? 0) > 0) {
        try {
          blob = (await engineRef.current?.applyMasterCurve(
            blob, masterCurve.points, tempo, tempoMapOfInput(), startSecFromBeats(locL, tempo),
          )) ?? blob;
        } catch { /* la courbe reste non appliquée à l'audio */ }
      }
      } catch { /* silencieux : aucun clip dans la fenêtre */ }
    } catch {
      setStatus('❌ Rendu de section échoué (serveur injoignable)'); setStatusColor('text-red-400');
      return;
    }
    try {
      // Conversion WAV → MP3 dans le navigateur (@breezystack/lamejs) : la
      // section est sauvée en MP3 avec un nom « <titre>_<tempo>_<pos1_pos2>.mp3 ».
      const mp3 = await wavBlobToMp3(blob);
      const titre = projectName ?? (sanitizeFileName(input.slice(0, 24)) || 'grille');
      const base = sanitizeFileName(titre) || 'grille';
      const url = URL.createObjectURL(mp3);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${base}_${tempo}_${locL}_${locR}.mp3`;
      a.click();
      URL.revokeObjectURL(url);
      setStatus(`📥 Section [${locL} – ${locR}[ exportée en MP3 (${(mp3.size / 1048576).toFixed(1)} Mo${audioIncluded ? ' · pistes audio incluses' : ''})`);
      setStatusColor('text-green-400');
    } catch (e) {
      setStatus(`❌ Conversion MP3 échouée : ${e instanceof Error ? e.message : String(e)}`);
      setStatusColor('text-red-400');
    }
  }, [locL, locR, chords, input, tempo, sig, drumPattern, walkingBass, volume, tracks, pianoNotes, renderInstruments, projectName, structureOfInput, soloOn, automation, diatonicExt, groove, jazzVars, kitsFromTracks, midiBlocks, reggaeVars, salsaVars, tonality, use432, audioTracks, sampleLoop, audioAutoCtx]);

  /** Lecture MIDI (mode Navig) : joue TOUTES les pistes (grille + notes
   * personnalisées) sur le port MIDI choisi (ex. Roland) — comme le mode Live.
   * `startAtBeats` : position de départ (0 = début). */
  /** Prépare l'accompagnement WAV d'une prise (mêmes instruments que la
   *  lecture) — utilisé par DawView quand le flag `chordzic_rec_wav` est actif. */
  const prepareRecAccompaniment = useCallback(async (channel: number) => {
    const song = chords.map(c => ({ notes: chordToNoteNames(c), beats: 4.0 / c.time }));
    const allNotes = pianoNotesToCustom(notesWithMutes(pianoNotes, midiBlocks));
    const body: Record<string, unknown> = {
      sequence: song, tempo, sig, master_vol: volume,
      pattern: drumPattern, groove, use432,
      tracks: tracksToApi(tracks.map(t => (t.channel === channel ? { ...t, mute: true } : t)), {}),
      custom_notes: allNotes.filter(n => n.channel !== channel),
      custom_channels: Object.keys(pianoNotes).map(Number).filter(c => c !== channel),
      ...(deriveRenderEngine(renderInstruments) ? { engine: deriveRenderEngine(renderInstruments) } : {}),
      ...(Object.keys(renderInstruments).length > 0 ? { instruments: renderInstruments } : {}),
    };
    const sigKey = JSON.stringify(body);
    const hot = getAccompaniment(sigKey);
    const buffer = hot ?? (await prepareAccompaniment(sigKey, body));
    if (!buffer) return null;
    const offsetSec = (getPlayheadPosition() * 60) / Math.max(1, tempo);
    return { buffer, offsetSec };
  }, [chords, tempo, sig, volume, drumPattern, groove, use432, tracks, pianoNotes, midiBlocks, renderInstruments]);

  const playMidiAll = useCallback(async (startAtBeats = 0, excludeChannel?: number, recAfterBeats?: number) => {
    const hasNotes = Object.values(pianoNotes).some(notes => notes.length > 0);
    if (!hasPlayableContent(chords.length, hasNotes ? 1 : 0)) {
      setStatus('❌ Rien à jouer — entre des accords (Live) ou des notes (Navig)'); setStatusColor('text-red-400');
      return false;
    }
    // P2 (télémétrie) : la modale ne se rouvre PLUS au départ — 157 fermetures
    // en 6 jours. Elle reste accessible par le bouton dédié.
    const sequence = chords.map(c => ({ notes: chordToNoteNames(c), beats: 4.0 / c.time }));
    const customNotes = pianoNotesToCustom(notesWithMutes(pianoNotes, midiBlocks));
    const customChannels = customChannelsOf(pianoNotes);
    const structure = structureOfInput();
    const body: Record<string, unknown> = {
      sequence, tempo, pattern: drumPattern, walking: walkingBass, diatonic_ext: diatonicExt, use432, sig, groove,
      // CARTE DES TEMPI : sans elle, la lecture MIDI joue tout au tempo unique
      // (bug 24/10 — /play et /render-wav l'avaient, pas navig-play-midi).
      tempo_map: tempoMapOfInput(),
      ...(structure.length > 0 ? { structure } : {}),
      reggae: reggaeVars, salsa: salsaVars, jazz: jazzVars, ...(tonality ? { tonality } : {}),
      loop_enabled: loopOn,
      tracks: tracksToApi(tracks, { solo: soloOn }),
      master_vol: volume,
      // MÊMES INSTRUMENTS QUE LE RENDU : le menu Instruments (banques sf2/sf3)
      // doit être transmis à la lecture MIDI, sinon l'accompagnement joue les
      // programmes GM par défaut et ne sonne pas comme la lecture.
      ...(deriveRenderEngine(renderInstruments) ? { engine: deriveRenderEngine(renderInstruments) } : {}),
      ...(Object.keys(renderInstruments).length > 0 ? { instruments: renderInstruments } : {}),
      custom_notes: customNotes.length > 0 ? customNotes : undefined,
      automation: automationToDoc(automation),
      custom_channels: customChannels.length > 0 ? customChannels : undefined,
      start_at: startAtBeats > 0 ? startAtBeats : undefined,
      // Play-along REC : le canal en cours d'enregistrement est exclu
      // (l'utilisateur joue cette piste lui-même — les autres accompagnent).
      ...(excludeChannel !== undefined ? { exclude_channel: excludeChannel } : {}),
      // Décompte REC intégré : le serveur joue le clic (décompte) puis
      // active l'enregistrement après N beats — MÊME horloge que le
      // play-along (aucun décalage Web Audio vs MIDI).
      ...(recAfterBeats !== undefined ? { rec_after_beats: recAfterBeats } : {}),
      // MÉTRONOME EXTERNE (metro1.2.py) : en REC, c'est LUI qui fait le
      // décompte et le clic pendant la prise (le serveur démarre le script à
      // l'instant exact du 1er temps puis coupe son propre clic).
      // Métronome EXTERNE : envoyé UNIQUEMENT s'il a une sortie configurée.
      // Sinon le serveur appliquait un pré-roll de 900 ms pour un métronome
      // qui ne démarre jamais → blanc avant le décompte (mesuré le 17/11).
      ...(recAfterBeats !== undefined && metroRecPayload().sink.trim()
        ? { metro_rec: metroRecPayload() }
        : {}),
      // Locators [L, R[ : le repeat boucle l'intervalle au lieu du morceau
      // complet (le backend ne les utilise que si loop_enabled).
      ...(locR > locL ? { loop_start: locL, loop_end: locR } : {}),
    };
    try {
      // PISTES AUDIO : clips chargés SANS effet de bord, puis démarrés à
      // la position EXACTE mesurée par le serveur (started_at_ms).
      const midiClips = clipsForEngine(audioTracks, tempo, { solo: soloOn });
      engineRef.current?.setAudioClipsQuiet(midiClips);
      const resp = await fetch(`${API_BASE}/navig-play-midi`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!resp.ok) {
        const msg = await resp.text();
        setStatus(`❌ MIDI : ${msg.slice(0, 120)}`); setStatusColor('text-red-400');
        return false;
      }
      const data = await resp.json();
      midiStart.atMs = Number(data.started_at_ms) || 0;
      midiStart.musicAtMs = Number(data.music_at_ms) || midiStart.atMs;
      if (midiClips.length > 0 && typeof data.started_at_ms === 'number' && data.started_at_ms > 0) {
        const offsetSec = Math.max(0, (Date.now() - data.started_at_ms) / 1000);
        const loop = loopOn && locR > locL
          ? { atSec: (locL * 60) / Math.max(1, tempo), everySec: ((locR - locL) * 60) / Math.max(1, tempo) }
          : undefined;
        engineRef.current?.startAudioClipsAt(offsetSec, loop);
      }
      setStatus(`🎹 MIDI : ${data.notes} notes sur le port choisi (${data.duration_sec}s)`);
      setStatusColor('text-green-400');
      return true;
    } catch (e) {
      setStatus('❌ MIDI : backend injoignable'); setStatusColor('text-red-400');
      return false;
    }
  }, [chords, pianoNotes, tempo, drumPattern, walkingBass, sig, tracks, volume, loopOn, locL, locR, structureOfInput, soloOn, tempoMapOfInput, automation, audioTracks, diatonicExt, groove, jazzVars, midiBlocks, reggaeVars, renderInstruments, salsaVars, tonality, use432]);

  /** Bounce multitrack → mode PostProd.
   * - Uniquement la SECTION [locL, locR[ si les locators sont posés (sinon
   *   tout le morceau) ;
   * - MIDI : /render-tracks (pistes non vides seulement ; automatisations
   *   pitch/volume + courbe master appliquées côté serveur) ;
   * - AUDIO : chaque piste audible avec des clips dans la fenêtre est bouncée
   *   hors-ligne (courbes a:<id> + master) → un buffer PostProd ;
   * - les pistes vides (MIDI ou audio) ne sont PAS ajoutées ;
   * - les pistes importées d'une session PostProd précédente sont conservées. */
  const bounceToPostProd = async () => {
    stop();
    const autoForBounce = audioAutoCtx();
    // Grille à jour (même règle que les autres exports : re-parse si la frappe
    // n'a pas encore déclenché le debounce).
    let chordsToBounce = chords;
    if (input !== lastParsedInput.current) {
      lastParsedInput.current = input;
      try { chordsToBounce = parseGrille(input, tempo).chords; } catch { /* grille conservée */ }
    }
    const customNotes = pianoNotesToCustom(notesWithMutes(pianoNotes, midiBlocks));
    const customChannels = customChannelsOf(pianoNotes);
    const hasMidiContent = chordsToBounce.length > 0 || customNotes.length > 0;
    const allClips = clipsForEngine(audioTracks, tempo, { solo: soloOn });
    const hasAudioContent = allClips.length > 0;
    if (!hasMidiContent && !hasAudioContent) {
      setStatus('❌ Rien à bouncer — aucune piste avec des éléments'); setStatusColor('text-red-400');
      return;
    }
    setBouncing(true);
    setStatus('⏳ Bounce multitrack…'); setStatusColor('text-blue-400');
    try {
      // SECTION [L, R[ si les locators sont posés ; sinon tout le morceau.
      const hasSection = locR > locL;
      const sectionW0 = hasSection ? startSecFromBeats(locL, tempo) : 0;
      const sectionW1 = hasSection ? startSecFromBeats(locR, tempo) : 0;

      // ── 1) MIDI : bounce serveur par piste (non vides uniquement) ──
      let bouncedMidi: Array<{ channel: number; program: number; url: string }> = [];
      let midiDurationSec = 0;
      let midiTempo = tempo;
      let midiSig = sig;
      let midiMasterGain = 1;
      if (hasMidiContent) {
        const sequence = chordsToBounce.map(c => ({ notes: chordToNoteNames(c), beats: 4.0 / c.time }));
        const structure = structureOfInput();
        const body: Record<string, unknown> = {
          sequence, tempo, pattern: drumPattern, walking: walkingBass, diatonic_ext: diatonicExt, use432, sig, groove,
          ...(structure.length > 0 ? { structure } : {}),
          reggae: reggaeVars, salsa: salsaVars, jazz: jazzVars, ...(tonality ? { tonality } : {}),
          kits: kitsFromTracks(),
          tracks: tracksToApi(tracks, { banks: true, solo: soloOn }),
          master_vol: volume,
          ...(customNotes.length > 0 ? { custom_notes: customNotes } : {}),
          ...(customChannels.length > 0 ? { custom_channels: customChannels } : {}),
          automation: automationToDoc(automation),
          ...(hasSection ? { section_start: locL, section_end: locR } : {}),
        };
        const resp = await fetch(API_BASE + '/render-tracks', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        if (!resp.ok) throw new Error('render-tracks ' + resp.status);
        const data = await resp.json();
        bouncedMidi = (data.tracks ?? []) as Array<{ channel: number; program: number; url: string }>;
        midiDurationSec = Number(data.duration_sec) || 0;
        midiTempo = Number(data.tempo) || tempo;
        midiSig = data.sig ?? sig;
        midiMasterGain = Number(data.master_gain) || 1;
      }

      // Construire les pistes MIDI dans l'ORDRE du projet (non mutées/non vides)
      const sessionTracks: PostProdTrack[] = [];
      for (const t of tracks) {
        const ft = bouncedMidi.find(x => x.channel === t.channel);
        if (!ft) continue; // piste mutée ou sans note dans la section → absente du bounce
        const buffer = await ppEngineRef.current.decodeWav(ft.url);
        const duration = Math.min(buffer.duration, midiDurationSec > 0 ? midiDurationSec : buffer.duration);
        if (!(duration > 0.01)) continue;
        sessionTracks.push({
          channel: ft.channel,
          label: t.label,
          program: ft.program,
          color: trackColorForChannel(ft.channel),
          buffer,
          volume: 1.0, // fader neutre : le masterGain reproduit le niveau Navig
          pan: 0,
          mute: false,
          solo: false,
          source: 'bounce',
          clips: [createFullClip(ft.channel, duration)],
        });
      }

      // ── 2) AUDIO : un buffer PostProd par piste audible avec clips ──
      const maxAudioEndSec = allClips.reduce((m, c) => Math.max(m, (c.startSec ?? 0) + (c.durationSec ?? 0)), 0);
      const w0 = hasSection ? sectionW0 : 0;
      const w1 = hasSection ? sectionW1 : Math.max(midiDurationSec, maxAudioEndSec);
      const audioTracksOut: PostProdTrack[] = [];
      let nextNegChannel = -1000;
      const usedChannels = new Set<number>([
        ...sessionTracks.map(t => t.channel),
        ...(postProdSession?.tracks ?? []).map(t => t.channel),
      ]);
      const allocNegChannel = () => {
        while (usedChannels.has(nextNegChannel)) nextNegChannel -= 1;
        const ch = nextNegChannel;
        usedChannels.add(ch);
        return ch;
      };
      if (allClips.length > 0 && w1 > w0 + 0.01) {
        for (const at of audioTracks) {
          const tClips = allClips.filter(c => c.trackId === at.id);
          if (tClips.length === 0) continue; // piste muette/sans clip → pas ajoutée
          const buf = (await engineRef.current?.bounceAudioTrackWindow(tClips, w0, w1, autoForBounce)) ?? null;
          if (!buf || !(buf.duration > 0.01)) continue; // rien à bouncer dans la fenêtre
          const ch = allocNegChannel();
          audioTracksOut.push({
            channel: ch,
            label: at.name || 'Audio',
            program: 0,
            color: trackColorForChannel(ch),
            buffer: buf,
            volume: 1,
            pan: 0,
            mute: false,
            solo: false,
            source: 'bounce',
            clips: [createFullClip(ch, buf.duration)],
          });
        }
      }

      // Les pistes AUDIO importées d'une session précédente sont conservées
      // (le re-bounce remplace pistes MIDI + pistes audio du Navig).
      const imported = postProdSession?.tracks.filter(t => t.source === 'import') ?? [];
      let totalDur = Math.max(midiDurationSec, w1 - w0);
      for (const t of audioTracksOut) for (const c of t.clips) totalDur = Math.max(totalDur, c.start + c.duration);
      for (const t of imported) for (const c of t.clips) totalDur = Math.max(totalDur, c.start + c.duration);
      const session: PostProdSession = {
        projectName: projectName ?? 'projet',
        tempo: midiTempo,
        sig: midiSig,
        durationSec: totalDur,
        masterGain: midiMasterGain,
        tracks: [...sessionTracks, ...audioTracksOut, ...imported],
      };
      ppEngineRef.current.loadSession(session);
      setPostProdSession(session);
      setShowPostProd(true);
      setStatus('✅ Bounce → PostProd : ' + sessionTracks.length + ' piste(s) MIDI + ' + audioTracksOut.length + ' piste(s) audio' + (hasSection ? ' · section [' + locL + ' – ' + locR + '[:' : ' · morceau entier'));
      setStatusColor('text-green-400');
    } catch (e) {
      setStatus('❌ Bounce impossible : ' + (e as Error).message); setStatusColor('text-red-400');
    } finally {
      setBouncing(false);
    }
  };

  /** Import d'une grille depuis un PDF (bouton « Grille PDF »). Le serveur
   *  décide du mode : métadonnées chordZIC (restitution EXACTE), couche texte
   *  (accords récupérés, une mesure par accord), ou scan (rien à extraire —
   *  les accords sont des pixels, la lecture demande la vision). */
  const handleImportPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // réimporter le même fichier reste possible
    if (!file) return;
    setStatus('📄 Lecture du PDF…');
    setStatusColor('text-gray-300');
    try {
      const res = await importGrillePdf(file);
      if (res.kind === 'text' && res.input) {
        autoConfigSkipPatternRef.current = res.pattern ?? '';
        setInput(res.input);
        if (res.tempo) setTempo(res.tempo);
        if (res.sig) setSig(res.sig);
        if (res.pattern) setDrumPattern(res.pattern);
        if (res.groove === 'ternaire' || res.groove === 'binaire') setGroove(res.groove);
        setStatus(`📄 ${res.message}`);
        setStatusColor(res.source === 'metadata' ? 'text-green-400' : 'text-amber-400');
      } else {
        setStatus(`📄 ${res.message}`);
        setStatusColor('text-amber-400');
      }
    } catch (err) {
      setStatus(`❌ ${err instanceof Error ? err.message : 'Import PDF impossible.'}`);
      setStatusColor('text-red-400');
    }
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        // Parse + validation (type, grille OU notes présentes — les projets
        // Navig à grille vide sont acceptés) : logique testée dans grilleDoc.
        const data = parseImportedGrille(ev.target?.result as string);
        if (data) {
          // Les instruments/paramètres importés ont priorité sur l'auto-config
          autoConfigSkipPatternRef.current = data.pattern ?? '';
          setInput(data.input ?? ''); setTempo(data.tempo || 120);
          if (data.sig) setSig(data.sig);
          if (data.tracks && data.tracks.length > 0) applyLoadedTracks(data.tracks);
          else {
            if (data.drums !== undefined) updateTrack(9, { mute: !data.drums });
            if (data.bass !== undefined) updateTrack(2, { mute: !data.bass });
            if (data.arpeggios !== undefined) updateTrack(0, { mute: !data.arpeggios });
            if (data.nappes !== undefined) updateTrack(3, { mute: !data.nappes });
            if (data.instrument !== undefined) updateTrack(0, { program: data.instrument });
          }
          if (data.pattern) setDrumPattern(data.pattern);
          if (data.groove) setGroove(data.groove);
          if (data.use432Hz !== undefined) setUse432(data.use432Hz);
          if (data.loopOn !== undefined) setLoopOn(data.loopOn);
          if (data.walkingBass !== undefined) setWalkingBass(data.walkingBass);
          if (data.volume !== undefined) setVolume(data.volume);
          if (data.locL !== undefined && data.locR !== undefined) {
            setLocL(data.locL); setLocR(data.locR);
          }
          // La boucle sample est exportée avec le projet : restaurée à
          // l'import (comme Load/autosave — bug « sampleLoop perdu au
          // round-trip export → import »).
          if (data.sampleLoop) {
            applySampleLoop(data.sampleLoop, data.sig ?? '', data.tempo || 120);
          }
          // 🎙️ Pistes audio (v3+) : restaurées comme au Load/autosave — les
          // lanes apparaissent immédiatement, les buffers sont fetchés + déco-
          // dés en arrière-plan. Sans audioTracks, les pistes du projet cou-
          // rant sont RETIRÉES (l'import REMPLACE tout le projet).
          hydrateAudioTracks(audioTracksFromDoc(data as GrilleDoc));
          if (data.version >= 3 && data.pianoNotes) {
            setPianoNotes(data.pianoNotes);
          } else {
            setPianoNotes({});
          }
          setStatus(`📥 Grille importée depuis ${file.name}`); setStatusColor('text-green-400');
          setProjectName(file.name.replace(/\.json$/i, '').trim() || null);
          void publishSession(data, data.name || file.name.replace(/\.json$/i, '').trim() || 'import');
          // Même batch que le reste (pas de setTimeout) : le pré-remplissage
          // ne part qu'une fois, avec les bons accords.
          try { const grille = parseGrille(data.input ?? '', data.tempo || 120); setChords(grille.chords); } catch {}
        } else { setStatus('❌ Format de fichier invalide'); setStatusColor('text-red-400'); }
      } catch { setStatus('❌ Fichier JSON invalide'); setStatusColor('text-red-400'); }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // ─── Effets divers ──────────────────────────────────────────────

  // ── Répercussion des mutes de l'UI vers le moteur ────────────────
  // Dépendances par VALEURS SÛRES (lookup par canal + fallback true) :
  // les anciennes dépendances tracks[i].mute plantaient quand le tableau
  // devenait plus court qu'un rôle supprimé.
  const mute9 = tracks.find(t => t.channel === 9)?.mute ?? true;
  const mute2 = tracks.find(t => t.channel === 2)?.mute ?? true;
  const mute0 = tracks.find(t => t.channel === 0)?.mute ?? true;
  const mute3 = tracks.find(t => t.channel === 3)?.mute ?? true;
  useEffect(() => { engineRef.current?.setDrums(!mute9); }, [mute9]);
  useEffect(() => { engineRef.current?.setBass(!mute2); }, [mute2]);
  useEffect(() => { engineRef.current?.setArpeggios(!mute0); }, [mute0]);
  useEffect(() => { engineRef.current?.setNappes(!mute3); }, [mute3]);
  useEffect(() => {
    // Auto-config Reggae : quand on sélectionne le pattern reggae, les
    // paramètres suivants sont forcés automatiquement. Suspendue pendant
    // un chargement de grille (les instruments sauvegardés ont priorité).
    // ⚠️ Le drapeau n'est levé QUE quand le pattern du document est bien en
    // place : le premier passage de l'effet se fait parfois encore avec
    // l'ancien pattern (état initial), et consommait le drapeau trop tôt.
    if (autoConfigSkipPatternRef.current !== null) {
      const pending = autoConfigSkipPatternRef.current;
      if (pending === '' || pending === drumPattern) autoConfigSkipPatternRef.current = null;
      engineRef.current?.setPattern(drumPattern);
      return;
    }
    if (suppressAutoConfigRef.current) {
      suppressAutoConfigRef.current = false;
      engineRef.current?.setPattern(drumPattern);
      return;
    }
    if (drumPattern === 'reggae') {
      // Configuration « couleur reggae » (patchs extraits dans
      // lib/reggaeAutoConfig.ts pour être testables) : instruments, volumes,
      // boucle — et LA PISTE PERCUS, créée si le projet n'en a pas
      // (demande d'Eric 20/09/2026 : la percussion va de pair avec ce style).
      for (const { channel, patch } of REGGAE_TRACK_PATCHES) {
        updateTrack(channel, patch as Partial<TrackConfig>);
      }
      setLoopOn(true);                                 // Loop activé
      // updateTrack AJOUTE la piste si le canal est inconnu — mais seulement
      // quand c'est sans risque (canal 1 libre ET aucune autre percussion).
      // Lu par RÉFÉRENCE : l'effet ne doit pas dépendre de `tracks` (sinon il
      // se relancerait à chaque réglage et écraserait les choix de l'utilisateur).
      if (shouldAddReggaePercus(tracksRef.current)) {
        updateTrack(PERCUS_CHANNEL, REGGAE_PERCUS_PATCH as Partial<TrackConfig>);
      }
    }
    engineRef.current?.setPattern(drumPattern);
  }, [drumPattern]);
  // Instruments du rendu (SFZ/VST3) → moteur audio (injectés dans le body /render-wav)
  useEffect(() => {
    engineRef.current?.setRenderInstruments(renderInstruments);
  }, [renderInstruments]);

  useEffect(() => {
    fetch('http://localhost:4000/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sig }) }).catch(() => {});
    engineRef.current?.setSig(sig);
  }, [sig]);
  useEffect(() => {
    fetch('http://localhost:4000/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tempo }) }).catch(() => {});
    engineRef.current?.setTempo(tempo);
  }, [tempo]);

  // RECADRAGE de la boucle sample au changement de tempo/signature : la
  // période de boucle (multiple entier de la mesure) dépend des deux — on
  // rappelle setSampleLoop pour que le moteur recalcule le buffer recadré,
  // même pendant la lecture (le sample reste synchrone du métronome).
  useEffect(() => {
    if (!sampleLoop.enabled || !sampleLoop.sample) return;
    const beatsPerBar = parseInt((sig.split('/')[0] || '4'), 10) || 4;
    engineRef.current?.setSampleLoop({
      ...sampleLoop, tempo, beatsPerBar,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tempo, sig]);

  // CARTE DES TEMPI : posée à CHAQUE changement de grille, dès que le moteur
  // existe. Sans ça, play / render-wav / export-midi partaient avec une carte
  // VIDE et le multi-tempo était ignoré (bug constaté 23/10).
  useEffect(() => {
    if (!engineRef.current) return;
    try {
      const map = parseGrille(input, tempo).tempoMap ?? [];
      engineRef.current.setTempoMap(map);
      // Le moteur garde le TEXTE : la carte est ainsi dérivée au moment du
      // payload, quel que soit l'ordre des rendus React.
      engineRef.current.setGrid(input);
    } catch { /* grille invalide : on garde la carte précédente */ }
     
  }, [input, tempo]);

  // Parse automatique avec debounce
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      if (!input.trim()) { setChords([]); setStatus('Prêt'); setStatusColor('text-gray-400'); return; }
      try {
        const grille = parseGrille(input, tempo);
        setChords(grille.chords);
        // `<TEMPO n>` dans le texte : prioritaire sur le champ tempo.
        if (grille.tempo !== tempo) setTempo(grille.tempo);
      } catch { setChords([]); }
    }, 300);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [input, tempo]);

  const handleUpdateChord = useCallback((idx: number, newText: string) => {
    // Réécriture complète depuis la liste des accords (et non remplacement
    // du token brut) : avec la notation de répétition « xN », l'index de la
    // liste ne correspond plus à l'index des tokens du texte — éditer une
    // occurrence éclate proprement le xN en forme longue.
    try {
      const updated = parseChord(newText);
      // L'édition s'applique à TOUT le run (la capsule fusionnée est une
      // entité unique) : chaque occurrence identique devient l'accord édité.
      const { start, end } = runBounds(chords, idx);
      const newChords = chords.map((c, i) => (i >= start && i < end ? updated : c));
      setChords(newChords);
      // Reconstruction structurée (08/09) : préserve les balises et lignes.
      setInput(reorganizeStructure(structuredInputFromChords(input, chords, newChords)));
      setLastChiffrage(newChords[newChords.length - 1]?.chiffrage ?? '');
      if (newChords.length > 0 && idx < newChords.length) setSelectedChord(newChords[idx]);
    } catch { /* token invalide : on ignore */ }
  }, [chords, input]);

  /** Position du curseur du champ d'édition (sync par ChordInput) — les
   *  insertions LivePiano/GraphChord s'y font au lieu de la fin du champ. */
  const inputCursorRef = useRef({ start: -1, end: -1 });

  /** 🏷️ Position de caret DEMANDÉE par une insertion d'annotation : le champ
   *  d'édition (ChordInput) la consomme après le rendu pour placer le curseur
   *  À L'INTÉRIEUR de la paire de balises insérée. */
  const inputCaretRef = useRef<number | null>(null);

  /** Insère une ANNOTATION du générateur (panneau 🏷️ Annotations) À LA
   *  POSITION DU CURSEUR sous forme de paire de balises
   *  (`<FILL>\n    \n</FILL>`) ; le curseur est ensuite placé DANS la paire
   *  (l'utilisateur écrit ou colle directement les accords de la plage). */
  const insertAnnotationTag = useCallback((label: string) => {
    const { text, cursorOffset } = annotationTagPair(label);
    const pos = inputCursorRef.current.start;
    setInput(prev => {
      const at = pos >= 0 && pos <= prev.length ? pos : prev.length;
      const needSpace = at > 0 && !/\s$/.test(prev.slice(0, at));
      inputCaretRef.current = at + (needSpace ? 1 : 0) + cursorOffset;
      return insertTokenAt(prev, at, text);
    });
  }, []);

  /** Insère l'accord détecté par le ChordDetector À LA POSITION DU CURSEUR
   *  du champ d'édition (durée par défaut : 1 temps = ronde — une grille
   *  construite en jouant s'écrit en rondes ; éditable ensuite dans la
   *  grille). Si le curseur n'a jamais été mesuré (aucune interaction),
   *  repli : fin de la grille. Fonction stable (aucune dépendance) : le
   *  parse debounce existant (300 ms sur `input`) met à jour la grille
   *  automatiquement. */
  const insertDetectedChord = useCallback((label: string) => {
    const token = `1:${label}`;
    const pos = inputCursorRef.current.start;
    setInput(prev => {
      // Curseur connu et dans le texte → insertion à cet endroit précis
      // (respecte l'indentation des balises, ajoute les espaces utiles).
      if (pos >= 0 && pos <= prev.length) {
        return insertTokenAt(prev, pos, token);
      }
      const cur = prev.trim();
      return cur ? `${cur} ${token}` : token;
    });
  }, []);

  /** Insère une CADENCE ENTIÈRE (plusieurs accords `1:…`) au curseur. */
  const insertCadenceText = useCallback((text: string) => {
    const pos = inputCursorRef.current.start;
    setInput(prev => {
      const at = pos >= 0 && pos <= prev.length ? pos : prev.length;
      return insertTokenAt(prev, at, text);
    });
  }, []);

  // Handler d'insertion STABLE pour PianoLivePanel (une fonction inline
  // relançait l'effet de polling à chaque render — risque de boucle).
  /** Insertion dans la GRILLE depuis la vue 🎹 Piano (bouton « + Grille ») —
   *  ex-comportement du mode Live, supprimé le 24/09/2026. */
  const handleGridInsert = useCallback(
    (chord: { label: string }) => insertDetectedChord(chord.label),
    [insertDetectedChord],
  );

  // ─── Rendu JSX ─────────────────────────────────────────────────────

  /** Génère le PDF de présentation du morceau (lyrics + accords + structure)
   *  depuis le champ d'édition — téléchargé via jsPDF. */
  const handlePdf = useCallback(() => {
    try {
      downloadGrillePdf(input, { titre: projectName, tempo, sig, pattern: drumPattern, groove });
      setStatus(`📄 PDF généré`);
      setStatusColor('text-green-400');
    } catch (e) {
      setStatus(`❌ PDF : ${e instanceof Error ? e.message : String(e)}`);
      setStatusColor('text-red-400');
    }
  }, [input, projectName, tempo, sig, groove, drumPattern]);

  return (
    <div
      className="bg-gray-950 flex justify-center px-4 sm:px-6 py-4 overflow-x-hidden"
      /* Hauteur EXTENSIBLE (phase 3) : l'app occupe exactement l'écran, et
         grandit si le projet exige plus de hauteur (beaucoup de pistes) → la
         page défile alors normalement. Le plancher est publié par DawView
         (`--chordzic-work-min-h`) ; +2rem = le rembourrage py-4. */
      style={{ minHeight: '100vh' }}
    >
      {sessionNotice && (
        <div className="fixed top-2 left-1/2 -translate-x-1/2 z-[100] flex items-center gap-2 rounded-lg border border-sky-700 bg-[#0b1620] px-3 py-1.5 text-[12px] text-sky-200 shadow-xl">
          📡 Session « {sessionNotice} » disponible
          <button className="rounded bg-sky-700 px-2 py-1 text-white" onClick={() => void reloadSession()}>Recharger</button>
          <button className="rounded border border-sky-800 px-2 py-1" onClick={() => setSessionNotice(null)}>Plus tard</button>
        </div>
      )}
      {/* Pleine largeur (option A — 21:37) : l'app occupe tout l'écran,
          les composants internes sont flex-wrap / pourcentages / fit scales.
          Coquille pleine hauteur (23/09) : les zones de travail se partagent
          la hauteur de l'écran et défilent EN INTERNE (pas de scroll page). */}
      <div className="w-full mx-auto flex flex-col h-full min-h-0">

        {/* Header */}
        <div className="flex items-center justify-between gap-3 mb-3 flex-wrap shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center">
              <Music className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">
                chordZic{projectName ? <span className="text-gray-400 font-normal"> — {projectName}</span> : null}
              </h1>
              <p className="text-xs text-gray-500">Moteur Harmonique - by Legoeland</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className={`text-xs font-mono ${statusColor}`}>{status}</span>
            {/* Indicateur d'auto-sauvegarde locale : rien n'est perdu à l'actualisation */}
            {lastAutosaveAt !== null && (
              <span
                className="text-[10px] text-emerald-500/90 font-mono shrink-0"
                title="Auto-sauvegarde locale active : la session est restaurée automatiquement en cas d'actualisation ou de fermeture (localStorage)."
              >
                💾 {new Date(lastAutosaveAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
            {/* Bouton « Nouveau projet » — placé dans la zone d'informations du
                header, aux côtés du bouton d'aide (demande Eric 22/09). */}
            <button
              onClick={requestNewProject}
              className="h-8 px-2.5 rounded-lg bg-gray-800 text-gray-300 border border-gray-700 hover:text-white hover:border-gray-500 transition-colors text-[11px] font-semibold shrink-0 flex items-center gap-1.5"
              title="Nouveau projet — efface la grille, les pistes et les réglages pour repartir de zéro"
            >
              <FilePlus2 className="w-3.5 h-3.5" /> Nouveau
            </button>
            {/* Commutateur de thème (mode jour / nuit), entre Nouveau et Aide */}
            <ThemeToggle />
            {/* Bouton aide : documentation utilisateur intégrée */}
            <button
              onClick={() => setShowHelp(true)}
              className="w-8 h-8 rounded-lg bg-gray-800 text-gray-400 border border-gray-700 hover:text-yellow-300 hover:border-gray-500 transition-colors text-sm font-bold shrink-0"
              title="Aide — documentation utilisateur"
            >
              ❓
            </button>
          </div>
        </div>

        {/* Zone de travail : occupe le reste de la hauteur de l'écran */}
        <div className="flex-1 min-h-0 flex flex-col">
        {/* Mode PostProd : édition audio multipiste (bounce du Navig) */}
        <React.Suspense fallback={<div className="p-6 text-sm text-gray-400">Chargement de l’espace de travail…</div>}>
        {postProdSession && showPostProd ? (
          <PostProdView
            session={postProdSession}
            engine={ppEngineRef.current}
            projectName={projectName}
            onBackToNavig={() => setShowPostProd(false)}
            onSessionChange={setPostProdSession}
            onStatus={(msg, color = 'text-gray-400') => { setStatus(msg); setStatusColor(color); }}
          />
        ) : (
          <DawView
            tracks={tracks}
            pianoNotes={pianoNotes}
            midiBlocks={midiBlocks}
            onMidiBlocksChange={setMidiBlocks}
            onMidiUndoPush={pushMidiUndo}
            audioTracks={audioTracks}
            audioTakes={audioTakes}
            onAudioTracksChange={setAudioTracks}
            onAudioTakeStored={(name) => setAudioTakes(prev => prev.includes(name) ? prev : [...prev, name])}
            onAudioUndoPush={pushAudioUndo}
            onAudioUndo={audioUndo}
            onAudioRedo={audioRedo}
            audioCanUndo={audioHistRef.current.undo.length > 0}
            audioCanRedo={audioHistRef.current.redo.length > 0}
            onUpdateAudioTrack={updateAudioTrack}
            onRemoveAudioTrack={removeAudioTrack}
            onAddAudioTrack={() => addTrack('audio')}
            onAttachAudioBuffers={attachAudioBuffers}
            playing={playing}
            hasWav={hasWav}
            tempo={tempo}
            loopOn={loopOn}
            locL={locL}
            locR={locR}
            onLocatorsChange={handleLocatorsChange}
            onPlay={play}
            serverAudio={serverAudio}
            onServerAudioChange={setServerAudio}
            onPrepare={preparePlayAlong}
            onExtractWav={handleExtractWav}
            onTempoChange={setTempo}
            onSetLoop={setLoopOn}
            onSave={() => setShowSaveModal(true)}
            onLoad={handleOpenLoad}
            onPresets={handleOpenPresets}
            onExport={handleExport}
            onImport={() => fileInputRef.current?.click()}
            onImportPdf={() => pdfImportRef.current?.click()}
            onAddTrack={() => setShowAddTrack(true)}
            sampleLoop={sampleLoop}
            onSampleLoopChange={updateSampleLoop}
            onRemoveTrack={requestRemoveTrack}
            onDuplicateTrack={duplicateTrack}
            onUpdateTrack={updateTrack}
            onTrackChannelChange={changeChannel}
            onReorderTracks={reorderTracks}
            onNotesChange={handlePianoRollChange}
            lockedBars={lockedBars}
            onRegenerateBars={handleRegenerateBars}
            onPlayMidiAll={playMidiAll}
            onHelp={() => setShowHelp(true)}
            automation={automation}
            folders={folders}
            onFoldersChange={setFolders}
            onRecAccompaniment={prepareRecAccompaniment}
            onAutomationChange={(ch, kind, curve) => setAutomation(prev => ({
              ...prev,
              [String(ch)]: { ...prev[String(ch)], [kind]: curve },
            }))}
            onShowNow={() => setNowModalClosed(false)}
            mode={mode}
            onSetMode={setMode}
            engine={engineRef.current}
            input={input}
            sig={sig}
            volume={volume}
            onSetVolume={setVolume}
            use432={use432}
            onSet432={setUse432}
            walkingBass={walkingBass}
            onSetWalkingBass={setWalkingBass}
            diatonicExt={diatonicExt}
            onSetDiatonicExt={setDiatonicExt}
            drumPattern={drumPattern}
            onSetDrumPattern={setDrumPattern}
            groove={groove}
            onSetGroove={setGroove}
            onSetSig={setSig}
            onPostProd={bounceToPostProd}
            renderInstruments={renderInstruments}
            onRenderInstrumentsChange={handleRenderInstrumentsChange}
            live={live}
            onLiveChange={handleLiveChange}
            liveBusy={liveBusy}
            liveError={liveError}
            onPreviewChord={previewGraphChord}
            onPreviewStopChord={stopGraphPreview}
            bouncing={bouncing}
            onSelectMpe={setActiveMpe}
            mpeActive={activeMpe !== null}
            onExportSection={exportSection}
            onExportPdf={handlePdf}
            onMidiExport={handleOpenMidiExport}
            onExport4Musicians={handleOpenExport4}
            reggaeVars={reggaeVars}
            reggaeCatalog={reggaeCatalog}
            salsaVars={salsaVars}
            onSalsaVarsChange={(v) => setSalsaVars(clampSalsa(v))}
            salsaCatalog={salsaCatalog}
            jazzVars={jazzVars}
            onJazzVarsChange={(v) => setJazzVars(clampJazz(v))}
            jazzCatalog={jazzCatalog}
            onReggaeVarsChange={setReggaeVars}
            drumKit={drumKit}
            drumKitRev={drumKitRev}
            kitTarget={kitTarget}
            onKitTargetChange={setKitTarget}
            onTrackKitChange={setTrackKit}
            onDrumKitChange={(n) => setTrackKit(kitTarget, n)}
            chords={chords} highlighted={highlighted} dragIdx={dragIdx}
            onClickChord={(c, beats) => { setSelectedChord(c); setSelectedPreviewBeats(beats); }}
            onDragStart={handleDragStart} onDragOver={handleDragOver}
            onDrop={handleDrop} onDragEnd={() => setDragIdx(null)}
            onDeleteRun={handleDeleteRun}
            onInputChange={setInput}
            inputCursorRef={inputCursorRef}
            onGridInsert={handleGridInsert}
            onInsertCadence={insertCadenceText}
            status={status}
            statusColor={statusColor}
            lastAutosaveAt={lastAutosaveAt}
            markers={markers}
            onMarkersChange={(m) => setMarkers(normalizeMarkers(m, totalBeatsForMarkers))}
            onInsertAnnotation={insertAnnotationTag}
            inputCaretRef={inputCaretRef}
          />
        )}
        </React.Suspense>
        </div>

        {/* Modal « accord en cours » — affiché dans les DEUX modes (Live et
            Navig) : seul le bouton ✕ le masque, la lecture continue. */}
        <ChordNowModal
          chords={chords}
          highlighted={nowChordIndex}
          playing={playing}
          marker={nowMarker}
          section={nowSection?.label ?? null}
          sectionCount={nowSection?.count ?? 1}
          closed={nowModalClosed} onClose={() => setNowModalClosed(true)}
        />

        {/* Input fichier caché (import JSON — utilisé dans les deux modes) */}
        <input ref={fileInputRef} type="file" accept=".json" onChange={handleImport} className="hidden" />

        {/* Input fichier caché (import GRILLE depuis un PDF) */}
        <input ref={pdfImportRef} type="file" accept=".pdf,application/pdf" onChange={handleImportPdf} className="hidden" />

        {/* Modals */}
        <SaveModal
          show={showSaveModal}
          onClose={() => setShowSaveModal(false)}
          onSave={handleSave}
          initialName={projectName ?? DEFAULT_PROJECT_NAME}
          existingFiles={savedGrilles.map(g => fileNameOf(g))}
          currentFile={projectName ?? undefined}
        />
        <SaveModal
          show={showExportModal}
          onClose={() => setShowExportModal(false)}
          onSave={doExport}
          title="📤 Exporter la grille en JSON"
          placeholder="Nom du fichier"
          buttonLabel="Exporter"
        />
        <LoadModal
          show={showLoadModal}
          onClose={() => setShowLoadModal(false)}
          grilles={savedGrilles}
          onLoad={handleLoad}
          onDelete={handleDeleteSave}
        />
        <NewProjectModal
          show={showNewProjectModal}
          onClose={() => setShowNewProjectModal(false)}
          onConfirm={confirmNewProject}
        />

        {/* EXPORT MIDI — multi-pistes (format 1) ou par piste */}
        <MidiExportModal
          show={showMidiExport}
          onClose={() => setShowMidiExport(false)}
          tracks={tracks}
          songName={midiSongName()}
          includeMuted={midiIncludeMuted}
          onToggleIncludeMuted={setMidiIncludeMuted}
          onExportAll={handleExportMidiAll}
          onExportTrack={handleExportMidiTrack}
          busy={midiBusy}
          status={midiMsg}
        />

        {/* EXPORT4MUSICIANS — un MP3 par piste cochée (mix sans cette piste) */}
        <Export4MusiciansModal
          show={showExport4}
          onClose={() => setShowExport4(false)}
          items={export4Items}
          selected={export4Sel}
          onToggle={toggleExport4}
          onToggleAll={toggleAllExport4}
          onExport={handleExport4Musicians}
          songName={projectName ?? (sanitizeFileName(input.slice(0, 24)) || 'grille')}
          countIn={export4CountIn}
          onCountInChange={setExport4CountIn}
          busy={export4Busy}
          progress={export4Progress}
          status={export4Msg}
        />

        {/* PRESETS DE SESSION — kit, instruments, pattern, groove, variabilité, FX */}
        <SessionPresetModal
          show={showPresets}
          onClose={() => setShowPresets(false)}
          presets={presets}
          onApplyFactory={applySessionPreset}
          onApplyEntry={handleApplyPresetEntry}
          onSave={handleSavePresetAs}
          onDelete={handleDeletePreset}
          busy={presetBusy}
          status={presetMsg}
          defaultName={projectName ?? ''}
        />

        {/* Choix du type de piste à ajouter : instrument ou drums */}
        {showAddTrack && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60">
            <div className="bg-gray-900 rounded-xl border border-gray-700 shadow-2xl max-w-md w-full mx-4 p-5">
              <div className="flex items-center gap-2 mb-4">
                <span className="text-xl">➕</span>
                <h3 className="text-white font-bold">Ajouter une piste</h3>
              </div>
              <div className="grid gap-2 mb-4">
                <button
                  onClick={() => addTrack('inst')}
                  className="flex items-center gap-3 px-4 py-3 rounded-lg bg-gray-800 border border-gray-700 hover:border-blue-500 hover:bg-gray-750 text-left transition-colors"
                >
                  <span className="text-2xl">🎹</span>
                  <span>
                    <span className="block text-white text-sm font-bold">Piste instrument</span>
                    <span className="block text-xs text-gray-500">Instrument GM au choix (128), notes mélodiques</span>
                  </span>
                </button>
                <button
                  onClick={() => addTrack('drums')}
                  className="flex items-center gap-3 px-4 py-3 rounded-lg bg-gray-800 border border-gray-700 hover:border-red-400 hover:bg-gray-750 text-left transition-colors"
                >
                  <span className="text-2xl">🥁</span>
                  <span>
                    <span className="block text-white text-sm font-bold">Piste drums / percussion</span>
                    <span className="block text-xs text-gray-500">Kit de percussion GM — canal 9 s'il est libre, sinon canal libre (banque percussion)</span>
                  </span>
                </button>
                <button
                  onClick={() => addTrack('audio')}
                  className="flex items-center gap-3 px-4 py-3 rounded-lg bg-gray-800 border border-gray-700 hover:border-cyan-400 hover:bg-gray-750 text-left transition-colors"
                >
                  <span className="text-2xl">🎙️</span>
                  <span>
                    <span className="block text-white text-sm font-bold">Piste audio</span>
                    <span className="block text-xs text-gray-500">Enregistre l'instrument branché (Roland USB) — piste vierge, ● REC sur sa lane, WAV 24 bits, calée sur la grille</span>
                  </span>
                </button>
              </div>
              <div className="flex justify-end">
                <button
                  onClick={() => setShowAddTrack(false)}
                  className="px-4 py-2 rounded-lg bg-gray-800 text-gray-300 border border-gray-700 hover:bg-gray-700 text-sm"
                >
                  Annuler
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Confirmation de suppression de piste (jamais de suppression directe) */}
        {pendingDeleteTrack && (() => {
          const t = pendingDeleteTrack;
          const noteCount = (pianoNotes[t.channel] ?? []).length;
          return (
            <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60">
              <div className="bg-gray-900 rounded-xl border border-red-800/70 shadow-2xl max-w-md w-full mx-4 p-5">
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-xl">{'\ud83d\uddd1\ufe0f'}</span>
                  <h3 className="text-white font-bold">Supprimer la piste « {t.label} » ?</h3>
                </div>
                <p className="text-gray-300 text-sm leading-relaxed mb-4">
                  Canal <b className="text-white">{t.channel}</b>
                  {noteCount > 0 && (
                    <> — <b className="text-red-400">{noteCount} note{noteCount > 1 ? 's' : ''}</b> dans son piano roll</>
                  )}
                  {' '}seront définitivement supprimés. Cette action est irréversible.
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => setPendingDeleteTrack(null)}
                    className="px-4 py-2 rounded-lg bg-gray-800 text-gray-300 border border-gray-700 hover:bg-gray-700 text-sm"
                  >
                    Annuler
                  </button>
                  <button
                    onClick={confirmRemoveTrack}
                    className="px-4 py-2 rounded-lg bg-red-700 text-white hover:bg-red-600 text-sm font-bold"
                  >
                    {'\ud83d\uddd1\ufe0f'} Supprimer
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        <ChordDetailModal
          chord={selectedChord} chordIdx={selectedChordIdx}
          chordsCount={chords.length} playing={() => playing}
          previewBeats={selectedPreviewBeats}
          onClose={() => setSelectedChord(null)}
          onTogglePlay={() => { if (playing) stop(); else if (selectedChord) playChordPreview(selectedChord, selectedPreviewBeats); }}
          onPrev={() => {
            // Navigation par RUN : on remonte au début du run précédent.
            const prevStart = selectedChordIdx > 0 ? runBounds(chords, selectedChordIdx - 1).start : -1;
            const n = prevStart >= 0 ? chords[prevStart] : undefined;
            if (n) {
              const b = runBounds(chords, prevStart);
              setSelectedChord(n); setSelectedPreviewBeats((b.end - b.start) * 4 / n.time);
              if (playing) playChordPreview(n, (b.end - b.start) * 4 / n.time);
            }
          }}
          onNext={() => {
            // Le run suivant commence à la fin du run courant.
            const nextStart = selectedChordIdx >= 0 ? runBounds(chords, selectedChordIdx).end : selectedChordIdx + 1;
            const n = nextStart < chords.length ? chords[nextStart] : undefined;
            if (n) {
              const b = runBounds(chords, nextStart);
              setSelectedChord(n); setSelectedPreviewBeats((b.end - b.start) * 4 / n.time);
              if (playing) playChordPreview(n, (b.end - b.start) * 4 / n.time);
            }
          }}
          onUpdateChord={handleUpdateChord}
        />

        {/* Aide utilisateur */}
        <React.Suspense fallback={null}>
          <HelpModal show={showHelp} onClose={() => setShowHelp(false)} />
        </React.Suspense>

        {/* Modal 🎛 MPE — le module sélectionné dans le menu (Seaboard,
            Push 3 — pads, et les futurs contrôleurs du registry). */}
        {activeMpe && (() => {
          const Modal = getMpeModule(activeMpe).modal;
          return <Modal onClose={() => setActiveMpe(null)} />;
        })()}

        <div className="text-center mt-4 text-[10px] text-gray-700">
          chordJAVA v2 by Legoeland · Render WAV · {AudioEngine.INSTRUMENTS.length} instruments · {use432 ? 'A=432Hz' : 'A=440Hz'}
        </div>

      </div>
    </div>
  );
}

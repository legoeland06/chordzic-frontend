/**
 * AudioClipEditor — édition des blocs waveform d'une piste AUDIO (mode
 * Navig). Chaque clip est un BLOC ÉDITABLE dans la lane :
 *  - glisser le bloc → DÉPLACER (startBeat) ;
 *  - poignées de bord gauche/droite → RÉDUIRE / ÉLARGIR (fenêtre sur le
 *    buffer complet : le contenu coupé reste disponible, élargir restaure) ;
 *  - clic sur le corps d'un bloc = SÉLECTION + ancre de coupe (ligne
 *    pointillée, aimantée sur la grille choisie) ; ✂️ Scinder coupe le
 *    bloc EN DEUX à cet endroit (sinon au playhead, sinon au centre) ;
 *  - clic sur le FOND de la lane = déplacer la tête de lecture (scrub) ;
 *  - presse-papiers projet : 📋 Copier / ✂️ Couper / 📥 Coller le bloc
 *    (même piste : à la tête de lecture · autre piste : mêmes emplacements) ;
 *  - clic = sélection → badge d'actions sur le bloc.
 *
 * ⚠️ Drags : écouteurs posés sur WINDOW au pointerdown (jamais sur les
 * éléments) — sinon l'événement remonte et chaque mouvement est appliqué
 * DEUX fois (trim « géométrique » au lieu de linéaire).
 *
 * ⚠️ Canvas : le FOND de lane est FENÊTRÉ (on ne dessine que la partie
 * visible : props scrollLeft/viewportW) et les waveforms sont plafonnées à
 * MAX_WAVE_PX — jamais de canvas plus large que le viewport : le zoom peut
 * monter sans planter (limites navigateur) ni rame.
 *
 * Pendant un enregistrement sur la piste, un APERÇU EN DIRECT (props
 * `preview`) dessine la waveform qui grandit en temps réel (~10×/s).
 */
import React, { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Copy, ClipboardPaste, Scissors } from 'lucide-react';
import { computePeaksFromChannels } from '../lib/peaks';
import {
  canGroup, clampGroupDelta, clickSelection, expandSelectionWithGroups,
  groupSelection, hasGrouped, ungroupSelection,
} from '../lib/blockGroups';
import {
  AUDIO_CLIP_MIN_SEC,
  applyCarriedBuffers,
  beatsFromSec,
  clipDurationBeats,
  clipDurationSec,
  cutClipAtSnap,
  duplicateClipConcat,
  makeAudioTrackId,
  pasteAudioClips,
  removeClip,
  snapBeatToGrid,
  trimClipLeftSnap,
  trimClipRightSnap,
  type AudioClipDoc,
  type AudioTrackState,
} from '../lib/audioClip';
import { getProjectClipboard, isAudioClipboard, makeAudioClipboard, setProjectClipboard } from '../lib/projectClipboard';
import { stretchAudioWindow, decodeServerAudioFile, STRETCH_MIN, STRETCH_MAX } from '../lib/audioStretch';
import { firstGridBeat, laneGridLineX } from '../lib/laneGrid';
import PlayheadLine from './PlayheadLine';
import { couleursPisteAudio, paletteCanvas } from '../lib/palette';
import { useTheme } from '../lib/theme';

const BLOCK_COLOR = '#26d3ff';
const PREVIEW_COLOR = '#ffb347';
const HANDLE_W = 8;
/** Résolution maximale d'un canvas de waveform (au-delà : étiré en CSS).
 * Borne la mémoire quoi qu'il arrive (blocs très longs + zoom fort). */
const MAX_WAVE_PX = 8192;

/** Aperçu d'enregistrement en direct (fourni par DawView). */
export interface LivePreview {
  active: boolean;
  /** Incrémenté ~10×/s : force le redessin de l'aperçu. */
  version: number;
  startBeat: number;
  /** Min/max PAR CHUNK reçus depuis l'ancre. */
  min: number[];
  max: number[];
  /** Échantillons cumulés (axe du temps linéaire). */
  cum: number[];
  sampleRate: number;
}

export default memo(function AudioClipEditor({
  track, tempo, totalBeats, contentWidthPx, height, onScrub, onClipsChange, getPlayheadBeat, preview, snapUnit,
  scrollLeft = 0, viewportW = 0, onGestureStart, onGestureEnd,
}: {
  track: AudioTrackState;
  tempo: number;
  totalBeats: number;
  contentWidthPx: number;
  height: number;
  onScrub: (beats: number) => void;
  /** Nouvelle liste de clips (après déplacement/trim/coupe/collage). */
  onClipsChange: (clips: AudioClipDoc[]) => void;
  /** Position courante de la tête de lecture (beats) — pour la coupe. */
  getPlayheadBeat: () => number;
  /** Waveform live pendant un enregistrement sur cette piste (optionnel). */
  preview?: LivePreview | null;
  /** Aimant de grille en beats (0 = désactivé — placement/trim libres). */
  snapUnit?: number;
  /** Décalage horizontal du viewport (px dans le contenu) — fond fenêtré. */
  scrollLeft?: number;
  /** Largeur du viewport (px) — fond fenêtré. */
  viewportW?: number;
  /** Début d'un geste d'édition (drag ou action discrète) — historique undo. */
  onGestureStart?: () => void;
  /** Fin d'un geste d'édition (l'undo n'est poussé que si l'état a changé). */
  onGestureEnd?: () => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const sx = totalBeats > 0 ? contentWidthPx / totalBeats : 1;
  const muted = track.mute;
  const unit = snapUnit && snapUnit > 0 ? snapUnit : 0;
  /** Hauteur de la zone BASSE des bords = étirement (WSOLA) ; le haut reste
   *  la fenêtre d'audition (trim). */
  const stretchZoneH = Math.max(10, Math.min(20, Math.floor(height * 0.35)));
  const trimZoneH = Math.max(2, height - stretchZoneH);

  /** Durée du buffer d'un clip (pour borner les trims) — sans buffer chargé,
   * on borne à la fenêtre actuelle (on peut réduire, pas étendre). */
  const bufferDurOf = (c: AudioClipDoc): number => {
    const b = (c as AudioClipDoc & { buffer?: AudioBuffer | null }).buffer;
    return b?.duration ?? Math.max(c.srcEndSec, c.srcStartSec + AUDIO_CLIP_MIN_SEC);
  };

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [anchorId, setAnchorId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  /** Menu CONTEXTUEL d'un bloc (clic droit) : scinder, dupliquer, copier,
   *  couper, coller, supprimer — avec undo. */
  const [dupMenu, setDupMenu] = useState<{ clipId: string; x: number; y: number } | null>(null);
  const [dupFactor, setDupFactor] = useState(2);
  const [stretchFactor, setStretchFactor] = useState(1);
  const [stretchBusy, setStretchBusy] = useState(false);
  const [stretchError, setStretchError] = useState<string | null>(null);
  /** Aperçu pendant un étirement À LA SOURIS (bord BAS d'un bloc) :
   *  aucune requête serveur avant le relâchement — on ne fait que dessiner. */
  const [stretchPreview, setStretchPreview] = useState<{
    clipId: string;
    startBeat: number;
    durationBeats: number;
    ratio: number;
    edge: 'L' | 'R';
  } | null>(null);
  /** Ancre de coupe : dernier clic sur le corps d'un bloc (beat BRUT). */
  const [cutAnchor, setCutAnchor] = useState<{ clipId: string; beatRaw: number } | null>(null);
  const cutAnchorRef = useRef(cutAnchor);
  cutAnchorRef.current = cutAnchor;
  type DragMode = 'move' | 'trimL' | 'trimR' | 'stretchL' | 'stretchR';
  const dragRef = useRef<{
    mode: DragMode;
    clipId: string;
    startX: number;
    origStartBeat: number;
    origEndBeat: number;
    origSrc: [number, number];
    unit: number;
    /** Blocs emportés par le geste (sélection + groupes). */
    moveIds: Set<string>;
    /** Liste au moment du pointerdown (base du déplacement groupé). */
    origClips: AudioClipDoc[];
    /** Dernier ratio calculé pendant un étirement souris. */
    stretchRatio?: number;
    /** Géométrie finale exacte (snap) à réappliquer après le serveur. */
    stretchStartBeat?: number;
    stretchDurationSec?: number;
    move: (ev: PointerEvent) => void;
    up: () => void;
  } | null>(null);

  /** Beat du contenu sous un clientX (repère de la lane, pleine largeur). */
  const beatAtX = (clientX: number): number => {
    const rect = wrapRef.current?.getBoundingClientRect();
    const left = rect?.left ?? 0;
    return (clientX - left) / Math.max(1, sx);
  };

  /** Démarre un drag (corps du bloc, bord HAUT = trim, bord BAS = stretch).
   *  Les écouteurs sont posés sur WINDOW : chaque pointermove n'est appliqué
   *  QU'UNE FOIS (pas de remontée d'événement). Pendant un étirement, on ne
   *  touche PAS aux clips : on dessine un aperçu, puis on appelle le serveur
   *  (WSOLA) une seule fois au relâchement. */
  const startDrag = (
    e: React.PointerEvent,
    clip: AudioClipDoc,
    edge: 'L' | 'R' | 'stretchL' | 'stretchR' | null,
  ) => {
    if (dragRef.current) return;
    e.stopPropagation();
    e.preventDefault();
    const isStretch = edge === 'stretchL' || edge === 'stretchR';
    const mods = { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey };
    if (edge === null && (mods.ctrl || mods.shift)) {
      // Ctrl/Cmd = bascule, Maj = plage : on ne démarre PAS de drag.
      const r = clickSelection(track.clips.map(c => c.id), selectedIds, clip.id, mods, anchorId);
      setSelectedIds(expandSelectionWithGroups(track.clips, r.selected));
      setAnchorId(r.anchor);
      return;
    }
    // Clic simple sur un bloc déjà sélectionné → on déplace TOUTE la sélection ;
    // sinon la sélection devient ce bloc (étendu à son groupe).
    const selection = selectedIds.has(clip.id)
      ? selectedIds
      : expandSelectionWithGroups(track.clips, new Set([clip.id]));
    setSelectedIds(selection);
    setAnchorId(clip.id);
    if (!isStretch) onGestureStart?.();
    setDragging(true);
    // Clic sur le CORPS du bloc : ancre de coupe (position brute, aimantée
    // au moment de scinder — la grille peut changer entre-temps).
    if (edge === null) {
      setCutAnchor({ clipId: clip.id, beatRaw: beatAtX(e.clientX) });
    }
    const mode: DragMode = edge === 'L' ? 'trimL'
      : edge === 'R' ? 'trimR'
      : edge === 'stretchL' ? 'stretchL'
      : edge === 'stretchR' ? 'stretchR'
      : 'move';
    const d: {
      mode: DragMode;
      clipId: string;
      startX: number;
      origStartBeat: number;
      origEndBeat: number;
      origSrc: [number, number];
      unit: number;
      moveIds: Set<string>;
      origClips: AudioClipDoc[];
      stretchRatio?: number;
      stretchStartBeat?: number;
      stretchDurationSec?: number;
      move: (ev: PointerEvent) => void;
      up: () => void;
    } = {
      mode,
      clipId: clip.id,
      startX: e.clientX,
      origStartBeat: clip.startBeat,
      origEndBeat: clip.startBeat + clipDurationBeats(clip, tempo),
      origSrc: [clip.srcStartSec, clip.srcEndSec],
      unit,
      moveIds: edge === null ? selection : new Set([clip.id]),
      origClips: track.clips,
      move: () => {},
      up: () => {},
    };
    d.move = (ev: PointerEvent) => {
      const deltaBeats = (ev.clientX - d.startX) / Math.max(1, sx);
      const current = track.clips.find(c => c.id === d.clipId);
      const bd = current ? bufferDurOf(current) : 0;
      if (d.mode === 'move') {
        // Déplacement GROUPÉ : le début du bloc saisi est aimanté (ou libre
        // si unit = 0), puis le MÊME delta réel est appliqué à toute la
        // sélection — borné pour que tous les blocs restent ≥ 0.
        const raw = d.origStartBeat + deltaBeats;
        const mainStart = d.unit > 0 ? snapBeatToGrid(raw, d.unit) : raw;
        const wanted = mainStart - d.origStartBeat;
        const spans = d.origClips
          .filter(c => d.moveIds.has(c.id))
          .map(c => ({ start: c.startBeat, end: c.startBeat + clipDurationBeats(c, tempo) }));
        const real = clampGroupDelta(spans, wanted);
        if (real === 0) { onClipsChange(d.origClips); return; }
        onClipsChange(d.origClips.map(c => d.moveIds.has(c.id)
          ? { ...c, startBeat: Math.max(0, c.startBeat + real) }
          : c));
      } else if (d.mode === 'trimR') {
        // Réduire/élargir la fin (fenêtre d'audition) : beat de FIN aimanté
        const endRaw = d.origEndBeat + deltaBeats;
        onClipsChange(trimClipRightSnap(track.clips, d.clipId, endRaw, d.unit, tempo, bd));
      } else if (d.mode === 'trimL') {
        // Réduire/élargir le début (fenêtre) : beat de DÉBUT aimanté
        const startRaw = d.origStartBeat + deltaBeats;
        onClipsChange(trimClipLeftSnap(track.clips, d.clipId, startRaw, d.unit, tempo, bd));
      } else {
        // ÉTIREMENT (WSOLA) : bord DROIT = début fixe ; bord GAUCHE = fin fixe.
        const oldDur = Math.max(1e-6, d.origEndBeat - d.origStartBeat);
        const minDur = Math.max(beatsFromSec(AUDIO_CLIP_MIN_SEC, tempo), oldDur * STRETCH_MIN);
        const maxDur = oldDur * STRETCH_MAX;
        let startBeat = d.origStartBeat;
        let width = oldDur;
        if (d.mode === 'stretchR') {
          const rawRight = d.origEndBeat + deltaBeats;
          const right = d.unit > 0 ? snapBeatToGrid(rawRight, d.unit) : rawRight;
          width = Math.max(minDur, Math.min(maxDur, right - d.origStartBeat));
          startBeat = d.origStartBeat;
        } else {
          const rawLeft = d.origStartBeat + deltaBeats;
          let left = d.unit > 0 ? snapBeatToGrid(rawLeft, d.unit) : rawLeft;
          left = Math.max(0, left);
          width = Math.max(minDur, Math.min(maxDur, d.origEndBeat - left));
          startBeat = d.origEndBeat - width;
        }
        const ratio = width / oldDur;
        d.stretchRatio = ratio;
        d.stretchStartBeat = startBeat;
        d.stretchDurationSec = width * 60 / Math.max(1, tempo);
        setStretchPreview({
          clipId: d.clipId,
          startBeat,
          durationBeats: width,
          ratio,
          edge: d.mode === 'stretchR' ? 'R' : 'L',
        });
      }
    };
    d.up = () => {
      window.removeEventListener('pointermove', d.move);
      window.removeEventListener('pointerup', d.up);
      window.removeEventListener('pointercancel', d.up);
      if (dragRef.current === d) dragRef.current = null;
      setDragging(false);
      if (d.mode === 'stretchL' || d.mode === 'stretchR') {
        const ratio = d.stretchRatio ?? 1;
        if (Math.abs(ratio - 1) >= 0.005) {
          // Laisse l'aperçu visible pendant l'étirement serveur (WSOLA).
          // On transmet la géométrie EXACTE du snap (début + durée cible) :
          // le serveur arrondit au sample près, mais le bloc doit rester
          // exactement sur la grille.
          void applyStretchClip(d.clipId, ratio, {
            startBeat: d.mode === 'stretchL' ? d.stretchStartBeat : undefined,
            durationSec: d.stretchDurationSec,
          }).finally(() => setStretchPreview(null));
        } else {
          setStretchPreview(null);
        }
      } else {
        onGestureEnd?.();
      }
    };
    dragRef.current = d;
    window.addEventListener('pointermove', d.move);
    window.addEventListener('pointerup', d.up);
    window.addEventListener('pointercancel', d.up);
  };

  /** Clic sur le FOND de la lane → déplacer la tête de lecture (scrub).
   * Les pointerdown des blocs/poignées font stopPropagation : ici on ne
   * reçoit que les clics hors blocs. */
  const handleBgPointerDown = (e: React.PointerEvent) => {
    if (dragRef.current) return;
    if ((e.target as HTMLElement | null)?.closest?.('[data-clip-block]')) return;
    setDupMenu(null);
    const beat = Math.max(0, Math.min(totalBeats, beatAtX(e.clientX)));
    onScrub(beat);
  };

  /** Scinde un bloc par son id (menu contextuel / barre d'outils). */
  const splitClipById = (clipId: string) => {
    const clip = track.clips.find(c => c.id === clipId);
    if (!clip) return;
    onGestureStart?.();
    const next = cutClipAtSnap(track.clips, clip.id, cutBeatFor(clip), unit, tempo);
    if (next !== track.clips) {
      onClipsChange(next);
      setSelectedIds(new Set());
    }
    onGestureEnd?.();
    setDupMenu(null);
  };

  /** Supprime un bloc par son id (avec undo). */
  const removeClipById = (clipId: string) => {
    onGestureStart?.();
    onClipsChange(removeClip(track.clips, clipId));
    setSelectedIds(prev => new Set([...prev].filter(id => id !== clipId)));
    onGestureEnd?.();
    setDupMenu(null);
  };

  /** Copie un bloc par son id dans le presse-papiers projet. */
  const copyClipById = (clipId: string) => {
    const clip = track.clips.find(c => c.id === clipId);
    if (!clip) return;
    setProjectClipboard(makeAudioClipboard([clip], track.id, track.name, false));
    setDupMenu(null);
  };

  /** Coupe un bloc : copie puis suppression (avec undo). */
  const cutClipById = (clipId: string) => {
    copyClipById(clipId);
    removeClipById(clipId);
  };

  /** 🧬 DUPLIQUE un bloc par CONCATÉNATION : `factor` copies collées à la
   *  suite (le bloc doublé pour factor = 1). Demande Eric 18/09/2026. */
  const duplicateClip = (clipId: string, factor: number) => {
    onGestureStart?.();
    const next = duplicateClipConcat(track.clips, clipId, factor, tempo);
    if (next !== track.clips) onClipsChange(next);
    onGestureEnd?.();
    setDupMenu(null);
  };

  /** ⏱ Étire le bloc (WSOLA côté serveur) : durée × facteur sans changer le
   *  pitch. Le serveur crée un nouveau WAV ; le bloc pointe dessus (l'original
   *  reste intact dans ~/ChordZIC/audio/). Appelé par le menu contextuel ET
   *  par le drag du BORD BAS. */
  const applyStretchClip = async (
    clipId: string,
    factor: number,
    opts?: { startBeat?: number; durationSec?: number },
  ) => {
    const clip = track.clips.find(c => c.id === clipId);
    if (!clip || !clip.file) { setStretchError('bloc audio sans fichier sauvegardé'); return; }
    // Pas d'arrondi à 2 décimales ici : un drag souris transmet un ratio
    // précis (ex. 10/7) pour que la durée finale reste exactement sur le snap.
    const ratio = Math.max(STRETCH_MIN, Math.min(STRETCH_MAX, Number.isFinite(factor) ? factor : 1));
    if (Math.abs(ratio - 1) < 0.005) {
      setStretchError('Choisis un facteur différent de 1');
      return;
    }
    setStretchBusy(true);
    setStretchError(null);
    onGestureStart?.();
    try {
      const res = await stretchAudioWindow(clip.file, clip.srcStartSec, clip.srcEndSec, ratio);
      const buffer = await decodeServerAudioFile(res.file);
      if (!buffer) throw new Error('WAV étiré illisible');
      const finalDurationSec = opts?.durationSec && opts.durationSec > 0 ? opts.durationSec : res.durationSec;
      const next = track.clips.map(c => {
        if (c.id !== clip.id) return c;
        const updated = {
          ...c,
          file: res.file,
          srcStartSec: 0,
          srcEndSec: finalDurationSec,
          ...(opts?.startBeat !== undefined ? { startBeat: Math.max(0, opts.startBeat) } : {}),
        };
        return { ...updated, buffer } as AudioClipDoc;
      });
      onClipsChange(next);
      setDupMenu(null);
    } catch (e) {
      setStretchError(e instanceof Error ? e.message : 'étirement impossible');
    } finally {
      setStretchBusy(false);
      onGestureEnd?.();
    }
  };

  /** Clic droit sur un bloc → menu contextuel complet. */
  const openClipMenu = (e: React.MouseEvent, clip: AudioClipDoc) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedIds(selectedIds.has(clip.id)
      ? selectedIds
      : expandSelectionWithGroups(track.clips, new Set([clip.id])));
    setAnchorId(clip.id);
    const rect = wrapRef.current?.getBoundingClientRect();
    setDupFactor(2);
    setStretchFactor(1);
    setStretchError(null);
    setDupMenu({
      clipId: clip.id,
      x: Math.max(0, (e.clientX - (rect?.left ?? 0))) - 60,
      y: Math.max(0, (e.clientY - (rect?.top ?? 0)) + 6),
    });
  };

  /** Beat de coupe effectif pour un clip : ancre du clic (aimantée) si elle
   * est dedans, sinon playhead (aimanté) s'il est dedans, sinon le centre. */
  const cutBeatFor = (clip: AudioClipDoc): number => {
    const start = clip.startBeat;
    const end = start + clipDurationBeats(clip, tempo);
    const a = cutAnchorRef.current;
    if (a && a.clipId === clip.id) {
      const snapped = snapBeatToGrid(a.beatRaw, unit);
      if (snapped > start && snapped < end) return snapped;
    }
    const head = snapBeatToGrid(getPlayheadBeat(), unit);
    if (head > start && head < end) return head;
    return snapBeatToGrid(start + (end - start) / 2, unit);
  };

  /** Scinde le clip sélectionné EN DEUX à l'endroit cliqué (grille) — sinon
   * au playhead, sinon au centre. */
  const splitSelected = () => {
    const id = anchorId && selectedIds.has(anchorId) ? anchorId : [...selectedIds][0];
    if (id) splitClipById(id);
  };

  // ── Presse-papiers audio (TOUTE la sélection) ─────────────────────────
  const selectedClips = () => track.clips.filter(c => selectedIds.has(c.id));
  const copySelected = () => {
    const clips = selectedClips();
    if (clips.length > 0) setProjectClipboard(makeAudioClipboard(clips, track.id, track.name, false));
  };
  const cutSelected = () => {
    if (selectedIds.size === 0) return;
    setProjectClipboard(makeAudioClipboard(selectedClips(), track.id, track.name, false));
    onGestureStart?.();
    onClipsChange(track.clips.filter(c => !selectedIds.has(c.id)));
    setSelectedIds(new Set());
    onGestureEnd?.();
    setDupMenu(null);
  };
  const removeSelected = () => {
    if (selectedIds.size === 0) return;
    onGestureStart?.();
    onClipsChange(track.clips.filter(c => !selectedIds.has(c.id)));
    setSelectedIds(new Set());
    onGestureEnd?.();
    setDupMenu(null);
  };
  /** Colle le presse-papiers audio DANS CETTE piste :
   *  - même piste d'origine → relatif : minStart posé sur la TÊTE DE LECTURE ;
   *  - autre piste → miroir : mêmes emplacements (startBeat absolus). */
  const pasteHere = () => {
    const cb = getProjectClipboard();
    if (!isAudioClipboard(cb)) return;
    const mode = cb.sourceTrackId === track.id ? 'relative' : 'mirror';
    const anchorRaw = mode === 'relative' ? getPlayheadBeat() : 0;
    onGestureStart?.();
    const next = pasteAudioClips(track.clips, cb.audioClips, mode, anchorRaw, unit, makeAudioTrackId);
    if (next !== track.clips) {
      // Collage inter-pistes : les buffers des fichiers inconnus de CETTE
      // piste sont transportés par le presse-papiers (fix 07/09) — sans
      // eux, seuls les cadres étaient collés (ni waveform ni son).
      onClipsChange(applyCarriedBuffers(next, cb.audioBuffers ?? {}));
      setSelectedIds(new Set());
    }
    onGestureEnd?.();
  };

  /** Marqueur de coupe du clip sélectionné : ancre aimantée si dans le bloc. */
  const cutMarkerOf = (clip: AudioClipDoc): number | null => {
    if (cutAnchor?.clipId !== clip.id) return null;
    const snapped = snapBeatToGrid(cutAnchor.beatRaw, unit);
    const start = clip.startBeat;
    const end = start + clipDurationBeats(clip, tempo);
    return snapped > start && snapped < end ? snapped : null;
  };

  return (
    <div
      ref={wrapRef}
      className="relative w-full select-none"
      style={{ height }}
      onPointerDown={handleBgPointerDown}
      title="Clic sur le fond : déplacer la tête de lecture · Molette : zoomer"
    >
      <LaneBackground sx={sx} totalBeats={totalBeats} contentWidthPx={contentWidthPx} height={height} muted={muted} scrollLeft={scrollLeft} viewportW={viewportW} />

      {track.clips.map(clip => {
        const preview = stretchPreview?.clipId === clip.id ? stretchPreview : null;
        const durSec = clipDurationSec(clip);
        const durBeats = preview ? preview.durationBeats : (durSec * tempo) / 60;
        const viewStartBeat = preview ? preview.startBeat : clip.startBeat;
        const x = Math.max(0, viewStartBeat) * sx;
        const w = Math.max(2, durBeats * sx);
        const selected = selectedIds.has(clip.id);
        const marker = anchorId === clip.id ? cutMarkerOf(clip) : null;
        return (
          <div
            key={clip.id}
            data-clip-block
            className="absolute top-0 z-10"
            style={{ left: x, width: w, height, cursor: dragging ? 'grabbing' : 'grab', touchAction: 'none' }}
            onPointerDown={(e) => startDrag(e, clip, null)}
            onContextMenu={(e) => openClipMenu(e, clip)}
            onDoubleClick={() => { setSelectedIds(new Set([clip.id])); setAnchorId(clip.id); }}
            title="Glisser : déplacer · bord HAUT : réduire/élargir la fenêtre · bord BAS : étirer/contracter sans changer le pitch · clic : sélectionner + point de coupe (✂️ Scinder) · CLIC DROIT : multiduplication (facteur)"
          >
            <div
              className="absolute inset-0 overflow-hidden rounded-sm"
              style={{ border: `1px solid ${muted ? '#2b4a55' : selected ? '#a8ecff' : '#4a8fa8'}`, opacity: clip.muted ? 0.45 : 1 }}
            >
              <ClipWaveform
                buffer={(clip as AudioClipDoc & { buffer?: AudioBuffer | null }).buffer ?? null}
                srcStartSec={clip.srcStartSec}
                srcEndSec={clip.srcEndSec}
                widthPx={Math.max(2, Math.floor(w))}
                heightPx={height}
                muted={muted}
                loading={!!clip.file && !(clip as AudioClipDoc & { buffer?: AudioBuffer | null }).buffer}
              />
              {marker !== null && (
                <div
                  className="pointer-events-none absolute top-0 bottom-0 z-10 border-l border-dashed"
                  style={{ left: (marker - clip.startBeat) * sx, borderColor: '#a8ecff' }}
                  title="Point de coupe (aimanté à la grille)"
                />
              )}
              {preview && (
                <span className="pointer-events-none absolute top-1 left-1 z-20 rounded border border-violet-500/70 bg-black/80 px-1 py-0.5 text-[9px] text-violet-200">
                  ⏱ ×{preview.ratio.toFixed(2)}
                </span>
              )}
              {clip.groupId && (
                <span
                  className="pointer-events-none absolute bottom-0.5 right-0.5 z-20 text-[9px] text-amber-300"
                  title="Bloc groupé — il se déplace avec son groupe"
                >⛓</span>
              )}
              {selected && anchorId === clip.id && (
                <span className="absolute top-0.5 left-0.5 z-20 flex items-center gap-0.5 rounded bg-black/85 border border-cyan-500/60 px-1 py-0.5">
                  <button
                    className="text-cyan-200 hover:bg-cyan-900 rounded px-0.5 text-[10px] leading-none"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => { e.stopPropagation(); splitSelected(); }}
                    title="Scinder le bloc EN DEUX à l'endroit cliqué (aimanté à la grille) — sinon au playhead, sinon au centre"
                  >
                    ✂️
                  </button>
                  <button
                    className="text-cyan-200 hover:bg-cyan-900 rounded px-0.5 text-[10px] leading-none"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => { e.stopPropagation(); duplicateClip(clip.id, 1); }}
                    title="Dupliquer ce bloc : concaténation du bloc avec lui-même (une copie collée juste après) — clic droit sur le bloc pour un facteur"
                  >
                    🧬
                  </button>
                  <button
                    className="text-cyan-200 hover:bg-cyan-900 rounded p-0.5"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => { e.stopPropagation(); copySelected(); }}
                    title="Copier ce bloc (presse-papiers projet)"
                  >
                    <Copy className="w-2.5 h-2.5" />
                  </button>
                  <button
                    className="text-amber-200 hover:bg-amber-900/50 rounded p-0.5"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => { e.stopPropagation(); cutSelected(); }}
                    title="Couper : copier PUIS retirer ce bloc de la piste"
                  >
                    <Scissors className="w-2.5 h-2.5" />
                  </button>
                  <button
                    className="text-cyan-200 hover:bg-cyan-900 rounded p-0.5"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => { e.stopPropagation(); pasteHere(); }}
                    title="Coller dans cette piste — même piste : à la tête de lecture · autre piste : mêmes emplacements"
                  >
                    <ClipboardPaste className="w-2.5 h-2.5" />
                  </button>
                  <button
                    className="text-red-300 hover:bg-red-900/60 rounded px-0.5 text-[10px] leading-none"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      removeSelected();
                    }}
                    title="Supprimer ce bloc (la piste reste, vierge s'il était seul)"
                  >
                    🗑
                  </button>
                </span>
              )}
            </div>
            {/* Bords HAUT = fenêtre d'audition (trim) · bords BAS = étirement
                temporel SANS changer le pitch (WSOLA, appliqué au relâchement). */}
            <div
              className="absolute z-20 cursor-ew-resize hover:bg-cyan-300/15"
              style={{ left: -HANDLE_W / 2, width: HANDLE_W, top: 0, height: trimZoneH }}
              onPointerDown={(e) => startDrag(e, clip, 'L')}
              title="HAUT du bord : Réduire / élargir le début (fenêtre d'audition)"
            />
            <div
              className="absolute z-20 cursor-ew-resize bg-violet-400/10 hover:bg-violet-400/30 border-t border-violet-400/40"
              style={{ left: -HANDLE_W / 2, width: HANDLE_W, bottom: 0, height: stretchZoneH }}
              onPointerDown={(e) => startDrag(e, clip, 'stretchL')}
              title="BAS du bord : étirer / contracter le début SANS changer le pitch (glisser)"
            />
            <div
              className="absolute z-20 cursor-ew-resize hover:bg-cyan-300/15"
              style={{ right: -HANDLE_W / 2, width: HANDLE_W, top: 0, height: trimZoneH }}
              onPointerDown={(e) => startDrag(e, clip, 'R')}
              title="HAUT du bord : Réduire / élargir la fin (fenêtre d'audition)"
            />
            <div
              className="absolute z-20 cursor-ew-resize bg-violet-400/10 hover:bg-violet-400/30 border-t border-violet-400/40"
              style={{ right: -HANDLE_W / 2, width: HANDLE_W, bottom: 0, height: stretchZoneH }}
              onPointerDown={(e) => startDrag(e, clip, 'stretchR')}
              title="BAS du bord : étirer / contracter la fin SANS changer le pitch (glisser)"
            />
          </div>
        );
      })}

      {/* Aperçu EN DIRECT pendant l'enregistrement (bloc qui grandit) */}
      {preview?.active && (
        <LivePreviewBlock
          preview={preview}
          tempo={tempo}
          sx={sx}
          height={height}
        />
      )}

      {/* Menu de MULTIDUPLICATION (clic droit sur un bloc) : le bloc sera
          répété N fois À LA SUITE (concaténation). */}
      {dupMenu && (
        <div
          data-contextmenu
          className="absolute z-40 flex w-52 flex-col gap-0.5 rounded-md border border-cyan-700/60 bg-[var(--c-bg-2)] p-1 shadow-[0_8px_20px_rgba(0,0,0,0.7)]"
          style={{ left: Math.max(0, dupMenu.x), top: Math.min(dupMenu.y, Math.max(0, height - 230)) }}
          onPointerDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
        >
          <div className="px-2 py-1 text-[9px] uppercase tracking-wider text-gray-500">Bloc audio</div>
          <button onClick={() => {
            onGestureStart?.();
            onClipsChange(groupSelection(track.clips, selectedIds));
            onGestureEnd?.();
            setDupMenu(null);
          }} disabled={!canGroup(selectedIds)} data-tel="audio:group"
            className="flex items-center gap-2 rounded px-2 py-1 text-left text-[11px] text-amber-200 hover:bg-amber-900/40 disabled:opacity-40">⛓ Grouper la sélection</button>
          <button onClick={() => {
            onGestureStart?.();
            onClipsChange(ungroupSelection(track.clips, selectedIds));
            onGestureEnd?.();
            setDupMenu(null);
          }} disabled={!hasGrouped(track.clips, selectedIds)} data-tel="audio:ungroup"
            className="flex items-center gap-2 rounded px-2 py-1 text-left text-[11px] text-gray-200 hover:bg-[var(--c-raise)] disabled:opacity-40">⛓ Dégrouper</button>
          <button onClick={() => splitClipById(dupMenu.clipId)} data-tel="audio:split"
            className="flex items-center gap-2 rounded px-2 py-1 text-left text-[11px] text-cyan-100 hover:bg-cyan-900/60"
            title="Scinder le bloc à l'ancre de coupe, sinon au playhead, sinon au centre">✂️ Scinder</button>
          <div className="flex items-center gap-1 px-2 py-1">
            <span className="text-[10px] text-cyan-200">🧬 ×</span>
            <input
              type="number" min={1} max={64} value={dupFactor}
              onChange={(e) => { const v = parseInt(e.target.value, 10); setDupFactor(Number.isNaN(v) ? 1 : Math.max(1, Math.min(64, v))); }}
              className="w-10 bg-[var(--c-bg)] border border-[var(--c-line-2)] rounded px-1 py-0.5 text-[10px] font-mono text-cyan-200 outline-none"
              title="Nombre de copies (1 = le bloc est doublé)" autoFocus
            />
            <button onClick={() => duplicateClip(dupMenu.clipId, dupFactor)} data-tel="audio:duplicate"
              className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-cyan-900/60 text-cyan-100 hover:bg-cyan-800"
              title="Concaténer les copies à la suite du bloc">Dupliquer</button>
          </div>
          <div className="flex items-center gap-1 px-2 py-1">
            <span className="text-[10px] text-violet-200" title="Étirement temporel sans changer le pitch (0.25–4.00)">⏱ ×</span>
            <input
              type="number" min={0.25} max={4} step={0.01} value={stretchFactor}
              onChange={(e) => {
                const v = Number(e.target.value.replace(',', '.'));
                setStretchFactor(Number.isFinite(v) ? Math.max(0.25, Math.min(4, Math.round(v * 100) / 100)) : 1);
              }}
              className="w-14 bg-[var(--c-bg)] border border-[var(--c-line-2)] rounded px-1 py-0.5 text-[10px] font-mono text-violet-200 outline-none"
              title="Facteur d'étirement (durée ×) — 1 = original, 1.25 = 25 % plus long"
            />
            <button onClick={() => void applyStretchClip(dupMenu.clipId, stretchFactor)} disabled={stretchBusy} data-tel="audio:stretch"
              className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-violet-900/60 text-violet-100 hover:bg-violet-800 disabled:opacity-40"
              title="Étirer sans changer le pitch (WSOLA)">{stretchBusy ? '…' : '⏱ Étirer'}</button>
          </div>
          {stretchError && <div className="px-2 pb-1 text-[9px] text-red-300">{stretchError}</div>}
          <button onClick={() => copyClipById(dupMenu.clipId)} data-tel="audio:copy"
            className="flex items-center gap-2 rounded px-2 py-1 text-left text-[11px] text-gray-200 hover:bg-[var(--c-raise)]">📋 Copier</button>
          <button onClick={() => cutClipById(dupMenu.clipId)} data-tel="audio:cut"
            className="flex items-center gap-2 rounded px-2 py-1 text-left text-[11px] text-amber-200 hover:bg-amber-900/40">✂️ Couper</button>
          <button onClick={() => { pasteHere(); setDupMenu(null); }} data-tel="audio:paste"
            className="flex items-center gap-2 rounded px-2 py-1 text-left text-[11px] text-cyan-200 hover:bg-cyan-900/50">📥 Coller ici</button>
          <button
            onClick={() => {
              onClipsChange(track.clips.map(c => (c.id === dupMenu.clipId ? { ...c, muted: !c.muted } : c)));
              setDupMenu(null);
              onGestureStart?.();
              onGestureEnd?.();
            }}
            data-tel="audio:mute"
            className="flex items-center gap-2 rounded px-2 py-1 text-left text-[11px] text-cyan-100 hover:bg-cyan-900/50"
            title="Le bloc reste visible et éditable mais n'est plus joué (ni à l'export)"
          >{track.clips.find(c => c.id === dupMenu.clipId)?.muted ? '🔊 Rétablir le son' : '🔇 Rendre muet le bloc'}</button>
          <button onClick={() => removeClipById(dupMenu.clipId)} data-tel="audio:delete"
            className="flex items-center gap-2 rounded px-2 py-1 text-left text-[11px] text-red-300 hover:bg-red-900/50">🗑 Supprimer</button>
          <button onClick={() => setDupMenu(null)}
            className="mt-0.5 rounded px-2 py-1 text-left text-[10px] text-gray-500 hover:text-white">✕ Fermer</button>
        </div>
      )}

      {stretchError && !dupMenu && (
        <div className="pointer-events-none absolute right-1 top-1 z-40 rounded border border-red-700 bg-red-950/90 px-1.5 py-0.5 text-[9px] text-red-200">
          {stretchError}
        </div>
      )}
      <PlayheadLine scale={sx} contentWidth={contentWidthPx} />
    </div>
  );
});

/** Fond de lane : grille discrète — canvas FENÊTRÉ : il ne couvre que la
 * partie visible [scrollLeft, scrollLeft+viewportW[ (les blocs restent
 * positionnés dans le contenu complet). Sans viewportW (défaut) → plein. */
const LaneBackground = memo(function LaneBackground({
  sx, totalBeats, contentWidthPx, height, muted, scrollLeft, viewportW,
}: { sx: number; totalBeats: number; contentWidthPx: number; height: number; muted: boolean; scrollLeft: number; viewportW: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  // Largeur DESSINÉE : la fenêtre visible (bornée au contenu restant).
  const winW = Math.max(1, Math.round(Math.min(
    viewportW > 0 ? viewportW : contentWidthPx,
    Math.max(1, contentWidthPx - scrollLeft),
  )));
  // Thème : les pistes audio sont dessinées en CANVAS (fond, grille, forme
  // d'onde) — palette par thème + redessin à la bascule (`theme` en deps).
  const theme = useTheme();
  const PAL = useMemo(() => paletteCanvas(theme), [theme]);
  const clair = theme === 'light';

  const AUDIO = useMemo(() => couleursPisteAudio(theme, muted), [theme, muted]);

  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas || winW <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(winW * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.fillStyle = AUDIO.fond;
    ctx.fillRect(0, 0, winW, height);
    ctx.strokeStyle = PAL.grille;
    ctx.lineWidth = 1;
    // Lignes de mesures VISIBLES uniquement (la grille suit le contenu :
    // x = beat×sx − scrollLeft).
    // Départ aligné sur une MESURE (multiple de 4 temps) : sinon la ligne
    // de départ change de phase dès que scrollLeft avance d'un temps et la
    // grille audio glisse par rapport à la règle de l'en-tête.
    const b0 = firstGridBeat(scrollLeft, sx, 4);
    const b1 = Math.min(totalBeats, Math.ceil((scrollLeft + winW) / Math.max(1, sx)));
    for (let beat = b0; beat <= b1; beat += 4) {
      const x = laneGridLineX(beat, sx, scrollLeft);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
  }, [winW, scrollLeft, sx, totalBeats, contentWidthPx, height, muted, theme, AUDIO.fond, PAL.grille]);
  return (
    <canvas
      ref={ref}
      className="absolute top-0"
      style={{ left: scrollLeft, width: winW, height, display: 'block' }}
    />
  );
});

/** Waveform d'une FENÊTRE du buffer dans le bloc. Résolution plafonnée à
 * MAX_WAVE_PX : au-delà le canvas est étiré en CSS (jamais de canvas géant,
 * quelle que soit la largeur du bloc au zoom). */
const ClipWaveform = memo(function ClipWaveform({
  buffer, srcStartSec, srcEndSec, widthPx, heightPx, muted, loading,
}: {
  buffer: AudioBuffer | null;
  srcStartSec: number;
  srcEndSec: number;
  widthPx: number;
  heightPx: number;
  muted: boolean;
  /** Vrai si le fichier est référencé mais pas encore chargé. */
  loading: boolean;
}) {
  // Thème : forme d'onde dessinée en CANVAS → palette par thème.
  const theme = useTheme();
  const PAL = useMemo(() => paletteCanvas(theme), [theme]);
  const clair = theme === 'light';
  const AUDIO = useMemo(() => couleursPisteAudio(theme, muted), [theme, muted]);
  const ref = useRef<HTMLCanvasElement>(null);
  const winDur = Math.max(0, srcEndSec - srcStartSec);
  /** Pics du buffer complet (une fois par buffer) — la fenêtre est lue dedans. */
  const bufferPeaks = useMemo(() => {
    if (!buffer) return null;
    const chans = [buffer.getChannelData(0)];
    if (buffer.numberOfChannels > 1) chans.push(buffer.getChannelData(1));
    return computePeaksFromChannels(chans, buffer.length, buffer.duration, 60);
  }, [buffer]);
  const canvasW = Math.max(1, Math.min(widthPx, MAX_WAVE_PX));
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || widthPx <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(canvasW * dpr));
    canvas.height = Math.max(1, Math.round(heightPx * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.fillStyle = AUDIO.voile;
    ctx.fillRect(0, 0, canvasW, heightPx);
    if (!buffer || !bufferPeaks || winDur <= 0) {
      if (loading || !buffer) {
        ctx.fillStyle = PAL.texte;
        ctx.font = '8px monospace';
        ctx.fillText('chargement…', 2, heightPx - 3);
      }
      return;
    }
    const B = bufferPeaks.buckets;
    const yMid = heightPx / 2;
    const amp = Math.max(1, (heightPx - 2) / 2);
    ctx.strokeStyle = AUDIO.trace;
    ctx.globalAlpha = muted ? 0.35 : 1;
    ctx.lineWidth = 1;
    const bucketOf = (sec: number) => Math.min(B - 1, Math.max(0, Math.floor((sec / buffer.duration) * B)));
    const bStart = bucketOf(srcStartSec);
    const bEnd = bucketOf(srcEndSec);
    const span = Math.max(1, bEnd - bStart);
    // Chaque pixel CANVAS couvre (widthPx/canvasW) px CSS — on lit le bucket
    // au centre de sa zone CSS (rendu correct en 1:1, lissé au-delà).
    const cssPerCanvasPx = widthPx / canvasW;
    for (let i = 0; i < canvasW; i++) {
      const pxCss = Math.min(widthPx - 1, (i + 0.5) * cssPerCanvasPx);
      const bIdx = Math.min(B - 1, bStart + Math.floor((pxCss / Math.max(1, widthPx)) * span));
      const mn = bufferPeaks.min[bIdx] * amp;
      const mx = bufferPeaks.max[bIdx] * amp;
      ctx.beginPath();
      ctx.moveTo(i + 0.5, Math.max(0, yMid + mn));
      ctx.lineTo(i + 0.5, Math.min(heightPx, yMid + mx));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }, [buffer, bufferPeaks, srcStartSec, srcEndSec, winDur, widthPx, canvasW, heightPx, muted, loading, theme, AUDIO.trace, AUDIO.fond, AUDIO.voile, PAL.texte]);
  return (
    <canvas
      ref={ref}
      style={{ width: widthPx, height: heightPx, display: 'block' }}
    />
  );
});

/** Bloc d'aperçu temps réel : la waveform se dessine pendant la prise.
 * Le redessin est déclenché par preview.version (~10×/s). Résolution
 * plafonnée comme ClipWaveform. */
const LivePreviewBlock = memo(function LivePreviewBlock({
  preview, tempo, sx, height,
}: { preview: LivePreview; tempo: number; sx: number; height: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const totalSamples = preview.cum.length > 0 ? preview.cum[preview.cum.length - 1] : 0;
  const durSec = preview.sampleRate > 0 ? totalSamples / preview.sampleRate : 0;
  const durBeats = (durSec * tempo) / 60;
  const x = Math.max(0, preview.startBeat) * sx;
  const w = Math.max(2, durBeats * sx);
  const canvasW = Math.max(1, Math.min(Math.round(w), MAX_WAVE_PX));

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || w <= 1 || totalSamples <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = canvasW * dpr;
    canvas.height = Math.max(1, Math.round(height * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, canvasW, height);
    const yMid = height / 2;
    const amp = Math.max(1, (height - 4) / 2);
    // Colonne par pixel CANVAS : l'entrée (chunk) est cherchée via le cumul
    // (le px CSS central du pixel canvas) — index monotone O(px + entrées).
    let idx = 0;
    ctx.strokeStyle = PREVIEW_COLOR;
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 1;
    const samplesPerCanvasPx = totalSamples / canvasW;
    for (let i = 0; i < canvasW; i++) {
      const target = (i + 0.5) * samplesPerCanvasPx;
      while (idx < preview.cum.length - 1 && preview.cum[idx] < target) idx++;
      const mn = (preview.min[idx] ?? 0) * amp;
      const mx = (preview.max[idx] ?? 0) * amp;
      ctx.beginPath();
      ctx.moveTo(i + 0.5, Math.max(0, yMid + mn));
      ctx.lineTo(i + 0.5, Math.min(height, yMid + mx));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }, [preview, totalSamples, canvasW, w, height, preview.version]);  

  if (totalSamples <= 0) return null;
  return (
    <div
      className="pointer-events-none absolute top-0 z-0"
      style={{ left: x, width: w, height }}
      title="Enregistrement en cours — waveform en direct"
    >
      {/* Fond du bloc d'enregistrement */}
      <div
        className="absolute inset-0 rounded-sm border border-dashed"
        style={{ borderColor: PREVIEW_COLOR, background: 'rgba(255,179,71,0.06)' }}
      />
      <canvas ref={ref} style={{ width: '100%', height, display: 'block' }} />
    </div>
  );
});

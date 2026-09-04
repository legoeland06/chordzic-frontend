/**
 * AudioClipEditor — édition des blocs waveform d'une piste AUDIO (mode
 * Navig). Chaque clip est un BLOC ÉDITABLE dans la lane :
 *  - glisser le bloc → DÉPLACER (startBeat) ;
 *  - poignées de bord gauche/droite → RÉDUIRE / ÉLARGIR (fenêtre sur le
 *    buffer complet : le contenu coupé reste disponible, élargir restaure) ;
 *  - clic = sélection → ✂️ COUPER au playhead (ou au centre du bloc).
 *
 * ⚠️ Drags : écouteurs posés sur WINDOW au pointerdown (jamais sur les
 * éléments) — sinon l'événement remonte et chaque mouvement est appliqué
 * DEUX fois (trim « géométrique » au lieu de linéaire).
 *
 * Pendant un enregistrement sur la piste, un APERÇU EN DIRECT (props
 * `preview`) dessine la waveform qui grandit en temps réel (~10×/s).
 */
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { computePeaksFromChannels } from '../lib/peaks';
import {
  AUDIO_CLIP_MIN_SEC,
  clipDurationBeats,
  clipDurationSec,
  cutClipAt,
  moveClip,
  moveClipSnap,
  removeClip,
  trimClipLeftSnap,
  trimClipRightSnap,
  type AudioClipDoc,
  type AudioTrackState,
} from '../lib/audioClip';
import PlayheadLine from './PlayheadLine';

const BLOCK_COLOR = '#26d3ff';
const PREVIEW_COLOR = '#ffb347';
const HANDLE_W = 8;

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
}: {
  track: AudioTrackState;
  tempo: number;
  totalBeats: number;
  contentWidthPx: number;
  height: number;
  onScrub: (beats: number) => void;
  /** Nouvelle liste de clips (après déplacement/trim/coupe). */
  onClipsChange: (clips: AudioClipDoc[]) => void;
  /** Position courante de la tête de lecture (beats) — pour la coupe. */
  getPlayheadBeat: () => number;
  /** Waveform live pendant un enregistrement sur cette piste (optionnel). */
  preview?: LivePreview | null;
  /** Aimant de grille en beats (0 = désactivé — placement/trim libres). */
  snapUnit?: number;
}) {
  const sx = totalBeats > 0 ? contentWidthPx / totalBeats : 1;
  const beatToSec = 60 / Math.max(1, tempo);
  const muted = track.mute;

  /** Durée du buffer d'un clip (pour borner les trims) — sans buffer chargé,
   * on borne à la fenêtre actuelle (on peut réduire, pas étendre). */
  const bufferDurOf = (c: AudioClipDoc): number => {
    const b = (c as AudioClipDoc & { buffer?: AudioBuffer | null }).buffer;
    return b?.duration ?? Math.max(c.srcEndSec, c.srcStartSec + AUDIO_CLIP_MIN_SEC);
  };

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{
    mode: 'move' | 'trimL' | 'trimR';
    clipId: string;
    startX: number;
    origStartBeat: number;
    origEndBeat: number;
    origSrc: [number, number];
    unit: number;
    move: (ev: PointerEvent) => void;
    up: () => void;
  } | null>(null);

  /** Démarre un drag (corps du bloc, bord L ou R). Les écouteurs sont posés
   * sur WINDOW : chaque pointermove n'est appliqué QU'UNE FOIS (pas de
   * remontée d'événement → trim linéaire, déplacement 1:1). */
  const startDrag = (e: React.PointerEvent, clip: AudioClipDoc, edge: 'L' | 'R' | null) => {
    if (dragRef.current) return;
    e.stopPropagation();
    e.preventDefault();
    setSelectedId(clip.id);
    setDragging(true);
    const d: {
      mode: 'move' | 'trimL' | 'trimR';
      clipId: string;
      startX: number;
      origStartBeat: number;
      origEndBeat: number;
      origSrc: [number, number];
      unit: number;
      move: (ev: PointerEvent) => void;
      up: () => void;
    } = {
      mode: edge === 'L' ? 'trimL' : edge === 'R' ? 'trimR' : 'move',
      clipId: clip.id,
      startX: e.clientX,
      origStartBeat: clip.startBeat,
      origEndBeat: clip.startBeat + clipDurationBeats(clip, tempo),
      origSrc: [clip.srcStartSec, clip.srcEndSec],
      unit: snapUnit && snapUnit > 0 ? snapUnit : 0,
      move: () => {},
      up: () => {},
    };
    d.move = (ev: PointerEvent) => {
      const deltaBeats = (ev.clientX - d.startX) / Math.max(1, sx);
      const current = track.clips.find(c => c.id === d.clipId);
      const bd = current ? bufferDurOf(current) : 0;
      if (d.mode === 'move') {
        // Déplacement : le beat de DÉBUT est aimanté (ou libre si unit = 0)
        const raw = d.origStartBeat + deltaBeats;
        onClipsChange(d.unit > 0
          ? moveClipSnap(track.clips, d.clipId, raw, d.unit)
          : moveClip(track.clips, d.clipId, raw));
      } else if (d.mode === 'trimR') {
        // Réduire/élargir la fin : le beat de FIN est aimanté
        const endRaw = d.origEndBeat + deltaBeats;
        onClipsChange(trimClipRightSnap(track.clips, d.clipId, endRaw, d.unit, tempo, bd));
      } else {
        // Réduire/élargir le début : le beat de DÉBUT est aimanté (contenu calé)
        const startRaw = d.origStartBeat + deltaBeats;
        onClipsChange(trimClipLeftSnap(track.clips, d.clipId, startRaw, d.unit, tempo, bd));
      }
    };
    d.up = () => {
      window.removeEventListener('pointermove', d.move);
      window.removeEventListener('pointerup', d.up);
      window.removeEventListener('pointercancel', d.up);
      if (dragRef.current === d) dragRef.current = null;
      setDragging(false);
    };
    dragRef.current = d;
    window.addEventListener('pointermove', d.move);
    window.addEventListener('pointerup', d.up);
    window.addEventListener('pointercancel', d.up);
  };

  /** Coupe le clip sélectionné au playhead (s'il est dedans) sinon au centre. */
  const cutSelected = () => {
    if (!selectedId) return;
    const clip = track.clips.find(c => c.id === selectedId);
    if (!clip) return;
    const durBeats = (clipDurationSec(clip) * tempo) / 60;
    const head = getPlayheadBeat();
    const inside = head > clip.startBeat && head < clip.startBeat + durBeats;
    const cutBeat = inside ? head : clip.startBeat + durBeats / 2;
    const next = cutClipAt(track.clips, clip.id, cutBeat, tempo);
    if (next !== track.clips) {
      onClipsChange(next);
      setSelectedId(null);
    }
  };

  return (
    <div className="relative w-full" style={{ height }}>
      <LaneBackground sx={sx} totalBeats={totalBeats} contentWidthPx={contentWidthPx} height={height} muted={muted} />

      {track.clips.map(clip => {
        const durSec = clipDurationSec(clip);
        const durBeats = (durSec * tempo) / 60;
        const x = Math.max(0, clip.startBeat) * sx;
        const w = Math.max(2, durBeats * sx);
        const selected = selectedId === clip.id;
        return (
          <div
            key={clip.id}
            className="absolute top-0 z-10"
            style={{ left: x, width: w, height, cursor: dragging ? 'grabbing' : 'grab', touchAction: 'none' }}
            onPointerDown={(e) => startDrag(e, clip, null)}
            onDoubleClick={() => setSelectedId(clip.id)}
            title="Glisser : déplacer · bords : réduire/élargir · clic : sélectionner (✂️ couper)"
          >
            <div
              className="absolute inset-0 overflow-hidden rounded-sm"
              style={{ border: `1px solid ${muted ? '#2b4a55' : selected ? '#a8ecff' : '#4a8fa8'}` }}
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
              {selected && (
                <span className="absolute top-0.5 left-0.5 z-20 flex items-center gap-1 rounded bg-black/85 border border-cyan-500/60 px-1 py-0.5 text-[9px]">
                  <button
                    className="text-cyan-200 hover:bg-cyan-900 rounded px-0.5"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => { e.stopPropagation(); cutSelected(); }}
                    title="Couper le bloc au playhead (ou au centre)"
                  >
                    ✂️ Couper
                  </button>
                  <button
                    className="text-red-300 hover:bg-red-900/60 rounded px-0.5"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      const next = removeClip(track.clips, clip.id);
                      onClipsChange(next);
                      setSelectedId(null);
                    }}
                    title="Supprimer ce bloc (la piste reste, vierge s'il était seul)"
                  >
                    🗑
                  </button>
                </span>
              )}
            </div>
            {/* Poignées de bord : réduire / élargir (événements isolés) */}
            <div
              className="absolute inset-y-0 z-20 cursor-ew-resize"
              style={{ left: -HANDLE_W / 2, width: HANDLE_W }}
              onPointerDown={(e) => startDrag(e, clip, 'L')}
              title="Réduire / élargir le début (le contenu coupé reste disponible)"
            />
            <div
              className="absolute inset-y-0 z-20 cursor-ew-resize"
              style={{ right: -HANDLE_W / 2, width: HANDLE_W }}
              onPointerDown={(e) => startDrag(e, clip, 'R')}
              title="Réduire / élargir la fin"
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

      <PlayheadLine scale={sx} contentWidth={contentWidthPx} />
    </div>
  );
});

/** Fond de lane : grille discrète. */
const LaneBackground = memo(function LaneBackground({
  sx, totalBeats, contentWidthPx, height, muted,
}: { sx: number; totalBeats: number; contentWidthPx: number; height: number; muted: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || contentWidthPx <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(contentWidthPx * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.fillStyle = muted ? '#0a0d11' : '#0d1117';
    ctx.fillRect(0, 0, contentWidthPx, height);
    ctx.strokeStyle = '#1c2330';
    ctx.lineWidth = 1;
    for (let beat = 0; beat <= totalBeats; beat += 4) {
      const x = Math.round(beat * sx) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
  }, [sx, totalBeats, contentWidthPx, height, muted]);
  return <canvas ref={ref} style={{ width: contentWidthPx, height, display: 'block' }} />;
});

/** Waveform d'une FENÊTRE du buffer dans le bloc. */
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
  const ref = useRef<HTMLCanvasElement>(null);
  const winDur = Math.max(0, srcEndSec - srcStartSec);
  /** Pics du buffer complet (une fois par buffer) — la fenêtre est lue dedans. */
  const bufferPeaks = useMemo(() => {
    if (!buffer) return null;
    const chans = [buffer.getChannelData(0)];
    if (buffer.numberOfChannels > 1) chans.push(buffer.getChannelData(1));
    return computePeaksFromChannels(chans, buffer.length, buffer.duration, 60);
  }, [buffer]);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || widthPx <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(widthPx * dpr));
    canvas.height = Math.max(1, Math.round(heightPx * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.fillStyle = muted ? 'rgba(38,211,255,0.03)' : 'rgba(38,211,255,0.10)';
    ctx.fillRect(0, 0, widthPx, heightPx);
    if (!buffer || !bufferPeaks || winDur <= 0) {
      if (loading || !buffer) {
        ctx.fillStyle = '#3a4754';
        ctx.font = '8px monospace';
        ctx.fillText('chargement…', 2, heightPx - 3);
      }
      return;
    }
    const B = bufferPeaks.buckets;
    const yMid = heightPx / 2;
    const amp = Math.max(1, (heightPx - 2) / 2);
    ctx.strokeStyle = muted ? '#2b4a55' : BLOCK_COLOR;
    ctx.globalAlpha = muted ? 0.35 : 1;
    ctx.lineWidth = 1;
    const bucketOf = (sec: number) => Math.min(B - 1, Math.max(0, Math.floor((sec / buffer.duration) * B)));
    const bStart = bucketOf(srcStartSec);
    const bEnd = bucketOf(srcEndSec);
    const span = Math.max(1, bEnd - bStart);
    for (let px = 0; px < widthPx; px++) {
      const bIdx = Math.min(B - 1, bStart + Math.floor((px / Math.max(1, widthPx)) * span));
      const mn = bufferPeaks.min[bIdx] * amp;
      const mx = bufferPeaks.max[bIdx] * amp;
      ctx.beginPath();
      ctx.moveTo(px + 0.5, Math.max(0, yMid + mn));
      ctx.lineTo(px + 0.5, Math.min(heightPx, yMid + mx));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }, [buffer, bufferPeaks, srcStartSec, srcEndSec, winDur, widthPx, heightPx, muted, loading]);
  return <canvas ref={ref} style={{ width: widthPx, height: heightPx, display: 'block' }} />;
});

/** Bloc d'aperçu temps réel : la waveform se dessine pendant la prise.
 * Le redessin est déclenché par preview.version (~10×/s). */
const LivePreviewBlock = memo(function LivePreviewBlock({
  preview, tempo, sx, height,
}: { preview: LivePreview; tempo: number; sx: number; height: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const totalSamples = preview.cum.length > 0 ? preview.cum[preview.cum.length - 1] : 0;
  const durSec = preview.sampleRate > 0 ? totalSamples / preview.sampleRate : 0;
  const durBeats = (durSec * tempo) / 60;
  const x = Math.max(0, preview.startBeat) * sx;
  const w = Math.max(2, durBeats * sx);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || w <= 1 || totalSamples <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(2, Math.round(w));
    canvas.width = width * dpr;
    canvas.height = Math.max(1, Math.round(height * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);
    const yMid = height / 2;
    const amp = Math.max(1, (height - 4) / 2);
    // Colonne par pixel : l'entrée (chunk) est cherchée via le cumul —
    // l'index avance de façon monotone (O(px + entrées)).
    let idx = 0;
    ctx.strokeStyle = PREVIEW_COLOR;
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 1;
    for (let px = 0; px < width; px++) {
      const target = ((px + 0.5) / width) * totalSamples;
      while (idx < preview.cum.length - 1 && preview.cum[idx] < target) idx++;
      const mn = (preview.min[idx] ?? 0) * amp;
      const mx = (preview.max[idx] ?? 0) * amp;
      ctx.beginPath();
      ctx.moveTo(px + 0.5, Math.max(0, yMid + mn));
      ctx.lineTo(px + 0.5, Math.min(height, yMid + mx));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }, [preview, totalSamples, w, height, preview.version]); // eslint-disable-line react-hooks/exhaustive-deps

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

/**
 * AudioWaveLane — lane d'une piste AUDIO (mode Navig) : waveform du clip
 * calée sur la timeline (échelle px/beat de la zone des lanes).
 *
 * Le canvas occupe TOUTE la largeur du morceau (contentWidthPx, la même
 * mesure que la barre des locators) — le parent applique la translation de
 * scroll : l'audio reste parfaitement aligné sur les pistes MIDI, le zoom
 * et les locators.
 */
import React, { memo, useEffect, useMemo, useRef } from 'react';
import { computePeaksFromChannels } from '../lib/peaks';
import PlayheadLine from './PlayheadLine';
import type { AudioTrackState } from '../lib/audioClip';

const WAVE_COLOR = '#26d3ff';

export default memo(function AudioWaveLane({
  track, tempo, totalBeats, contentWidthPx, height, onScrub,
}: {
  track: AudioTrackState;
  tempo: number;
  totalBeats: number;
  /** Largeur de la timeline (px) — même échelle que les lanes/locators. */
  contentWidthPx: number;
  height: number;
  onScrub: (beats: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sx = totalBeats > 0 ? contentWidthPx / totalBeats : 1;
  const durSec = track.durationSec > 0 ? track.durationSec : (track.buffer?.duration ?? 0);
  const durBeats = (durSec * tempo) / 60;
  const x0 = Math.max(0, track.startBeat) * sx;
  const clipW = Math.max(0, durBeats * sx);

  /** Peaks min/max du clip (une fois par buffer, 60 buckets/s). */
  const data = useMemo(() => {
    if (!track.buffer || durSec <= 0) return null;
    const b = track.buffer;
    const chans = [b.getChannelData(0)];
    if (b.numberOfChannels > 1) chans.push(b.getChannelData(1));
    return computePeaksFromChannels(chans, b.length, durSec, 60);
  }, [track.buffer, durSec]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || contentWidthPx <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(contentWidthPx * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, contentWidthPx, height);

    // Grille de mesures discrète (comme les lanes MIDI)
    ctx.strokeStyle = '#1c2330';
    ctx.lineWidth = 1;
    for (let beat = 0; beat <= totalBeats; beat += 4) {
      const x = Math.round(beat * sx) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    if (!track.buffer || !data) {
      // Pas de waveform : buffer en cours de chargement (grille sauvegardée)
      // ou piste VIERGE (créée sans prise, file vide).
      const empty = !track.file;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, 0, Math.max(2, clipW), height);
      ctx.clip();
      ctx.fillStyle = empty ? 'rgba(38,211,255,0.04)' : 'rgba(38,211,255,0.12)';
      ctx.fillRect(x0, 0, Math.max(2, clipW), height);
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, contentWidthPx, height);
      ctx.clip();
      ctx.fillStyle = empty ? '#3a4754' : '#3b6a7a';
      ctx.font = '9px monospace';
      ctx.fillText(empty ? 'vierge — ● REC' : 'chargement…', 4, height - 5);
      ctx.restore();
      return;
    }
    if (clipW <= 0.5) return;

    // Clip : fond + waveform min/max (une colonne par pixel)
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, 0, clipW, height);
    ctx.clip();
    ctx.fillStyle = track.mute ? 'rgba(38,211,255,0.04)' : 'rgba(38,211,255,0.10)';
    ctx.fillRect(x0, 0, clipW, height);
    ctx.strokeStyle = track.mute ? '#2b4a55' : WAVE_COLOR;
    ctx.globalAlpha = track.mute ? 0.3 : 1;
    ctx.lineWidth = 1;
    const B = data.buckets;
    const yMid = height / 2;
    const amp = Math.max(1, (height - 4) / 2);
    for (let px = Math.floor(x0); px < Math.ceil(x0 + clipW); px++) {
      if (px < 0) continue;
      const t = (px - x0) / Math.max(1, clipW);
      const bIdx = Math.min(B - 1, Math.max(0, Math.floor(t * B)));
      const mn = data.min[bIdx] * amp;
      const mx = data.max[bIdx] * amp;
      ctx.beginPath();
      ctx.moveTo(px + 0.5, Math.max(0, yMid + mn));
      ctx.lineTo(px + 0.5, Math.min(height, yMid + mx));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // Bord gauche du clip (repère de début)
    ctx.strokeStyle = track.mute ? '#2b4a55' : '#7fe0ff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x0 + 0.5, 0);
    ctx.lineTo(x0 + 0.5, height);
    ctx.stroke();
  }, [track.buffer, track.mute, data, x0, clipW, contentWidthPx, height, totalBeats, sx]);

  /** Clic sur la lane → déplacer la tête de lecture (scrub). */
  const handleScrub = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const beats = ((e.clientX - rect.left) / rect.width) * totalBeats;
    onScrub(Math.max(0, Math.min(totalBeats, beats)));
  };

  return (
    <div className="relative w-full" style={{ height }}>
      <canvas
        ref={canvasRef}
        style={{ width: contentWidthPx, height, display: 'block', cursor: 'copy' }}
        onPointerDown={handleScrub}
        title="Piste audio — clic : déplacer la tête de lecture"
      />
      {/* Ligne de lecture animée (même échelle que les lanes MIDI) */}
      <PlayheadLine scale={sx} contentWidth={contentWidthPx} />
    </div>
  );
});

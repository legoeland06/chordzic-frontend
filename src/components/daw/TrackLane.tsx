//! Lane de piste (canvas) — composant mémoïsé (extrait de DawView.tsx).

import { memo, useEffect, useMemo, useRef, useState } from 'react';

import PlayheadLine from '../PlayheadLine';
import type { TrackConfig } from '../../lib/audioEngine';
import type { PianoNote } from '../../lib/pianoRollTypes';
import { MiniVU } from './MiniVU';
import { paletteCanvas } from '../../lib/palette';
import { useTheme } from '../../lib/theme';
import { laneHeightFor, PITCH_PX, trackColor, trackIcon } from './dawLayout';

export const TrackLane = memo(function TrackLane({
  track, notes, totalBeats, compact, onScrub, scrollLeft = 0, viewportW = 0, height,
}: {
  track: TrackConfig;
  notes: PianoNote[];
  totalBeats: number;
  compact: boolean;
  onScrub: (beats: number) => void;
  /** Hauteur IMPOSÉE par l'utilisateur (poignée de redimensionnement) ;
   *  absente = hauteur calculée par `laneHeightFor` (compact / détail). */
  height?: number;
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
  const laneHeight = height ?? laneHeightFor(notes, !compact);

  // Canvas FENÊTRÉ : il ne couvre que la partie VISIBLE du contenu
  // ([scrollLeft, scrollLeft+canvasW[). Sans viewportW → pleine largeur.
  // → jamais de canvas géant au zoom fort (limites navigateur, RAM).
  const canvasW = Math.max(1, Math.round(Math.min(
    viewportW > 0 ? viewportW : width,
    Math.max(1, width - scrollLeft),
  )));

  // Thème : le fond des pistes est dessiné en CANVAS → palette par thème,
  // redessinée à chaque bascule.
  const theme = useTheme();
  const PAL = paletteCanvas(theme);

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
    ctx.fillStyle = PAL.fond;
    ctx.fillRect(0, 0, canvasW, laneHeight);

    // Lignes de temps (mesures) + numéros — mesures VISIBLES uniquement
    const b0 = Math.max(0, Math.floor(scrollLeft / Math.max(1, sx)));
    const b1 = Math.min(totalBeats, Math.ceil((scrollLeft + canvasW) / Math.max(1, sx)));
    for (let beat = b0; beat <= b1; beat++) {
      const x = Math.round(beat * sx - scrollLeft) + 0.5;
      ctx.strokeStyle = beat % 4 === 0 ? PAL.grilleForte : PAL.grille;
      ctx.lineWidth = beat % 4 === 0 ? 1 : 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, laneHeight);
      ctx.stroke();
      if (beat % 4 === 0 && !compact && sx > 14) {
        ctx.fillStyle = PAL.texte;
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

  }, [notes, color, width, canvasW, laneHeight, minPitch, maxPitch, totalBeats, compact, scrollLeft, theme]);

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


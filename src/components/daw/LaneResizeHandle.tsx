/**
 * LaneResizeHandle — poignée de REDIMENSIONNEMENT EN HAUTEUR d'une piste.
 *
 * Demande Eric (30/10/2026) : « toutes les pistes de ce panel doivent pouvoir
 * être agrandies dans leur hauteur » — pas seulement la piste MIDI dont le
 * Piano Roll est ouvert (hauteur figée à LANE_PIANOROLL_H) ni les pistes
 * audio (AUDIO_LANE_H fixe).
 *
 * La poignée vit dans la COLONNE DES NOMS (toujours visible, jamais emportée
 * par le défilement horizontal). Glisser verticalement règle la hauteur de la
 * piste ; double-clic = hauteur par défaut (retour à la valeur calculée).
 *
 * `onResize(px)` reçoit la hauteur VISÉE (bornée par l'appelant) ;
 * `onReset()` supprime la personnalisation.
 */
import { memo, useRef } from 'react';

export const LaneResizeHandle = memo(function LaneResizeHandle({
  height, min = 26, max = 900, onResize, onReset,
}: {
  /** Hauteur ACTUELLE de la piste (px) — base du glisser. */
  height: number;
  /** Bornes (px) appliquées par l'appelant. */
  min?: number;
  max?: number;
  onResize: (px: number) => void;
  /** Double-clic : revenir à la hauteur par défaut. */
  onReset?: () => void;
}) {
  const drag = useRef<{ y: number; h: number } | null>(null);

  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    // Empêche le drag-to-reorder de la piste (attribut draggable du parent).
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    drag.current = { y: e.clientY, h: height };
  };
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    onResize(Math.max(min, Math.min(max, d.h + (e.clientY - d.y))));
  };
  const up = (e: React.PointerEvent<HTMLDivElement>) => {
    drag.current = null;
    if ((e.currentTarget as Element).hasPointerCapture?.(e.pointerId)) {
      (e.currentTarget as Element).releasePointerCapture(e.pointerId);
    }
  };

  return (
    <div
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onDoubleClick={(e) => { e.stopPropagation(); onReset?.(); }}
      draggable={false}
      className="absolute left-0 right-0 bottom-0 h-1.5 cursor-ns-resize group/handle z-10"
      title="Glisser : régler la hauteur de la piste · Double-clic : hauteur par défaut"
      data-testid="lane-resize-handle"
    >
      {/* Filet visible au survol (la zone de préhension reste plus large) */}
      <div className="h-px w-full bg-transparent group-hover/handle:bg-yellow-500/70 transition-colors" />
    </div>
  );
});

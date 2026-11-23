/**
 * Barre des locators [L, R[ — règle graduée + poignées de boucle, affichée
 * au-dessus du contenu des pistes, synchronisée au scroll horizontal.
 *
 * Extrait de la zone `timeline` de DawView le 15/11/2026, sans changement
 * de comportement : le JSX est identique, les valeurs passent en props.
 */
import React from 'react';
import { LocatorHandle, LocatorRuler } from './Locators';
import { LOC_BAR_H } from './dawLayout';

export interface TimelineLocatorBarProps {
  locBarRef: React.RefObject<HTMLDivElement | null>;
  locContentRef: React.RefObject<HTMLDivElement | null>;
  locContentW: number;
  lanesScrollLeft: number;
  locL: number;
  locR: number;
  totalBeats: number;
  beatsPerBar: number;
  moveLocator: (side: 'L' | 'R', clientX: number) => void;
}

export default function TimelineLocatorBar({
  locBarRef, locContentRef, locContentW, lanesScrollLeft,
  locL, locR, totalBeats, beatsPerBar, moveLocator,
}: TimelineLocatorBarProps) {
  return (
<div ref={locBarRef} data-testid="timeline-locators" className="relative z-30 overflow-hidden border-b border-gray-800/60 select-none" style={{ height: LOC_BAR_H }}>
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
  );
}

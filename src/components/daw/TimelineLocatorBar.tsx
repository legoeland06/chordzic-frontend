/**
 * Barre des locators [L, R[ — règle graduée + poignées de boucle, affichée
 * au-dessus du contenu des pistes, dans le conteneur qui défile.
 *
 * Le défilement est NATIF (pas de translateX piloté par l'état React) : la
 * règle reste ainsi calée sur les blocs et la grille des lanes pendant le
 * suivi de la tête, sans retard d'une image. Extrait de DawView le 15/11/2026.
 */
import React from 'react';
import { LocatorHandle, LocatorRuler } from './Locators';
import { LOC_BAR_H } from './dawLayout';

export interface TimelineLocatorBarProps {
  locContentRef: React.RefObject<HTMLDivElement | null>;
  locContentW: number;
  locL: number;
  locR: number;
  totalBeats: number;
  beatsPerBar: number;
  moveLocator: (side: 'L' | 'R', clientX: number) => void;
}

export default function TimelineLocatorBar({
  locContentRef, locContentW,
  locL, locR, totalBeats, beatsPerBar, moveLocator,
}: TimelineLocatorBarProps) {
  return (
<div data-testid="timeline-locators" className="relative z-30 overflow-hidden border-b border-gray-800/60 select-none" style={{ height: LOC_BAR_H }}>
  <div
    ref={locContentRef}
    className="absolute inset-y-0 left-0"
    style={{ width: locContentW }}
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

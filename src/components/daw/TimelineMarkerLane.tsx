/**
 * Piste Repères (contenu) — bandes colorées des repères, à l'échelle et au
 * scroll des lanes. Extrait de la zone `timeline` de DawView le 15/11/2026,
 * sans changement de comportement.
 */
import React from 'react';
import MarkerTrack, { MARKER_LANE_H } from '../MarkerTrack';
import type { MarkerDoc } from '../../lib/markers';

export interface TimelineMarkerLaneProps {
  markerList: MarkerDoc[];
  totalBeats: number;
  beatsPerBar: number;
  locContentW: number;
  lanesScrollLeft: number;
  locSnapEnabled: boolean;
  locSnapUnit: number;
  selectedMarkerId: string | null;
  setSelectedMarkerId: (id: string | null) => void;
  onMarkersChange?: (m: MarkerDoc[]) => void;
}

export default function TimelineMarkerLane({
  markerList, totalBeats, beatsPerBar, locContentW, lanesScrollLeft,
  locSnapEnabled, locSnapUnit, selectedMarkerId, setSelectedMarkerId, onMarkersChange,
}: TimelineMarkerLaneProps) {
  return (
<div
  data-testid="timeline-markers"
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
  );
}

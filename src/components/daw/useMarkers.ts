/**
 * 🚩 PISTE REPÈRES : liste courante + repère sélectionné (bandeau d'édition) et
 * ajout d'un repère d'une mesure à la tête de lecture (bouton ➕), avec le snap
 * du Piano Roll intégré.
 *
 * ⚠️ L'ÉTAT appartient au parent (ChordApp) : il est passé en props et remonté
 * par `onMarkersChange` → les repères sont sauvegardés avec la grille.
 *
 * Extrait de DawView.tsx (découpage du 24/09/2026) — logique inchangée.
 */
import { useCallback, useMemo, useState } from 'react';

import { beatsPerBarOf } from '../../lib/grilleDoc';
import { addMarkerAt, type MarkerDoc } from '../../lib/markers';
import { getPlayheadPosition } from '../../lib/playhead';

export interface MarkersDeps {
  markers?: MarkerDoc[];
  onMarkersChange?: (markers: MarkerDoc[]) => void;
  locSnapUnit: number;
  locSnapEnabled: boolean;
  totalBeats: number;
  sig: string;
}

export function useMarkers(deps: MarkersDeps) {
  const { markers, onMarkersChange, locSnapUnit, locSnapEnabled, totalBeats, sig } = deps;
  const markerList = useMemo(() => markers ?? [], [markers]);
  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null);
  const selectedMarker = markerList.find(m => m.id === selectedMarkerId) ?? null;
  /** Ajoute un repère d'une mesure à la tête de lecture (bouton ➕). */
  const addMarkerAtPlayhead = useCallback(() => {
    const { markers: next, marker } = addMarkerAt(markerList, getPlayheadPosition(), {
      snapUnit: locSnapUnit, snapEnabled: locSnapEnabled,
      totalBeats, widthBeats: beatsPerBarOf(sig),
    });
    if (marker) { onMarkersChange?.(next); setSelectedMarkerId(marker.id); }
  }, [markerList, locSnapUnit, locSnapEnabled, totalBeats, sig, onMarkersChange]);

  return { markerList, selectedMarkerId, setSelectedMarkerId, selectedMarker, addMarkerAtPlayhead };
}

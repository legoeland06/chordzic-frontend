/**
 * ── Hauteur MINIMALE du plan de travail (phase 3) ────────────────────────
 * Le PROJET peut exiger plus de hauteur que l'écran (beaucoup de pistes) :
 * on publie un plancher CSS que la coquille applique → la PAGE défile au
 * lieu d'écraser les zones. Sous ce plancher, rien ne change (l'app occupe
 * exactement l'écran).
 *
 * Extrait de DawView.tsx (découpage du 24/09/2026) — logique inchangée.
 */
import { useEffect, useMemo } from 'react';

import type { AudioTrackState } from '../../lib/audioClip';
import type { TrackConfig } from '../../lib/audioEngine';
import { MARKER_LANE_H } from '../MarkerTrack';
import { AUDIO_LANE_H, LANE_COMPACT_H, LANE_PIANOROLL_H, LOC_BAR_H } from './dawLayout';

export function useWorkMinHeight(
  tracks: TrackConfig[],
  audioTracks: AudioTrackState[],
  expandedCh: number | null,
): number {
  const workMinH = useMemo(() => {
    const lanes =
      tracks.reduce((a, t) => a + (expandedCh === t.channel ? LANE_PIANOROLL_H : LANE_COMPACT_H) + 4, 0) +
      audioTracks.length * AUDIO_LANE_H;
    // Timeline = barre des locators + bande des repères + entrée + en-tête.
    const timelineH = LOC_BAR_H + MARKER_LANE_H + 44 + lanes;
    const HEADER = 60;      // en-tête de l'app (titre, Nouveau, ❓)
    const DAW_CHROME = 44;  // marges + bordure + ligne de statut de DawView
    const HANDLES = 24;     // 3 séparateurs de zones
    const FLOORS = { transport: 96, controle: 130, superieur: 130 };
    return Math.round(
      HEADER + DAW_CHROME + FLOORS.transport + FLOORS.controle + FLOORS.superieur + timelineH + HANDLES,
    );
  }, [tracks, audioTracks, expandedCh]);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.style.setProperty('--chordzic-work-min-h', `${workMinH}px`);
    return () => { document.documentElement.style.removeProperty('--chordzic-work-min-h'); };
  }, [workMinH]);

  return workMinH;
}

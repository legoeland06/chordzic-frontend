/**
 * Vumètres des pistes (niveaux 0-1 par canal MIDI) pour l'affichage.
 *
 * Le calcul est bridé à **~10 fps** (100 ms) : `setLevels` re-rend tout le DAW,
 * on l'évite donc à chaque tick de lecture (optimisation historique). Les
 * niveaux redescendent avec une décroissance ×0,85 par rafraîchissement.
 *
 * Extrait de DawView.tsx (découpage du 24/09/2026) — logique inchangée.
 */
import { useCallback, useRef, useState } from 'react';

import type { PianoNote } from '../../lib/pianoRollTypes';
import type { TrackConfig } from '../../lib/audioEngine';

export function useLevels(
  tracks: TrackConfig[],
  pianoNotes: Record<number, PianoNote[]>,
) {
  const [levels, setLevels] = useState<Record<number, number>>({});
  /** Vumètres à ~10 fps (imperceptible) : le setLevels re-rend le DAW — on
   * l évite à chaque tick de lecture (optimisation C). */
  const lastLevelsRef = useRef(0);
  const refreshLevels = useCallback((beats: number) => {
    const now = Date.now();
    if (now - lastLevelsRef.current < 100) return;
    lastLevelsRef.current = now;
    const cur: Record<number, number> = {};
    for (const t of tracks) {
      const notes = pianoNotes[t.channel] ?? [];
      let maxV = 0, sumV = 0;
      for (const n of notes) {
        if (beats >= n.startTime && beats < n.startTime + n.duration) {
          if (n.velocity > maxV) maxV = n.velocity;
          sumV += n.velocity;
        }
      }
      cur[t.channel] = Math.min(1, (maxV + 0.25 * sumV) / 127);
    }
    setLevels(prev => {
      const keys = new Set([...Object.keys(prev).map(Number), ...Object.keys(cur).map(Number)]);
      const out: Record<number, number> = {};
      for (const ch of keys) out[ch] = Math.max(cur[ch] ?? 0, (prev[ch] ?? 0) * 0.85);
      return out;
    });
  }, [tracks, pianoNotes]);

  // `setLevels` est rendu pour les remises à zéro du transport (stop/play :
  // les vumètres retombent immédiatement).
  return { levels, setLevels, refreshLevels };
}

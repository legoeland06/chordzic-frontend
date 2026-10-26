/**
 * ProgressBar — barre de progression + métronome visuel.
 *
 * Depuis le 26/10/2026, le pourcentage et le temps sont calculés depuis la
 * POSITION DE LA TÊTE DE LECTURE (`subscribePlayhead`) — plus depuis l'index
 * d'accord ni depuis un timer local. Le compteur d'accords reste indicatif
 * (index calculé sur la même position).
 *
 * Ne s'affiche que pendant la lecture (playing === true).
 */
import { useEffect, useState } from 'react';
import { chordIndexAtBeat } from '../lib/chordUtils';
import { getPlayheadPosition, subscribePlayhead } from '../lib/playhead';

interface ProgressBarProps {
  chords: { time: number }[];
  playing: boolean;
  /** Durée totale du morceau (beats) et temps par mesure. */
  totalBeats: number;
  beatsPerBar: number;
  tempo: number;
}

export default function ProgressBar({
  chords, playing, totalBeats, beatsPerBar, tempo,
}: ProgressBarProps) {
  const [pos, setPos] = useState(0);

  useEffect(() => {
    if (!playing) {
      setPos(0);
      return;
    }
    const update = (beats: number) => {
      setPos(prev => (Math.abs(prev - beats) < 0.01 ? prev : beats));
    };
    update(getPlayheadPosition());
    return subscribePlayhead(update);
  }, [playing]);

  // Pas de barre si pas de lecture ou pas d'accords
  if (chords.length === 0 || !playing) return null;

  const pct = totalBeats > 0
    ? Math.min(100, Math.max(0, (pos / totalBeats) * 100))
    : 0;
  const idx = chordIndexAtBeat(chords, pos);
  const currentBeat = Math.floor(pos) % Math.max(1, beatsPerBar);

  return (
    <div className="bg-gray-900 rounded-xl border border-gray-800 p-3 mb-2">
      <div className="flex items-center gap-3">
        {/* Barre de progression — largeur = POSITION réelle / durée totale */}
        <div className="flex-1 h-2.5 bg-gray-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-blue-500 to-blue-400 rounded-full transition-all duration-150 ease-linear"
            style={{ width: `${Math.round(pct)}%` }}
          />
        </div>
        {/* Pourcentage */}
        <span className="text-[10px] text-gray-500 font-mono shrink-0">
          {Math.round(pct)}%
        </span>
        {/* Compteur indicatif */}
        <span className="text-[10px] text-gray-600 font-mono shrink-0">
          {Math.max(0, idx) + 1}/{chords.length}
        </span>
      </div>

      {/* Métronome visuel — temps de la mesure calculés depuis le playhead */}
      <div className="flex items-center justify-center gap-2 mt-2">
        {Array.from({ length: Math.max(1, beatsPerBar) }, (_, b) => (
          <div
            key={b}
            className={`w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold transition-all duration-100 ${
              currentBeat === b
                ? (b === 0
                    ? 'bg-blue-500 text-white scale-110'
                    : 'bg-gray-600 text-white')
                : 'bg-gray-800 text-gray-600'
            }`}
          >
            {b + 1}
          </div>
        ))}
        <span className="text-[10px] text-gray-600 ml-1">{tempo} bpm</span>
      </div>
    </div>
  );
}

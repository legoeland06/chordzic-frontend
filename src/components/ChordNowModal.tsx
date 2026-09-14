/**
 * ChordNowModal — affichage de l'accord en cours de lecture (mode Live).
 *
 * Une « modal » circulaire, translucide (fond sombre + flou d'arrière-plan),
 * centrée sur l'écran, avec une TRÈS grosse police : l'utilisateur voit
 * d'un coup d'œil l'accord joué par la séquence (et le suivant, en petit).
 * `pointer-events-none` : ne bloque ni les clics ni la lecture.
 *
 * Remplaçant de l'ancien affichage du TrackPanel (perdu à sa suppression),
 * avec un design entièrement revu.
 */
import { memo } from 'react';
import { getChordColor } from '../types/chord';

interface ChordNowModalProps {
  chords: { time: number; chiffrage: string }[];
  highlighted: number;
  playing: boolean;
  /** Fermé par l'utilisateur (le modal disparaît SANS arrêter la lecture). */
  closed?: boolean;
  /** Demande de fermeture (la lecture continue). */
  onClose?: () => void;
}

function ChordNowModal({ chords, highlighted, playing, closed, onClose }: ChordNowModalProps) {
  const current = !closed && playing && highlighted >= 0 ? chords[highlighted] : undefined;
  const next = playing && highlighted + 1 < chords.length ? chords[highlighted + 1] : undefined;
  if (!current) return null;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center pointer-events-none">
      {/* Cercle translucide */}
      <div className="relative w-72 h-72 sm:w-96 sm:h-96 rounded-full bg-gray-950/50 backdrop-blur-sm border border-gray-700/40 shadow-[0_0_80px_rgba(0,0,0,0.6)] flex flex-col items-center justify-center gap-1.5 px-6">
        {/* Fermer l'affichage — SANS arrêter la lecture (pointer-events réactivés
            localement : le reste du modal laisse passer les clics). */}
        {onClose && (
          <button
            onClick={onClose}
            className="pointer-events-auto absolute top-4 right-4 w-8 h-8 rounded-full bg-gray-900/80 border border-gray-700 text-gray-400 hover:text-white hover:border-gray-500 transition-colors text-sm"
            title="Fermer l'affichage (la lecture continue)"
            aria-label="Fermer l'affichage de l'accord"
          >
            ✕
          </button>
        )}
        <div className="text-[10px] uppercase tracking-[0.25em] text-gray-500 select-none">En lecture</div>
        {/* Accord courant — très gros */}
        <div
          className="text-7xl sm:text-8xl font-bold font-mono leading-none select-none"
          style={{ color: getChordColor(highlighted) }}
          title="Accord joué par la séquence"
        >
          {current.chiffrage === '_' ? '\u2014' : current.chiffrage}
        </div>
        {/* Accord suivant (petit, transparent) */}
        {next && (
          <div
            className="text-xl sm:text-2xl font-mono opacity-40 select-none"
            style={{ color: getChordColor(highlighted + 1) }}
            title="Accord suivant"
          >
            {next.chiffrage === '_' ? '\u2014' : next.chiffrage}
          </div>
        )}
      </div>
    </div>
  );
}


export default memo(ChordNowModal);

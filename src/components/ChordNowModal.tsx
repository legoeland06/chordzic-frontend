/**
 * ChordNowModal — affichage de l'accord en cours de lecture.
 *
 * Une « modal » circulaire, translucide (fond sombre + flou d'arrière-plan),
 * avec une TRÈS grosse police : l'utilisateur voit d'un coup d'œil l'accord
 * joué par la séquence (et le suivant, en petit).
 *
 * Depuis le 15/09 : le cercle est **DÉPLAÇABLE à la souris** (glisser) et
 * **double-clic = recentrer**. Le fond reste transparent aux clics
 * (`pointer-events-none` sur la couche plein écran) : seul le cercle capte
 * les événements (pour le glisser), le ✕ ferme l'affichage sans arrêter la
 * lecture.
 *
 * Rendu UNE SEULE FOIS (dans ChordApp) — un doublon dans DawView provoquait
 * deux modal superposés pendant la lecture (corrigé le 15/09).
 */
import { memo, useEffect, useRef, useState } from 'react';
import { getChordColor } from '../types/chord';

interface ChordNowModalProps {
  chords: { time: number; chiffrage: string }[];
  highlighted: number;
  playing: boolean;
  /** Repère (section) dans lequel se trouve la tête de lecture — son NOM
   *  remplace le titre « En lecture » (demande Eric 29/10/2026). `null` =
   *  tête hors de tout repère : on retombe sur « En lecture » / « Accord ». */
  marker?: { label: string; color: string } | null;
  /** Rubrique (balise) qui regroupe les capsules affichées et contient
   *  l'accord courant — `Couplet 2`, `Refrain`… Affichée SOUS le repère
   *  (demande Eric 29/10/2026). `null` = plage hors balise. */
  section?: string | null;
  /** Nombre de passages identiques regroupés à l'affichage (« ×N ») ;
   *  > 1 affiche la pastille ×N comme l'en-tête de section de la grille. */
  sectionCount?: number;
  /** Fermé par l'utilisateur (le modal disparaît SANS arrêter la lecture). */
  closed?: boolean;
  /** Demande de fermeture (la lecture continue). */
  onClose?: () => void;
}

function ChordNowModal({ chords, highlighted, playing, marker = null, section = null, sectionCount = 1, closed = true, onClose }: ChordNowModalProps) {
  // Position (décalage par rapport au centre) — mémorisée tant que le composant est monté.
  const [pos, setPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const drag = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);

  // FERMÉ PAR DÉFAUT : l'utilisateur l'ouvre à la demande (bouton 🎼 du
  // transport). Il reste affiché même hors lecture (accord courant).
  // ── MODE COMPACT (mémoire locale) : petit rectangle arrondi, accords
  //    courant + suivant seulement. Demande Eric 16/11/2026.
  const [compact, setCompact] = useState(() => {
    try { return localStorage.getItem('chordzic_now_compact') === '1'; } catch { return false; }
  });
  useEffect(() => {
    try { localStorage.setItem('chordzic_now_compact', compact ? '1' : '0'); } catch { /* stockage indisponible */ }
  }, [compact]);

  const current = !closed && highlighted >= 0 ? chords[highlighted] : undefined;
  const next = highlighted + 1 < chords.length ? chords[highlighted + 1] : undefined;
  if (!current) return null;

  /** Marge (px) pour garder une partie du cercle à l'écran. */
  const MARGIN = 70;

  const onPointerDown = (e: React.PointerEvent) => {
    // Ne pas démarrer un glisser depuis le bouton de fermeture.
    if ((e.target as HTMLElement).closest('button')) return;
    drag.current = { sx: e.clientX, sy: e.clientY, ox: pos.x, oy: pos.y };
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const maxX = window.innerWidth / 2 - MARGIN;
    const maxY = window.innerHeight / 2 - MARGIN;
    const nx = d.ox + (e.clientX - d.sx);
    const ny = d.oy + (e.clientY - d.sy);
    setPos({
      x: Math.max(-maxX, Math.min(maxX, nx)),
      y: Math.max(-maxY, Math.min(maxY, ny)),
    });
  };
  const onPointerUp = () => { drag.current = null; };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center pointer-events-none">
      {/* Cercle translucide (DÉPLAÇABLE) */}
      <div
        className={`relative bg-gray-950/50 backdrop-blur-sm border border-gray-700/40 shadow-[0_0_80px_rgba(0,0,0,0.6)] flex items-center justify-center pointer-events-auto cursor-move touch-none select-none ${compact ? 'w-56 h-24 sm:w-64 sm:h-24 rounded-2xl gap-3 px-4' : 'w-72 h-72 sm:w-96 sm:h-96 rounded-full flex-col gap-1.5 px-6'}`}
        style={{ transform: `translate(${pos.x}px, ${pos.y}px)` }}
        title="Glisser pour déplacer · double-clic pour recentrer"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={() => setPos({ x: 0, y: 0 })}
        data-testid="chord-now-circle"
      >
        {/* Fermer l'affichage — SANS arrêter la lecture. */}
        <button
          onClick={(e) => { e.stopPropagation(); setCompact(v => !v); }}
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute top-4 right-14 w-8 h-8 rounded-full bg-gray-900/80 border border-gray-700 text-gray-400 hover:text-white hover:border-gray-500 transition-colors text-xs cursor-pointer"
          title={compact ? 'Affichage normal' : 'Affichage compact'}
          aria-label={compact ? 'Passer en affichage normal' : 'Passer en affichage compact'}
        >{compact ? '⤢' : '⤡'}</button>
        {onClose && (
          <button
            onClick={onClose}
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute top-4 right-4 w-8 h-8 rounded-full bg-gray-900/80 border border-gray-700 text-gray-400 hover:text-white hover:border-gray-500 transition-colors text-sm cursor-pointer"
            title="Fermer l'affichage (la lecture continue)"
            aria-label="Fermer l'affichage de l'accord"
          >
            ✕
          </button>
        )}
        {/* Poignée visuelle (indice de déplacement) */}
        {!compact && <div className="absolute top-3 left-1/2 -translate-x-1/2 text-[10px] text-gray-600" aria-hidden>⠿</div>}
        {/* Titre : le NOM DU REPÈRE courant quand la tête est dans une
            section (couleur du repère pour la reconnaître d'un coup d'œil),
            sinon « En lecture » / « Accord ». */}
        <div
          className={`text-base sm:text-lg font-bold uppercase tracking-[0.18em] text-gray-500 max-w-[88%] truncate ${compact ? 'hidden' : ''}`}
          style={marker ? { color: marker.color } : undefined}
          title={marker ? `Repère : ${marker.label}` : undefined}
          data-testid="chord-now-section"
        >
          {marker ? marker.label : playing ? 'En lecture' : 'Accord'}
        </div>
        {/* RUBRIQUE (balise) qui regroupe les capsules affichées — juste
            sous le repère, plus discrète. Le nom vient de la même source que
            l'en-tête de section de la grille (occurrence + « ×N »). */}
        {section && (
          <div
            className={`text-[10px] sm:text-xs uppercase tracking-[0.3em] text-gray-400 max-w-[85%] truncate items-center gap-1.5 ${compact ? 'hidden' : 'flex'}`}
            title={`Rubrique : ${section}${sectionCount > 1 ? ` (${sectionCount} passages identiques)` : ''}`}
            data-testid="chord-now-rubrique"
          >
            <span>{section}</span>
            {sectionCount > 1 && (
              <span className="px-1 py-px rounded text-[9px] font-bold leading-none bg-gray-800/80 text-gray-300">
                {`×${sectionCount}`}
              </span>
            )}
          </div>
        )}
        {/* Accord courant — très gros */}
        <div
          className={`${compact ? 'text-4xl' : 'text-7xl sm:text-8xl'} font-bold font-mono leading-none`}
          style={{ color: getChordColor(highlighted) }}
          title="Accord joué par la séquence"
        >
          {current.chiffrage === '_' ? '\u2014' : current.chiffrage}
        </div>
        {/* Accord suivant (petit, transparent) */}
        {next && (
          <div
            className={`${compact ? 'text-sm' : 'text-xl sm:text-2xl'} font-mono opacity-40`}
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

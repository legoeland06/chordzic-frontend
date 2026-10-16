/**
 * TonnetzTree — assistant de progression harmonique (vue Piano).
 *
 * Le graphe d'accords en ARBRE RADIAL (rosace) centré sur C : les triades
 * sont reliées par leurs notes communes (règle P/L/R, ≥ 2 notes partagées) et
 * chaque accord se répète à plusieurs endroits, écrit dans la tonalité de son
 * parent (D#m vs Ebm…) — voir `lib/tonnetzTreeData.ts` (généré).
 *
 * Comportement (même contrat que GraphChord) :
 * - SURVOL MAINTENU (1,5 s) sur un accord → pré-écoute EN BOUCLE avec toute
 *   l'instrumentation, dans le style contextuel (moteur MIDI du parent) —
 *   ici sur 2 MESURES (demande Eric), un anneau de progression entoure le
 *   nœud pendant le chrono ; la boucle s'arrête dès qu'on quitte le nœud ;
 * - CLIC sur un accord → insertion (même geste que GraphChord) ;
 * - ✕ → fermeture (coupe la pré-écoute en cours).
 *
 * Rendu SVG pur (aucune dépendance, positions statiques) : le graphe ne
 * « respire » pas — la rosace reste lisible et cliquable telle quelle.
 */
import { memo, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { TONNETZ_LINKS, TONNETZ_NODES, TONNETZ_VIEWBOX } from '../lib/tonnetzTreeData';

/** Délai de survol avant déclenchement de la pré-écoute (1,5 s — réglé par
 *  Eric le 16/10 : enchaîner les accords plus vite que le GraphChord, 4 s). */
export const HOVER_DWELL_MS = 1500;
/** Mesures jouées en boucle par la pré-écoute Tonnetz (demande Eric : 2). */
export const PREVIEW_MEASURES = 2;

const MAJOR = '#e6518c'; // rose — accords majeurs
const MINOR = '#6fd3e6'; // cyan — accords mineurs

interface TonnetzTreeProps {
  /** Insère l'accord (chiffrage, ex. "D#m") — même geste que le GraphChord. */
  onPick: (label: string) => void;
  /** Survol maintenu (1,5 s) → jouer l'accord EN BOUCLE (2 mesures). */
  onPreview?: (label: string, measures?: number) => void;
  /** Arrête la pré-écoute en cours (survol terminé / changement de cible). */
  onPreviewStop?: () => void;
  /** Ferme le panneau. */
  onClose: () => void;
}

function TonnetzTree({ onPick, onPreview, onPreviewStop, onClose }: TonnetzTreeProps) {
  const [hoverId, setHoverId] = useState<number | null>(null);
  const [progress, setProgress] = useState(0); // 0..1 pendant le chrono
  const hoverSinceRef = useRef<number | null>(null);
  const firedRef = useRef(false);

  // Callbacks stables : le polling ne doit pas être relancé à chaque render.
  const onPreviewRef = useRef(onPreview);
  const onPreviewStopRef = useRef(onPreviewStop);
  useEffect(() => { onPreviewRef.current = onPreview; }, [onPreview]);
  useEffect(() => { onPreviewStopRef.current = onPreviewStop; }, [onPreviewStop]);

  // Chrono de survol : une fois le délai atteint, on lance la pré-écoute.
  useEffect(() => {
    if (hoverId === null) return;
    const t = setInterval(() => {
      if (hoverSinceRef.current === null || firedRef.current) return;
      const held = performance.now() - hoverSinceRef.current;
      setProgress(Math.min(1, held / HOVER_DWELL_MS));
      if (held >= HOVER_DWELL_MS) {
        firedRef.current = true;
        setProgress(1);
        const node = TONNETZ_NODES[hoverId];
        onPreviewRef.current?.(node.label, PREVIEW_MEASURES);
      }
    }, 100);
    return () => clearInterval(t);
  }, [hoverId]);

  // Coupe la pré-écoute si le panneau se démonte pendant qu'elle joue.
  useEffect(() => () => {
    if (firedRef.current) onPreviewStopRef.current?.();
  }, []);

  const stopPreview = () => {
    if (firedRef.current) onPreviewStopRef.current?.();
    firedRef.current = false;
  };

  const handleEnter = (id: number) => {
    if (hoverId !== null && hoverId !== id) stopPreview();
    setHoverId(id);
    hoverSinceRef.current = performance.now();
    firedRef.current = false;
    setProgress(0);
  };

  const handleLeave = (id: number) => {
    if (hoverId !== id) return;
    stopPreview();
    setHoverId(null);
    hoverSinceRef.current = null;
    setProgress(0);
  };

  const handleClose = () => { stopPreview(); onClose(); };

  const R = 25;   // rayon des cercles — distance minimale entre nœuds = 56 unités
  const FS = 19;  // police : les chiffrages font ≤ 3 caractères (F#m, D#m…)
  const hovered = hoverId !== null ? TONNETZ_NODES[hoverId] : null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-2 sm:p-4"
         onClick={handleClose}>
      <div className="relative bg-gray-950 border border-gray-800 rounded-xl shadow-2xl
                      w-full max-w-[min(92vw,92vh)] max-h-full overflow-hidden flex flex-col"
           onClick={(e) => e.stopPropagation()}>
        {/* En-tête */}
        <div className="flex items-center gap-3 px-3 py-2 border-b border-gray-800 shrink-0">
          <span className="text-lg select-none" title="Graphe d'accords (rosace)">🌀</span>
          <div className="min-w-0">
            <div className="text-sm font-bold text-white leading-tight">Tonnetz — rosace harmonique</div>
            <div className="text-[10px] text-gray-500 leading-tight">
              survol 1,5 s = écoute (2 mesures) · clic = insérer l'accord
            </div>
          </div>
          <div className="ml-auto text-[10px] text-gray-500 tabular-nums shrink-0">
            {hovered ? <span style={{ color: hovered.minor ? MINOR : MAJOR }}>{hovered.label}</span> : `${TONNETZ_NODES.length} accords`}
          </div>
          <button
            onClick={handleClose}
            className="shrink-0 p-1 rounded-md text-gray-400 hover:text-white hover:bg-gray-800 transition-colors"
            title="Fermer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Graphe */}
        <svg viewBox={`0 0 ${TONNETZ_VIEWBOX} ${TONNETZ_VIEWBOX}`}
             className="w-full h-auto max-h-[calc(100vh-8rem)] block bg-[#1b1b1b]"
             role="img" aria-label="Graphe d'accords Tonnetz en rosace">
          {/* Liens de l'arbre */}
          <g stroke="#d9d9c6" strokeOpacity={0.4} strokeWidth={1.4}>
            {TONNETZ_LINKS.map((l, i) => {
              const a = TONNETZ_NODES[l.source], b = TONNETZ_NODES[l.target];
              if (!a || !b) return null;
              return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
            })}
          </g>

          {/* Nœuds */}
          {TONNETZ_NODES.map((n) => {
            const col = n.minor ? MINOR : MAJOR;
            const isHover = hoverId === n.id;
            return (
              <g key={n.id}
                 data-testid={`tonnetz-node-${n.id}`}
                 data-label={n.label}
                 style={{ cursor: 'pointer' }}
                 onMouseEnter={() => handleEnter(n.id)}
                 onMouseLeave={() => handleLeave(n.id)}
                 onClick={() => onPick(n.label)}>
                {/* Anneau de progression du survol */}
                {isHover && progress > 0 && !firedRef.current && (
                  <circle cx={n.x} cy={n.y} r={R + 6} fill="none"
                          stroke="#22d3ee" strokeWidth={2.5} strokeLinecap="round"
                          strokeDasharray={`${2 * Math.PI * (R + 6) * progress} 9999`}
                          transform={`rotate(-90 ${n.x} ${n.y})`} />
                )}
                {isHover && firedRef.current && (
                  <circle cx={n.x} cy={n.y} r={R + 6} fill="none"
                          stroke="#22c55e" strokeWidth={2.5} strokeDasharray="4 5" />
                )}
                <circle cx={n.x} cy={n.y} r={R + (isHover ? 1.5 : 0)}
                        fill="#232323" stroke={col} strokeWidth={isHover ? 3.4 : 2.6} />
                <text x={n.x} y={n.y + FS * 0.35} fill={col} fontSize={FS}
                      fontFamily="Segoe UI, Noto Sans, sans-serif" fontWeight={600}
                      textAnchor="middle" style={{ pointerEvents: 'none' }}>
                  {n.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export default memo(TonnetzTree);

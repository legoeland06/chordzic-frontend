/**
 * PadWaveform — waveform d'un pad du kit + LOCATOR de DÉPART (façon sampler).
 *
 * Affiche l'enveloppe de l'échantillon (crêtes normalisées) et un repère
 * déplaçable qui règle le point de départ de lecture (`startMs`). Cliquer ou
 * glisser sur la forme déplace le repère ; les zones jouées/sautées sont
 * distinguées (grisée avant le repère).
 *
 * Composant PRÉSENTATIONNEL (aucune E/S) → testable en jsdom.
 */
import { useCallback, useRef } from 'react';

export interface PadWaveformProps {
  /** Crêtes normalisées 0..1 (une par tranche). */
  peaks: number[];
  /** Durée de l'échantillon en ms (0 = inconnue). */
  durationMs: number;
  /** Départ courant en ms. */
  startMs: number;
  /** Appelé pendant le glissement / au clic (ms, borné). */
  onChange: (startMs: number) => void;
  height?: number;
}

export default function PadWaveform({
  peaks,
  durationMs,
  startMs,
  onChange,
  height = 64,
}: PadWaveformProps) {
  const ref = useRef<SVGSVGElement>(null);
  const dragging = useRef(false);

  const msFromEvent = useCallback(
    (e: { clientX: number }) => {
      const el = ref.current;
      if (!el || durationMs <= 0) return startMs;
      const r = el.getBoundingClientRect();
      const w = r.width || 1;
      const ratio = Math.min(1, Math.max(0, (e.clientX - r.left) / w));
      // On laisse au moins 10 ms d'échantillon après le repère.
      return Math.round(Math.min(ratio * durationMs, Math.max(0, durationMs - 10)));
    },
    [durationMs, startMs],
  );

  const n = peaks.length || 1;
  const bw = 100 / n; // largeur d'une barre en unités viewBox (0..100)
  const ratio = durationMs > 0 ? Math.min(1, Math.max(0, startMs / durationMs)) : 0;

  return (
    <div className="select-none">
      <svg
        ref={ref}
        viewBox={`0 0 100 ${height}`}
        preserveAspectRatio="none"
        className="w-full rounded bg-gray-950 border border-gray-800 cursor-ew-resize touch-none"
        style={{ height }}
        onPointerDown={e => {
          dragging.current = true;
          (e.target as Element).setPointerCapture?.(e.pointerId);
          onChange(msFromEvent(e));
        }}
        onPointerMove={e => {
          if (dragging.current) onChange(msFromEvent(e));
        }}
        onPointerUp={() => { dragging.current = false; }}
        onPointerLeave={() => { dragging.current = false; }}
        data-testid="pad-waveform"
      >
        {/* Zone SAUTÉE (avant le repère de départ) */}
        {ratio > 0 && (
          <rect x={0} y={0} width={ratio * 100} height={height} className="fill-gray-800/70" />
        )}
        {/* Enveloppe */}
        {peaks.map((p, i) => {
          const h = Math.max(1, p * (height - 4));
          return (
            <rect
              key={i}
              x={i * bw}
              y={(height - h) / 2}
              width={Math.max(0.4, bw * 0.8)}
              height={h}
              className={i / n < ratio ? 'fill-gray-500' : 'fill-cyan-400'}
            />
          );
        })}
        {/* Repère de DÉPART */}
        <line
          x1={ratio * 100}
          x2={ratio * 100}
          y1={0}
          y2={height}
          className="stroke-amber-400"
          strokeWidth={0.8}
          data-testid="start-locator"
        />
        <polygon
          points={`${ratio * 100},0 ${ratio * 100 + 3},5 ${ratio * 100},10`}
          className="fill-amber-400"
        />
      </svg>
      <div className="flex justify-between text-[10px] text-gray-500 mt-0.5">
        <span>départ : {Math.round(startMs)} ms</span>
        <span>{durationMs > 0 ? `${Math.round(durationMs)} ms` : 'durée inconnue'}</span>
      </div>
    </div>
  );
}

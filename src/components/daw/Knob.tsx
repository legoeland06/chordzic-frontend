//! Potentiomètre circulaire (extrait de DawView.tsx).

import { useRef, useState } from 'react';

import { arcPath, polar } from './knobGeometry';

/** Potentiomètre circulaire (drag vertical pour régler).
 *
 * Plage par défaut 0-100 ; `min`/`max`/`step` permettent une plage entière
 * arbitraire (ex. transposition de piste : −36..+36 demi-tons, crantée au
 * demi-ton). Le `step` quantifie la valeur (1 = entier). */
export function Knob({ label, value, onChange, fmt, min = 0, max = 100, step = 1, title }: {
  label: string; value: number; onChange: (v: number) => void; fmt?: (v: number) => string;
  min?: number; max?: number; step?: number; title?: string;
}) {
  const valRef = useRef(value);
  valRef.current = value;
  const dragRef = useRef<{ y: number; v0: number } | null>(null);
  const range = max - min || 1;
  /** Fraction 0..1 de la course (borne les valeurs hors plage). */
  const pct = Math.max(0, Math.min(1, (valRef.current - min) / range));
  const angle = -135 + pct * 270;
  const [ix, iy] = polar(18, 18, 11, angle);
  /** Quantifie une valeur : borne à [min,max] puis cale sur le pas `step`. */
  const quantize = (v: number) => {
    const clamped = Math.max(min, Math.min(max, v));
    return step > 0 ? Math.round((clamped - min) / step) * step + min : clamped;
  };
  return (
    <div
      className="flex flex-col items-center gap-0.5 select-none"
      title={title ?? `${label} — appliqué au rendu WAV (mode Navig)`}
    >
      <svg
        width={36} height={36} viewBox="0 0 36 36"
        className="cursor-ns-resize touch-none"
        onPointerDown={(e) => {
          (e.target as Element).setPointerCapture?.(e.pointerId);
          dragRef.current = { y: e.clientY, v0: valRef.current };
        }}
        onPointerMove={(e) => {
          const d = dragRef.current;
          if (!d) return;
          const dv = (d.y - e.clientY) * (range / 110);
          onChange(quantize(d.v0 + dv));
        }}
        onPointerUp={() => { dragRef.current = null; }}
        onDoubleClick={() => onChange(quantize((min + max) / 2))}
      >
        <circle cx={18} cy={18} r={15} fill="#101319" stroke="#2a2f3b" strokeWidth={1.5} />
        {/* Course (fond) */}
        <path d={arcPath(18, 18, 11, -135, 135)} stroke="#262b36" strokeWidth={3} fill="none" strokeLinecap="round" />
        {/* Course (valeur) — depuis le MILIEU de la course pour les plages
            signées (transposition −36..+36 → le repère part du haut), depuis
            le début sinon. */}
        <path d={arcPath(18, 18, 11, min < 0 ? 0 : -135, angle)} stroke="#b8954f" strokeWidth={3} fill="none" strokeLinecap="round" />
        {/* Repère */}
        <line x1={18} y1={18} x2={ix} y2={iy} stroke="#e0b96a" strokeWidth={2} strokeLinecap="round" />
        <circle cx={18} cy={18} r={2.5} fill="#0c0e12" stroke="#8f7a4a" strokeWidth={1} />
      </svg>
      <span className="text-[8px] text-gray-500 font-mono leading-none">{label}</span>
      <span className="text-[8px] text-gray-400 font-mono leading-none">{fmt ? fmt(value) : value}</span>
    </div>
  );
}

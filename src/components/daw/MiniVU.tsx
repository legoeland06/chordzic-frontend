//! Mini-vumètre des lanes (extrait de DawView.tsx).

/** Mini-vumètre (4 tirets superposés) pour les lanes de pistes. */
export function MiniVU({ level }: { level: number }) {
  const lit = Math.round(Math.max(0, Math.min(1, level)) * 4);
  const color = (i: number) =>
    i < lit ? (i < 2 ? '#4ade80' : i < 3 ? '#facc15' : '#f87171') : '#262a34';
  return (
    <div className="flex flex-col justify-end gap-[2px] w-[7px] shrink-0" title="Activité de la piste">
      {[0, 1, 2, 3].map(i => (
        <div key={i} className="h-[3px] w-full rounded-[1px]" style={{ backgroundColor: color(i), transition: 'background-color 60ms linear' }} />
      ))}
    </div>
  );
}

// ─── Lane : une piste horizontale avec ses notes (canvas) ─────────────


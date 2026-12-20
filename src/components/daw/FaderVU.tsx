//! Fader + vumètre fusionnés (extrait de DawView.tsx).

import { useCallback, useRef } from 'react';

/** Fader de volume FUSIONNÉ avec le vumètre : la course du fader est le
 * vumètre de la piste (remplissage coloré selon l'activité), le curseur
 * indique le volume. Clic/drag n'importe où sur la course = régler le volume.
 *
 * autoValue (0…127, optionnel) : quand "Visualiser les automations" est
 * actif, la position et la valeur affichée suivent la courbe de volume à la
 * tête de lecture ; le volume manuel reste inchangé (simple affichage). */
export function FaderVU({ volume, level, onVolume, autoValue }: {
  volume: number; level: number; onVolume: (v: number) => void;
  autoValue?: number | null;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<number | null>(null);
  const autoed = autoValue !== null && autoValue !== undefined;
  const raw = autoed ? Math.max(0, Math.min(127, autoValue as number)) : volume;
  const shown = Math.round(raw);
  const setFromY = useCallback((clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const frac = 1 - Math.max(0, Math.min(1, (clientY - r.top) / r.height));
    onVolume(Math.max(1, Math.min(127, Math.round(frac * 127))));
  }, [onVolume]);
  return (
    <div className="flex flex-col items-center gap-1 select-none h-full">
      <div
        ref={trackRef}
        className="relative w-7 flex-1 min-h-0 rounded-md bg-[var(--c-bg)] border border-[var(--c-line-4)] overflow-hidden cursor-pointer touch-none"
        title={autoed
          ? 'Volume AUTOMATISÉ : ' + shown + ' (volume manuel ' + volume + ')'
          : 'Volume — la course sert aussi de vumètre (activité pendant la lecture)'}
        onPointerDown={(e) => {
          (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
          dragRef.current = e.clientY;
          setFromY(e.clientY);
        }}
        onPointerMove={(e) => { if (dragRef.current !== null) setFromY(e.clientY); }}
        onPointerUp={() => { dragRef.current = null; }}
      >
        <div
          className="absolute inset-x-0 bottom-0 transition-[height] duration-75"
          style={{
            height: Math.round(level * 100) + '%',
            background: 'linear-gradient(to top, rgba(74,222,128,0.85), rgba(250,204,21,0.85) 60%, rgba(248,113,113,0.9) 85%)',
          }}
        />
        <div
          className="absolute inset-0 pointer-events-none opacity-40"
          style={{ background: 'repeating-linear-gradient(to top, transparent 0 9px, #1b2029 9px 10px)' }}
        />
        <div data-testid="fader-cursor" className="absolute inset-x-0 pointer-events-none" style={{ bottom: ((raw / 127) * 100) + '%' }}>
          <div
            className="h-[5px] w-full rounded-[2px]"
            style={{
              background: autoed ? '#c4b5fd' : '#e0b96a',
              boxShadow: autoed ? '0 0 4px rgba(196,181,253,0.75)' : '0 0 4px rgba(224,185,106,0.6)',
            }}
          />
        </div>
      </div>
      <span data-testid="fader-value" className="text-[9px] font-mono leading-none" style={{ color: autoed ? '#c4b5fd' : '#9ca3af' }}>{shown}</span>
    </div>
  );
}

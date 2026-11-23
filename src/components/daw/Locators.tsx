//! Locators de boucle : champ éditable, règle et poignées (extraits de DawView.tsx).

import { memo, useState } from 'react';
import { locBeatToMes, locMesToBeat } from '../../lib/navPosition';

/** Champ locator éditable au format mesure.temps + flèches ▲▼ (±1 temps).
 * La position interne reste en beats (le backend attend des beats). */
export function LocatorField({ label, color, value, beatsPerBar, min, max, onChange }: {
  label: 'L' | 'R'; color: string; value: number; beatsPerBar: number;
  min: number; max: number; onChange: (beat: number) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const clamp = (v: number) => Math.max(min, Math.min(Math.round(v), max));
  const commit = (text: string) => {
    const b = locMesToBeat(text, beatsPerBar);
    if (b !== null) onChange(clamp(b));
    setEditing(null);
  };
  return (
    <div className="flex items-center gap-0.5 shrink-0" title={`Locator ${label} — intervalle de boucle [L, R[ (format mesure.temps, snap de la grille)`}>
      <span className="text-[9px] font-bold" style={{ color }}>{label}</span>
      <div className="flex items-center bg-[var(--c-bg)] border border-[var(--c-line-2)] rounded overflow-hidden">
        <input
          className="w-12 bg-transparent text-[10px] font-mono text-center py-0.5 focus:outline-none focus:bg-[#10151d]"
          style={{ color }}
          value={editing ?? locBeatToMes(value, beatsPerBar)}
          onChange={(e) => setEditing(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => {
            // IME : Entrée confirme une composition (CJK, touches mortes) — ne pas valider.
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (e.key === 'Enter') {
              commit((e.target as HTMLInputElement).value);
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
        <div className="flex flex-col border-l border-[var(--c-line-2)]">
          <button
            className="w-4 h-3 leading-none text-[7px] text-[var(--c-muted)] hover:text-white hover:bg-[var(--c-raise)]"
            onClick={() => onChange(clamp(value + 1))}
          >▲</button>
          <button
            className="w-4 h-3 leading-none text-[7px] text-[var(--c-muted)] hover:text-white hover:bg-[var(--c-raise)] border-t border-[var(--c-line-2)]"
            onClick={() => onChange(clamp(value - 1))}
          >▼</button>
        </div>
      </div>
    </div>
  );
}

// ─── Composant principal ───────────────────────────────────────────────

/** Règle graduée des MESURES dans la barre des locators : un trait fin à
 * chaque mesure + le NUMÉRO de la mesure, alignés sur l'échelle RÉELLE du
 * contenu (locContentW, comme la zone de boucle et les poignées L/R). Le
 * contenu entier est translaté par le scroll → pas de calcul de visibilité.
 * Les numéros ne s'affichent que si la largeur d'une mesure le permet
 * (sinon un numéro toutes les K mesures, pour ne jamais se chevaucher).
 * pointer-events-none : la règle n'interfère ni avec les poignées ni avec
 * la zone de boucle. Composant STABLE (module-level + memo). */
export const LocatorRuler = memo(function LocatorRuler({ totalBeats, contentW, beatsPerBar }: {
  totalBeats: number;
  contentW: number;
  beatsPerBar: number;
}) {
  const t = Math.max(1, totalBeats);
  const bpb = Math.max(1, Math.round(beatsPerBar));
  const sx = contentW / t; // px par beat (échelle réelle, étirement compris)
  const measurePx = bpb * sx;
  const measures = Math.ceil(t / bpb);
  // Espacement des numéros : chaque mesure si lisible (≥ 26 px), sinon
  // toutes les K mesures (K = ceil(26 / largeur) → jamais de chevauchement).
  const minNumPx = 26;
  const step = measurePx >= minNumPx ? 1 : Math.max(1, Math.ceil(minNumPx / Math.max(0.01, measurePx)));
  const marks: React.ReactNode[] = [];
  for (let m = 0; m < measures; m++) {
    const x = Math.round(m * bpb * sx);
    const numbered = m % step === 0;
    marks.push(
      <div key={m} className="absolute bottom-0 pointer-events-none" style={{ left: x }}>
        {/* Trait de mesure (plus marqué quand numéroté) */}
        <div
          className="w-px"
          style={{ height: numbered ? 9 : 5, background: numbered ? '#46557c' : '#25314f' }}
        />
        {numbered && (
          <span
            className="absolute left-[3px] font-mono leading-none"
            style={{ bottom: 2, fontSize: 9, color: '#7d8ab0' }}
          >
            {m + 1}
          </span>
        )}
      </div>
    );
  }
  return <>{marks}</>;
});

/** Poignée draggable d'un locator (L ou R) — composant STABLE (module-level) :
 * défini dans le corps de DawView, il serait REMONTÉ à chaque render pendant
 * le drag → perte de la capture du pointeur → déplacements par à-coups. */
export function LocatorHandle({ side, beat, contentW, totalBeats, color, onMove }: {
  side: 'L' | 'R'; beat: number; contentW: number; totalBeats: number;
  color: string; onMove: (clientX: number) => void;
}) {
  return (
    <div
      className="absolute top-0 bottom-0 z-10 cursor-ew-resize select-none touch-none flex items-center justify-center"
      style={{ left: (beat * contentW) / Math.max(1, totalBeats) - 6, width: 12 }}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) onMove(e.clientX);
      }}
      onPointerUp={(e) => {
        if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
          (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
        }
      }}
    >
      <div className="w-[3px] h-full rounded-full" style={{ background: color }} />
      <span className="absolute top-0 left-1/2 -translate-x-1/2 text-[9px] font-bold" style={{ color }}>
        {side}
      </span>
    </div>
  );
}


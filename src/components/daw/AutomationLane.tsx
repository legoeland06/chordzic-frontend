/**
 * AutomationLane — courbe de contrôle continue sous une piste MIDI.
 *
 * Affiche la courbe `pitch` (glissando en demi-tons, −12…+12) ou `volume`
 * (expression 0…127) et permet de l'éditer par points :
 *   - clic dans le vide  : ajoute un point (et active la courbe) ;
 *   - glisser un point   : déplace beat + valeur ;
 *   - clic droit un point: supprime le point.
 *
 * La courbe est appliquée par le moteur (pitch-bend / CC11) — cette lane ne
 * fait que l'éditer.
 */
import { useRef, useState } from 'react';
import type { AutomationCurve, AutomationPoint } from '../../lib/automation';
import { PITCH_MAX, PITCH_MIN, VOLUME_MAX, VOLUME_MIN } from '../../lib/automation';

export interface AutomationLaneProps {
  kind: 'pitch' | 'volume';
  curve?: AutomationCurve;
  totalBeats: number;
  sx: number;
  scrollLeft: number;
  viewportW: number;
  height?: number;
  color: string;
  onChange: (curve: AutomationCurve) => void;
  /** Pas de la grille en temps (1 = une noire). 0/absent = pas d'arrondi. */
  snapBeats?: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export default function AutomationLane({
  kind, curve, totalBeats, sx, scrollLeft, viewportW, height = 42, color, onChange,
  snapBeats = 0,
}: AutomationLaneProps) {
  const ref = useRef<SVGSVGElement>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  /** Dernier tableau de points COMMIS (mis à jour même avant le re-rendu
   *  React) : un glisser immédiat après le clic d'ajout ne perd plus le point. */
  const ptsRef = useRef<AutomationPoint[]>([]);

  const lo = kind === 'pitch' ? PITCH_MIN : VOLUME_MIN;
  const hi = kind === 'pitch' ? PITCH_MAX : VOLUME_MAX;
  const enabled = !!curve?.enabled;
  const points: AutomationPoint[] = curve?.points ?? [];
  ptsRef.current = points;

  const contentW = Math.max(1, totalBeats * sx);
  const yOf = (v: number) => height - 3 - ((clamp(v, lo, hi) - lo) / (hi - lo)) * (height - 6);
  const vOf = (y: number) => clamp(lo + ((height - 3 - y) / (height - 6)) * (hi - lo), lo, hi);

  /** Coordonnées locales → beat (borné) et valeur. */
  const coords = (clientX: number, clientY: number) => {
    const r = ref.current!.getBoundingClientRect();
    let beat = clamp((clientX - r.left) / sx, 0, totalBeats);
    // ALIGNEMENT SUR LA GRILLE : les points tombent sur le pas demandé
    // (1 temps par défaut côté master) — plus de points « entre deux temps ».
    if (snapBeats > 0) beat = Math.round(beat / snapBeats) * snapBeats;
    const value = vOf(clientY - r.top);
    return { beat, value: kind === 'volume' ? Math.round(value) : +value.toFixed(2) };
  };

  const commit = (next: AutomationPoint[], nextEnabled = true): AutomationPoint[] => {
    const sorted = [...next].sort((a, b) => a.beat - b.beat);
    ptsRef.current = sorted;
    onChange({ enabled: nextEnabled, points: sorted });
    return sorted;
  };

  const onBackgroundDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const { beat, value } = coords(e.clientX, e.clientY);
    const newPt = { beat, value };
    const sorted = commit([...ptsRef.current, newPt]);
    // le point ajouté devient celui qu'on peut glisser immédiatement
    setDragIdx(Math.max(0, sorted.indexOf(newPt)));
    ref.current?.setPointerCapture(e.pointerId);
  };

  const onPointDown = (e: React.PointerEvent<SVGCircleElement>, idx: number) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    setDragIdx(idx);
    ref.current?.setPointerCapture(e.pointerId);
  };

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragIdx === null) return;
    const { beat, value } = coords(e.clientX, e.clientY);
    const next = ptsRef.current.map((p, i) => (i === dragIdx ? { beat, value } : p));
    commit(next);
  };

  const onUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragIdx !== null) {
      try { ref.current?.releasePointerCapture(e.pointerId); } catch { /* déjà relâché */ }
      setDragIdx(null);
    }
  };

  const removePoint = (idx: number) => {
    const next = ptsRef.current.filter((_, i) => i !== idx);
    commit(next, next.length > 0 ? enabled : false);
  };

  const path = points.length > 1
    ? points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.beat * sx} ${yOf(p.value)}`).join(' ')
    : '';

  const label = kind === 'pitch' ? 'Pitch (demi-tons)' : 'Volume (0-127)';

  return (
    <div className="relative z-10 w-full select-none" style={{ height }}>
      <svg
        ref={ref}
        data-testid={`automation-${kind}`}
        className="absolute inset-0"
        style={{ left: scrollLeft, width: Math.max(1, Math.min(contentW, viewportW || contentW)), height, cursor: 'crosshair', opacity: enabled ? 1 : 0.55 }}
        onPointerDown={onBackgroundDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onContextMenu={(e) => e.preventDefault()}
      >
        {/* grille : ligne centrale (pitch 0 / volume 64) */}
        <line x1={0} x2="100%" y1={yOf(kind === 'pitch' ? 0 : 64)} y2={yOf(kind === 'pitch' ? 0 : 64)} stroke="rgba(255,255,255,0.12)" strokeDasharray="3 3" />
        {path && <path d={path} fill="none" stroke={color} strokeWidth={1.5} />}
        {points.map((p, i) => (
          <circle
            key={`${p.beat}-${i}`}
            cx={p.beat * sx}
            cy={yOf(p.value)}
            r={4}
            fill={enabled ? color : '#6b7280'}
            stroke="#0b0f14"
            strokeWidth={1}
            style={{ cursor: 'grab' }}
            onPointerDown={(e) => onPointDown(e, i)}
            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); removePoint(i); }}
          >
            <title>{`${p.beat.toFixed(2)} temps · ${p.value}`}</title>
          </circle>
        ))}
      </svg>
      <span className="pointer-events-none absolute left-1 top-0.5 text-[9px] uppercase tracking-wider" style={{ color: enabled ? color : '#6b7280' }}>
        {label}{enabled ? '' : ' · inactif'}
      </span>
    </div>
  );
}

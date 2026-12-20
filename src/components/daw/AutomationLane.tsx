/**
 * AutomationLane — courbe de contrôle continue sous une piste (MIDI, audio, master).
 *
 * Affiche la courbe pitch ou volume et permet de l'éditer par points :
 *   - clic dans le vide : ajoute un point (et active la courbe) ;
 *   - glisser un point  : déplace beat + valeur ;
 *   - clic droit un point : supprime le point ;
 *   - double-clic sur une transition (ligne entre deux points) : ouvre la
 *     modale de FORME d'interpolation (linéaire, S, concave, convexe, palier).
 *
 * Les abscisses sont en coordonnées de CONTENU ramenées dans la fenêtre :
 * x = beat × sx − scrollLeft. Le SVG est calé sur la partie visible
 * (left = scrollLeft) : ainsi zoom et défilement horizontal restent alignés
 * sur la grille des pistes.
 */
import { useRef, useState } from 'react';
import type { AutomationCurve, AutomationInterp, AutomationPoint } from '../../lib/automation';
import { PITCH_MAX, PITCH_MIN, VOLUME_MAX, VOLUME_MIN, interpProgress } from '../../lib/automation';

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

const INTERP_INFO: Array<{ value: AutomationInterp; label: string; desc: string }> = [
  { value: 'linear', label: 'Linéaire', desc: 'Variation régulière (ligne droite)' },
  { value: 's', label: 'S (sigmoïde)', desc: 'Départ lent, accélération au milieu, arrivée lente' },
  { value: 'concave', label: 'Concave', desc: 'Départ rapide puis ralentissement progressif' },
  { value: 'convex', label: 'Convexe', desc: 'Départ lent puis accélération progressive' },
  { value: 'step', label: 'Palier (marche)', desc: 'Maintien du niveau de départ puis saut à la fin' },
];

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const SEG_SAMPLES = 20;

export default function AutomationLane({
  kind, curve, totalBeats, sx, scrollLeft, viewportW, height = 42, color, onChange,
  snapBeats = 0,
}: AutomationLaneProps) {
  const ref = useRef<SVGSVGElement>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [shapeModal, setShapeModal] = useState<{ segIndex: number; shape: AutomationInterp } | null>(null);
  /** Dernier tableau de points COMMIS (mis à jour même avant le re-rendu
   *  React) : un glisser immédiat après le clic d'ajout ne perd plus le point. */
  const ptsRef = useRef<AutomationPoint[]>([]);

  const lo = kind === 'pitch' ? PITCH_MIN : VOLUME_MIN;
  const hi = kind === 'pitch' ? PITCH_MAX : VOLUME_MAX;
  const enabled = !!curve?.enabled;
  const points: AutomationPoint[] = curve?.points ?? [];
  ptsRef.current = points;

  const contentW = Math.max(1, totalBeats * sx);
  const remainingW = Math.max(1, contentW - scrollLeft);
  const widthPx = Math.max(1, Math.min(remainingW, viewportW > 0 ? viewportW : remainingW));
  const yOf = (v: number) => height - 3 - ((clamp(v, lo, hi) - lo) / (hi - lo)) * (height - 6);
  const vOf = (y: number) => clamp(lo + ((height - 3 - y) / (height - 6)) * (hi - lo), lo, hi);

  /** Abscisse d'un beat DANS le SVG visible (origine = scrollLeft). */
  const xOf = (beat: number) => beat * sx - scrollLeft;

  /** Coordonnées locales → beat (borné) et valeur. */
  const coords = (clientX: number, clientY: number) => {
    const r = ref.current!.getBoundingClientRect();
    let beat = clamp((clientX - r.left + scrollLeft) / sx, 0, totalBeats);
    if (snapBeats > 0) beat = Math.round(beat / snapBeats) * snapBeats;
    const value = vOf(clientY - r.top);
    return { beat, value: kind === 'volume' ? Math.round(value) : +value.toFixed(2) };
  };

  /** Segment de transition sous le pointeur (pour double-clic / ne pas ajouter de point). */
  const hitSegment = (clientX: number, clientY: number): number => {
    if (!ref.current || points.length < 2) return -1;
    const r = ref.current.getBoundingClientRect();
    const beat = clamp((clientX - r.left + scrollLeft) / sx, 0, totalBeats);
    const localY = clientY - r.top;
    let best = -1;
    let bestDist = 9;
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      if (!(b.beat > a.beat)) continue;
      if (beat < a.beat - 1e-6 || beat > b.beat + 1e-6) continue;
      const u = clamp((beat - a.beat) / (b.beat - a.beat), 0, 1);
      const v = a.value + (b.value - a.value) * interpProgress(u, a.interp);
      const d = Math.abs(yOf(v) - localY);
      if (d < bestDist) { bestDist = d; best = i; }
    }
    return best;
  };

  const commit = (next: AutomationPoint[], nextEnabled = true): AutomationPoint[] => {
    const sorted = [...next].sort((a, b) => a.beat - b.beat);
    ptsRef.current = sorted;
    onChange({ enabled: nextEnabled, points: sorted });
    return sorted;
  };

  const onBackgroundDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    // Double-clic sur une transition : ne pas ajouter de point (le dblclick
    // ouvre la modale de forme d'interpolation).
    if (hitSegment(e.clientX, e.clientY) >= 0) return;
    const { beat, value } = coords(e.clientX, e.clientY);
    const newPt = { beat, value };
    const sorted = commit([...ptsRef.current, newPt]);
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
    const next = ptsRef.current.map((p, i) => (i === dragIdx ? { ...p, beat, value } : p));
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

  const onDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const seg = hitSegment(e.clientX, e.clientY);
    if (seg < 0) return;
    e.preventDefault();
    e.stopPropagation();
    const p = points[seg];
    setShapeModal({ segIndex: seg, shape: p?.interp ?? 'linear' });
  };

  const applyShape = (shape: AutomationInterp) => {
    if (!shapeModal) return;
    const idx = shapeModal.segIndex;
    const next = ptsRef.current.map((p, i) => {
      if (i !== idx) return p;
      const { interp: _old, ...rest } = p;
      return shape === 'linear' ? rest : { ...rest, interp: shape };
    });
    commit(next);
    setShapeModal(null);
  };

  let path = '';
  if (points.length > 1) {
    let d = 'M ' + xOf(points[0].beat).toFixed(2) + ' ' + yOf(points[0].value).toFixed(2);
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      for (let k = 1; k <= SEG_SAMPLES; k++) {
        const u = k / SEG_SAMPLES;
        const beat = a.beat + (b.beat - a.beat) * u;
        const v = a.value + (b.value - a.value) * interpProgress(u, a.interp);
        d += ' L ' + xOf(beat).toFixed(2) + ' ' + yOf(v).toFixed(2);
      }
    }
    path = d;
  }

  const label = kind === 'pitch' ? 'Pitch (demi-tons)' : 'Volume (0-127)';
  const modalPoints = shapeModal ? points : [];
  const segA = shapeModal ? modalPoints[shapeModal.segIndex] : undefined;
  const segB = shapeModal ? modalPoints[shapeModal.segIndex + 1] : undefined;

  return (
    <div className="relative z-10 w-full select-none" style={{ height }}>
      <svg
        ref={ref}
        data-testid={'automation-' + kind}
        className="absolute inset-0"
        style={{ left: scrollLeft, width: widthPx, height, cursor: 'crosshair', opacity: enabled ? 1 : 0.55 }}
        onPointerDown={onBackgroundDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onDoubleClick={onDoubleClick}
        onContextMenu={(e) => e.preventDefault()}
      >
        <line x1={0} x2="100%" y1={yOf(kind === 'pitch' ? 0 : 64)} y2={yOf(kind === 'pitch' ? 0 : 64)} stroke="rgba(255,255,255,0.12)" strokeDasharray="3 3" />
        {path && <path d={path} fill="none" stroke={color} strokeWidth={1.5} pointerEvents="stroke" />}
        {points.map((p, i) => (
          <circle
            key={p.beat + '-' + i}
            cx={xOf(p.beat)}
            cy={yOf(p.value)}
            r={4}
            fill={enabled ? color : '#6b7280'}
            stroke="#0b0f14"
            strokeWidth={1}
            style={{ cursor: 'grab' }}
            onPointerDown={(e) => onPointDown(e, i)}
            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); removePoint(i); }}
          >
            <title>{p.beat.toFixed(2) + ' temps · ' + p.value + (p.interp && p.interp !== 'linear' ? ' · ' + p.interp : '')}</title>
          </circle>
        ))}
      </svg>
      <span className="pointer-events-none absolute left-1 top-0.5 text-[9px] uppercase tracking-wider" style={{ color: enabled ? color : '#6b7280' }}>
        {label}{enabled ? '' : ' · inactif'}
      </span>

      {shapeModal && segA && segB && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-3"
          data-testid="automation-shape-modal"
          onClick={() => setShapeModal(null)}
        >
          <div
            className="w-full max-w-md rounded-lg border border-violet-700/60 bg-[var(--c-bg-2)] p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-xs font-bold text-violet-200">Forme de la transition</h3>
              <button onClick={() => setShapeModal(null)} className="text-[10px] text-gray-400 hover:text-white">✕</button>
            </div>
            <p className="text-[10px] text-gray-400 mb-2">
              {segA.beat.toFixed(2) + ' → ' + segB.beat.toFixed(2) + ' temps · ' + segA.value + ' → ' + segB.value}
            </p>
            <div className="grid gap-1">
              {INTERP_INFO.map((opt) => {
                const active = (shapeModal.shape ?? 'linear') === opt.value;
                const preview = Array.from({ length: 17 }, (_, k) => {
                  const u = k / 16;
                  const x = 4 + u * 56;
                  const y = 22 - interpProgress(u, opt.value) * 18;
                  return (k === 0 ? 'M ' : 'L ') + x.toFixed(1) + ' ' + y.toFixed(1);
                }).join(' ');
                return (
                  <button
                    key={opt.value}
                    data-testid={'automation-shape-opt-' + opt.value}
                    onClick={() => applyShape(opt.value)}
                    className={'flex items-center gap-2 rounded border px-2 py-1.5 text-left transition-colors ' + (active ? 'border-violet-400 bg-violet-900/40' : 'border-gray-700 bg-gray-900/40 hover:border-violet-600 hover:bg-violet-950/40')}
                  >
                    <svg width="64" height="26" viewBox="0 0 64 26" className="shrink-0">
                      <path d={preview} fill="none" stroke="#c4b5fd" strokeWidth="2" />
                    </svg>
                    <span className="min-w-0">
                      <span className="block text-[11px] font-bold text-violet-100">{opt.label}</span>
                      <span className="block text-[9px] text-gray-400">{opt.desc}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * MarkerTrack — PISTE REPÈRES du DAW (demande Eric 18/09/2026).
 *
 * Bande d'intervalles colorés placée EN AMONT de toutes les pistes :
 *  - chaque repère est un intervalle [début, fin[ nommé, de couleur propre ;
 *  - ses BORDS sont déplaçables (snap-to-grid, jamais de chevauchement) et la
 *    bande ENTIÈRE se déplace au drag du milieu — les largeurs se mettent à
 *    jour en direct ;
 *  - double-clic sur une zone libre = nouveau repère (1 mesure) ;
 *  - clic sur un repère = sélection (le bandeau d'édition `MarkerEditor` est
 *    rendu juste en dessous par le DAW).
 *
 * Les bornes sont affichées en « mesure.temps » (même convention que les
 * locators L/R). Toute la logique de bornage/snap est dans lib/markers.ts
 * (pure et testée).
 */
import { useEffect, useRef, useState } from 'react';
import {
  MARKER_FALLBACK_COLORS,
  addMarkerAt,
  removeMarker,
  setMarkerRange,
  shadeHex,
  updateMarker,
  type MarkerDoc,
} from '../lib/markers';
import { locBeatToMes, locMesToBeat } from '../lib/navPosition';
import { getPlayheadPosition, subscribePlayhead } from '../lib/playhead';

/** Hauteur de la piste Repères (px). */
export const MARKER_LANE_H = 24;

export interface MarkerTrackProps {
  markers: MarkerDoc[];
  /** Durée totale du morceau (beats). */
  totalBeats: number;
  /** Largeur réelle du contenu (px) — MÊME échelle que les lanes. */
  contentWidthPx: number;
  beatsPerBar: number;
  snapUnit: number;
  snapEnabled: boolean;
  onChange: (markers: MarkerDoc[]) => void;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
}

export default function MarkerTrack({
  markers, totalBeats, contentWidthPx, beatsPerBar, snapUnit, snapEnabled,
  onChange, selectedId = null, onSelect,
}: MarkerTrackProps) {
  const contentRef = useRef<HTMLDivElement | null>(null);
  /** Repère qui CONTIENT la tête de lecture (surlignage « actif »). */
  const [activeId, setActiveId] = useState<string | null>(null);
  useEffect(() => {
    const update = (beat: number) => {
      const m = markers.find(x => beat >= x.startBeat && beat < x.endBeat);
      const id = m?.id ?? null;
      setActiveId(prev => (prev === id ? prev : id));
    };
    update(getPlayheadPosition());
    return subscribePlayhead(update);
  }, [markers]);
  const dragRef = useRef<{
    mode: 'start' | 'end' | 'move';
    id: string;
    grabBeat: number;
    origStart: number;
    origEnd: number;
  } | null>(null);

  const width = Math.max(1, contentWidthPx);
  const total = Math.max(1, totalBeats);

  /** Position (beats) sous le pointeur — le contenu peut être translaté
   *  (scroll horizontal), donc on part du rect mesuré. */
  const beatFromClientX = (clientX: number): number => {
    const el = contentRef.current;
    if (!el) return 0;
    const r = el.getBoundingClientRect();
    if (r.width <= 0) return 0;
    return Math.max(0, ((clientX - r.left) * total) / r.width);
  };

  const startDrag = (e: React.PointerEvent, m: MarkerDoc, mode: 'start' | 'end' | 'move') => {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    onSelect?.(m.id);
    dragRef.current = {
      mode, id: m.id,
      grabBeat: beatFromClientX(e.clientX),
      origStart: m.startBeat,
      origEnd: m.endBeat,
    };
  };

  const onDragMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const beat = beatFromClientX(e.clientX);
    const opts = { snapUnit, snapEnabled, totalBeats };
    if (d.mode === 'move') {
      const delta = beat - d.grabBeat;
      onChange(setMarkerRange(markers, d.id, d.origStart + delta, d.origEnd + delta, opts));
    } else if (d.mode === 'start') {
      onChange(setMarkerRange(markers, d.id, beat, d.origEnd, opts));
    } else {
      onChange(setMarkerRange(markers, d.id, d.origStart, beat, opts));
    }
  };

  const endDrag = () => { dragRef.current = null; };

  /** Double-clic sur la piste → nouveau repère d'une mesure à cet endroit. */
  const onLaneDoubleClick = (e: React.MouseEvent) => {
    const beat = beatFromClientX(e.clientX);
    const { markers: next, marker } = addMarkerAt(markers, beat, {
      snapUnit, snapEnabled, totalBeats, widthBeats: beatsPerBar,
    });
    if (marker) {
      onChange(next);
      onSelect?.(marker.id);
    }
  };

  return (
    <div
      ref={contentRef}
      className="relative select-none cursor-copy"
      style={{ height: MARKER_LANE_H, width }}
      onDoubleClick={onLaneDoubleClick}
      title="Piste Repères — double-clic : créer un repère · glisser un bord : ajuster · glisser le nom : déplacer tout le repère"
    >
      {markers.map(m => {
        const left = (m.startBeat * width) / total;
        const w = Math.max(3, ((m.endBeat - m.startBeat) * width) / total);
        const isSel = m.id === selectedId;
        return (
          <div
            key={m.id}
            data-marker={m.id}
            className="absolute top-px bottom-px rounded-md flex items-center overflow-hidden"
            style={{
              left,
              width: w,
              background: shadeHex(m.color, -0.6),
              border: `1px solid ${m.color}`,
              boxShadow: isSel
                ? `0 0 0 1px ${m.color}, 0 0 8px ${m.color}66`
                : m.id === activeId
                  ? `0 0 0 1px ${m.color}, 0 0 6px ${m.color}44`
                  : undefined,
            }}
            title={`🚩 ${m.label} — ${locBeatToMes(m.startBeat, beatsPerBar)} → ${locBeatToMes(m.endBeat, beatsPerBar)}${m.auto ? ' (auto : structure)' : ''}`}
          >
            {/* Poignée GAUCHE — ajuste le DÉBUT */}
            <div
              data-marker-handle="start"
              className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize z-10"
              style={{ background: m.color }}
              onPointerDown={(e) => startDrag(e, m, 'start')}
              onPointerMove={onDragMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              title="Début du repère (aimanté à la grille)"
            />
            {/* Corps — déplace la BANDE ENTIÈRE */}
            <div
              data-marker-body={m.id}
              className="flex-1 min-w-0 px-2.5 cursor-grab active:cursor-grabbing"
              onPointerDown={(e) => startDrag(e, m, 'move')}
              onPointerMove={onDragMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              <span
                className="block truncate text-[10px] font-bold leading-none"
                style={{ color: shadeHex(m.color, 0.8) }}
              >
                {m.auto ? '🚩' : '📍'} {m.label}
              </span>
            </div>
            {/* Poignée DROITE — ajuste la FIN */}
            <div
              data-marker-handle="end"
              className="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize z-10"
              style={{ background: m.color }}
              onPointerDown={(e) => startDrag(e, m, 'end')}
              onPointerMove={onDragMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              title="Fin du repère (aimanté à la grille)"
            />
          </div>
        );
      })}
    </div>
  );
}

// ── Bandeau d'édition d'un repère ────────────────────────────────────

export interface MarkerEditorProps {
  marker: MarkerDoc;
  markers: MarkerDoc[];
  totalBeats: number;
  beatsPerBar: number;
  snapUnit: number;
  snapEnabled: boolean;
  onChange: (markers: MarkerDoc[]) => void;
  onClose: () => void;
}

export function MarkerEditor({
  marker, markers, totalBeats, beatsPerBar, snapUnit, snapEnabled, onChange, onClose,
}: MarkerEditorProps) {
  /** Applique une position saisie « mesure.temps » (début ou fin). */
  const commitPos = (text: string, side: 'start' | 'end') => {
    const beat = locMesToBeat(text, beatsPerBar);
    if (beat === null) return; // saisie invalide : position conservée
    const start = side === 'start' ? beat : marker.startBeat;
    const end = side === 'end' ? beat : marker.endBeat;
    onChange(setMarkerRange(markers, marker.id, start, end, { snapUnit, snapEnabled, totalBeats }));
  };

  /** Décale un bord de ± 1 temps (boutons ±). */
  const nudge = (side: 'start' | 'end', beats: number) => {
    const start = side === 'start' ? marker.startBeat + beats : marker.startBeat;
    const end = side === 'end' ? marker.endBeat + beats : marker.endBeat;
    onChange(setMarkerRange(markers, marker.id, start, end, { snapUnit, snapEnabled, totalBeats }));
  };

  return (
    <div
      className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--c-line-5)] bg-[var(--c-bg-2)] px-2 py-1 shadow-[0_10px_30px_rgba(0,0,0,0.6)]"
      data-marker-editor={marker.id}
    >
      <span className="text-[10px] font-bold text-gray-400 shrink-0">🚩 Repère</span>
      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: marker.color }} />
      <label className="flex items-center gap-1 text-[10px] text-gray-400">
        Nom
        <input
          value={marker.label}
          onChange={(e) => onChange(updateMarker(markers, marker.id, { label: e.target.value }, totalBeats))}
          className="w-32 bg-[var(--c-bg)] border border-[var(--c-line-2)] rounded px-1 py-0.5 text-[10px] text-gray-200 outline-none focus:border-[var(--c-line-strong)]"
          spellCheck={false}
          title="Nom du drapeau"
        />
      </label>
      <label className="flex items-center gap-1 text-[10px] text-gray-400">
        Début
        <input
          key={`s${marker.startBeat}`}
          defaultValue={locBeatToMes(marker.startBeat, beatsPerBar)}
          onBlur={(e) => commitPos(e.target.value, 'start')}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (e.key === 'Enter') commitPos((e.target as HTMLInputElement).value, 'start');
          }}
          className="w-14 bg-[var(--c-bg)] border border-[var(--c-line-2)] rounded px-1 py-0.5 text-[10px] font-mono text-[#7dd3fc] outline-none focus:border-[var(--c-line-strong)]"
          title="Début (mesure.temps)"
        />
        <button onClick={() => nudge('start', -1)} className="px-1 rounded bg-[var(--c-raise)] text-gray-400 hover:text-white" title="− 1 temps">−</button>
        <button onClick={() => nudge('start', 1)} className="px-1 rounded bg-[var(--c-raise)] text-gray-400 hover:text-white" title="+ 1 temps">+</button>
      </label>
      <label className="flex items-center gap-1 text-[10px] text-gray-400">
        Fin
        <input
          key={`e${marker.endBeat}`}
          defaultValue={locBeatToMes(marker.endBeat, beatsPerBar)}
          onBlur={(e) => commitPos(e.target.value, 'end')}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (e.key === 'Enter') commitPos((e.target as HTMLInputElement).value, 'end');
          }}
          className="w-14 bg-[var(--c-bg)] border border-[var(--c-line-2)] rounded px-1 py-0.5 text-[10px] font-mono text-[#fbbf24] outline-none focus:border-[var(--c-line-strong)]"
          title="Fin (mesure.temps)"
        />
        <button onClick={() => nudge('end', -1)} className="px-1 rounded bg-[var(--c-raise)] text-gray-400 hover:text-white" title="− 1 temps">−</button>
        <button onClick={() => nudge('end', 1)} className="px-1 rounded bg-[var(--c-raise)] text-gray-400 hover:text-white" title="+ 1 temps">+</button>
      </label>
      <label className="flex items-center gap-1 text-[10px] text-gray-400">
        Couleur
        <input
          type="color"
          value={marker.color}
          onChange={(e) => onChange(updateMarker(markers, marker.id, { color: e.target.value }, totalBeats))}
          className="w-6 h-4 bg-transparent border border-[var(--c-line-2)] rounded cursor-pointer"
          title="Couleur du repère"
        />
      </label>
      <span className="flex items-center gap-0.5">
        {MARKER_FALLBACK_COLORS.slice(0, 5).map(c => (
          <button
            key={c}
            onClick={() => onChange(updateMarker(markers, marker.id, { color: c }, totalBeats))}
            className="w-3.5 h-3.5 rounded-sm border border-black/40"
            style={{ background: c }}
            title={`Couleur ${c}`}
          />
        ))}
      </span>
      {marker.auto && (
        <span
          className="text-[9px] text-amber-300/80"
          title="Repère généré depuis la structure (balises) — l'éditer le détache de la structure"
        >
          auto (structure)
        </span>
      )}
      <button
        onClick={() => { onChange(removeMarker(markers, marker.id)); onClose(); }}
        className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[var(--c-raise)] text-gray-400 hover:bg-[#8f3b3b] hover:text-white"
        title="Supprimer ce repère"
      >
        🗑
      </button>
      <button
        onClick={onClose}
        className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[var(--c-raise)] text-gray-400 hover:text-white"
        title="Fermer l'édition"
      >
        ✕
      </button>
    </div>
  );
}

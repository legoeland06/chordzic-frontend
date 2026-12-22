//! Lane de piste (canvas) — composant mémoïsé (extrait de DawView.tsx).

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import PlayheadLine from '../PlayheadLine';
import type { TrackConfig } from '../../lib/audioEngine';
import type { PianoNote } from '../../lib/pianoRollTypes';
import { MiniVU } from './MiniVU';
import { paletteCanvas } from '../../lib/palette';
import { useTheme } from '../../lib/theme';
import { laneHeightFor, PITCH_PX, trackColor, trackIcon } from './dawLayout';
import type { MidiBlockDoc } from '../../lib/midiBlocks';
import { clampNotesToBlocks } from '../../lib/midiBlocks';
import { snapToGrid } from '../../lib/pianoRollTypes';
import { laneGridLineX } from '../../lib/laneGrid';

export const TrackLane = memo(function TrackLane({
  track, notes, totalBeats, compact, onScrub, scrollLeft = 0, viewportW = 0, height,
  blocks = [], selectedBlockIds = [], onBlockMenu, onBlockMove, onBlockTrim, onBlockSelect, hovered = false, snapUnit = 0,
}: {
  track: TrackConfig;
  notes: PianoNote[];
  totalBeats: number;
  compact: boolean;
  onScrub: (beats: number) => void;
  /** Hauteur IMPOSÉE par l'utilisateur (poignée de redimensionnement) ;
   *  absente = hauteur calculée par `laneHeightFor` (compact / détail). */
  height?: number;
  /** BLOCS MIDI de la piste (régions éditables — Option A, 30/10/2026). */
  blocks?: MidiBlockDoc[];
  /** Blocs sélectionnés (contour accentué). */
  selectedBlockIds?: string[];
  /** Clic sur la bande d'un bloc : sélection (Ctrl/Maj gérés par le parent). */
  onBlockSelect?: (id: string, mods: { ctrl: boolean; shift: boolean }) => void;
  /** Clic droit dans la lane → menu des blocs (`beat` sous le curseur). */
  onBlockMenu?: (beat: number, clientX: number, clientY: number) => void;
  /** Glisser la bande supérieure d'un bloc → déplacement (en beats). */
  onBlockMove?: (id: string, deltaBeats: number) => void;
  /** Piste survolée (nom OU lane) → voile discret sur toute la hauteur. */
  hovered?: boolean;
  /** Pas d'aimantation du glisser (beats) — 0 = libre (1/4 de temps). */
  snapUnit?: number;
  /** Déplacement d'une BORNE de bloc (trim non destructif) — `beat` aimanté. */
  onBlockTrim?: (id: string, edge: 'left' | 'right', beat: number) => void;
  /** Décalage horizontal du viewport (px) — canvas fenêtré. */
  scrollLeft?: number;
  /** Largeur du viewport (px) — canvas fenêtré. */
  viewportW?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const color = trackColor(track.channel);
  /** Largeur réelle (CSS) du CONTENU — mesurée via ResizeObserver. */
  const [width, setWidth] = useState(200);

  // Suivre la largeur réelle du contenu (zoom, redimensionnement)
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const update = () => setWidth(wrap.getBoundingClientRect().width || 200);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  /** Notes VISIBLES = celles qui JOUENT : mêmes bornes que la lecture
   *  (`clampNotesToBlocks`). Une note qui commence hors d'un bloc, ou qui est
   *  entièrement hors fenêtre, n'est plus dessinée — le document la garde, et
   *  rallonger le bloc la fait réapparaître (demande Eric 30/10/2026). */
  const visibleNotes = useMemo(() => clampNotesToBlocks(notes, blocks), [notes, blocks]);

  // Plage de pitch (utilisée seulement en vue agrandie)
  const { minPitch, maxPitch } = useMemo(() => {
    if (visibleNotes.length === 0) return { minPitch: 36, maxPitch: 96 };
    let mn = 127, mx = 0;
    for (const n of visibleNotes) { if (n.pitch < mn) mn = n.pitch; if (n.pitch > mx) mx = n.pitch; }
    return { minPitch: Math.max(0, mn - 2), maxPitch: Math.min(127, mx + 2) };
  }, [visibleNotes]);

  // laneHeightFor attend `detailed` : on lui passe l'inverse de `compact`
  // (compact=true → aperçu → hauteur réduite ; compact=false → détail complet).
  const laneHeight = height ?? laneHeightFor(notes, !compact);

  // Canvas FENÊTRÉ : il ne couvre que la partie VISIBLE du contenu
  // ([scrollLeft, scrollLeft+canvasW[). Sans viewportW → pleine largeur.
  // → jamais de canvas géant au zoom fort (limites navigateur, RAM).
  const canvasW = Math.max(1, Math.round(Math.min(
    viewportW > 0 ? viewportW : width,
    Math.max(1, width - scrollLeft),
  )));

  // Thème : le fond des pistes est dessiné en CANVAS → palette par thème,
  // redessinée à chaque bascule.
  const theme = useTheme();
  const PAL = useMemo(() => paletteCanvas(theme), [theme]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || canvasW <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(canvasW * dpr));
    canvas.height = Math.max(1, Math.round(laneHeight * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    // Échelle réelle : largeur du CONTENU / totalBeats (les positions sont
    // dessinées dans le repère du contenu, décalées de scrollLeft).
    const sx = totalBeats > 0 ? width / totalBeats : 1;

    // Fond
    ctx.fillStyle = PAL.fond;
    ctx.fillRect(0, 0, canvasW, laneHeight);

    // Lignes de temps (mesures) + numéros — mesures VISIBLES uniquement
    const b0 = Math.max(0, Math.floor(scrollLeft / Math.max(1, sx)));
    const b1 = Math.min(totalBeats, Math.ceil((scrollLeft + canvasW) / Math.max(1, sx)));
    for (let beat = b0; beat <= b1; beat++) {
      const x = laneGridLineX(beat, sx, scrollLeft);
      ctx.strokeStyle = beat % 4 === 0 ? PAL.grilleForte : PAL.grille;
      ctx.lineWidth = beat % 4 === 0 ? 1 : 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, laneHeight);
      ctx.stroke();
      if (beat % 4 === 0 && !compact && sx > 14) {
        ctx.fillStyle = PAL.texte;
        ctx.font = '8px monospace';
        ctx.fillText(`${beat / 4 + 1}`, x + 2, 10);
      }
    }

    // Lignes de pitch (vue agrandie uniquement) — horizontales : pleine fenêtre
    if (!compact) {
      for (let p = minPitch; p <= maxPitch; p++) {
        const y = (maxPitch - p) * PITCH_PX + PITCH_PX - 0.5;
        ctx.strokeStyle = p % 12 === 0 ? '#2d2d4a' : '#1d1d2c';
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvasW, y);
        ctx.stroke();
      }
    }

    // Notes (petits rectangles) — seules les notes VISIBLES sont dessinées
    const v0 = scrollLeft;
    const v1 = scrollLeft + canvasW;
    for (const n of visibleNotes) {
      const nx0 = n.startTime * sx;
      const nx1 = (n.startTime + n.duration) * sx;
      if (nx1 < v0 || nx0 > v1) continue;
      const x = nx0 - scrollLeft;
      const w = Math.max(2, n.duration * sx);
      if (compact) {
        // Vue fine : bande unique, pixels centrés
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.5 + (n.velocity / 127) * 0.5;
        ctx.fillRect(x, 2, w, laneHeight - 4);
        ctx.globalAlpha = 1;
      } else {
        const y = (maxPitch - n.pitch) * PITCH_PX;
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.45 + (n.velocity / 127) * 0.55;
        ctx.fillRect(x, y, w, PITCH_PX - 1);
        ctx.globalAlpha = 1;
      }
    }

  }, [visibleNotes, color, width, canvasW, laneHeight, minPitch, maxPitch, totalBeats, compact, scrollLeft, theme, PAL.fond, PAL.grille, PAL.grilleForte, PAL.texte]);

  /** Échelle px/beat réelle (le contenu peut être étiré par minWidth). */
  const sx = totalBeats > 0 ? width / totalBeats : 1;

  /** Glisser d'un bloc : aperçu local (dx px), validé au relâchement. */
  const [drag, setDrag] = useState<{ id: string; dx: number } | null>(null);
  const dragRef = useRef<{ id: string; x0: number } | null>(null);

  /** Beat (repère du CONTENU) sous le curseur, aimanté sur la grille. */
  const beatAtClientX = (clientX: number): number => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    const raw = Math.max(0, Math.min(totalBeats, (clientX - rect.left) / Math.max(1, sx)));
    return snapUnit > 0 ? snapToGrid(raw, snapUnit) : Math.round(raw * 4) / 4;
  };

  /** Déplacement (px) de l'aperçu, AIMANTÉ sur la grille choisie : on
   *  aimante le DÉBUT du bloc (position absolue), puis on revient en px —
   *  sinon un glisser de 3 px laissait le bloc sur un temps « sale ». */
  const snapDx = (id: string, rawDx: number): number => {
    const blk = blocks.find(b => b.id === id);
    if (!blk) return rawDx;
    const rawStart = Math.max(0, blk.startBeat + rawDx / Math.max(1, sx));
    const snapped = snapUnit > 0 ? snapToGrid(rawStart, snapUnit) : Math.round(rawStart * 4) / 4;
    return (snapped - blk.startBeat) * sx;
  };

  const blockDown = (e: React.PointerEvent<HTMLDivElement>, id: string) => {
    if (!onBlockMove || (e.button !== 0 && e.button !== undefined)) return;
    e.preventDefault();
    e.stopPropagation();
    const mods = { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey };
    if (mods.ctrl || mods.shift) {
      // Ctrl/Cmd = bascule, Maj = plage : pas de drag.
      onBlockSelect?.(id, mods);
      return;
    }
    // Bloc hors sélection → nouvelle sélection (le parent étend au groupe).
    if (!selectedBlockIds.includes(id)) onBlockSelect?.(id, mods);
    // ⚠️ `setPointerCapture` peut LEVER (pointeur inconnu / capture refusée) :
    // non protégé, l'exception annulait l'armement du glisser AVANT
    // `dragRef` — le bloc ne bougeait jamais (constaté le 30/10).
    try { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); } catch { /* capture indisponible */ }
    dragRef.current = { id, x0: e.clientX };
    setDrag({ id, dx: 0 });
  };
  const blockMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) return;
    setDrag({ id: d.id, dx: snapDx(d.id, e.clientX - d.x0) });
  };
  const blockUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (!d) return;
    try {
      if ((e.currentTarget as Element).hasPointerCapture?.(e.pointerId)) {
        (e.currentTarget as Element).releasePointerCapture(e.pointerId);
      }
    } catch { /* capture déjà relâchée */ }
    const dx = snapDx(d.id, e.clientX - d.x0);
    const delta = Math.round((dx / Math.max(1, sx)) * 1000) / 1000; // beats, déjà aimanté
    if (Math.abs(delta) > 1e-6) onBlockMove?.(d.id, delta);
  };

  /** Clic sur la lane → déplacer la tête de lecture (scrub). La conversion
   * passe par le WRAP (pleine largeur du contenu) — indépendante du canvas
   * fenêtré. */
  const handleScrub = (e: React.PointerEvent<HTMLCanvasElement>) => {
    // ⚠️ Clic DROIT ne déplace pas la tête : il ouvre le menu des blocs
    // (`onContextMenu`). Sans cette garde, les deux clics scrubaient.
    if (e.button !== 0) return;
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const beats = Math.max(0, ((e.clientX - rect.left) / rect.width) * totalBeats);
    onScrub(beats);
  };

  return (
    <div
      ref={wrapRef}
      className="w-full h-full overflow-hidden rounded outline outline-1 -outline-offset-1 outline-gray-800 group-hover:outline-gray-600 transition-colors relative"
    >
      <canvas
        ref={canvasRef}
        onContextMenu={(e) => {
          if (!onBlockMenu) return;
          e.preventDefault();
          const rect = wrapRef.current?.getBoundingClientRect();
          if (!rect || rect.width <= 0) return;
          // ⚠️ NE PAS rajouter `scrollLeft` : le wrapper est DANS le conteneur
          // défilant (sa boîte glisse déjà avec le scroll), tandis que le
          // canvas est repositionné de `scrollLeft` pour rester dans la vue.
          // L'ajouter comptait le défilement DEUX FOIS → clic droit « Aucun
          // bloc ici » dès que la vue était décalée (mesuré le 30/10).
          const beat = Math.max(0, Math.min(totalBeats, (e.clientX - rect.left) / Math.max(1, sx)));
          onBlockMenu(beat, e.clientX, e.clientY);
        }}
        className="absolute top-0"
        style={{ left: scrollLeft, width: canvasW, height: laneHeight, display: 'block', cursor: 'copy', touchAction: 'none' }}
        onPointerDown={handleScrub}
        title="Clic : déplacer la tête de lecture · Molette : zoomer (centré sur le curseur)"
      />
      {/* ── BLOCS MIDI (Option A) : contour sur toute la hauteur + bande
          supérieure déplaçable. Le contour est transparent aux clics (le scrub
          et les notes restent utilisables) ; seuls la bande et le clic droit
          captent la souris. ── */}
      {blocks.map(b => {
        // ⚠️ PAS de `- scrollLeft` : le wrapper est DANS le conteneur
        // défilant, donc sa boîte glisse déjà avec le scroll ; seul le canvas
        // est repositionné de `+scrollLeft` pour rester dans la vue (avec son
        // bitmap dessiné en `-scrollLeft`). Les deux se compensent. Soustraire
        // scrollLeft ici décalait la zone de déplacement de tout le défilement
        // dès qu'on zoomait (signalé par Eric le 30/10).
        const left = b.startBeat * sx + (drag && selectedBlockIds.includes(b.id) ? drag.dx : 0);
        const w = Math.max(2, (b.endBeat - b.startBeat) * sx);
        // Fenêtre visible du contenu : [scrollLeft, scrollLeft + canvasW].
        const visible = left + w > scrollLeft - 40 && left < scrollLeft + canvasW + 40;
        if (!visible) return null;
        const selected = selectedBlockIds.includes(b.id);
        return (
          <div key={b.id} className="absolute inset-y-0 pointer-events-none" style={{ left, width: w }} data-block-id={b.id}>
            <div
              className="absolute inset-0 rounded-sm"
              style={{
                border: `1px ${selected ? 'solid' : 'dashed'} ${selected ? '#fbbf24' : 'rgba(255,255,255,0.28)'}`,
                background: selected ? 'rgba(251,191,36,0.06)' : 'transparent',
                opacity: b.muted ? 0.45 : 1,
              }}
            />
            {b.muted && (
              <span className="absolute left-1 top-0.5 text-[9px] text-amber-300/80 pointer-events-none">🔇</span>
            )}
            {onBlockTrim && (
              <>
                <div
                  className="pointer-events-auto absolute left-0 top-0 bottom-0 w-1.5 -translate-x-1/2 cursor-ew-resize hover:bg-amber-300/60"
                  title="Glisser : déplacer la borne GAUCHE du bloc (les notes hors fenêtre ne jouent plus)"
                  data-testid="block-edge-left"
                  onPointerDown={(e) => {
                    e.preventDefault(); e.stopPropagation();
                    try { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); } catch { /* capture refusée */ }
                    onBlockTrim(b.id, 'left', beatAtClientX(e.clientX));
                  }}
                  onPointerMove={(e) => { if (e.buttons === 1) onBlockTrim(b.id, 'left', beatAtClientX(e.clientX)); }}
                />
                <div
                  className="pointer-events-auto absolute right-0 top-0 bottom-0 w-1.5 translate-x-1/2 cursor-ew-resize hover:bg-amber-300/60"
                  title="Glisser : déplacer la borne DROITE du bloc (les notes hors fenêtre ne jouent plus)"
                  data-testid="block-edge-right"
                  onPointerDown={(e) => {
                    e.preventDefault(); e.stopPropagation();
                    try { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); } catch { /* capture refusée */ }
                    onBlockTrim(b.id, 'right', beatAtClientX(e.clientX));
                  }}
                  onPointerMove={(e) => { if (e.buttons === 1) onBlockTrim(b.id, 'right', beatAtClientX(e.clientX)); }}
                />
              </>
            )}
            <div
              className="pointer-events-auto absolute left-0 right-0 top-0 h-3 cursor-grab active:cursor-grabbing"
              style={{ background: selected ? 'rgba(251,191,36,0.35)' : `${color}55`, touchAction: 'none' }}
              title="Glisser : déplacer le bloc · clic droit : menu (Scinder, Copier, Couper, Coller, Répéter, Supprimer)"
              // ⚠️ La BANDE est au-dessus du canvas : sans ce relais, le clic
              // droit sur un bloc n'atteignait jamais `onContextMenu` du canvas
              // → menu (Scinder/Dupliquer) muet au-dessus des blocs.
              onContextMenu={(e) => {
                if (!onBlockMenu || !wrapRef.current) return;
                e.preventDefault();
                e.stopPropagation();
                const rect = wrapRef.current.getBoundingClientRect();
                if (rect.width <= 0) return;
                const beat = Math.max(0, Math.min(totalBeats, (e.clientX - rect.left) / Math.max(1, sx)));
                onBlockMenu(beat, e.clientX, e.clientY);
              }}
              onPointerDown={(e) => blockDown(e, b.id)}
              onPointerMove={blockMove}
              onPointerUp={blockUp}
              onPointerCancel={blockUp}
            />
          </div>
        );
      })}

      {/* Survol de la piste : voile discret AU-DESSUS du canvas (un fond sur
          le conteneur serait masqué par le canvas). Demande Eric 30/10/2026. */}
      {hovered && (
        <div
          className="absolute inset-0 pointer-events-none border-y border-sky-400/35 bg-sky-400/10"
          data-testid="lane-hover-tint"
        />
      )}

      {/* Ligne de lecture animée (store playhead, sans re-render) */}
      <PlayheadLine scale={totalBeats > 0 ? width / totalBeats : 1} contentWidth={width} />
    </div>
  );
});


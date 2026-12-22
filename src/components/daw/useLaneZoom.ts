/**
 * Zoom molette des LANES (centré sur le curseur, tête de lecture intacte) +
 * mesure du viewport visible + re-clamp « fit-to-width » au redimensionnement.
 *
 * ── Zoom molette des lanes (centré sur le curseur, tête de lecture intacte) ──
 *
 * Les canvas fenêtrés (fond des lanes, grille) ne sont jamais plus larges que
 * le viewport. ⚠️ La molette sur un Piano Roll INTÉGRÉ (`[data-pr-scroll]`) est
 * ignorée ici : elle appartient au composant (bug « le scroll zoome aussi »).
 *
 * Extrait de DawView.tsx (découpage du 24/09/2026) — logique inchangée.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { clampLanePpb, minLanePpb } from '../../lib/laneScale';
import { LANE_PPB, LANE_ZOOM_MAX } from './dawLayout';

export function useLaneZoom(totalBeats: number) {
  const [lanePpb, setLanePpb] = useState(LANE_PPB);
  const lanePpbRef = useRef(LANE_PPB);
  const lanesScrollRef = useRef<HTMLDivElement>(null);
  /** Largeur VISIBLE du conteneur de scroll (px) — pour les canvas fenêtrés
   * (fond des lanes, grille) : jamais plus large que le viewport. */
  const [lanesViewportW, setLanesViewportW] = useState(0);
  useEffect(() => {
    const el = lanesScrollRef.current;
    if (!el) return;
    const measure = () => setLanesViewportW(el.clientWidth);
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, []);
  /** Ppb minimum pour montrer TOUTE la piste (fit-to-width). Le panneau
   * de scroll ne contient que le CONTENU (labels séparés, fixes à gauche). */
  const minPpbFor = (el: HTMLElement) => minLanePpb(el.clientWidth, totalBeats);
  useEffect(() => {
    const el = lanesScrollRef.current;
    if (!el) return;
    const handler = (e: WheelEvent) => {
      // La molette sur le Piano Roll INTÉGRÉ est gérée par le composant
      // (scroll vertical du registre / zoom Ctrl / scroll horizontal Shift) —
      // ne PAS zoomer les lanes par-dessus (bug « le scroll zoome aussi »).
      const t = e.target as HTMLElement | null;
      if (t && t.closest && t.closest('[data-pr-scroll]')) return;
      // L'en-tête (locators, repères) est désormais dans le conteneur défilant
      // pour suivre le scroll natif : la molette y garde son comportement
      // d'origine (défilement de la page), pas le zoom des lanes.
      if (t && t.closest && t.closest('[data-testid="timeline-locators"], [data-testid="timeline-markers"]')) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const xView = e.clientX - rect.left;              // souris dans le viewport
      const oldPpb = lanePpbRef.current;
      // Largeur réelle de la zone des notes (étirée si < viewport)
      const contentW = Math.max(el.scrollWidth, 1);
      // Beat pointé par la souris
      const beat = ((xView + el.scrollLeft) * totalBeats) / contentW;
      // Zoom exponentiel nuancé : fin au geste doux, rapide au geste fort
      const factor = Math.exp(-e.deltaY * 0.0015);
      const newPpb = clampLanePpb(oldPpb * factor, el.clientWidth, totalBeats, LANE_ZOOM_MAX);
      if (Math.abs(newPpb - oldPpb) < 0.01) return;
      lanePpbRef.current = newPpb;
      setLanePpb(newPpb);
      // Le beat pointé reste sous le curseur après le zoom
      requestAnimationFrame(() => {
        if (lanesScrollRef.current) {
          const el2 = lanesScrollRef.current;
          const newContentW = Math.max(totalBeats * newPpb, el2.clientWidth);
          el2.scrollLeft = Math.max(0, (beat * newContentW) / totalBeats - xView);
        }
      });
    };
    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  }, [totalBeats]);
  // Re-clamp quand la durée change (grille chargée) OU quand la ZONE est
  // redimensionnée : `lanesViewportW` est remesuré par le ResizeObserver du
  // conteneur de scroll → poignée de panneau, fenêtre et zoom navigateur
  // passent tous par là (phase 1c : fit-to-width recalculé au resize).
  useEffect(() => {
    const el = lanesScrollRef.current;
    if (!el) return;
    const clamp = () => {
      const minPpb = minPpbFor(el);
      if (lanePpbRef.current < minPpb) {
        lanePpbRef.current = minPpb;
        setLanePpb(minPpb);
      }
    };
    clamp();
    window.addEventListener('resize', clamp);
    return () => window.removeEventListener('resize', clamp);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalBeats, lanesViewportW]);

  /** Dézoom TOTAL : tout le morceau tient dans la largeur visible. */
  const zoomToFit = useCallback(() => {
    const el = lanesScrollRef.current;
    if (!el) return;
    const p = minPpbFor(el);
    lanePpbRef.current = p;
    setLanePpb(p);
    el.scrollLeft = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalBeats]);

  return { lanePpb, lanesScrollRef, lanesViewportW, zoomToFit };
}

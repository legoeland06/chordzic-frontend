/**
 * Split horizontal de la timeline : colonne des NOMS de pistes ⇄ zone des
 * LANES.
 *
 * pistes ⇄ zone des LANES. La largeur de la colonne est une préférence en
 * PIXELS (168 px par défaut) : elle reste STABLE quand la fenêtre change de
 * taille (un simple % dériverait : 23 % d'un écran large ≠ 168 px).
 * react-resizable-panels n'accepte que des POURCENTAGES → on convertit dans
 * les deux sens (application et retour du glisser-déposer).
 * ⚠️ Le ref d'un PanelGroup est un handle impératif, PAS un nœud DOM : on
 * mesure donc un conteneur dédié (timelineGroupRef).
 *
 * Extrait de DawView.tsx (découpage du 24/09/2026) — logique inchangée.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ImperativePanelGroupHandle } from 'react-resizable-panels';

import { panelPctFromPx, useLayoutPref } from '../../lib/layoutPrefs';
import { TIMELINE_NAMES_MAX_PX, TIMELINE_NAMES_MIN_PX, TIMELINE_NAMES_PX } from './dawLayout';

export function useTimelineSplit() {
  const [timelineNamesPx, setTimelineNamesPx] = useLayoutPref<number>('timelineNamesPx', TIMELINE_NAMES_PX);
  const timelineGroupRef = useRef<HTMLDivElement>(null);
  const timelineSplitRef = useRef<ImperativePanelGroupHandle>(null);
  const [timelineGroupW, setTimelineGroupW] = useState(0);
  useEffect(() => {
    const el = timelineGroupRef.current;
    if (!el) return;
    const measure = () => setTimelineGroupW(el.clientWidth);
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, []);
  /** Pct (0-100) de la colonne des noms pour la largeur mesurée. */
  const namesPct = () => panelPctFromPx(timelineNamesPx, timelineGroupW, { minPx: TIMELINE_NAMES_MIN_PX, maxPx: TIMELINE_NAMES_MAX_PX });
  // Applique la largeur en PIXELS — à chaque changement de préférence OU de
  // largeur disponible (la colonne garde sa taille absolue).
  useEffect(() => {
    if (!timelineGroupW) return;
    const pct = panelPctFromPx(timelineNamesPx, timelineGroupW, { minPx: TIMELINE_NAMES_MIN_PX, maxPx: TIMELINE_NAMES_MAX_PX });
    timelineSplitRef.current?.setLayout([pct, 100 - pct]);
  }, [timelineGroupW, timelineNamesPx]);
  /** Retour du glisser : % → pixels (mémorisé ; tolérance anti-boucle). */
  const handleTimelineLayout = useCallback((layout: number[]) => {
    if (!timelineGroupW || !layout?.length) return;
    const px = (layout[0] * timelineGroupW) / 100;
    const clamped = Math.round(Math.min(TIMELINE_NAMES_MAX_PX, Math.max(TIMELINE_NAMES_MIN_PX, px)));
    setTimelineNamesPx((prev) => (Math.abs(prev - clamped) < 3 ? prev : clamped));
  }, [timelineGroupW, setTimelineNamesPx]);

  return {
    timelineGroupRef,
    timelineSplitRef,
    namesPct,
    handleTimelineLayout,
    setTimelineNamesPx,
    timelineGroupW,
  };
}

/**
 * ── Locators [L, R[ : barre de boucle au-dessus des lanes, synchronisée — synchronisée au scroll horizontal (même échelle beats→px que la zone
 * de contenu des lanes), avec snap-to-grid et déplacement par glisser.
 *
 * Responsabilités :
 * - mesure de la barre et du CONTENU des lanes (ResizeObserver) → largeur
 *   effective (`locContentW`, `laneEffectivePpb`) partagée avec le PianoRoll
 *   intégré, sinon sa grille serait décalée des autres pistes ;
 * - snap des locators = celui du PianoRoll intégré (remonté par `handleLocSnap`) ;
 * - initialisation : locators jamais touchés (0/0) → R = fin du morceau ;
 * - `moveLocator` : pointeur → beat (le rect du contenu TRANSLATÉ inclut le
 *   scroll, donc aucun décalage au drag), borné [0, locR[ et ]locL, totalBeats].
 *
 * Extrait de DawView.tsx (découpage du 24/09/2026) — logique inchangée.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { DEFAULT_SNAP_UNIT, snapToGrid } from '../../lib/pianoRollTypes';

export function useLocators(
  totalBeats: number,
  lanePpb: number,
  locL: number,
  locR: number,
  onLocatorsChange: (l: number, r: number) => void,
) {
  // au scroll horizontal (même échelle beats→px que la zone de contenu). ──
  const [lanesScrollLeft, setLanesScrollLeft] = useState(0);
  const locBarRef = useRef<HTMLDivElement>(null);
  const [locBarW, setLocBarW] = useState(0);
  /** Contenu TRANSLATÉ de la barre (pour la conversion pointeur→beat : son
   * rect inclut le translate → la position dans le contenu est exacte,
   * scroll horizontal compris). */
  const locContentRef = useRef<HTMLDivElement>(null);
  /** Largeur RÉELLE du contenu des lanes (mesurée) : la barre doit être sur
   * la MÊME échelle que les lanes, quel que soit le zoom/l'étirement. */
  const lanesContentRef = useRef<HTMLDivElement>(null);
  const [lanesContentW, setLanesContentW] = useState(0);
  useEffect(() => {
    const el = lanesContentRef.current;
    if (!el) return;
    const measure = () => setLanesContentW(el.getBoundingClientRect().width);
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, []);
  // Snap des locators : celui du PianoRoll intégré (même snap que les notes
  // insérées) — remonté via onSnapChange. Défaut : snap du PianoRoll.
  const [locSnapUnit, setLocSnapUnit] = useState(DEFAULT_SNAP_UNIT);
  const [locSnapEnabled, setLocSnapEnabled] = useState(true);
  const handleLocSnap = useCallback((unit: number, enabled: boolean) => {
    setLocSnapUnit(unit);
    setLocSnapEnabled(enabled);
  }, []);
  useEffect(() => {
    const el = locBarRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setLocBarW(el.clientWidth));
    ro.observe(el);
    setLocBarW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  /** Largeur réelle du contenu des lanes (étiré si plus court que le
   * viewport) — MESURÉE pour rester pile sur l'échelle des lanes après zoom. */
  const locContentW = lanesContentW || Math.max(totalBeats * lanePpb, locBarW || 1);
  /** Échelle effective des lanes (px/beat) : les lanes compactes dessinent
   * avec largeur_réelle/totalBeats (étirées) — le PianoRoll intégré doit
   * utiliser la MÊME échelle, sinon sa grille est décalée des autres pistes
   * (et les locators ne tombent plus sur sa grille). */
  const laneEffectivePpb = lanesContentW > 0 ? lanesContentW / Math.max(1, totalBeats) : lanePpb;

  // Initialisation : locators jamais touchés (0/0) → R = fin du morceau
  // (zone [0, totalBeats[ = boucle complète, poignées aux extrémités).
  useEffect(() => {
    if (locR <= locL && totalBeats > 0) {
      onLocatorsChange(0, totalBeats);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalBeats]);
  /** Déplace un locator (drag) : pointeur → beat avec snap-to-grid (entier).
   * Le contenu translaté : getBoundingClientRect inclut le translate →
   * clientX − rect.left = position dans le contenu, sans gérer le scroll. */
  const moveLocator = (side: 'L' | 'R', clientX: number) => {
    const el = locContentRef.current;
    if (!el) return;
    // Rect du contenu TRANSLATÉ : clientX − rect.left = position dans le
    // contenu (le translate −scrollLeft est inclus) → aucun décalage au drag
    // même après un scroll horizontal.
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const raw = ((clientX - rect.left) * Math.max(1, totalBeats)) / Math.max(1, rect.width);
    // Snap-to-grid : le MÊME snap que les notes insérées (PianoRoll intégré),
    // pas seulement le temps entier.
    const snapped = locSnapEnabled ? snapToGrid(raw, locSnapUnit) : raw;
    if (side === 'L') {
      const v = Math.max(0, Math.min(snapped, locR - 1));
      if (v !== locL) onLocatorsChange(v, locR);
    } else {
      const v = Math.max(locL + 1, Math.min(snapped, Math.ceil(totalBeats)));
      if (v !== locR) onLocatorsChange(locL, v);
    }
  };

  return {
    lanesScrollLeft,
    setLanesScrollLeft,
    locBarRef,
    locContentRef,
    lanesContentRef,
    locContentW,
    laneEffectivePpb,
    locSnapUnit,
    locSnapEnabled,
    handleLocSnap,
    moveLocator,
  };
}

/**
 * Ordre personnalisable des ZONES du cœur (phase 2) : glisser-déposer +
 * boutons ▲/▼ (accessibilité), mémorisé.
 *
 * mémorisé. On ne déplace QUE les <Panel> (clés stables) → aucun démontage,
 * les états internes (zoom des Piano Rolls, scroll, onglets, sélections)
 * survivent au réordonnancement.
 *
 * ⚠️ On ne déplace QUE les `<Panel>` (clés stables) → aucun démontage : les
 * états internes (zoom des Piano Rolls, scroll, onglets, sélections) survivent
 * au réordonnancement.
 *
 * Extrait de DawView.tsx (découpage du 24/09/2026) — logique inchangée.
 */
import { useCallback, useMemo, useRef } from 'react';

import { resetPanelLayouts, useLayoutPref } from '../../lib/layoutPrefs';
import { ZONE_META, ZONE_ORDER_DEFAULT } from './dawLayout';

export function useZoneOrder() {
  const [zoneOrder, setZoneOrder] = useLayoutPref<string[]>('zoneOrder', ZONE_ORDER_DEFAULT);
  const zoneDragIdRef = useRef<string | null>(null);
  /** Ordre NORMALISÉ : ordre mémorisé (filtré) puis zones connues manquantes. */
  const orderedZones = useMemo(() => {
    const kept = (Array.isArray(zoneOrder) ? zoneOrder : []).filter((z) => z in ZONE_META);
    return [...kept, ...ZONE_ORDER_DEFAULT.filter((z) => !kept.includes(z))];
  }, [zoneOrder]);
  const moveZone = useCallback((from: string | null, to: string) => {
    if (!from || from === to) return;
    // ⚠️ La lib mémorise sa disposition en tableau POSITIONNEL (clé = ensemble
    // des ids) : après un réordonnancement, elle réappliquerait les tailles
    // aux mauvaises zones. On efface donc sa sauvegarde → chaque zone repart
    // de sa taille par défaut (identité), puis l'utilisateur peut réajuster.
    resetPanelLayouts(['chordzic_core_v1']);
    setZoneOrder((prev) => {
      const base = (Array.isArray(prev) ? prev : []).filter((z) => z in ZONE_META);
      const list = [...base, ...ZONE_ORDER_DEFAULT.filter((z) => !base.includes(z))];
      const fi = list.indexOf(from);
      const ti = list.indexOf(to);
      if (fi < 0 || ti < 0) return prev;
      list.splice(fi, 1);
      list.splice(ti, 0, from);
      return list;
    });
  }, [setZoneOrder]);
  const onZoneDragStart = useCallback((zid: string, e: React.DragEvent) => {
    zoneDragIdRef.current = zid;
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  }, []);
  const onZoneDragEnd = useCallback(() => { zoneDragIdRef.current = null; }, []);
  const onZoneDragOver = useCallback((e: React.DragEvent) => {
    if (zoneDragIdRef.current) {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    }
  }, []);
  const onZoneDrop = useCallback((zid: string, e: React.DragEvent) => {
    const isZoneDrag = !!zoneDragIdRef.current;
    // ⚠️ Un DÉPÔT DE TEXTE (sélection déplacée dans un champ, ex. l'éditeur
    // d'accords) arrive ICI en remontant depuis le <textarea> : le
    // `preventDefault()` annulait alors l'insertion NATIVE du navigateur —
    // « je relâche et rien ne se passe » (bug du 16/10/2026). On laisse donc
    // passer les drags de TEXTE ; on n'intercepte que les nôtres (zones) et
    // on neutralise sinon ce qui n'est pas du texte (fichier déposé → sans
    // preventDefault, Chrome ouvrirait le fichier).
    const types = Array.from(e.dataTransfer?.types ?? []);
    if (!isZoneDrag && !types.includes('text/plain')) e.preventDefault();
    if (!isZoneDrag) return;
    e.preventDefault();
    moveZone(zoneDragIdRef.current, zid);
    zoneDragIdRef.current = null;
  }, [moveZone]);
  /** Accessibilité : déplace une zone d'un cran (↑ = monter, ↓ = descendre). */
  const moveZoneBy = useCallback((zid: string, delta: number) => {
    const i = orderedZones.indexOf(zid);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= orderedZones.length) return;
    moveZone(zid, orderedZones[j]);
  }, [orderedZones, moveZone]);

  return {
    orderedZones,
    setZoneOrder,
    moveZone,
    onZoneDragStart,
    onZoneDragEnd,
    onZoneDragOver,
    onZoneDrop,
    moveZoneBy,
  };
}

/**
 * laneScale — échelle horizontale des LANES (px par temps) et son MINIMUM de
 * « fit-to-width » : on ne peut pas dézoomer au-delà de ce qui montre TOUTE
 * la piste dans le viewport.
 *
 * ⚠️ Ce minimum dépend de la LARGEUR VISIBLE : il doit être RECALCULÉ quand la
 * zone est redimensionnée (poignée de panneau, fenêtre, zoom navigateur) —
 * sinon, une zone élargie laissait le contenu « trop à gauche » au lieu de
 * re-remplir la largeur (chantier disposition, phase 1c).
 *
 * Pur (aucun DOM, aucun état) → testable directement.
 */

/** Ppb (pixels par temps) plancher absolu : garde-fou contre les divisions. */
export const LANE_MIN_PPB = 0.25;

/**
 * Ppb MINIMUM pour montrer toute la piste dans `viewportW` pixels.
 * `totalBeats <= 0` (morceau vide) → plancher absolu.
 */
export function minLanePpb(viewportW: number, totalBeats: number): number {
  if (!(viewportW > 0) || !(totalBeats > 0)) return LANE_MIN_PPB;
  return Math.max(LANE_MIN_PPB, viewportW / totalBeats);
}

/**
 * Borne une échelle de lanes : jamais sous le fit-to-width, jamais au-dessus
 * de `maxPpb` (zoom maximal). Utilisé après un zoom molette ET après un
 * redimensionnement de la zone.
 */
export function clampLanePpb(
  ppb: number,
  viewportW: number,
  totalBeats: number,
  maxPpb: number,
): number {
  const min = minLanePpb(viewportW, totalBeats);
  const max = Math.max(min, maxPpb);
  if (!Number.isFinite(ppb)) return min;
  return Math.min(max, Math.max(min, ppb));
}

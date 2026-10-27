/**
 * playhead — position de lecture partagée HORS React.
 *
 * Pendant la lecture, la tête de lecture change ~25 fois/seconde. La passer
 * par un state React forcerait un re-render global du DAW à chaque frame.
 * Ce petit store permet de mettre à jour la position SANS re-render (les
 * lignes de lecture se positionnent via `transform`, les abonnés font leur
 * propre setState local quand ils en ont besoin — ex. afficheurs à 10 fps).
 */

type PlayheadListener = (beats: number) => void;

let position = 0;
const listeners = new Set<PlayheadListener>();

/** Position courante (beats) — lecture directe sans abonnement. */
export function getPlayheadPosition(): number {
  return position;
}

/** Met à jour la position et notifie les abonnés (aucun re-render React ici). */
export function setPlayheadPosition(beats: number): void {
  if (beats === position) return;
  position = beats;
  for (const fn of listeners) fn(beats);
}

/** S'abonne aux changements de position ; retourne la fonction de
 * désabonnement. */
export function subscribePlayhead(fn: PlayheadListener): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Remet le store à zéro (utile pour les tests). */
export function resetPlayhead(): void {
  position = 0;
  listeners.clear();
}

/**
 * Décalage de défilement (px) pour amener la TÊTE DE LECTURE au centre d'un
 * viewport horizontal — bouton 🎯 du transport.
 *
 * @param beat        position de la tête (en temps)
 * @param totalBeats  durée totale du projet (en temps)
 * @param scrollWidth largeur réelle du contenu (peut être étirée si < viewport)
 * @param clientWidth largeur visible du conteneur
 * @returns `scrollLeft` borné à [0, scrollWidth - clientWidth]
 */
export function playheadScrollLeft(
  beat: number,
  totalBeats: number,
  scrollWidth: number,
  clientWidth: number,
): number {
  const contentW = Math.max(scrollWidth, 1);
  const px = (Math.max(0, beat) / Math.max(1, totalBeats)) * contentW;
  const max = Math.max(0, contentW - Math.max(0, clientWidth));
  return Math.max(0, Math.min(max, px - Math.max(0, clientWidth) / 2));
}

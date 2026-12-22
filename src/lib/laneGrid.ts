/**
 * laneGrid — abscisse d'une ligne de grille dans un canvas fenêtré de lane.
 *
 * La règle des mesures (en-tête / locators) est un noeud DOM positionné à
 * round(beat × sx) dans le contenu, puis translaté par -scrollLeft (transform
 * CSS, flottant pendant le suivi). Le canvas de fond, lui, est calé à
 * left = scrollLeft dans le contenu : sa ligne locale doit donc être
 * round(beat × sx) - scrollLeft (+0.5 pour un trait 1 px net), et non
 * round(beat × sx - scrollLeft) qui arrondit APRÈS soustraction et décale
 * d'un pixel dès que scrollLeft est fractionnaire.
 */
export function laneGridLineX(beat: number, sx: number, scrollLeft: number): number {
  return Math.round(beat * sx) - scrollLeft + 0.5;
}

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

/**
 * Premier temps à dessiner pour une grille espacée de `step` temps (ex. 4
 * pour les mesures en 4/4) : TOUJOURS un multiple de `step`, même quand
 * scrollLeft tombe au milieu d'une mesure. Sans ça, la boucle audio qui
 * part de floor(scrollLeft / sx) changeait de phase pendant le défilement
 * et ses lignes glissaient par rapport à la règle des locators.
 */
export function firstGridBeat(scrollLeft: number, sx: number, step = 4): number {
  const st = Math.max(1, step);
  const s = Math.max(1, sx);
  return Math.max(0, Math.floor(scrollLeft / (s * st)) * st);
}

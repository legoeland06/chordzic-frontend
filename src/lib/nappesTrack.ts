/**
 * nappesTrack — création de la piste Nappes déclenchée par la balise
 * `<NAPPES>` (demande Eric 06/10/2026).
 *
 * La balise `<NAPPES>` demande au générateur d'utiliser la piste Nappes
 * (canal 3) avec un son TENU : violons (String Ensemble 2, GM **48**) par
 * défaut, ou **Pad 2 (warm)** (GM **89**) si la balise porte le mot `PAD`.
 * Si cette piste n'existe PAS dans le projet, elle doit être **créée** (piste
 * visible/éditable, ajoutée MUETTE : la balise l'ACTIVE sur sa plage sans
 * l'imposer au reste du morceau).
 *
 * Détection PURE (testable sans DOM ni moteur) — mêmes règles de tokenisation
 * que `isAnnotationWord` (accents pliés, casse ignorée, mots entiers).
 */

/** Programme GM des sons tenus de la piste Nappes (voir rendu serveur). */
export const NAPPES_PROG_VIOLONS = 48;
export const NAPPES_PROG_PAD = 89;

/** Tokenise un nom d'annotation (même normalisation que `isAnnotationWord`). */
function tokens(mark: string): string[] {
  const s = String(mark ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  return s.split(/[^A-Z0-9]+/).filter(Boolean);
}

/** Programme GM demandé par un mot-clé de balise, ou `null` si ce n'est pas
 *  une balise `<NAPPES>` (le mot `PAD` sélectionne le Pad 2 (warm) = 89). */
export function nappesProgramFromMark(mark: string): number | null {
  const t = tokens(mark);
  if (!t.includes('NAPPES')) return null;
  return t.includes('PAD') ? NAPPES_PROG_PAD : NAPPES_PROG_VIOLONS;
}

/**
 * Programme à assigner à la piste Nappes si la STRUCTURE contient une balise
 * `<NAPPES>` (le DERNIER mot-clé de la structure gagne en cas de variantes
 * mélangées) ; `null` si aucune balise `<NAPPES>`.
 */
export function nappesProgramFromStructure(
  structure: Array<{ mark?: string; tag?: string }>,
): number | null {
  let prog: number | null = null;
  for (const e of structure ?? []) {
    const p = nappesProgramFromMark(e?.mark ?? '');
    if (p !== null) prog = p;
  }
  return prog;
}

/** Libellé lisible du son tenu (pour le statut / l'aide). */
export function nappesSoundLabel(program: number): string {
  return program === NAPPES_PROG_PAD ? 'Pad 2 (warm)' : 'violons';
}

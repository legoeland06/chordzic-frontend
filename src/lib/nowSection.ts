/**
 * nowSection — RUBRIQUE (balise) qui contient l'accord en cours de lecture.
 *
 * Demande Eric (29/10/2026) : sous le nom du REPÈRE, le modal circulaire
 * affiche aussi le nom de la rubrique qui regroupe les capsules affichées
 * (`Couplet 2`, `Refrain`…).
 *
 * Les sections sont calculées avec EXACTEMENT les mêmes règles que la grille
 * (`grilleGroups` + `mergeRepeatedGroups`) : les indices des accords restent
 * ceux de la lecture, y compris quand des passages consécutifs identiques
 * sont regroupés à l'affichage (« ×N »). Fonction PURE, testable sans DOM.
 */
import type { ChordData, DisplaySection } from '../types/chord';
import { grilleGroups, mergeRepeatedGroups } from '../types/chord';
import { sectionLabel } from './grilleSections';

/** Une rubrique de la grille, avec son libellé affiché. */
export interface NowSection {
  /** Balise (`Couplet`, `Refrain`…) — null pour une plage hors balise. */
  tag: string | null;
  /** Numéro d'occurrence du tag dans l'ordre d'affichage (1 = premier). */
  occurrence: number;
  /** Nombre de passages identiques consécutifs regroupés (« ×N »). */
  count: number;
  /** Libellé affiché : « Couplet 2 » (vide hors balise). */
  label: string;
}

/**
 * Sections AFFICHÉES de la grille — même repli que `ChordGrid` : si le
 * décompte des indices ne correspond pas à `chords` (input en cours de
 * resynchronisation, debounce de l'éditeur), on renvoie UN bloc unique non
 * groupé, pour que les index restent exacts.
 */
export function displayedSections(input: string, chords: ChordData[]): DisplaySection[] {
  if (chords.length === 0) return [];
  const groups = grilleGroups(input);
  const total = groups.reduce((a, g) => a + g.indices.length, 0);
  if (total === chords.length) return mergeRepeatedGroups(groups, chords);
  return [{ tag: null, start: 0, len: chords.length, count: 1, end: chords.length }];
}

/**
 * Rubrique qui contient l'accord `index`, ou `null` s'il n'est dans aucune
 * balise (plage hors balise, grille vide, index invalide).
 */
export function sectionAtChord(
  input: string,
  chords: ChordData[],
  index: number,
): NowSection | null {
  if (!Number.isInteger(index) || index < 0 || index >= chords.length) return null;
  const sections = displayedSections(input, chords);
  const tagCount: Record<string, number> = {};
  for (const sec of sections) {
    if (sec.tag === null) continue;
    const occ = (tagCount[sec.tag] = (tagCount[sec.tag] ?? 0) + 1);
    if (index >= sec.start && index < sec.end) {
      return { tag: sec.tag, occurrence: occ, count: sec.count, label: sectionLabel(sec.tag, occ) };
    }
  }
  return null;
}

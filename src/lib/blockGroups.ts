/**
 * blockGroups — sélection MULTIPLE et GROUPES de blocs (audio + MIDI).
 *
 * Un bloc audio (`AudioClipDoc`) ou MIDI (`MidiBlockDoc`) peut porter un
 * `groupId` optionnel : tous les blocs d'un même groupe se déplacent et se
 * suppriment ensemble. La sélection multiple, elle, est purement UI (Set
 * d'ids) — le groupe, lui, est PERSISTÉ dans le document.
 *
 * Toutes les fonctions sont PURES (testables sans DOM).
 */

export interface Groupable {
  id: string;
  groupId?: string;
}

export interface Span {
  start: number;
  end: number;
}

let gseq = 0;
/** Identifiant de groupe neuf (stable dans le document). */
export function makeGroupId(): string {
  gseq += 1;
  return `grp-${Date.now().toString(36)}-${gseq.toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

/** Clic dans une lane :
 *  - simple → sélection unique ;
 *  - Ctrl/Cmd → bascule l'id dans la sélection ;
 *  - Maj → plage entre l'ancre et l'id (ordre d'affichage).
 *  Renvoie la nouvelle sélection ET la nouvelle ancre. */
export function clickSelection(
  orderedIds: readonly string[],
  current: ReadonlySet<string>,
  id: string,
  mods: { ctrl?: boolean; shift?: boolean } = {},
  anchor: string | null = null,
): { selected: Set<string>; anchor: string | null } {
  if (mods.shift && anchor) {
    const a = orderedIds.indexOf(anchor);
    const b = orderedIds.indexOf(id);
    if (a >= 0 && b >= 0) {
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const selected = new Set(current);
      for (let i = lo; i <= hi; i++) selected.add(orderedIds[i]);
      return { selected, anchor };
    }
  }
  if (mods.ctrl) {
    const selected = new Set(current);
    if (selected.has(id)) selected.delete(id);
    else selected.add(id);
    return { selected, anchor: id };
  }
  return { selected: new Set([id]), anchor: id };
}

/** Étend la sélection à TOUS les membres des groupes touchés : cliquer un
 *  membre sélectionne tout son groupe (règle DAW). */
export function expandSelectionWithGroups<T extends Groupable>(
  items: readonly T[],
  selected: ReadonlySet<string>,
): Set<string> {
  const groups = new Set<string>();
  for (const it of items) {
    if (selected.has(it.id) && it.groupId) groups.add(it.groupId);
  }
  if (groups.size === 0) return new Set(selected);
  const out = new Set(selected);
  for (const it of items) {
    if (it.groupId && groups.has(it.groupId)) out.add(it.id);
  }
  return out;
}

/** Membres du groupe du bloc `id` (le bloc seul s'il n'est pas groupé). */
export function groupMembers<T extends Groupable>(items: readonly T[], id: string): T[] {
  const it = items.find(x => x.id === id);
  if (!it) return [];
  if (!it.groupId) return [it];
  return items.filter(x => x.groupId === it.groupId);
}

/** Delta commun borné pour que TOUS les blocs restent dans [0, total].
 *  `total` absent → pas de borne haute. Renvoie 0 si aucun déplacement
 *  possible (au moins un bloc bute). */
export function clampGroupDelta(spans: readonly Span[], delta: number, total?: number): number {
  if (spans.length === 0 || delta === 0) return 0;
  const minStart = Math.min(...spans.map(s => s.start));
  const maxEnd = Math.max(...spans.map(s => s.end));
  let d = delta;
  if (minStart + d < 0) d = -minStart;
  if (total !== undefined && maxEnd + d > total) d = Math.min(d, total - maxEnd);
  return d;
}

/** Supprime la clé `groupId` (sans laisser un `undefined` dans l'objet). */
function withoutGroup<T extends Groupable>(it: T): T {
  const copy = { ...it } as Record<string, unknown>;
  delete copy.groupId;
  return copy as unknown as T;
}

/** Groupe les blocs SÉLECTIONNÉS (minimum 2). Renvoie une copie sinon. */
export function groupSelection<T extends Groupable>(
  items: readonly T[],
  selected: ReadonlySet<string>,
  groupId: string = makeGroupId(),
): T[] {
  if (selected.size < 2) return [...items];
  return items.map(it => (selected.has(it.id) ? { ...it, groupId } : it));
}

/** Dégroupe les groupes touchés par la sélection. */
export function ungroupSelection<T extends Groupable>(
  items: readonly T[],
  selected: ReadonlySet<string>,
): T[] {
  const groups = new Set<string>();
  for (const it of items) {
    if (selected.has(it.id) && it.groupId) groups.add(it.groupId);
  }
  if (groups.size === 0) return [...items];
  return items.map(it => (it.groupId && groups.has(it.groupId) ? withoutGroup(it) : it));
}

/** Vrai si la sélection contient au moins un bloc groupé. */
export function hasGrouped<T extends Groupable>(
  items: readonly T[],
  selected: ReadonlySet<string>,
): boolean {
  return items.some(it => selected.has(it.id) && !!it.groupId);
}

/** Vrai si au moins deux blocs sélectionnés peuvent être groupés. */
export function canGroup(selected: ReadonlySet<string>): boolean {
  return selected.size >= 2;
}

import { describe, it, expect } from 'vitest';
import {
  canGroup,
  clampGroupDelta,
  clickSelection,
  expandSelectionWithGroups,
  groupMembers,
  groupSelection,
  hasGrouped,
  ungroupSelection,
  type Groupable,
} from './blockGroups';

const ids = ['a', 'b', 'c', 'd'];
const items: Groupable[] = [
  { id: 'a', groupId: 'g1' },
  { id: 'b', groupId: 'g1' },
  { id: 'c' },
  { id: 'd' },
];

describe('clickSelection — clic simple / Ctrl / Maj', () => {
  it('clic simple remplace la sélection et pose l ancre', () => {
    const r = clickSelection(ids, new Set(['a', 'b']), 'c');
    expect([...r.selected]).toEqual(['c']);
    expect(r.anchor).toBe('c');
  });

  it('Ctrl bascule un id sans toucher aux autres', () => {
    const r1 = clickSelection(ids, new Set(['a']), 'c', { ctrl: true });
    expect([...r1.selected].sort()).toEqual(['a', 'c']);
    const r2 = clickSelection(ids, r1.selected, 'a', { ctrl: true });
    expect([...r2.selected]).toEqual(['c']);
  });

  it('Maj sélectionne la plage depuis l ancre, dans les deux sens', () => {
    const r1 = clickSelection(ids, new Set(['a']), 'c', { shift: true }, 'a');
    expect([...r1.selected].sort()).toEqual(['a', 'b', 'c']);
    const r2 = clickSelection(ids, new Set(['a']), 'a', { shift: true }, 'c');
    expect([...r2.selected].sort()).toEqual(['a', 'b', 'c']);
  });

  it('Maj sans ancre retombe sur une sélection simple', () => {
    const r = clickSelection(ids, new Set(['b']), 'd', { shift: true }, null);
    expect([...r.selected]).toEqual(['d']);
  });
});

describe('groupes — extension, membres, groupement', () => {
  it('sélectionner un membre étend la sélection à tout le groupe', () => {
    const out = expandSelectionWithGroups(items, new Set(['a']));
    expect([...out].sort()).toEqual(['a', 'b']);
  });

  it('un bloc non groupé reste seul', () => {
    const out = expandSelectionWithGroups(items, new Set(['c']));
    expect([...out]).toEqual(['c']);
  });

  it('groupMembers renvoie le groupe ou le bloc seul', () => {
    expect(groupMembers(items, 'a').map(x => x.id)).toEqual(['a', 'b']);
    expect(groupMembers(items, 'c').map(x => x.id)).toEqual(['c']);
    expect(groupMembers(items, 'zzz')).toEqual([]);
  });

  it('groupSelection groupe au moins 2 blocs, no-op sinon', () => {
    const g = groupSelection(items, new Set(['c', 'd']), 'gX');
    expect(g.find(x => x.id === 'c')?.groupId).toBe('gX');
    expect(g.find(x => x.id === 'd')?.groupId).toBe('gX');
    expect(g.find(x => x.id === 'a')?.groupId).toBe('g1');
    expect(groupSelection(items, new Set(['c']), 'gY')).toEqual(items);
  });

  it('ungroupSelection retire groupId SANS laisser de clé undefined', () => {
    const u = ungroupSelection(items, new Set(['a']));
    expect('groupId' in (u.find(x => x.id === 'a') as object)).toBe(false);
    expect('groupId' in (u.find(x => x.id === 'b') as object)).toBe(false);
    expect(u.find(x => x.id === 'c')).toEqual({ id: 'c' });
  });

  it('hasGrouped / canGroup', () => {
    expect(hasGrouped(items, new Set(['a']))).toBe(true);
    expect(hasGrouped(items, new Set(['c']))).toBe(false);
    expect(canGroup(new Set(['c', 'd']))).toBe(true);
    expect(canGroup(new Set(['c']))).toBe(false);
  });
});

describe('clampGroupDelta — déplacement commun borné', () => {
  const spans = [{ start: 2, end: 6 }, { start: 8, end: 12 }];

  it('borne à gauche pour ne passer sous 0', () => {
    expect(clampGroupDelta(spans, -5)).toBe(-2);
  });

  it('borne à droite sur la fin du morceau', () => {
    expect(clampGroupDelta(spans, 10, 20)).toBe(8);
  });

  it('delta nul ou aucun bloc', () => {
    expect(clampGroupDelta(spans, 0)).toBe(0);
    expect(clampGroupDelta([], 5)).toBe(0);
  });

  it('laisse passer un delta valide', () => {
    expect(clampGroupDelta(spans, 3, 20)).toBe(3);
  });
});

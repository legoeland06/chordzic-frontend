/**
 * Tests des données du Tonnetz — arbre radial (rosace) centré sur C.
 *
 * Le fichier est GÉNÉRÉ (tonnetz_arbre.py) : on vérifie les invariants de
 * structure (arbre, racine C, accords parsables) plutôt que des valeurs
 * figées — une régénération doit rester valide.
 */
import { describe, expect, it } from 'vitest';
import { TONNETZ_LINKS, TONNETZ_NODES, TONNETZ_VIEWBOX } from './tonnetzTreeData';
import { parseChord } from '../types/chord';

describe('tonnetzTreeData — arbre radial (rosace)', () => {
  it('94 nœuds et 93 liens (un arbre : n−1 arêtes)', () => {
    expect(TONNETZ_NODES).toHaveLength(94);
    expect(TONNETZ_LINKS).toHaveLength(TONNETZ_NODES.length - 1);
  });

  it('connexe — tous les nœuds atteignables depuis la racine', () => {
    const adj = new Map<number, number[]>();
    for (const n of TONNETZ_NODES) adj.set(n.id, []);
    for (const l of TONNETZ_LINKS) {
      adj.get(l.source)!.push(l.target);
      adj.get(l.target)!.push(l.source);
    }
    const seen = new Set<number>([0]);
    const stack = [0];
    while (stack.length) {
      for (const v of adj.get(stack.pop()!)!) {
        if (!seen.has(v)) { seen.add(v); stack.push(v); }
      }
    }
    expect(seen.size).toBe(TONNETZ_NODES.length);
  });

  it('la racine est un DO majeur (C), au centre du viewBox', () => {
    const c = TONNETZ_NODES[0];
    expect(c.label).toBe('C');
    expect(c.minor).toBe(false);
    expect(Math.abs(c.x - TONNETZ_VIEWBOX / 2)).toBeLessThan(1);
    expect(Math.abs(c.y - TONNETZ_VIEWBOX / 2)).toBeLessThan(1);
  });

  it('chaque libellé est un accord reconnu par parseChord (insérable)', () => {
    for (const n of TONNETZ_NODES) {
      const parsed = parseChord(n.label);
      expect(parsed.name).toBe(n.root);
      expect(n.minor).toBe(n.label.endsWith('m'));
      expect(parsed.midiValues.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('le même accord se répète (arbre déployé), orthographes contextuelles comprises', () => {
    const counts = new Map<string, number>();
    for (const n of TONNETZ_NODES) counts.set(n.label, (counts.get(n.label) ?? 0) + 1);
    const repeated = [...counts.values()].filter(v => v > 1).length;
    expect(repeated).toBeGreaterThan(20);
  });

  it('tous les nœuds tiennent dans le viewBox', () => {
    for (const n of TONNETZ_NODES) {
      expect(n.x).toBeGreaterThanOrEqual(0);
      expect(n.x).toBeLessThanOrEqual(TONNETZ_VIEWBOX);
      expect(n.y).toBeGreaterThanOrEqual(0);
      expect(n.y).toBeLessThanOrEqual(TONNETZ_VIEWBOX);
    }
  });
});

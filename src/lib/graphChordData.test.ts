/**
 * Tests de graphChordData — les données pures du GraphChord.
 */
import { describe, expect, it } from 'vitest';
import {
  GRAPH_ROOTS,
  GRAPH_QUINT_CYCLE,
  buildPrimaryNodes,
  buildSecondaryNodes,
  buildAllSecondaryNodes,
  buildPrimaryLinks,
  buildSecondaryLinks,
  buildGraphChordData,
  chordClasses,
  fittedRadius,
  labelWidthPx,
  secondaryFontSize,
  sharedNotes,
  nodeNoteNames,
} from './graphChordData';

describe('buildPrimaryNodes — les 24 triades', () => {
  const nodes = buildPrimaryNodes();

  it("le cycle des quintes n'utilise que des fondamentales de GRAPH_ROOTS (⚠️ D#/A# → Eb/Bb)", () => {
    const roots = new Set<string>(GRAPH_ROOTS as readonly string[]);
    expect(GRAPH_QUINT_CYCLE).toHaveLength(12);
    for (const root of GRAPH_QUINT_CYCLE) {
      expect(roots.has(root), `fondamentale ${root} absente de GRAPH_ROOTS`).toBe(true);
    }
  });

  it('contient exactement 24 nœuds (12 fondamentales × majeur/mineur)', () => {
    expect(nodes).toHaveLength(24);
    expect(nodes.filter(n => n.primary)).toHaveLength(24);
  });

  it('couvre les 12 fondamentales dans les deux qualités', () => {
    for (const root of GRAPH_ROOTS) {
      const maj = nodes.find(n => n.root === root && !n.minor);
      const min = nodes.find(n => n.root === root && n.minor);
      expect(maj, `triade majeure ${root}`).toBeDefined();
      expect(min, `triade mineure ${root}`).toBeDefined();
      expect(maj!.label).toBe(root);
      expect(min!.label).toBe(`${root}m`);
    }
  });

  it('les triades majeures = [0,4,7] et mineures = [0,3,7] (transposées)', () => {
    for (const n of nodes) {
      const expected = n.minor ? [0, 3, 7] : [0, 4, 7];
      const rootIdx = GRAPH_ROOTS.indexOf(n.root as (typeof GRAPH_ROOTS)[number]);
      expect(n.notes).toEqual(expected.map(v => (v + rootIdx) % 12));
    }
  });

  it('les ids sont uniques', () => {
    expect(new Set(nodes.map(n => n.id)).size).toBe(24);
  });
});

describe('chordClasses', () => {
  it('calcule les classes de hauteur depuis QUALITY_INTERVALS (octave % 12)', () => {
    expect(chordClasses('C', 'm7')).toEqual([0, 3, 7, 10]);
    expect(chordClasses('F#', 'M')).toEqual([6, 10, 1]);
    expect(chordClasses('Bb', 'maj9')).toEqual([10, 2, 5, 9, 0]);
  });

  it('gère les fondamentales dièses et bémoles', () => {
    expect(chordClasses('C#', 'M')).toEqual([1, 5, 8]);
    expect(chordClasses('Eb', 'M')).toEqual([3, 7, 10]);
  });
});

describe('buildSecondaryNodes — variantes au rollUp', () => {
  const primaries = buildPrimaryNodes();
  const cMajor = primaries.find(n => n.label === 'C')!;
  const cMinor = primaries.find(n => n.label === 'Cm')!;

  it('la famille MINEURE contient Cm7, Cm6, Cm9, Cm11 (demande Eric)', () => {
    const labels = buildSecondaryNodes(cMinor).map(n => n.label);
    for (const wanted of ['Cm7', 'Cm6', 'Cm9', 'Cm11']) {
      expect(labels, wanted).toContain(wanted);
    }
  });

  it('les familles sont ENRICHIES : 16 variantes majeures, 12 mineures', () => {
    const labelsMaj = buildSecondaryNodes(cMajor).map(n => n.label);
    const labelsMin = buildSecondaryNodes(cMinor).map(n => n.label);
    for (const wanted of ['C6', 'C69', 'C13', 'C7b9', 'C7#9', 'C7#11']) {
      expect(labelsMaj, wanted).toContain(wanted);
    }
    for (const wanted of ['Cm7add11', 'Cmadd4', 'Cdim7', 'Cm13']) {
      expect(labelsMin, wanted).toContain(wanted);
    }
  });

  it('toutes les variantes sont des nœuds secondaires reliés au parent', () => {
    for (const s of buildSecondaryNodes(cMajor)) {
      expect(s.primary).toBe(false);
      expect(s.parentId).toBe(cMajor.id);
      expect(s.notes.length).toBeGreaterThan(0);
    }
  });

  it('la famille majeure garde la tierce majeure (sauf dim, altération)', () => {
    const all = buildSecondaryNodes(cMajor);
    expect(all.map(n => n.label)).toContain('Cmaj7');
    expect(all.map(n => n.label)).toContain('C7');
    expect(all.map(n => n.label)).toContain('C9');
    for (const s of all) {
      if (s.quality === 'dim') {
        expect(s.notes).toEqual([0, 3, 6]);
      } else if (s.quality === 'sus4' || s.quality === 'sus2' || s.quality === '7sus4') {
        expect(s.notes).not.toContain(4); // tierce remplacée (accord suspendu)
      } else {
        expect(s.notes).toContain(4); // tierce majeure
      }
    }
  });

  it('la famille mineure garde la tierce mineure partout', () => {
    for (const s of buildSecondaryNodes(cMinor)) {
      expect(s.notes).toContain(3);
    }
  });

  it('toutes les variantes sont des chiffrages parseables (fondamentale + qualité)', () => {
    for (const p of primaries) {
      for (const s of buildSecondaryNodes(p)) {
        expect(s.label.startsWith(s.root)).toBe(true);
        expect(s.label.length).toBeGreaterThan(s.root.length);
      }
    }
  });
});

describe('cercles ajustés au contenu (demande Eric 04:11)', () => {
  it('fittedRadius : le cercle contient ENTIÈREMENT le label (r ≥ demi-largeur + marge)', () => {
    for (const [label, fs] of [['C', 13], ['Cm7add11', 10.5], ['C7#11', 13], ['Cm13', 13]] as const) {
      const r = fittedRadius(label, 12.5, fs);
      expect(r).toBeGreaterThanOrEqual(12.5);
      expect(r).toBeGreaterThanOrEqual(Math.ceil(labelWidthPx(label, fs) / 2) + 6);
    }
  });

  it('les variantes à chiffrage LONG ont un cercle plus grand que les courtes', () => {
    const c = buildPrimaryNodes().find(n => n.label === 'C')!;
    const sec = buildSecondaryNodes(c);
    const short = sec.find(s => s.label === 'C7')!;
    const long = sec.find(s => s.label === 'Cm7add11' || s.label === 'C7#11');
    expect(long).toBeDefined();
    expect(long!.r).toBeGreaterThan(short.r);
  });

  it('secondaryFontSize : police décroissante avec la longueur du chiffrage', () => {
    expect(secondaryFontSize('C7')).toBe(13);
    expect(secondaryFontSize('C7#11')).toBe(13);
    expect(secondaryFontSize('C7sus4')).toBe(11.5);
    expect(secondaryFontSize('Cm7add11')).toBe(10.5);
  });
});

describe('buildPrimaryLinks — liens entre triades', () => {
  const nodes = buildPrimaryNodes();
  const links = buildPrimaryLinks(nodes);

  it('aucun lien vers soi-même, aucun doublon', () => {
    const pairs = links.map(l => [l.source, l.target].sort().join('|'));
    expect(new Set(pairs).size).toBe(pairs.length);
    for (const l of links) expect(l.source).not.toBe(l.target);
  });

  it('chaque lien porte au moins une note commune', () => {
    const byId = new Map(nodes.map(n => [n.id, n]));
    for (const l of links) {
      const a = byId.get(l.source)!;
      const b = byId.get(l.target)!;
      expect(sharedNotes(a, b).length).toBeGreaterThan(0);
      expect(l.notes).toEqual(sharedNotes(a, b));
    }
  });

  it('C (C E G) est lié à Cm (C Eb G) par 2 notes communes → lien primaire', () => {
    const c = nodes.find(n => n.label === 'C')!;
    const cm = nodes.find(n => n.label === 'Cm')!;
    const link = links.find(l =>
      (l.source === c.id && l.target === cm.id) ||
      (l.source === cm.id && l.target === c.id));
    expect(link).toBeDefined();
    expect(link!.notes).toEqual([0, 7]);
  });

  it('le réseau primaire est connexe (chaque triade a ≥ 1 lien)', () => {
    const linked = new Set<string>();
    for (const l of links) { linked.add(l.source); linked.add(l.target); }
    expect(linked.size).toBe(24);
  });
});

describe('buildGraphChordData — assemblage', () => {
  const data = buildGraphChordData();

  it('24 primaires, toutes les variantes indexées, liens cohérents', () => {
    expect(data.primaries).toHaveLength(24);
    expect(data.secondaries.size).toBe(24);
    const secCount = [...data.secondaries.values()].reduce((n, arr) => n + arr.length, 0);
    expect(secCount).toBeGreaterThan(24 * 8);

    // Chaque lien secondaire référence un parent existant et un enfant existant
    const allSec = new Map<string, boolean>();
    for (const arr of data.secondaries.values()) for (const s of arr) allSec.set(s.id, true);
    for (const l of data.secondaryLinks) {
      expect(l.secondary).toBe(true);
      expect(data.secondaries.has(l.source)).toBe(true);
      expect(allSec.get(l.target)).toBe(true);
    }
  });

  it('nodeNoteNames affiche les noms de notes', () => {
    const c = data.primaries.find(n => n.label === 'C')!;
    expect(nodeNoteNames(c)).toBe('C · E · G');
  });
});

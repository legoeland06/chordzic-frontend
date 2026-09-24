/**
 * graphChordData — données pures du GraphChord (vue Piano).
 *
 * Le graphe propose en PREMIER PLAN les 24 accords triades (12 fondamen­
 * tales × majeur/mineur), reliés entre eux par leurs notes communes (liens
 * primaires). Au « rollUp » (molette ↑) sur une triade, le graphe zoome et
 * révèle ses variantes secondaires (Cm → Cm7, Cm6, Cm9, Cm11…), reliées au
 * parent par des liens en filigrane. Un clic insère l'accord dans la grille.
 *
 * Les notes des accords sont calculées depuis QUALITY_INTERVALS (types/chord)
 * : l'affichage du graphe est donc TOUJOURS identique à ce qui sera joué.
 */
import { QUALITY_INTERVALS, NOTE_TO_MIDI, NOTE_NAMES } from '../types/chord';

/** Les 12 fondamentales, convention d'affichage d'Eric :
 *  C, C#, D, Eb, E, F, F#, G, Ab, A, Bb, B. */
export const GRAPH_ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

/** Ordre des fondamentales en CYCLE DES QUINTES (notation bémols pour les
 *  notes noires : Ab, Eb, Bb — aligné sur GRAPH_ROOTS) : les liens de
 *  quintes (2 notes communes) relient des voisins proches → réseau lisible
 *  dès le premier affichage. */
export const GRAPH_QUINT_CYCLE = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'Ab', 'Eb', 'Bb', 'F'] as const;

/** Qualités (chiffrage) des variantes secondaires d'une triade MAJEURE. */
export const MAJOR_SECONDARY_QUALITIES = [
  'maj7', '7', '6', '9', 'maj9', 'add9', '69', '13',
  'sus4', 'sus2', '7sus4', 'aug', 'dim', '7b9', '7#9', '7#11',
] as const;

/** Qualités (chiffrage) des variantes secondaires d'une triade MINEURE. */
export const MINOR_SECONDARY_QUALITIES = [
  'm7', 'm6', 'm9', 'm11', 'm7b5', 'madd9', 'mM7', 'm69',
  'm7add11', 'madd4', 'dim7', 'm13',
] as const;

/** Intervalle minimal de notes communes pour qu'un lien entre deux triades
 *  soit « primaire » (bien visible) — sinon il reste en filigrane. */
export const PRIMARY_LINK_MIN_SHARED = 2;

/** Largeur estimée d'un label (px monde) — calibrage des cercles : le
 *  cercle doit CONTENIR ENTIÈREMENT le chiffrage (Segoe UI semibold ≈ 0,62
 *  em par caractère en moyenne). */
export function labelWidthPx(label: string, fontSize: number): number {
  return label.length * fontSize * 0.62;
}

/** Rayon ajusté pour que le label tienne entièrement dans le cercle. */
export function fittedRadius(label: string, baseR: number, fontSize: number): number {
  return Math.max(baseR, Math.ceil(labelWidthPx(label, fontSize) / 2) + 6);
}

/** Police des variantes selon la longueur du chiffrage : les labels longs
 *  (Cm7add11, C7#11…) rétrécissent pour rester lisibles dans le cercle. */
export function secondaryFontSize(label: string): number {
  return label.length >= 8 ? 10.5 : label.length >= 6 ? 11.5 : 13;
}

/** Nœud du graphe (primaire = triade, ou secondaire = variante). */
export interface GraphChordNode {
  id: string;
  /** Chiffrage insérable dans la grille (ex: "Cm7"). */
  label: string;
  /** Fondamentale (ex: "C#"). */
  root: string;
  /** Qualité (chiffrage sans fondamentale, ex: "m7" — "" pour la triade majeure). */
  quality: string;
  /** Triade mineure ? */
  minor: boolean;
  /** Nœud primaire (triade) ? */
  primary: boolean;
  /** Classes de hauteur des notes (0-11, octave réelle % 12). */
  notes: number[];
  /** id du nœud primaire parent (nœuds secondaires uniquement). */
  parentId?: string;
  /** Rayon d'affichage (px monde). */
  r: number;
}

/** Lien entre deux nœuds. */
export interface GraphChordLink {
  source: string;
  target: string;
  /** Classes de hauteur partagées (liens primaires). */
  notes: number[];
  /** Lien secondaire (parent → variante) ? */
  secondary: boolean;
}

/** Classes de hauteur d'un accord (fondamentale + qualité). */
export function chordClasses(root: string, quality: string): number[] {
  const rootVal = NOTE_TO_MIDI[root] ?? 0;
  const intervals = QUALITY_INTERVALS[quality] ?? QUALITY_INTERVALS[''];
  const seen = new Set<number>();
  const out: number[] = [];
  for (const i of intervals) {
    const v = (rootVal + i) % 12;
    if (!seen.has(v)) { seen.add(v); out.push(v); }
  }
  return out;
}

/** Construit les 24 triades primaires (12 fondamentales × majeur/mineur). */
export function buildPrimaryNodes(): GraphChordNode[] {
  const nodes: GraphChordNode[] = [];
  for (const root of GRAPH_ROOTS) {
    const major: GraphChordNode = {
      id: `tri:${root}:M`, label: root, root, quality: '',
      minor: false, primary: true, notes: chordClasses(root, 'M'), r: 17,
    };
    const minor: GraphChordNode = {
      id: `tri:${root}:m`, label: `${root}m`, root, quality: 'm',
      minor: true, primary: true, notes: chordClasses(root, 'm'), r: 17,
    };
    nodes.push(major, minor);
  }
  return nodes;
}

/** Construit les variantes secondaires d'une triade primaire. */
export function buildSecondaryNodes(primary: GraphChordNode): GraphChordNode[] {
  const qualities = primary.minor ? MINOR_SECONDARY_QUALITIES : MAJOR_SECONDARY_QUALITIES;
  return qualities.map((q, i) => {
    const label = `${primary.root}${q}`;
    return {
      id: `sec:${primary.id}:${q}`,
      label,
      root: primary.root,
      quality: q,
      minor: primary.minor,
      primary: false,
      notes: chordClasses(primary.root, q),
      parentId: primary.id,
      r: fittedRadius(label, 12.5, secondaryFontSize(label)),
    };
  });
}

/** Construit TOUS les nœuds secondaires (indexés par parent). */
export function buildAllSecondaryNodes(
  primaries: GraphChordNode[],
): Map<string, GraphChordNode[]> {
  const map = new Map<string, GraphChordNode[]>();
  for (const p of primaries) map.set(p.id, buildSecondaryNodes(p));
  return map;
}

/** Notes communes entre deux nœuds (classes de hauteur). */
export function sharedNotes(a: GraphChordNode, b: GraphChordNode): number[] {
  const setB = new Set(b.notes);
  return a.notes.filter(n => setB.has(n));
}

/** Liens entre triades : primaires (≥ 2 notes communes, bien visibles) et
 *  filigrane (1 note commune, très discret). */
export function buildPrimaryLinks(nodes: GraphChordNode[]): GraphChordLink[] {
  const links: GraphChordLink[] = [];
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const shared = sharedNotes(nodes[i], nodes[j]);
      if (shared.length === 0) continue;
      links.push({
        source: nodes[i].id,
        target: nodes[j].id,
        notes: shared,
        secondary: false,
      });
    }
  }
  return links;
}

/** Liens secondaires parent → variantes (filigrane, visibles au rollUp). */
export function buildSecondaryLinks(
  primaries: GraphChordNode[],
  secondaries: Map<string, GraphChordNode[]>,
): GraphChordLink[] {
  const links: GraphChordLink[] = [];
  for (const p of primaries) {
    for (const s of secondaries.get(p.id) ?? []) {
      links.push({ source: p.id, target: s.id, notes: [], secondary: true });
    }
  }
  return links;
}

/** Construit tout le graphe en une fois (nœuds + liens). */
export function buildGraphChordData(): {
  primaries: GraphChordNode[];
  secondaries: Map<string, GraphChordNode[]>;
  primaryLinks: GraphChordLink[];
  secondaryLinks: GraphChordLink[];
} {
  const primaries = buildPrimaryNodes();
  const secondaries = buildAllSecondaryNodes(primaries);
  return {
    primaries,
    secondaries,
    primaryLinks: buildPrimaryLinks(primaries),
    secondaryLinks: buildSecondaryLinks(primaries, secondaries),
  };
}

/** Noms de notes d'un nœud (affichage tooltip). */
export function nodeNoteNames(node: GraphChordNode): string {
  return node.notes.map(n => NOTE_NAMES[n]).join(' · ');
}

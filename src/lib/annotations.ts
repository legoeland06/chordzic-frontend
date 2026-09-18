/**
 * annotations.ts — CATALOGUE des annotations du GÉNÉRATEUR.
 *
 * Le vocabulaire (mots reconnus + EFFET sur la génération) est défini
 * UNE SEULE FOIS dans le code du moteur (`server-rs/src/render.rs`,
 * `annotations_catalog()`) et exposé par `GET /annotations`. Le frontend ne
 * duplique JAMAIS cette liste : il l'affiche telle quelle → toute nouvelle
 * annotation implémentée côté générateur apparaît automatiquement dans le
 * panneau « Annotations » du champ d'édition (et un test Rust échoue si
 * l'implémentation oublie de l'enregistrer dans le catalogue).
 */
import { backendUrl } from './chordUtils';

/** Une annotation reconnue par le générateur (fiche servie par le serveur). */
export interface AnnotInfo {
  /** Clé du type (`FILL`, `BREAK`, `DRUMS_ONLY`…). */
  kind: string;
  /** Mot-clé canonique (balise à insérer : `<FILL>`). */
  label: string;
  /** Catégorie d'affichage (« Coupures », « Jeu & rôles »…). */
  category: string;
  /** Tous les mots reconnus (alias). */
  words: string[];
  /** Effet sur la génération. */
  effect: string;
  /** Exemple d'écriture dans le champ. */
  example: string;
}

/** Indentation du contenu d'une paire de balises. */
export const ANNOT_INDENT = '    ';

/**
 * Texte inséré au curseur pour une annotation : une PAIRE de balises
 * `<FILL>\n    \n</FILL>` (fermeture sur la ligne suivante, contenu indenté)
 * + la position du CURSEUR dans ce texte (juste après l'indentation, donc
 * prêt à taper/sélectionner les accords de la plage).
 */
export function annotationTagPair(label: string): { text: string; cursorOffset: number } {
  const name = String(label ?? '').trim();
  const open = `<${name}>`;
  const close = `</${name}>`;
  const text = `${open}\n${ANNOT_INDENT}\n${close}`;
  return { text, cursorOffset: open.length + 1 + ANNOT_INDENT.length };
}

/** Balise BRUTE à insérer pour les cas hors paire (déjà positionnée…). */
export function annotationTag(label: string): string {
  return `<${String(label ?? '').trim()}>`;
}

let cache: AnnotInfo[] | null = null;
let inflight: Promise<AnnotInfo[]> | null = null;

/** Normalise une fiche reçue (défense contre un serveur ancien/partiel). */
export function normalizeAnnotInfo(raw: unknown): AnnotInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Partial<AnnotInfo>;
  if (typeof d.label !== 'string' || !d.label.trim()) return null;
  return {
    kind: typeof d.kind === 'string' ? d.kind : d.label,
    label: d.label.trim(),
    category: typeof d.category === 'string' && d.category.trim() ? d.category.trim() : 'Annotations',
    words: Array.isArray(d.words) ? d.words.filter((w): w is string => typeof w === 'string') : [],
    effect: typeof d.effect === 'string' ? d.effect : '',
    example: typeof d.example === 'string' ? d.example : '',
  };
}

/** Charge le catalogue (cache mémoire ; `force` pour re-tirer). */
export async function fetchAnnotations(force = false): Promise<AnnotInfo[]> {
  if (!force && cache) return cache;
  if (!force && inflight) return inflight;
  inflight = (async () => {
    const resp = await fetch(`${backendUrl()}/annotations`);
    if (!resp.ok) throw new Error(`/annotations → ${resp.status}`);
    const raw = await resp.json();
    const list = (Array.isArray(raw) ? raw : [])
      .map(normalizeAnnotInfo)
      .filter((x): x is AnnotInfo => x !== null);
    cache = list;
    return list;
  })();
  try {
    return await inflight;
  } finally {
    inflight = null;
  }
}

/** Vide le cache (tests). */
export function clearAnnotationsCache(): void {
  cache = null;
  inflight = null;
}

/** Regroupe les fiches par CATÉGORIE en conservant l'ordre du serveur. */
export function groupByCategory(
  list: AnnotInfo[],
): Array<{ category: string; items: AnnotInfo[] }> {
  const out: Array<{ category: string; items: AnnotInfo[] }> = [];
  for (const item of list) {
    const g = out.find(x => x.category === item.category);
    if (g) g.items.push(item);
    else out.push({ category: item.category, items: [item] });
  }
  return out;
}

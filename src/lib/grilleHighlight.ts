/**
 * grilleHighlight — COLORATION SYNTAXIQUE du champ « Accords & structure ».
 *
 * Demande Eric (30/10/2026) : dans le champ de saisie, distinguer d'un coup
 * d'œil
 *  1. les BALISES DE STRUCTURE (`<Intro>` … `</Intro>`) → gras ;
 *  1.1 par FAMILLE : structure vs style (`<REGGAE>`, `<JAZZ>`, `<SALSA>`…),
 *  2. les balises AUTO-FERMANTES / à valeur (`<TEMPO 142>`, `<TRANSPO +4>`),
 *  3. les lignes de commentaire `** …` (forme/paroles).
 *
 * Fonction PURE (testable sans DOM) : le texte est découpé en segments typés ;
 * l'UI (ChordInput) les rend dans un calque derrière le textarea.
 */

/** Nature d'un segment de texte. */
export type HighlightKind =
  | 'text'        // accords, paroles, tout le reste
  | 'tag-struct'  // balise de STRUCTURE : <Intro>, </Couplet>, <Refrain>…
  | 'tag-style'   // balise de STYLE : <REGGAE>, <JAZZ>, <SALSA>, <BOSSA>…
  | 'tag-self'    // balise à VALEUR / auto-fermante : <TEMPO 142>, <TRANSPO +4>
  | 'comment';    // ligne `** …`

export interface HighlightSegment {
  text: string;
  kind: HighlightKind;
  /** Balise de FERMETURE (`</Intro>`) — l'UI peut l'atténuer. */
  closing?: boolean;
}

/** Familles de balises de STRUCTURE (blocs qui regroupent des accords). */
export const STRUCT_TAGS = new Set([
  'introduction', 'intro', 'couplet', 'refrain', 'pont', 'preintro', 'pre-intro',
  'interlude', 'solo', 'impro', 'improvisation', 'outro', 'coda', 'break',
  'titre', 'title', 'a', 'b', 'c', 'd', 'm1', 'm2', 'm3',
]);

/** Familles de balises de STYLE (annotations de genre / texture). */
export const STYLE_TAGS = new Set([
  'reggae', 'jazz', 'salsa', 'bossa', 'rock', 'pop', 'funk', 'blues', 'latin',
  'skank', 'nappes', 'nappes pad', 'no skank', 'build', 'fill', 'dub',
]);

/** Balises à VALEUR (jamais fermées) : `<TEMPO 142>`, `<TRANSPO +4>`. */
export const VALUE_TAGS = new Set(['tempo', 'transpo']);

/** Classe un nom de balise. */
export function classifyTag(name: string, closing = false): HighlightKind {
  const n = name.trim().toLowerCase();
  const first = n.split(/\s+/)[0];
  if (VALUE_TAGS.has(first) || VALUE_TAGS.has(n)) return 'tag-self';
  if (STYLE_TAGS.has(n) || STYLE_TAGS.has(first)) return 'tag-style';
  if (closing) return 'tag-struct';
  if (STRUCT_TAGS.has(n) || STRUCT_TAGS.has(first)) return 'tag-struct';
  // Familles composées (`<NO BASS>`, `<NO DRUMS>`, `<CUT LEAD>`…) = style.
  if (/^(no\s|coup|cut\s)/.test(n)) return 'tag-style';
  // Balise inconnue : traitée comme structure (gras) — c'est une annotation.
  return 'tag-struct';
}

const TAG_RE = /<\/?\s*[A-Za-z][A-Za-z0-9 +\-]*\s*\/?>/g;

/** Découpe UNE ligne en segments typés. */
export function highlightLine(line: string): HighlightSegment[] {
  // Commentaire : toute la ligne (précédence sur les balises, comme parseGrille).
  if (/^\s*\*\*/.test(line)) return line ? [{ text: line, kind: 'comment' }] : [{ text: '', kind: 'text' }];
  const out: HighlightSegment[] = [];
  let last = 0;
  for (const m of line.matchAll(TAG_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) out.push({ text: line.slice(last, idx), kind: 'text' });
    const raw = m[0];
    const closing = /^<\s*\//.test(raw);
    const selfClosing = /\/>$/.test(raw);
    const name = raw.replace(/^<\s*\/?\s*/, '').replace(/\s*\/?>$/, '');
    // `<TEMPO 142>` = nom + valeur → 'tag-self' via la famille du 1er mot.
    out.push({
      text: raw,
      kind: selfClosing ? 'tag-self' : classifyTag(name, closing),
      closing,
    });
    last = idx + raw.length;
  }
  if (last < line.length) out.push({ text: line.slice(last), kind: 'text' });
  return out.length > 0 ? out : [{ text: line, kind: 'text' }];
}

/** Découpe le texte COMPLET (une entrée par ligne, sauts de ligne préservés
 *  par l'appelant). */
export function highlightGrille(input: string): HighlightSegment[][] {
  return input.split('\n').map(highlightLine);
}

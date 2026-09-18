/**
 * Autocomplete — helpers d'autocomplétion partagés entre ChordApp,
 * ChordInput et ChordDetailModal.
 *
 * Évite la triple duplication de cette logique dans 3 fichiers.
 */
import { CHORD_SECTION_TAGS, QUALITY_INTERVALS } from '../types/chord';

// Regex pour extraire fondamentale + qualité d'un nom d'accord
const NOTE_PATTERN = /^([A-G][#b]?)(.*)/;

// ─── Qualités triées (pour le matching par préfixe) ─────────────────────

/** Liste triée des noms de qualité disponibles (des plus courts aux plus longs). */
export const QUALITY_NAMES = Object.keys(QUALITY_INTERVALS)
  .filter(k => k && k !== 'M' && k !== '')
  .sort((a, b) => a.length - b.length || a.localeCompare(b));

/** Balises de structure proposées par l'éditeur : ouvrantes ET fermantes
 *  (`<Intro>` / `</Intro>`…) — la complétion évite les fautes de frappe. */
export const SECTION_TAG_SUGGESTIONS: string[] = CHORD_SECTION_TAGS.flatMap(
  tag => [`<${tag}>`, `</${tag}>`],
);

/** Balise ouvrante à FERMETURE AUTOMATIQUE ? Toutes sauf `<Titre>` (qui
 *  reste une insertion simple — son contenu est sur la même ligne).
 *  Les annotations multi-mots sont acceptées (`<DRUMS ONLY>`, `<BREAK CYMBAL>`) :
 *  le panneau Annotations insère leurs paires au curseur. */
export function isAutoClosedTag(suggestion: string): boolean {
  return /^<[A-Za-z][A-Za-z0-9 ]*>$/.test(suggestion) && suggestion !== '<Titre>';
}

/** Texte inséré pour une suggestion de balise :
 *  - ouvrante non-Titre → `<Couplet>\n    \n</Couplet>` (fermeture auto,
 *    ligne intérieure indentée de 4 espaces, curseur après l'indentation) ;
 *  - sinon (Titre, fermante, accord…) → la suggestion telle quelle.
 *  Retourne le texte + l'offset du curseur dans ce texte. */
export function expandTagSuggestion(suggestion: string): { text: string; cursorOffset: number } {
  if (!isAutoClosedTag(suggestion)) {
    return { text: suggestion, cursorOffset: suggestion.length };
  }
  const closing = suggestion.replace('<', '</');
  const text = `${suggestion}\n    \n${closing}`;
  // Curseur après « <Couplet>\n    » (longueur balise + \n + 4 espaces).
  return { text, cursorOffset: suggestion.length + 5 };
}

// ─── Helpers ────────────────────────────────────────────────────────────

/**
 * Récupère le token (mot) en cours d'édition à la position du curseur.
 * Les WHITESPACES sont les séparateurs de mots : espace, mais aussi les
 * retours à la ligne (\n/\r) et tabulations — indispensable pour les
 * balises de structure écrites une par ligne (`<Intro>` puis `<` sur la
 * ligne suivante : le token doit être `<` seul, pas `<Intro>\n<`).
 */
export function getCurrentToken(text: string, cursor: number): {
  start: number; end: number; token: string;
} {
  const isSep = (ch: string) => ch === ' ' || ch === '\n' || ch === '\r' || ch === '\t';
  let start = cursor;
  while (start > 0 && !isSep(text[start - 1])) start--;
  let end = cursor;
  while (end < text.length && !isSep(text[end])) end++;
  return { start, end, token: text.slice(start, end) };
}

/**
 * Calcule les suggestions d'autocomplétion pour le token courant.
 *
 * 3 cas :
 * 1. Token avec ":" (ex: "4:Cm") → complète la qualité
 * 2. Token sans ":" (ex: "Cm") → idem, sans le préfixe de temps
 * 3. Token finissant par ":" (ex: "4:") → propose le dernier accord tapé
 */
export function getSuggestions(token: string, lastChordChiffrage: string): string[] {
  if (!token || token === ' ') return [];
  const trimmed = token.trim();

  // Cas 0 : balise de structure — l'utilisateur tape « < » → proposer
  // <Titre>, </Titre>, <Intro>, </Intro>… (ouvrantes + fermantes) ; « </Re »
  // ne propose que les fermantes ; « <Int » propose <Intro> ET </Intro>.
  if (trimmed.startsWith('<')) {
    const closing = trimmed.startsWith('</');
    const partial = (closing ? trimmed.slice(2) : trimmed.slice(1)).toLowerCase();
    return SECTION_TAG_SUGGESTIONS
      .filter(s => {
        // « </… » ne propose que les fermantes ; « <… » propose les deux formes.
        if (closing && !s.startsWith('</')) return false;
        return s.slice(1, -1).replace(/^\//, '').toLowerCase().startsWith(partial);
      })
      .slice(0, 12);
  }

  // Cas 1 : "4:Cm" → proposer les complétions de qualité
  if (trimmed.includes(':')) {
    const colonIdx = trimmed.indexOf(':');
    const timePart = trimmed.slice(0, colonIdx + 1);
    const rest = trimmed.slice(colonIdx + 1);

    const noteMatch = rest.match(NOTE_PATTERN);
    if (noteMatch) {
      const noteName = noteMatch[1];
      const partialQuality = noteMatch[2].toLowerCase();
      if (partialQuality !== rest.toLowerCase()) {
        const results: string[] = [];
        for (const q of QUALITY_NAMES) {
          if (q.toLowerCase().startsWith(partialQuality)) {
            results.push(timePart + noteName + q);
          }
        }
        return results.slice(0, 12);
      }
    }
  }

  // Cas 2 : "Cm" (sans time) → proposer la qualité
  const noteMatch = trimmed.match(NOTE_PATTERN);
  if (noteMatch) {
    const noteName = noteMatch[1];
    const partialQuality = noteMatch[2].toLowerCase();
    const results: string[] = [];
    for (const q of QUALITY_NAMES) {
      if (q.toLowerCase().startsWith(partialQuality)) {
        results.push(noteName + q);
      }
    }
    return results.slice(0, 12);
  }

  // Cas 3 : "4:" → proposer le dernier accord tapé
  if (/^\d+:$/.test(trimmed) && lastChordChiffrage) {
    return [trimmed + lastChordChiffrage];
  }

  return [];
}

/**
 * Remplace un token dans la chaîne (entre start et end) par le replacement.
 */
export function replaceToken(
  text: string, start: number, end: number, replacement: string,
): string {
  return text.slice(0, start) + replacement + text.slice(end);
}

/**
 * Insère un token (ex: "1:Cm7") à la position du CURSEUR — pas en fin de
 * chaîne. Gère les espaces autour : ajoute un séparateur avant/après si le
 * caractère voisin n'en a pas (deux tokens ne se collent jamais), et
 * respecte l'indentation des balises (curseur après «    » → le token suit
 * l'indentation, pas d'espace parasite).
 */
export function insertTokenAt(text: string, pos: number, token: string): string {
  const p = Math.max(0, Math.min(pos, text.length));
  const before = text.slice(0, p);
  const after = text.slice(p);
  const needSpaceBefore = before.length > 0 && !/\s$/.test(before);
  const needSpaceAfter = after.length > 0 && !/^\s/.test(after);
  return before + (needSpaceBefore ? ' ' : '') + token + (needSpaceAfter ? ' ' : '') + after;
}

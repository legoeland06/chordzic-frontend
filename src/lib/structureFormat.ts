/**
 * structureFormat — reformatage du champ « Accords & structure » pour la
 * LISIBILITÉ (demande Eric 14/09/2026).
 *
 * TOUTE balise ouvrante (`<Intro>`, `<Couplet>`, `<DRUMS ONLY>`…) décale son
 * contenu d'un niveau (4 espaces). Les balises peuvent s'IMBRIQUER : le
 * contenu suit la profondeur. Ce reformatage :
 *  - préserve chaque ligne à l'identique (aucun éclatement des balises
 *    INLINE, ex. `<Titre>Ma chanson</Titre>` — détectées comme un couple
 *    ouvrante/fermante sur la MÊME ligne) ;
 *  - INDENTE le contenu selon la profondeur d'imbrication (indentations
 *    existantes normalisées, ajoutées si absentes) ;
 *  - FERME explicitement les balises laissées ouvertes ;
 *  - sépare les blocs de premier niveau par une ligne vide ;
 *  - supprime les lignes vides superflues ;
 *  - recoupe les lignes d'accords trop longues : AU PLUS 8 ACCORDS PAR LIGNE
 *    (règle Eric 14/09/2026) — les accords en trop passent à la ligne, à la
 *    MÊME indentation, dans l'ordre.
 *
 * Le contenu musical (accords, texte) est préservé à l'identique.
 */
import { isAnnotationWord, isCommentLine } from '../types/chord';

/** Une indentation par niveau d'imbrication. */
const IND = '    ';

/** Nombre MAXIMUM d'accords par ligne (règle Eric 14/09/2026). */
export const MAX_CHORDS_PER_LINE = 8;

/** Un token est-il un ACCORD ? Durée optionnelle « 4: », silence « _ »,
 *  répétition « x8 », basse « /G », qualité quelconque (« m7 », « maj7 »…).
 *  Un MOT de texte ne commence pas par A–G suivi d'une qualité → false.
 *  (Test lexical pur : pas d'appel au parseur, donc pas de console.warn sur
 *  les lignes de texte longues.) */
const CHORD_TOKEN_RE = /^(?:\d+:)?(?:[A-G][#b]?[A-Za-z0-9()+#°ø/-]*|_)$/;

function isChordToken(tok: string): boolean {
  return CHORD_TOKEN_RE.test(tok);
}

/** Recoupe une ligne en lignes d'au plus MAX_CHORDS_PER_LINE accords.
 *  Renvoyée telle quelle si elle est assez courte, si elle porte une balise
 *  (« une ligne avec balise = contenu de section », jamais des accords) ou si
 *  elle contient autre chose que des accords (texte, annotation ponctuelle). */
function wrapChordLine(line: string): string[] {
  if (line.includes('<') || isCommentLine(line)) return [line];
  const tokens = line.split(/\s+/).filter(Boolean);
  if (tokens.length <= MAX_CHORDS_PER_LINE) return [line];
  if (!tokens.every(isChordToken)) return [line];
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i += MAX_CHORDS_PER_LINE) {
    out.push(tokens.slice(i, i + MAX_CHORDS_PER_LINE).join(' '));
  }
  return out;
}

/** Réécrit le champ pour une meilleure lisibilité (contenu des balises décalé). */
export function reorganizeStructure(input: string): string {
  const out: string[] = [];
  /** Pile des balises OUVERTES (nom), dans l'ordre d'ouverture. */
  const open: string[] = [];
  const indent = () => IND.repeat(open.length);

  for (const raw of input.split('\n')) {
    const line = raw.trim();
    if (!line) continue; // lignes vides : re-générées par la structure

    // Balises de la ligne : ouvrantes et fermantes.
    const opens: string[] = [];
    const closes: string[] = [];
    for (const m of line.matchAll(/<(\/?)([^<>]*)>/g)) {
      const rawName = m[2].trim();
      // BALISE AUTO-FERMÉE (`<Couplet/>`, `<DRUMS ONLY/>`) : citation de
      // section ou plage — elle ne s'ouvre PAS dans la pile et ne doit donc
      // JAMAIS recevoir de fermeture ajoutée (sinon « </Couplet/> » — bug
      // signalé par Eric). Le « / » est retiré du nom pour le reste du code.
      const selfClosing = rawName.endsWith('/');
      const name = selfClosing ? rawName.slice(0, -1).trim() : rawName;
      if (!name || selfClosing) continue;
      // BALISE AUTONOME `<TEMPO n>` : le tempo est une VALEUR, pas une plage.
      // Elle ne s'empile jamais, ne reçoit jamais de fermeture et ne doit pas
      // non plus être « refermée » en fin de réorganisation (bug signalé par
      // Eric : un `</TEMPO 140>` apparaissait après la fermeture du style).
      if (/^TEMPO\b/i.test(name)) continue;
      if (m[1] === '/') closes.push(name);
      else opens.push(name);
    }
    // Balises INLINE : ouvrantes ET fermantes du même nom sur la ligne
    // (ex. `<Titre>Ma chanson</Titre>`) → n'entrent pas dans la pile.
    const inline = new Set(opens.filter(n => closes.includes(n)));
    const toOpen = opens.filter(n => !inline.has(n));
    const toClose = closes.filter(n => !inline.has(n));

    // 1) Les FERMETURES explicites dépilent AVANT l'indentation.
    for (const n of toClose) {
      const i = open.lastIndexOf(n);
      if (i >= 0) open.splice(i, 1);
    }
    // 2) Fermeture IMPLICITE : une nouvelle BALISE DE SECTION ferme la section
    //    du sommet (les sections ne s'imbriquent pas entre elles). Les
    //    annotations encadrantes restent ouvertes jusqu'à leur `</…>`.
    if (toOpen.some(n => !isAnnotationWord(n))) {
      while (open.length > 0 && !isAnnotationWord(open[open.length - 1])) open.pop();
    }
    // Séparation VISUELLE : une ligne vide avant un nouveau BLOC de premier
    // niveau (hors imbrication).
    if (open.length === 0 && toOpen.length > 0 && out.length > 0 && out[out.length - 1] !== '') {
      out.push('');
    }
    // 3) La ligne (préservée telle quelle, sauf recoupe > 8 accords) à la
    //    profondeur courante.
    for (const l of wrapChordLine(line)) out.push(`${indent()}${l}`);
    // 4) Les OUVERTURES empilent APRÈS (lignes suivantes plus profondes).
    for (const n of toOpen) open.push(n);
  }

  // Balises jamais fermées → on ajoute la fermeture manquante.
  while (open.length > 0) {
    const name = open.pop() as string;
    out.push(`${indent()}</${name}>`);
  }
  return out.join('\n');
}

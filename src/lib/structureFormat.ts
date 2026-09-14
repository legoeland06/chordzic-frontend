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
 *  - supprime les lignes vides superflues.
 *
 * Le contenu musical (accords, texte) est préservé à l'identique.
 */
import { isAnnotationWord } from '../types/chord';

/** Une indentation par niveau d'imbrication. */
const IND = '    ';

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
    for (const m of line.matchAll(/<(\/?)([^<>]+)>/g)) {
      const name = m[2].trim();
      if (!name) continue;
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
    // 3) La ligne (préservée telle quelle) à la profondeur courante.
    out.push(`${indent()}${line}`);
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

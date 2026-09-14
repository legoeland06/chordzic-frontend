/**
 * CITATIONS DE SECTIONS — écrire `<Couplet/>` (balise auto-fermante) reprend
 * le contenu de la DÉFINITION de ce tag, au lieu de recopier la paire de
 * balises et son contenu à chaque endroit de la grille.
 *
 * Demande Eric (14/09/2026) : « au lieu de copier/coller une paire de balises
 * et son contenu à des endroits de la grille (exemple : une suite de intro,
 * couplet, couplet, refrain, couplet, refrain, refrain) il suffit de citer la
 * balise pour que le moteur prenne en compte les changements dans la grille et
 * répercute ses changements dans l'application. »
 *
 * Formes de citation acceptées (toutes DEUX explicites) :
 *   · `<Couplet/>`               (auto-fermante)
 *   · `<Couplet></Couplet>`      (paire vide SUR LA MÊME LIGNE)
 *
 * ⚠️ Un bloc VIDE multi-lignes (`<Couplet>` … `</Couplet>` sans accord) n'est
 * PAS une citation : c'est une section vide, comme avant. Sinon, vider une
 * section en supprimant ses accords (drag/✕ dans les capsules) la
 * transformerait silencieusement en copie d'une AUTRE section de même tag.
 *
 * La DÉFINITION = la première occurrence du tag contenant au moins un accord.
 * Modifier la définition répercute partout (capsules, lecture, export, PDF)
 * puisque l'expansion a lieu à la LECTURE de la grille. Fonction PURE et
 * IDEMPOTENTE ; aucun changement si aucun tag n'a de définition.
 */

/** Ligne portant au moins un ACCORD (`1:C`, `4:Amx2`, `2:G7/B`, `_`…). */
export function isChordLine(line: string): boolean {
  return /\d+\s*:/.test(line);
}

/** Nom du tag si la ligne est une CITATION explicite, sinon `null`. */
export function citationTagOn(
  line: string,
  isAnnotation: (n: string) => boolean = () => false,
): string | null {
  const selfClosing = /<([^<>/]+?)\s*\/>/.exec(line);
  if (selfClosing && !/\//.test(selfClosing[1])) {
    const name = selfClosing[1].trim();
    if (name && !isAnnotation(name)) return name;
  }
  const inlineEmpty = /<([^<>/]+?)>\s*<\/([^<>]+?)>/.exec(line);
  if (inlineEmpty) {
    const open = inlineEmpty[1].trim();
    const close = inlineEmpty[2].trim();
    if (open && open.toLowerCase() === close.toLowerCase() && !isAnnotation(open)) return open;
  }
  return null;
}

interface OpenTag {
  name: string;
}

/** Balises OUVRANTES de SECTION d'une ligne (les annotations encadrantes
 *  comme `<DRUMS ONLY>` gardent leur sémantique de plage). */
function sectionTagsOn(line: string, isAnnotation: (n: string) => boolean): OpenTag[] {
  const out: OpenTag[] = [];
  const re = /<([^<>/]+?)\s*\/?>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    const name = m[1].trim();
    if (!name || isAnnotation(name)) continue;
    out.push({ name });
  }
  return out;
}

/** La ligne FERME-t-elle le tag donné (`</Tag>`) ? */
function closesTag(line: string, tag: string): boolean {
  const re = /<\/([^<>]+)>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    if (m[1].trim().toLowerCase() === tag.toLowerCase()) return true;
  }
  return false;
}

interface Block {
  tag: string;
  contentStart: number;
  contentEnd: number;
  endLine: number;
}

/** Blocs de sections : fermeture explicite `</Tag>` ou implicite à la balise
 *  ouvrante de section suivante (même règle que `reorganizeStructure`). */
function scanBlocks(lines: string[], isAnnotation: (n: string) => boolean): Block[] {
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const tags = sectionTagsOn(lines[i], isAnnotation);
    if (tags.length === 0) {
      i++;
      continue;
    }
    const name = tags[0].name;
    let j = i + 1;
    let contentEnd = lines.length;
    let endLine = lines.length - 1;
    while (j < lines.length) {
      if (closesTag(lines[j], name)) {
        contentEnd = j;
        endLine = j;
        break;
      }
      if (sectionTagsOn(lines[j], isAnnotation).length > 0) {
        contentEnd = j; // fermeture IMPLICITE : la section suivante commence
        endLine = j - 1;
        break;
      }
      j++;
    }
    blocks.push({ tag: name, contentStart: i + 1, contentEnd, endLine });
    i = endLine + 1;
  }
  return blocks;
}

/** Contenu de la DÉFINITION de chaque tag : première occurrence contenant au
 *  moins un accord. Exporté pour les tests et l'aide. */
export function sectionDefinitions(
  text: string,
  isAnnotation: (n: string) => boolean = () => false,
): Map<string, string[]> {
  const lines = text.split('\n');
  const defs = new Map<string, string[]>();
  for (const b of scanBlocks(lines, isAnnotation)) {
    const key = b.tag.toLowerCase();
    if (defs.has(key)) continue;
    const content = lines.slice(b.contentStart, b.contentEnd);
    if (content.some(isChordLine)) defs.set(key, content);
  }
  return defs;
}

/**
 * Développe les CITATIONS de sections : chaque ligne `<Tag/>` (ou
 * `<Tag></Tag>`) est remplacée par la section complète `<Tag>` … `</Tag>`
 * reprenant la définition. Texte renvoyé INCHANGÉ si une citation n'a pas de
 * définition (aucun risque sur les grilles existantes).
 */
export function expandSectionCitations(
  text: string,
  isAnnotation: (n: string) => boolean = () => false,
): string {
  if (!text || !text.includes('/>') && !/<\/[^<>]+>/.test(text)) return text;
  const lines = text.split('\n');
  const defs = sectionDefinitions(text, isAnnotation);
  if (defs.size === 0) return text;

  const out: string[] = [];
  let changed = false;
  for (const line of lines) {
    const tag = citationTagOn(line, isAnnotation);
    const def = tag ? defs.get(tag.toLowerCase()) : undefined;
    if (!tag || !def) {
      out.push(line);
      continue;
    }
    const indent = /^\s*/.exec(line)?.[0] ?? '';
    out.push(`${indent}<${tag}>`, ...def, `${indent}</${tag}>`);
    changed = true;
  }
  return changed ? out.join('\n') : text;
}

/** Signature du contenu d'une section (lignes significatives, ordre compris). */
function contentSignature(lines: string[]): string {
  return lines.map(l => l.trim()).filter(l => l !== '').join('\u0001');
}

/**
 * Rétablit les CITATIONS après une réécriture du champ : une section dont le
 * contenu est IDENTIQUE à celui d'une section précédente de même tag est
 * remplacée par `<Tag/>`. C'est l'inverse de `expandSectionCitations` (utilisé
 * après un drag/✕ dans les capsules, qui réécrit la grille en clair).
 * Ne touche à rien si aucune section n'est dupliquée.
 */
export function collapseDuplicateSections(
  text: string,
  isAnnotation: (n: string) => boolean = () => false,
): string {
  const lines = text.split('\n');
  const blocks = scanBlocks(lines, isAnnotation);
  const seen = new Map<string, string>(); // tag → signature
  const out: string[] = [];
  let i = 0;
  let changed = false;
  for (const b of blocks) {
    // Lignes avant ce bloc (hors blocs) : recopiées telles quelles.
    while (i < b.contentStart - 1 && i < lines.length) out.push(lines[i++]);
    const content = lines.slice(b.contentStart, b.contentEnd);
    if (!content.some(isChordLine)) {
      // Bloc vide / balise inline : inchangé.
      while (i <= b.endLine && i < lines.length) out.push(lines[i++]);
      continue;
    }
    const key = b.tag.toLowerCase();
    const sig = contentSignature(content);
    if (seen.get(key) === sig) {
      // Contenu déjà vu pour ce tag → CITATION.
      out.push(`<${b.tag}/>`);
      changed = true;
    } else {
      seen.set(key, sig);
      while (i <= b.endLine && i < lines.length) out.push(lines[i++]);
    }
    i = b.endLine + 1;
  }
  while (i < lines.length) out.push(lines[i++]);
  return changed ? out.join('\n') : text;
}

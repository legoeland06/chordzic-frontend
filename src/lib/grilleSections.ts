/**
 * grilleSections — couleurs des rubriques de structure de la grille
 * (<Intro>, <Couplet>, <Refrain>, <Pont>…).
 *
 * Module LÉGER (aucune dépendance lourde) : partagé entre grillePdf (PDF) et
 * ChordGrid (capsules du mode Live) sans tirer jsPDF dans le bundle Live.
 */

/** Couleur de RUBRIQUE par type de section (demande Eric : les couplets,
 *  refrains et intros doivent se distinguer pour une meilleure lecture).
 *  Teintes foncées, lisibles sur blanc, harmonieuses entre elles. */
export const SECTION_COLORS: Record<string, [number, number, number]> = {
  Intro: [37, 63, 140],      // bleu nuit
  Couplet: [20, 83, 45],     // vert forêt
  Refrain: [107, 33, 168],   // violet prune
  Pont: [176, 88, 14],       // orange brûlé
  Lyrics: [13, 95, 100],     // bleu pétrole
};

/** Couleur d'une section connue, sinon la couleur par défaut (bleu nuit). */
export function sectionColor(tag: string | null): [number, number, number] {
  return (tag && SECTION_COLORS[tag]) || [37, 63, 140];
}

/** Couleur RGB CSS « rgb(r,g,b) » d'une section (fond de badge, bordures…). */
export function sectionRgb(tag: string | null, alpha = 1): string {
  const [r, g, b] = sectionColor(tag);
  return `rgba(${r},${g},${b},${alpha})`;
}

/** Version éclaircie d'une couleur (texte/bordure sur fond sombre). */
export function lightenSection(tag: string | null, t: number): [number, number, number] {
  const c = sectionColor(tag);
  return [
    Math.round(c[0] + (255 - c[0]) * t),
    Math.round(c[1] + (255 - c[1]) * t),
    Math.round(c[2] + (255 - c[2]) * t),
  ];
}

/** Couleur TEXTE d'une section sur fond sombre (mode Live) : la teinte de
 *  rubrique éclaircie à ~65 % — les accords d'un même tag partagent cette
 *  couleur (demande Eric 08/09 : « les accords suivent la couleur de la
 *  balise »). Lisible, tout en gardant l'identité de la rubrique. */
export function sectionTextRgb(tag: string | null): string {
  const [r, g, b] = lightenSection(tag, 0.65);
  return `rgb(${r},${g},${b})`;
}

/** Couleur de BORDURE d'une section sur fond sombre (mode Live) : teinte
 *  éclaircie à ~40 %, légèrement translucide. */
export function sectionBorderRgb(tag: string | null, alpha = 0.55): string {
  const [r, g, b] = lightenSection(tag, 0.4);
  return `rgba(${r},${g},${b},${alpha})`;
}

/** Libellé d'en-tête de groupe pour l'affichage (ex. « Couplet »), avec un
 *  numéro d'occurrence quand le même tag revient en blocs séparés. */
export function sectionLabel(tag: string, occurrence: number): string {
  return occurrence > 1 ? `${tag} ${occurrence}` : tag;
}

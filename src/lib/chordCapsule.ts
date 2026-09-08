/**
 * chordCapsule — helpers d'affichage des capsules d'accords du mode Live
 * (ChordGrid) : taille de police du chiffrage garantie de TENIR dans la
 * capsule (règle Eric 08/09 : « rien ne doit déborder ») + durée compacte.
 * Fonctions pures, testées dans chordCapsule.test.ts.
 */

/** Largeur intérieure utile d'une capsule (px). Une capsule carrée de 64 px
 *  avec padding 6 px de chaque côté. Le chiffrage (police mono, avance
 *  ≈ 0.60 em/caractère) ne doit jamais dépasser cette largeur. */
export const CAPSULE_SIZE_PX = 64;
export const CAPSULE_INNER_W = CAPSULE_SIZE_PX - 2 * 6;

/** Largeur ESTIMÉE d'un texte mono à une taille donnée (avance moyenne d'un
 *  caractère ≈ 0.60 em pour les polices mono web usuelles). */
export function monoTextWidth(text: string, px: number): number {
  return text.length * 0.6 * px;
}

/** Taille de police (px) du chiffrage selon sa longueur : plus le chiffrage
 *  est long, plus la police est petite — la largeur estimée reste ≤
 *  CAPSULE_INNER_W pour les chiffrages jusqu'à 10 caractères (1 ligne).
 *  Au-delà, ChordGrid réduit encore la police et autorise 2 lignes
 *  (word-break) — jamais de débordement. */
export function capsuleChordFontPx(chiffrage: string): number {
  const n = chiffrage.length;
  if (n <= 3) return 15;
  if (n <= 5) return 12.5;
  if (n <= 7) return 10.5;
  if (n <= 10) return 8.5;
  return 7.5;
}

/** Vrai si le chiffrage tient sur UNE ligne dans la capsule (largeur estimée
 *  ≤ largeur intérieure). Les très longs chiffrages (> 10 caractères) sont
 *  gérés sur 2 lignes par le composant. */
export function capsuleFitsOneLine(chiffrage: string): boolean {
  const px = capsuleChordFontPx(chiffrage);
  return monoTextWidth(chiffrage, px) <= CAPSULE_INNER_W;
}

/** Durée compacte d'une capsule, en TEMPS réels (une noire = 1 temps dans
 *  une mesure à 4 temps ; time est le diviseur : 1 = ronde 4 t, 2 = blanche
 *  2 t, 4 = noire 1 t, 8 = croche ½ t…). Ex. « 1 t », « ½ t », « 1 ⅓ t ».
 *  Le libellé complet (durationLabel : « noire », « croche »…) est fourni
 *  via l'attribut title de la capsule. */
export function compactDuration(time: number): string {
  const beats = 4 / time;
  if (Number.isInteger(beats)) return `${beats} t`;
  const whole = Math.floor(beats);
  // Fractions usuelles — recherche TOLÉRANTE : 4/3 - 1 ≠ 1/3 exactement en
  // flottant (0.33333333333333326), la clé directe raterait le lookup.
  const specials: Array<[number, string]> = [
    [0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'],
    [0.75, '¾'], [1 / 6, '⅙'], [5 / 6, '⅚'], [1 / 8, '⅛'],
  ];
  const frac = beats - whole;
  const hit = specials.find(([v]) => Math.abs(v - frac) < 1e-9);
  if (hit) return `${whole > 0 ? `${whole} ` : ''}${hit[1]} t`;
  const rounded = Math.round(beats * 100) / 100;
  return `${rounded} t`;
}

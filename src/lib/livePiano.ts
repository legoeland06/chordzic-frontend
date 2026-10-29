/**
 * Piano Live — portage du rendu de `rusty-chord/src/outils.rs` (app Yew,
 * module `ui`) en TypeScript pur.
 *
 * Le rendu original génère une liste de touches `<li class="…">` avec un
 * ordre graphique fixe par octave (12 entrées : `white e`, `black cs`, …)
 * et la note MIDI d'une touche vaut `35 + index + 12 × octave` (octave 0 =
 * C2). Le style des touches (dégradés, ombres, coins) vient de son
 * style.css.
 *
 * ⚠️ Alignement sur le clavier réel (feedback Eric 19/08) : le piano doit
 * couvrir l'étendue du Roland (88 touches : A0 → C8, MIDI 21 → 108) et non
 * pas C2 → B8 — sinon le dessin est amputé d'une octave à gauche et a une
 * excroissance inutile à droite. La plage est donc paramétrable
 * (pitchMin/pitchMax) avec pour défaut l'étendue piano standard.
 *
 * Cette logique est extraite ici pour être testable sans DOM ; le composant
 * React (LivePiano.tsx) ne fait que la mettre en forme.
 */

export interface PianoKeyDef {
  /** Classes CSS de la touche (ex. "white e", "black cs") — ordre d'affichage. */
  cls: string;
  /** Touche noire ? */
  isBlack: boolean;
  /** Nom de la note (ex. "C", "C#"). */
  name: string;
}

/**
 * Ordre EXACT de `ARRAY_OF_GRAPH_NOTES` de outils.rs, conservé à
 * l'identique. Malgré les noms de classes (e, cs, d, ds, c, b, as, a,
 * gs, g, fs, f — héritage du codepen d'origine), l'ordre correspond à un
 * clavier normal : C, C#, D, D#, E, F, F#, G, G#, A, A#, B — soit
 * exactement `pitch % 12` (0 = C … 11 = B).
 */
export const GRAPH_KEYS: readonly PianoKeyDef[] = [
  { cls: 'white e', isBlack: false, name: 'C' },
  { cls: 'black cs', isBlack: true, name: 'C#' },
  { cls: 'white d', isBlack: false, name: 'D' },
  { cls: 'black ds', isBlack: true, name: 'D#' },
  { cls: 'white c', isBlack: false, name: 'E' },
  { cls: 'white b', isBlack: false, name: 'F' },
  { cls: 'black as', isBlack: true, name: 'F#' },
  { cls: 'white a', isBlack: false, name: 'G' },
  { cls: 'black gs', isBlack: true, name: 'G#' },
  { cls: 'white g', isBlack: false, name: 'A' },
  { cls: 'black fs', isBlack: true, name: 'A#' },
  { cls: 'white f', isBlack: false, name: 'B' },
];

/**
 * Étendue par défaut : clavier piano 88 touches (A0 → C8, MIDI 21 → 108) —
 * celle des Roland « Digital Piano » (FP/RD…). Le dessin couvre alors
 * exactement les notes accessibles sur le clavier.
 */
export const LIVE_PIANO_MIN_PITCH = 21; // A0
export const LIVE_PIANO_MAX_PITCH = 108; // C8

export interface LivePianoKey extends PianoKeyDef {
  /** Note MIDI de la touche. */
  pitch: number;
  /** Octave MIDI standard (60 = C4). */
  octave: number;
  /** Nom complet note + octave (ex. "C4"). */
  noteName: string;
}

/** Chromatic (0-11) d'un pitch, ou -1 hors de la plage [min, max]. */
export function chromaticOf(pitch: number): number {
  const c = ((pitch % 12) + 12) % 12;
  return c;
}

/**
 * Construit les touches du piano sur la plage [pitchMin, pitchMax]
 * (défaut : A0 → C8 = 88 touches, l'étendue d'un Roland 88 notes).
 * Une touche noire suit sa blanche dans le flux (marge -1em du CSS).
 */
export function buildPianoKeys(
  pitchMin = LIVE_PIANO_MIN_PITCH,
  pitchMax = LIVE_PIANO_MAX_PITCH,
): LivePianoKey[] {
  const keys: LivePianoKey[] = [];
  for (let p = pitchMin; p <= pitchMax; p++) {
    const def = GRAPH_KEYS[chromaticOf(p)];
    const octave = Math.floor(p / 12) - 1;
    keys.push({
      ...def,
      pitch: p,
      octave,
      noteName: `${def.name}${octave}`,
    });
  }
  return keys;
}

/**
 * Note MIDI → index dans GRAPH_KEYS (0..11), ou -1 si la note est hors de
 * la plage du piano.
 */
export function pitchToGraphIndex(
  pitch: number,
  pitchMin = LIVE_PIANO_MIN_PITCH,
  pitchMax = LIVE_PIANO_MAX_PITCH,
): number {
  if (pitch < pitchMin || pitch > pitchMax) return -1;
  return chromaticOf(pitch);
}

/**
 * Largeur du piano en em (pour le fit scale).
 *
 * Chaque touche avance le flux de `width − |margin-left|` (la marge
 * négative tire la touche vers la gauche) :
 * - noire (2em, marge -1em)            → 1em
 * - blanche C/F (4em, sans marge)      → 4em
 * - blanche D/E/G/A/B (4em, marge -1em → 3em — règle `.a,.g,.f,.d,.c`)
 * La PREMIÈRE touche fait toujours sa largeur pleine (règle CSS
 * `li:first-child { margin-left: 0 }` — sinon elle déborderait du cadre).
 * Vérifié sur A0→C8 : 4+1+3 + 7×28 + 4 = 208em ; C1→C8 : 7×28+4 = 200em.
 */
export function pianoWidthEm(
  pitchMin = LIVE_PIANO_MIN_PITCH,
  pitchMax = LIVE_PIANO_MAX_PITCH,
): number {
  let w = 0;
  for (let p = pitchMin; p <= pitchMax; p++) {
    const def = GRAPH_KEYS[chromaticOf(p)];
    if (p === pitchMin) {
      w += def.isBlack ? 2 : 4; // 1re touche : largeur pleine, sans marge
    } else if (def.isBlack) {
      w += 1;
    } else if (def.cls === 'white e' || def.cls === 'white b') {
      w += 4; // C et F : pas de marge
    } else {
      w += 3; // D, E, G, A, B : marge -1em
    }
  }
  return w;
}

/**
 * Ensemble des pitchs actifs bornés à la plage du piano.
 * (Les notes hors plage — pédales, percussions, CC… — n'illuminent rien.)
 */
export function activePitchSet(
  activePitches: number[],
  pitchMin = LIVE_PIANO_MIN_PITCH,
  pitchMax = LIVE_PIANO_MAX_PITCH,
): Set<number> {
  return new Set(
    activePitches.filter(
      p => Number.isInteger(p) && p >= pitchMin && p <= pitchMax,
    ),
  );
}

/** Bornes de l'échelle (font-size en px) : lisibilité min, confort max. */
export const PIANO_SCALE_MIN = 3;
export const PIANO_SCALE_MAX = 14;

/**
 * Échelle (font-size en px) pour que le piano (largeur `totalEm` em,
 * cf. pianoWidthEm) tienne dans `containerWidth` pixels (+ 2px bordures).
 * Bornée par PIANO_SCALE_MIN/MAX (au-delà, le piano déborde légèrement —
 * l'overflow-x-auto du conteneur prend le relais).
 */
export function computePianoFontSize(
  containerWidth: number,
  totalEm: number,
): number {
  const raw = (containerWidth - 2) / totalEm;
  return Math.min(Math.max(raw, PIANO_SCALE_MIN), PIANO_SCALE_MAX);
}
/** Un hex `#rgb` / `#rrggbb` -> triplet RGB, ou null s'il n'est pas un hex. */
function parseHex(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const raw = m[1];
  const full = raw.length === 3 ? raw.split('').map(c => c + c).join('') : raw;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

/** Triplet RGB -> hex `#rrggbb`. */
function toHex(rgb: readonly number[]): string {
  const h2 = (v: number) => Math.round(Math.min(Math.max(v, 0), 255)).toString(16).padStart(2, '0');
  return `#${h2(rgb[0])}${h2(rgb[1])}${h2(rgb[2])}`;
}

/**
 * Éclaircit une couleur hexadécimale vers le blanc — sert de 2e arrêt du
 * dégradé d'une touche allumée (`--pp-on2`), pour retrouver le rendu
 * d'origine (haut plus sombre, bas plus clair) quelle que soit la couleur
 * de la piste.
 *
 * `ratio` 0 = couleur inchangée, 1 = blanc. Une valeur qui n'est pas un hex
 * (`#rgb` ou `#rrggbb`) est renvoyée telle quelle : une couleur CSS nommée
 * (`red`, `currentColor`…) traverse la fonction sans être abîmée.
 */
export function lightenHex(hex: string, ratio = 0.55): string {
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  const k = Math.min(Math.max(ratio, 0), 1);
  return toHex(rgb.map(v => v + (255 - v) * k));
}

/**
 * Mélange de PLUSIEURS couleurs de piste pour une touche commune — règle
 * Eric du 29/10/2026 : « les notes communes mélangent leur couleur avec un
 * jeu de transparence ».
 *
 * Superposition à transparence ÉGALE : chaque couleur pèse 1/n, ce qui est
 * exactement le résultat d'un empilement de n calques en `rgba(c, 1/n)` sur
 * un fond neutre. Exemple : `['#f87171', '#26d3ff']` (rouge + cyan à parts
 * égales) -> `#8fa2b8`.
 *
 * - 1 seule couleur -> renvoyée inchangée (aucun arrondi inutile) ;
 * - les valeurs non hexadécimales sont ignorées ; si AUCUNE n'est un hex,
 *   la première est renvoyée telle quelle (le navigateur tranchera).
 */
export function blendColors(colors: readonly string[]): string {
  if (colors.length === 0) return '';
  if (colors.length === 1) return colors[0];
  const rgb = colors.map(parseHex).filter((v): v is [number, number, number] => v !== null);
  if (rgb.length === 0) return colors[0];
  if (rgb.length === 1) return toHex(rgb[0]);
  const sum = rgb.reduce((acc, c) => [acc[0] + c[0], acc[1] + c[1], acc[2] + c[2]], [0, 0, 0]);
  return toHex(sum.map(v => v / rgb.length));
}

/**
 * Couleur hex -> `rgba(r, g, b, a)` — sert au CALQUE de transparence d'une
 * touche jouée par plusieurs pistes (la 2e couleur est posée par-dessus le
 * mélange, en diagonale, pour que les deux teintes restent perceptibles).
 * Une valeur non hexadécimale est renvoyée inchangée.
 */
export function withAlpha(hex: string, alpha: number): string {
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  const a = Math.min(Math.max(alpha, 0), 1);
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a})`;
}

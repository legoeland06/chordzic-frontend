/**
 * drumPatterns — moteur de génération de patterns batterie.
 *
 * Une mesure = 16 doubles-croches. Trois clés : K (kick), L (main gauche),
 * R (main droite).
 *
 * Règles validées (20/11/2026) :
 *  - patterns de base : paradiddle, double stroke, single stroke ;
 *  - variantes : rotation, miroir (L↔R), troncature (via les blocs) ;
 *  - le K REMPLACE un L ou un R ;
 *  - K sur tous les slots admissibles, avec « pas trois K consécutifs » ;
 *  - la mesure est partitionnée en blocs CONTIGUS de tailles ∈ {3,4,5,6,8}.
 */

export type Hand = 'L' | 'R';
export type Token = 'L' | 'R' | 'K';
export type BaseName = 'paradiddle' | 'doublestroke' | 'singlestroke';

export const SLOTS = 16;
export const BLOCK_SIZES = [3, 4, 5, 6, 8] as const;

const BASES: Record<BaseName, Hand[]> = {
  paradiddle: 'RLRRLRLLRLRRLRLL'.split('') as Hand[],
  doublestroke: 'RRLLRRLLRRLLRRLL'.split('') as Hand[],
  singlestroke: 'RLRLRLRLRLRLRLRL'.split('') as Hand[],
};

export interface DrumCombo {
  base: BaseName;
  rotation: number;
  mirrored: boolean;
  /** 16 tokens : L/R de la main, ou K si remplacé. */
  tokens: Token[];
  /** Longueurs des blocs contigus (somme = 16). */
  blocks: number[];
  kicks: number;
}

export type Spread = 'even' | 'downbeats' | 'clustered';

/** Réglages du KICK, indépendants : K isolés et KK, chacun avec sa
 *  fréquence (nombre d'occurrences dans la mesure) et sa distribution. */
export interface KickParams {
  /** Nombre de K ISOLÉS (non adjacents à un autre K). */
  singles: number;
  singlesSpread: Spread;
  /** Nombre de PAIRES KK. */
  doubles: number;
  doublesSpread: Spread;
}

export interface GenOptions {
  bases?: BaseName[];
  rotations?: number[];          // défaut 0..15
  mirrored?: boolean[];          // défaut [false, true]
  blockSizes?: number[];         // défaut [3,4,5,6,8]
  minKicks?: number;             // défaut 1
  maxKicks?: number;             // défaut 6
  cap?: number;                  // défaut 200
  /** Réglages K/KK (fréquence + distribution). Prioritaire sur maxKicks. */
  kick?: KickParams;
}

/** Rotation d'un pattern (décalage circulaire). */
export function rotate<T>(arr: T[], n: number): T[] {
  const s = ((n % arr.length) + arr.length) % arr.length;
  return [...arr.slice(s), ...arr.slice(0, s)];
}

/** Miroir L↔R. */
export function mirror(arr: Hand[]): Hand[] {
  return arr.map(h => (h === 'L' ? 'R' : 'L'));
}

/** Toutes les partitions de `total` en blocs contigus de tailles autorisées. */
export function partitions(total: number, sizes: number[]): number[][] {
  const allowed = [...new Set(sizes)].filter(s => s > 0 && s <= total).sort((a, b) => a - b);
  const out: number[][] = [];
  const walk = (rest: number, acc: number[]) => {
    if (rest === 0) { out.push([...acc]); return; }
    for (const s of allowed) {
      if (s <= rest) walk(rest - s, [...acc, s]);
    }
  };
  walk(total, []);
  return out;
}

/** Vrai si trois K (ou plus) se suivent. */
export function hasThreeConsecutiveK(tokens: Token[]): boolean {
  let run = 0;
  for (const t of tokens) {
    run = t === 'K' ? run + 1 : 0;
    if (run >= 3) return true;
  }
  return false;
}

/** Positions de K admissibles : combinaisons de taille min..max, sans 3 K de suite. */
function kickCombos(maxKicks: number, minKicks: number): number[][] {
  const out: number[][] = [];
  const pick = (start: number, acc: number[]) => {
    if (acc.length >= minKicks) out.push([...acc]);
    if (acc.length === maxKicks) return;
    for (let i = start; i < SLOTS; i++) {
      // « pas trois K consécutifs » : refuser si les deux précédents sont
      // déjà i-2 et i-1.
      if (acc.length >= 2 && acc[acc.length - 1] === i - 1 && acc[acc.length - 2] === i - 2) continue;
      pick(i + 1, [...acc, i]);
    }
  };
  pick(0, []);
  return out;
}

/** Ordre de préférence des positions pour chaque distribution. */
function orderedSlots(spread: Spread): number[] {
  const all = Array.from({ length: SLOTS }, (_, i) => i);
  if (spread === 'downbeats') {
    // temps forts d'abord (1 et 3), puis 2 et 4, puis contretemps
    const rank = (i: number) => (i % 4 === 0 ? 0 : i % 2 === 0 ? 1 : 2);
    return all.sort((a, b) => rank(a) - rank(b) || a - b);
  }
  if (spread === 'clustered') {
    // on privilégie la proximité : ordre croissant, les paires se collent
    return all;
  }
  // 'even' : positions régulièrement espacées
  const step = SLOTS / Math.max(1, all.length);
  return all.sort((a, b) => (a % Math.round(step)) - (b % Math.round(step)) || a - b);
}

/** Positions de KICK (K isolés + KK) pour une mesure de 16 slots.
 *  Garantit : pas de chevauchement, pas trois K consécutifs. */
export function placeKicks(p: KickParams): number[] {
  const used = new Set<number>();
  const out: number[] = [];

  // PAIRES KK d'abord (elles contraignent le reste)
  const pairStarts = orderedSlots(p.doublesSpread).filter(i => i < SLOTS - 1);
  let placedPairs = 0;
  for (const i of pairStarts) {
    if (placedPairs >= p.doubles) break;
    if (used.has(i) || used.has(i + 1)) continue;
    // pas trois K consécutifs : refuser si i-1 ou i+2 déjà pris
    if (used.has(i - 1) || used.has(i + 2)) continue;
    used.add(i); used.add(i + 1);
    out.push(i, i + 1);
    placedPairs++;
  }

  // K ISOLÉS ensuite, jamais adjacents à un K existant
  const singles = orderedSlots(p.singlesSpread);
  let placedSingles = 0;
  for (const i of singles) {
    if (placedSingles >= p.singles) break;
    if (used.has(i) || used.has(i - 1) || used.has(i + 1)) continue;
    used.add(i);
    out.push(i);
    placedSingles++;
  }
  return out.sort((a, b) => a - b);
}

/** Génère les combinaisons, plafonnées et dédupliquées. */
export function generateCombos(opts: GenOptions = {}): DrumCombo[] {
  const bases = opts.bases ?? (Object.keys(BASES) as BaseName[]);
  const rotations = opts.rotations ?? Array.from({ length: SLOTS }, (_, i) => i);
  const mirrored = opts.mirrored ?? [false, true];
  const sizes = opts.blockSizes ?? [...BLOCK_SIZES];
  const minKicks = Math.max(1, opts.minKicks ?? 1);
  const maxKicks = Math.max(minKicks, opts.maxKicks ?? 6);
  const cap = Math.max(1, opts.cap ?? 200);

  const parts = partitions(SLOTS, sizes);
  // RICHES D'ABORD : on trie par nombre de kicks DÉCROISSANT, sinon le
  // plafond coupait après les combinaisons à 1-2 kicks (génération « timide »).
  const kicks = opts.kick
    ? [placeKicks(opts.kick)]
    : kickCombos(maxKicks, minKicks)
    .sort((a, b) => (b.length - a.length) || (a[0] - b[0]) || (a[1] ?? 0) - (b[1] ?? 0));
  const seen = new Set<string>();
  const out: DrumCombo[] = [];

  outer:
  for (const base of bases) {
    for (const rot of rotations) {
      for (const mir of mirrored) {
        let hands = rotate(BASES[base], rot);
        if (mir) hands = mirror(hands);
        for (const part of parts) {
          for (const ks of kicks) {
            const tokens = hands.map(h => h as Token);
            for (const k of ks) tokens[k] = 'K';
            if (hasThreeConsecutiveK(tokens)) continue;
            const key = `${tokens.join('')}|${part.join(',')}`;
            if (seen.has(key)) continue;
            seen.add(key);
            out.push({ base, rotation: rot, mirrored: mir, tokens, blocks: part, kicks: ks.length });
            if (out.length >= cap) break outer;
          }
        }
      }
    }
  }
  return out;
}

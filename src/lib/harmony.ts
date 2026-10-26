/**
 * harmony — ASSISTANT D'HARMONIE (chantier Eric 15/09/2026).
 *
 * « propose les accords suivants probables (analyse de tonalité) — tu poses un C,
 * il suggère Am/F/G ».
 *
 * Tout est calculé LOCALEMENT (fonctions pures, aucun appel serveur) :
 *  1. `detectKey` — tonalité probable (tonique + majeur/mineur) à partir des
 *     accords de la grille : histogramme des classes de hauteur pondéré par la
 *     DURÉE de chaque accord (la fondamentale pèse double), comparé aux 24
 *     gammes diatoniques, avec bonus de dominante et de sous-dominante ;
 *  2. `diatonicChords` — les accords diatoniques de la tonalité (degrés +
 *     qualités) ;
 *  3. `suggestNext` — les suites PROBABLES après le dernier accord, pondérées
 *     par une table de transitions entre degrés (I→IV/V/vi, V→I/vi, ii→V…)
 *     et par des emprunts courants (bVII majeur, sous-dominante mineure).
 *
 * L'appelant insère le label proposé dans la grille (« Am », « G7 »…) : les
 * mêmes conventions de nommage que la saisie d'accords.
 */
import type { ChordData } from '../types/chord';

export type Mode = 'majeur' | 'mineur';

/** Noms absolus, selon les altérations de la tonalité (bémols par défaut). */
const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

const BASE_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Tonalités à DIÈSES (armure) : G D A E B F# majeur + relatifs mineurs. */
const SHARP_MAJORS = [7, 2, 9, 4, 11, 6];

const SCALE_MAJ = [0, 2, 4, 5, 7, 9, 11];
const SCALE_MIN = [0, 2, 3, 5, 7, 8, 10];

/** Classe de hauteur (0-11) d'un nom de note : « Bb » → 10, « F# » → 6. */
export function pitchClassOf(name: string): number | null {
  const m = /^([A-Ga-g])([#b]?)/.exec((name ?? '').trim());
  if (!m) return null;
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return (((BASE_PC[m[1].toUpperCase()] + acc) % 12) + 12) % 12;
}

/** Tonalité écrite avec des dièses ? (G, D, A, E, B, F# + mineurs relatifs) */
export function keyUsesSharps(tonicPc: number, mode: Mode): boolean {
  const pcs = mode === 'majeur' ? SHARP_MAJORS : SHARP_MAJORS.map(pc => (pc + 9) % 12);
  return pcs.includes(((tonicPc % 12) + 12) % 12);
}

/** Nom de note d'une classe de hauteur (altérations selon la tonalité). */
export function noteNameFor(pc: number, useSharps: boolean): string {
  return (useSharps ? SHARP_NAMES : FLAT_NAMES)[((pc % 12) + 12) % 12];
}

export interface KeyGuess {
  tonicPc: number;
  mode: Mode;
  /** Libellé lisible : « C majeur », « F mineur ». */
  label: string;
  /** 0..1 — sert à afficher « tonalité incertaine » sous le seuil. */
  confidence: number;
  useSharps: boolean;
}

/** Un accord diatonique de la tonalité (degré + qualité + raison). */
export interface DegreeChord {
  /** Demi-tons depuis la tonique (0-11). */
  semitone: number;
  /** Qualité ajoutée au nom de la fondamentale : '', 'm', '7', 'dim'… */
  quality: string;
  /** Degré affiché : « I », « vi », « ii° », « bVII »… */
  degree: string;
  /** Raison courte (affichée en infobulle). */
  why: string;
  /** Poids harmonique de base du degré. */
  base: number;
}

/** Degrés d'une tonalité MAJEURE (triades + dominante 7). */
export const DEGREES_MAJOR: DegreeChord[] = [
  { semitone: 0, quality: '', degree: 'I', why: 'tonique — résolution', base: 1.0 },
  { semitone: 2, quality: 'm', degree: 'ii', why: 'prépare la dominante (ii–V)', base: 0.8 },
  { semitone: 4, quality: 'm', degree: 'iii', why: 'médiante (couleur)', base: 0.4 },
  { semitone: 5, quality: '', degree: 'IV', why: 'sous-dominante', base: 0.9 },
  { semitone: 7, quality: '7', degree: 'V', why: 'dominante — cadence', base: 1.0 },
  { semitone: 9, quality: 'm', degree: 'vi', why: 'relatif mineur', base: 0.9 },
  { semitone: 11, quality: 'dim', degree: 'vii°', why: 'sensible (dominante sans fondamentale)', base: 0.4 },
];

/** Degrés d'une tonalité MINEURE (v et V : éolien + mineur harmonique). */
export const DEGREES_MINOR: DegreeChord[] = [
  { semitone: 0, quality: 'm', degree: 'i', why: 'tonique mineure', base: 1.0 },
  { semitone: 2, quality: 'dim', degree: 'ii°', why: 'prépare la dominante', base: 0.5 },
  { semitone: 3, quality: '', degree: 'III', why: 'relatif majeur', base: 0.8 },
  { semitone: 5, quality: 'm', degree: 'iv', why: 'sous-dominante mineure', base: 0.9 },
  { semitone: 7, quality: '7', degree: 'V', why: 'dominante (mineur harmonique)', base: 1.0 },
  { semitone: 8, quality: '', degree: 'VI', why: 'sous-dominante relative', base: 0.8 },
  { semitone: 10, quality: '', degree: 'VII', why: 'emprunt au mode éolien', base: 0.7 },
];

/** Emprunts proposés en majeur (couleurs très utilisées). */
const BORROWED_MAJOR: DegreeChord[] = [
  { semitone: 10, quality: '', degree: 'bVII', why: 'emprunt au mode mineur', base: 0.5 },
  { semitone: 5, quality: 'm', degree: 'iv', why: 'sous-dominante mineure (emprunt)', base: 0.45 },
];

/** Transitions entre degrés — poids de l'enchaînement (majeur). */
const NEXT_MAJOR: Record<string, Record<string, number>> = {
  I: { IV: 1.0, V: 1.0, vi: 1.0, ii: 0.7, iii: 0.3, 'vii°': 0.2 },
  ii: { V: 1.2, 'vii°': 0.3, I: 0.2 },
  iii: { vi: 0.8, IV: 0.6, ii: 0.3 },
  IV: { V: 1.1, I: 0.9, ii: 0.5, vi: 0.4 },
  V: { I: 1.4, vi: 0.8, IV: 0.3 },
  vi: { ii: 0.9, IV: 0.8, V: 0.6, I: 0.3 },
  'vii°': { I: 1.2, iii: 0.3 },
};

/** Transitions entre degrés — poids de l'enchaînement (mineur). */
const NEXT_MINOR: Record<string, Record<string, number>> = {
  i: { iv: 1.0, V: 1.0, VI: 0.8, VII: 0.8, 'ii°': 0.5 },
  'ii°': { V: 1.2, i: 0.2 },
  III: { VI: 0.8, iv: 0.6, VII: 0.5 },
  iv: { V: 1.0, i: 0.8, VII: 0.5, VI: 0.4 },
  V: { i: 1.4, VI: 0.8, VII: 0.3 },
  VI: { iv: 0.9, VII: 0.8, V: 0.5, i: 0.3 },
  VII: { i: 1.1, III: 0.7, VI: 0.4 },
};

/**
 * Tonalité probable d'une suite d'accords. `null` si aucun accord exploitable.
 * Les accords sont pondérés par leur DURÉE ; les notes hors gamme pénalisent.
 */
export function detectKey(chords: ChordData[]): KeyGuess | null {
  const usable = (chords ?? []).filter(c => c && pitchClassOf(c.name) !== null);
  if (usable.length === 0) return null;

  const hist = new Array<number>(12).fill(0);
  for (const c of usable) {
    const w = Number.isFinite(c.time) && c.time > 0 ? c.time : 1;
    const root = pitchClassOf(c.name) as number;
    hist[root] += w * 2; // la fondamentale pèse double
    for (const n of c.notes ?? []) {
      const pc = pitchClassOf(n);
      if (pc !== null) hist[pc] += w;
    }
  }
  const total = hist.reduce((a, b) => a + b, 0) || 1;

  let best: { tonicPc: number; mode: Mode; score: number } | null = null;
  for (let tonic = 0; tonic < 12; tonic++) {
    for (const mode of ['majeur', 'mineur'] as Mode[]) {
      const scale = mode === 'majeur' ? SCALE_MAJ : SCALE_MIN;
      let score = 0;
      for (let pc = 0; pc < 12; pc++) {
        if (hist[pc] === 0) continue;
        const inScale = scale.includes((((pc - tonic) % 12) + 12) % 12);
        score += inScale ? hist[pc] : -hist[pc] * 0.9;
      }
      // La dominante est un marqueur fort de la tonalité ; la sous-dominante
      // un indice plus faible. La PRÉSENCE de la tonique est le marqueur le
      // plus fort (un accord de tonique posé pèse plus qu'une dominante).
      score += hist[(tonic + 7) % 12] * 0.6 + hist[(tonic + 5) % 12] * 0.2;
      score += hist[tonic] * 0.9;
      // Tonique totalement absente → peu plausible.
      if (hist[tonic] === 0) score -= total * 0.15;
      // À égalité, le majeur l'emporte (majorité des grilles pop/jazz).
      if (mode === 'majeur') score += 0.01;
      if (!best || score > best.score) best = { tonicPc: tonic, mode, score };
    }
  }
  if (!best) return null;

  const confidence = Math.max(0, Math.min(1, best.score / (total * 1.2)));
  const useSharps = keyUsesSharps(best.tonicPc, best.mode);
  const tonicName = noteNameFor(best.tonicPc, useSharps);
  return {
    tonicPc: best.tonicPc,
    mode: best.mode,
    label: `${tonicName} ${best.mode}`,
    confidence,
    useSharps,
  };
}

/**
 * Charge utile TONALITÉ pour le serveur : `{ tonic, minor }` — `null` si la
 * tonalité n'est pas identifiable. Le générateur s'en sert pour ses figures
 * diatoniques (motif de RIFF, approche de BREAK).
 */
export function tonalityPayload(
  chords: ChordData[],
  mode?: string,
): { tonic: number; minor: boolean; mode?: string } | null {
  const k = detectKey(chords);
  if (!k) return null;
  const out: { tonic: number; minor: boolean; mode?: string } = {
    tonic: k.tonicPc,
    minor: k.mode === 'mineur',
  };
  if (mode && mode !== 'auto') out.mode = mode;
  return out;
}

/** Accords diatoniques d'une tonalité (degrés, qualités, raisons). */
export function diatonicChords(key: Pick<KeyGuess, 'mode'>): DegreeChord[] {
  return key.mode === 'majeur' ? DEGREES_MAJOR : DEGREES_MINOR;
}

/** Degré d'un nom d'accord dans la tonalité (« Am » en C → « vi »), sinon null. */
export function degreeOf(chordName: string, key: Pick<KeyGuess, 'tonicPc' | 'mode'>): string | null {
  const pc = pitchClassOf(chordName);
  if (pc === null) return null;
  const rel = (((pc - key.tonicPc) % 12) + 12) % 12;
  return diatonicChords(key).find(d => d.semitone === rel)?.degree ?? null;
}

export interface Suggestion {
  /** Label prêt à insérer dans la grille (« Am », « G7 », « Bb »…). */
  chord: string;
  /** Degré dans la tonalité (« vi », « IV », « bVII »…). */
  degree: string;
  /** Raison courte, affichée en infobulle. */
  why: string;
  score: number;
  /** Accord emprunté (hors gamme diatonique) ? */
  borrowed?: boolean;
}

export interface HarmonyAdvice {
  key: KeyGuess | null;
  suggestions: Suggestion[];
  /** Degré du dernier accord (null = chromatique ou aucun accord). */
  lastDegree: string | null;
}

/**
 * Suites PROBABLES après le dernier accord de la grille.
 * `max` = nombre de propositions (3 par défaut : lisible d'un coup d'œil).
 */
export function suggestNext(
  chords: ChordData[],
  opts: { max?: number; includeBorrowed?: boolean } = {},
): HarmonyAdvice {
  const max = Math.max(1, opts.max ?? 3);
  const includeBorrowed = opts.includeBorrowed ?? true;
  const key = detectKey(chords);
  if (!key) return { key: null, suggestions: [], lastDegree: null };

  const degrees = diatonicChords(key);
  const table = key.mode === 'majeur' ? NEXT_MAJOR : NEXT_MINOR;
  const last = [...(chords ?? [])].reverse().find(c => c && pitchClassOf(c.name) !== null);
  const lastDegree = last ? degreeOf(last.name, key) : null;

  const cands: Array<{ d: DegreeChord; score: number; borrowed: boolean }> =
    degrees.map(d => {
      const w = lastDegree ? (table[lastDegree]?.[d.degree] ?? 0.15) : 0.5;
      return { d, score: d.base * 0.4 + w * 1.2, borrowed: false };
    });
  if (includeBorrowed && key.mode === 'majeur') {
    for (const d of BORROWED_MAJOR) cands.push({ d, score: d.base * 0.4 + 0.45, borrowed: true });
  }

  const suggestions = cands
    // On ne re-propose pas l'accord qu'on vient de poser (sauf la tonique,
    // qui appelle souvent la répétition).
    .filter(c => !(lastDegree !== null && c.d.degree === lastDegree && c.d.degree !== 'I' && c.d.degree !== 'i'))
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map(c => ({
      chord: `${noteNameFor(key.tonicPc + c.d.semitone, key.useSharps)}${c.d.quality}`,
      degree: c.d.degree,
      why: c.d.why,
      score: Number(c.score.toFixed(3)),
      ...(c.borrowed ? { borrowed: true } : {}),
    }));

  return { key, suggestions, lastDegree };
}

/**
 * Types et fonctions utilitaires pour la manipulation des accords.
 *
 * Point central de la logique harmonique : parse les notations textuelles
 * (ex: "4:Cm7", "2:Fmaj7/G") en données structurées ChordData avec :
 * - Notes MIDI (avec octaves)
 * - Qualités d'accords (70+ types, de la triade aux 13èmes altérées)
 * - Intervalles
 *
 * Le format d'entrée : `<durée en temps>:<Fondamentale><Qualité>[/<Basse alternative>]`
 */

import { citationTagOn, expandSectionCitations } from '../lib/sectionRefs';
import { normalizeTempo } from '../lib/tempo';
import type { PianoNote } from '../lib/pianoRollTypes';

// ─── Types ──────────────────────────────────────────────────────────────

/** Données structurées d'un accord après parsing. */
export interface ChordData {
  time: number;             // Durée en temps (4 = noire)
  name: string;             // Fondamentale (ex: "C", "F#")
  quality: string;          // Qualité (ex: "m7", "M7", "dim")
  bass: string;             // Note de basse (fondamentale ou basse alternative)
  chiffrage: string;        // Représentation complète (ex: "Cm7", "G7/B")
  notes: string[];          // Noms des notes (ex: ["C", "Eb", "G", "Bb"])
  midiValues: number[];     // Intervalles MIDI depuis C0 (ex: [0, 3, 7, 10])
}

/** Grille complète (session). */
export interface GrilleData {
  titre: string;
  tempo: number;
  chords: ChordData[];
  /** Notes de piano personnalisées par canal MIDI (clé = numéro de canal). */
  pianoNotes?: Record<number, PianoNote[]>;
  /** Structure du morceau (balises <Intro>, <Couplet>… du champ d'édition) —
   *  utilisée pour le PDF détaillé (lyrics + accords + structure). */
  sections?: GrilleSection[];
  /** Commentaires `**` HORS de toute balise (lyrics libres, notes…) —
   *  nettoyés du préfixe, dans l'ordre ; affichés dans le PDF aussi. */
  comments?: string[];
  /** STRUCTURE CHRONOLOGIQUE (balises + annotations `**`) avec leur position
   *  en temps — envoyée au GÉNÉRATEUR pour qu'il place ses transitions aux
   *  changements de section et aux annotations (règle Eric 10/09/2026). */
  structure?: GrilleEvent[];
  /** Carte des tempi déclarés dans le texte : un événement par `<TEMPO n>`,
   *  au beat courant. Le tempo EN VIGUEUR à une position est le dernier
   *  événement de beat ≤ cette position (pratique des musiciens). */
  tempoMap?: { beat: number; bpm: number }[];
}

/** Un événement de structure : soit une BALISE de section (`tag`), soit une
 *  ANNOTATION (`mark`), à une position en TEMPS.
 *  Une annotation ENCADRANTE (`<DRUMS ONLY> … </DRUMS ONLY>`) porte
 *  `end_beat` (fin de plage, exclusive) et `depth` (imbrication : la plus
 *  profonde gagne). `** FILL` reste PONCTUELLE (`end_beat` absent). */
export interface GrilleEvent {
  beat: number;
  tag?: string;
  mark?: string;
  /** Fin de la PLAGE d'une annotation encadrante (temps, exclusive). */
  end_beat?: number;
  /** Profondeur d'imbrication (0 = externe). */
  depth?: number;
}

/** Vocabulaire des ANNOTATIONS (miroir du serveur `annot_kind`) : une balise
 *  dont le nom en fait partie est une ANNOTATION de plage ; sinon
 *  (`Intro`, `Couplet`, `Refrain`, `Pont`, `Titre`, `Lyrics`…) c'est une
 *  balise de SECTION. Accents/casse ignorés, mots ENTIERS. */
export function isAnnotationWord(raw: string): boolean {
  const s = String(raw).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  const tok = s.split(/[^A-Z0-9]+/).filter(Boolean);
  const has = (...w: string[]) => w.every(x => tok.includes(x));
  // ISOLATIONS / MUTES résilients (20/10/2026) : ONLY/SEULE… + instrument,
  // ou NO/SANS/MUTE/OFF… + instrument, quel que soit l'ordre.
  const only = has('ONLY') || has('SEUL') || has('SEULE') || has('SEULES')
    || has('SEULEMENT') || has('UNIQUEMENT') || has('JUSTE');
  const mute = has('NO') || has('SANS') || has('MUTE') || has('MUET')
    || has('COUPE') || has('OFF') || has('CUT') || has('STOP')
    || has('SILENCE') || has('TACET');
  const instr = has('DRUMS') || has('DRUM') || has('BATTERIE') || has('BATT')
    || has('PERCUS') || has('BASS') || has('BASSE') || has('SKANK')
    || has('POMPE') || has('LEAD') || has('NAPPES') || has('ACCENT');
  const on = has('ON') || has('ACTIF') || has('ACTIVE') || has('ENABLE');
  const transpo = has('TRANSPO') || has('TRANSPOSE');
  const dynamics = has('PP') || has('P') || has('DOUX') || has('SOFT')
    || has('MP') || has('MEZZO') || has('MOYEN') || has('MF')
    || has('FF') || has('FORTISSIMO') || has('F') || has('FORT') || has('FORTE')
    || has('CRESC') || has('DIM') || has('DIMINUENDO') || has('DECRESCENDO')
    || has('DYNAMIQUE')
    // MODES MUSICAUX (26/10/2026).
    || has('IONIEN') || has('IONIAN') || has('DORIEN') || has('DORIAN')
    || has('PHRYGIEN') || has('PHRYGIAN') || has('LYDIEN') || has('LYDIAN')
    || has('MIXOLYDIEN') || has('MIXOLYDIAN')
    || has('AEOLIEN') || has('EOLIEN') || has('AEOLIAN')
    || has('LOCRIEN') || has('LOCRIAN');
  return (
    (only && instr) || (mute && instr) || (on && instr) || transpo || dynamics
    ||
    has('FILL') || has('ROLL') || has('BREAK') || has('BREAK2') || has('PECHE')
    || has('BREAK', 'CYMBAL') || has('CYMBAL', 'BREAK')
    || has('STOP') || has('TACET') || has('SILENCE')
    || has('DRUMS', 'ONLY') || has('BATTERIE', 'SEULE') || has('PERCUS', 'ONLY')
    || has('NO', 'DRUMS') || has('SANS', 'BATT') || has('SANS', 'BATTERIE')
    || has('BUILD') || has('MONTE') || has('MONTEE') || has('CRESCENDO')
    || has('DROP') || has('SHOT')
    || has('SOLO') || has('VAMP') || has('STAB') || has('RIFF')
    || has('GIMIC') || has('GIMMICK')
    || has('WB') || has('WALKING')
    || has('NO', 'SKANK') || has('NO', 'BASS')
    || has('NAPPES')
    // STYLES LOCAUX (18/10/2026) : <REGGAE>, <REGGAE DRUMS>, <REGGAE BASSE>,
    // <JAZZ>, <JAZZ DRUMS>, <JAZZ BASSE>, <SALSA>…
    || has('REGGAE') || has('JAZZ') || has('SALSA')
  );
}

// ─── Balises de structure du champ d'édition ────────────────────────────

/** Balises de structure reconnues dans le champ d'édition : ouvrantes
 *  `<Titre>`, `<Lyrics>`, `<Intro>`, `<Couplet>`, `<Refrain>`, `<Pont>` et
 *  leurs fermetures `</…>`. Elles ne sont PAS parsées comme des accords ;
 *  l'éditeur les propose en complétion (voir lib/autocomplete.ts).
 *  Une balise peut se répéter : son contenu sera concaténé si besoin
 *  (sectionContent). */
export const CHORD_SECTION_TAGS = ['Titre', 'Lyrics', 'Intro', 'Couplet', 'Refrain', 'Pont'] as const;

/** Balise de PAROLES : son contenu est du TEXTE LIBRE (retours à la ligne
 *  conservés), jamais des accords (demande Eric 30/10/2026). */
export function isLyricsTag(name: string): boolean {
  return /^lyrics$/i.test(name.trim());
}

/** Une section de structure : le tag (sans < >) + ses lignes de contenu
 *  (accords et/ou lyrics — les lignes `**` sont conservées telles quelles). */
export interface GrilleSection {
  tag: string;
  lines: string[];
}

/** Vrai si la ligne est un COMMENTAIRE (commence par `**` après les espaces) :
 *  elle n'est pas traitée par le parseur d'accords (aucune erreur) — pratique
 *  pour les lyrics. */
export function isCommentLine(line: string): boolean {
  return /^\s*\*\*/.test(line);
}

/** Retire les balises `<…>` / `</…>` d'une ligne (gardée pour le contenu des
 *  sections ; le parseur d'accords, lui, ne voit que les tokens restants).
 *  Le NOM peut être COMPOSÉ (espaces, underscores, tirets) — ex. `<NO SKANK>`,
 *  `<NAPPES PAD>`, `<DRUMS ONLY>` : même grammaire que `parseGrille`. */
export function stripSectionTags(line: string): string {
  return line.replace(/<\/?[^<>]+>/g, ' ');
}

/** Une ligne porte-t-elle au moins une BALISE `<…>` (nom QUELCONQUE : espaces,
 *  underscores, tirets admis) ? À utiliser PARTOUT où l'on distingue une ligne
 *  de structure d'une ligne d'accords — une regex restrictive
 *  (`[A-Za-z][A-Za-z0-9]*`) casserait le regroupement des capsules pour les
 *  balises composées (`<NO SKANK>`, `<NAPPES PAD>`). */
export function hasTag(line: string): boolean {
  return /<\/?[^<>]+>/.test(line);
}

/** Balises d'une ligne, DANS L'ORDRE : `{ close, name }`. Le nom est débarrassé
 *  des espaces de bord et du « / » d'auto-fermeture (`<Couplet/>` → « Couplet »).
 *  Le texte ENTRE les balises (contenu de section) est ignoré. Source UNIQUE de
 *  la segmentation des balises pour le regroupement (capsules/sections) — voir
 *  `grilleGroups` et `inputSegments`. */
export function tagSegments(line: string): Array<{ close: boolean; name: string }> {
  const out: Array<{ close: boolean; name: string }> = [];
  const re = /<(\/?)([^<>]+)>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    const name = m[2].trim().replace(/\/$/, '').trim();
    if (name) out.push({ close: m[1] === '/', name });
  }
  return out;
}

/** Contenu CONCATÉNÉ d'un tag (toutes les occurrences, ex: tous les
 *  <Couplet> du morceau) — prêt pour le PDF détaillé. */
export function sectionContent(sections: GrilleSection[] | undefined, tag: string): string {
  return (sections ?? [])
    .filter(s => s.tag === tag)
    .flatMap(s => s.lines)
    .filter(l => l.trim() !== '')
    .join('\n');
}

// ─── Mapping notes → MIDI ──────────────────────────────────────────────

/** Index chromatique de chaque note depuis C (0) jusqu'à B (11).
 *  Les bémols sont redirigés vers leur équivalent dièse. */
export const NOTE_TO_MIDI: Record<string, number> = {
  'C': 0, 'C#': 1, 'Db': 1,
  'D': 2, 'D#': 3, 'Eb': 3,
  'E': 4, 'F': 5, 'F#': 6,
  'Gb': 6, 'G': 7, 'G#': 8,
  'Ab': 8, 'A': 9, 'A#': 10,
  'Bb': 10, 'B': 11,
};

/** Tableau des noms de notes dans l'ordre chromatique. */
export const NOTE_NAMES = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];

// ─── Qualités d'accords — intervalles ──────────────────────────────────

/**
 * Toutes les qualités d'accords (70+) venues du moteur Java original.
 * Chaque entrée est un tableau d'intervalles en demi-tons depuis la
 * fondamentale. Les intervalles ≥ 12 ajoutent une octave (ex: 9 = 14,
 * 13 = 21), ce qui encode directement la hauteur des notes dans l'octave.
 */
export const QUALITY_INTERVALS: Record<string, number[]> = {
  // ── Triades de base ──
  '':       [0, 4, 7],      // Maj (par défaut)
  'M':      [0, 4, 7],      // Maj
  'maj':    [0, 4, 7],
  'min':    [0, 3, 7],
  'm':      [0, 3, 7],      // mineur
  '-':      [0, 3, 7],
  'dim':    [0, 3, 6],      // diminuée
  '(b5)':   [0, 4, 6],      // Maj b5
  'aug':    [0, 4, 8],      // augmentée
  '+':      [0, 4, 8],
  'sus2':   [0, 2, 7],
  'sus4':   [0, 5, 7],
  'sus':    [0, 5, 7],
  '5':      [0, 7],          // quinte (power chord)

  // ── Accords spéciaux (sans tierce) ──
  'no5':    [0, 4],
  'omit5':  [0, 4],
  'm(no5)': [0, 3],
  'm(omit5)': [0, 3],

  // ── Sixte ──
  '6':      [0, 4, 7, 9],
  'm6':     [0, 3, 7, 9],
  'dim6':   [0, 3, 6, 8],

  // ── Septième ──
  '7':      [0, 4, 7, 10],
  '7b5':    [0, 4, 6, 10],
  '7-5':    [0, 4, 6, 10],
  '7#5':    [0, 4, 8, 10],
  '7+5':    [0, 4, 8, 10],
  '7sus4':  [0, 5, 7, 10],
  'm7':     [0, 3, 7, 10],
  'm7b5':   [0, 3, 6, 10],
  'm7-5':   [0, 3, 6, 10],
  'm7#5':   [0, 3, 8, 10],
  'm7+5':   [0, 3, 8, 10],
  'dim7':   [0, 3, 6, 9],
  '7alt':   [0, 3, 6, 9],  // alt = dim7

  // ── Septième majeure ──
  'M7':     [0, 4, 7, 11],
  'maj7':   [0, 4, 7, 11],
  'M7#5':   [0, 4, 8, 11],
  'M7+5':   [0, 4, 8, 11],
  'mM7':    [0, 3, 7, 11],

  // ── Add (notes ajoutées sans septième) ──
  'add4':     [0, 4, 5, 7],
  'Madd4':    [0, 4, 5, 7],
  'madd4':    [0, 3, 5, 7],
  'add9':     [0, 4, 7, 14],
  'Madd9':    [0, 4, 7, 14],
  'madd9':    [0, 3, 7, 14],
  'add11':    [0, 4, 7, 17],
  '2':        [0, 4, 7, 14],  // add9
  '4':        [0, 4, 7, 17],  // add11

  // ── Sus avec ajouts ──
  'sus4add9':   [0, 5, 7, 14],
  'sus4add2':   [0, 2, 5, 7],
  '9sus4':      [0, 5, 7, 10, 14],

  // ── Neuvième ──
  '9':      [0, 4, 7, 10, 14],
  'm9':     [0, 3, 7, 10, 14],
  'M9':     [0, 4, 7, 11, 14],
  'maj9':   [0, 4, 7, 11, 14],
  '9b5':    [0, 4, 6, 10, 14],
  '9-5':    [0, 4, 6, 10, 14],
  '9#5':    [0, 4, 8, 10, 14],
  '9+5':    [0, 4, 8, 10, 14],
  '7b9':    [0, 4, 7, 10, 13],
  '7-9':    [0, 4, 7, 10, 13],
  '7#9':    [0, 4, 7, 10, 15],
  '7+9':    [0, 4, 7, 10, 15],
  '7b9b5':  [0, 4, 6, 10, 13],
  '7b9#5':  [0, 4, 8, 10, 13],
  '7#9b5':  [0, 4, 6, 10, 15],
  '7#9#5':  [0, 4, 8, 10, 15],
  'm7b9b5': [0, 3, 6, 10, 13],

  // ── Onzième ──
  '11':       [0, 7, 10, 14, 17],
  'm11':      [0, 3, 7, 17],
  '7#11':     [0, 4, 7, 10, 18],
  '7+11':     [0, 4, 7, 10, 18],
  'M7#11':    [0, 4, 7, 11, 18],
  'M7+11':    [0, 4, 7, 11, 18],
  '7b9#9':    [0, 4, 7, 10, 13, 15],
  '7b9#11':   [0, 4, 7, 10, 13, 18],
  '7#9#11':   [0, 4, 7, 10, 15, 18],
  'm7add11':  [0, 3, 7, 10, 17],
  'M7add11':  [0, 4, 7, 11, 17],
  'mM7add11': [0, 3, 7, 11, 17],

  // ── Treizième ──
  '13':       [0, 4, 7, 10, 14, 21],
  '13b9':     [0, 4, 7, 10, 13, 21],
  '13-9':     [0, 4, 7, 10, 13, 21],
  '13#9':     [0, 4, 7, 10, 15, 21],
  '13+9':     [0, 4, 7, 10, 15, 21],
  '13#11':    [0, 4, 7, 10, 18, 21],
  '13+11':    [0, 4, 7, 10, 18, 21],
  '7b13':     [0, 4, 7, 10, 20],
  '7-13':     [0, 4, 7, 10, 20],
  '7b9b13':   [0, 4, 7, 10, 13, 17, 20],

  // ── Spéciales ──
  'm69':      [0, 3, 7, 9, 14],
  '69':       [0, 4, 7, 9, 14],
  'Mb5':      [0, 4, 6],
  'ø':        [0, 3, 6, 10],     // demi-diminué = m7b5
  '°':        [0, 3, 6],         // diminué
  '9#11':     [0, 4, 7, 10, 14, 18],
  '9+11':     [0, 4, 7, 10, 14, 18],
  'M7add13':  [0, 4, 7, 9, 11, 14],
  'm13':      [0, 3, 7, 10, 14, 21],
  'dim/M7':   [0, 3, 6, 11],
  'mb5':      [0, 4, 6],
  'm7b9':     [0, 3, 7, 10, 13],
};

// ─── Parseurs ───────────────────────────────────────────────────────────

/**
 * Parse une chaîne d'accord au format "4:Cm7" ou "4:Cmaj7/G".
 *
 * Étapes :
 * 1. Extraire la durée (temps) avant les ":"
 * 2. Si le reste est "_", c'est un silence → notes vides
 * 3. Extraire la basse alternative après "/" si présente
 * 4. Extraire la fondamentale (note) et sa qualité
 * 5. Résoudre les intervalles de la qualité → notes MIDI
 * 6. Dédupliquer et retourner ChordData
 */
export function parseChord(input: string): ChordData {
  // Séparer durée et reste
  const parts = input.split(':');
  const time = parseInt(parts[0]) || 4;
  const rest = parts[1] || parts[0];

  // Silence
  if (rest.trim() === '_') {
    return {
      time, name: '_', quality: '', bass: '',
      chiffrage: '_', notes: [], midiValues: [],
    };
  }

  // Extraire la basse alternative (après "/")
  let chordStr = rest;
  let bass = '';
  if (rest.includes('/')) {
    const split = rest.split('/');
    chordStr = split[0];
    bass = split[1];
  }

  // Extraire la fondamentale (1ère note avec altération optionnelle)
  const noteMatch = chordStr.match(/^([A-G][#b]?)(.*)/);
  if (!noteMatch) throw new Error(`Format invalide: ${input}`);

  const name = noteMatch[1];           // Ex: "C", "F#", "Bb"
  const quality = noteMatch[2] || 'M'; // Ex: "m7", "maj7", "dim" (défaut: Majeure)
  const bassNote = bass || name;

  // Résoudre les intervalles
  const rootVal = NOTE_TO_MIDI[name] ?? 0;
  const intervals = resolveQuality(quality);
  const rawValues: number[] = [];
  for (const i of intervals) {
    const v = rootVal + i;
    if (!rawValues.includes(v)) {
      rawValues.push(v);
    }
  }

  // Noms des notes (en 0-11 pour l'affichage, mais on garde l'octave pour le MIDI)
  const notes = rawValues.map((v: number) => NOTE_NAMES[v % 12]);

  // ── Chiffrage d'affichage propre ──
  // 1. Pas de « / » tant que l'utilisateur ne spécifie pas une basse
  //    alternative (ex. "1:Am7/D") — un simple "2:G7" s'affiche "G7",
  //    plus jamais "G7/".
  // 2. Les triades majeures s'affichent sans suffixe : "C", "C#", "D"…
  //    (plus de "CM" / "C#M"). Les extensions (M7, M9…) gardent leur
  //    suffixe : "CM7" reste "CM7".
  const ql = quality.toLowerCase();
  const isMajorTriad = quality === '' || quality === 'M' || ql === 'maj';
  const displayQuality = isMajorTriad ? '' : quality;
  const hasBass = bass !== '' && bass !== name;
  const chiffrage = `${name}${displayQuality}${hasBass ? '/' + bass : ''}`;

  return {
    time, name, quality, bass: bassNote, chiffrage, notes, midiValues: rawValues,
  };
}

/**
 * Résout une qualité textuelle en tableau d'intervalles.
 * Gère les alias (min→m, maj→M, les parenthèses, etc.).
 * Fallback sur Majeure si la qualité est inconnue.
 */
function resolveQuality(q: string): number[] {
  const cleaned = q.trim().replace(/[()]/g, '');

  // Recherche exacte
  if (QUALITY_INTERVALS[cleaned]) return QUALITY_INTERVALS[cleaned];

  // Essayer minuscule / majuscule
  const lowered = cleaned.toLowerCase();
  const uppered = cleaned.toUpperCase();
  if (QUALITY_INTERVALS[lowered]) return QUALITY_INTERVALS[lowered];
  if (QUALITY_INTERVALS[uppered]) return QUALITY_INTERVALS[uppered];

  // Fallback Majeure
  console.warn(`Qualité inconnue: "${q}", fallback Maj`);
  return QUALITY_INTERVALS['M'];
}

/**
 * Parse une grille complète (espacement des accords).
 * Format : "4:Cm7 4:F7 2:G7 4:C".
 *
 * Traitement LIGNE PAR LIGNE (demande Eric 27/08) :
 * - les lignes de COMMENTAIRE (commençant par `**`, ex: lyrics) sont ignorées
 *   par le parseur — aucune erreur ;
 * - les BALISES de structure (`<Intro>`, `</Couplet>`…) sont ignorées comme
 *   accords et collectées dans `sections` (répétables, contenu concaténable) ;
 * - le reste est parsé comme avant (accords + répétitions xN + silences).
 *
 * La notation de répétition « xN » est supportée : "2:Cm7x3" est
 * équivalent à "2:Cm7 2:Cm7 2:Cm7" (N ≥ 1 ; x0 est clampé à 1).
 */
export function parseGrille(input: string, tempo: number = 120): GrilleData {
  if (!input.trim()) throw new Error('Grille vide');
  // CITATIONS de sections (`<Couplet>` écrit seul) : développées AVANT le
  // parsing → la grille, les capsules, la lecture et le PDF voient le contenu
  // réel, et modifier la DÉFINITION se répercute partout. Aucun changement si
  // aucun tag n'a de définition (grilles existantes intactes).
  const source = expandSectionCitations(input, isAnnotationWord);
  const chords: ChordData[] = [];
  const sections: GrilleSection[] = [];
  const comments: string[] = [];
  const structure: GrilleEvent[] = [];
  /** Tempo DÉCLARÉ dans le texte (`<TEMPO 141>`) — la grille est la source de
   *  vérité. PLUSIEURS tempi sont possibles : chaque balise crée un événement
   *  au beat courant, et **la dernière en vigueur s'applique** (pratique des
   *  musiciens, règle Eric 23/10). */
  const tempoEvents: { beat: number; bpm: number }[] = [];
  /** Pile des ANNOTATIONS ENCADRANTES ouvertes (`<DRUMS ONLY> …`). */
  const annotStack: { name: string; start: number; depth: number }[] = [];
  /** Position (en temps) du curseur de lecture dans la grille — cumul des
   *  durées des accords déjà lus (sert à placer balises et annotations). */
  let beat = 0;
  let current: GrilleSection | null = null;
  /** Dans un bloc <Lyrics> : les lignes sont du TEXTE, pas des accords. */
  let inLyrics = false;

  for (const rawLine of source.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;

    // Commentaire (lyrics…) : ignoré par le parseur d'accords ; conservé
    // dans la section courante si elle existe (le PDF l'affiche sous les
    // accords), sinon dans `comments` (hors balises — le PDF les montre
    // aussi).
    if (isCommentLine(line)) {
      const text = line.replace(/^\s*\*\*\s*/, '');
      if (current) current.lines.push(text);
      else comments.push(text);
      // Annotation musicale (`** FILL DRUMS`, `** BREAK`…) : événement de
      // structure à la position courante. Les paroles libres sont filtrées
      // côté serveur (vocabulaire d'annotations connu).
      structure.push({ beat, mark: text, depth: annotStack.length });
      continue;
    }

    // Ligne avec balise(s) = ligne de STRUCTURE : les balises ouvrent/ferment
    // les sections dans l'ordre, le texte entre elles est le contenu de la
    // section (ex: <Titre>Ma chanson</Titre> ou « 4:G7 4:C </Intro> ») —
    // JAMAIS parsé comme accord. Les lignes sans balise sont des lignes
    // d'ACCORDS (ou une erreur).
    if (/<\/?[^<>]+>/.test(line)) {
      const segRe = /<(\/?)([^<>]+)>|([^<]+)/g;
      let m: RegExpExecArray | null;
      while ((m = segRe.exec(line)) !== null) {
        if (m[0].startsWith('<')) {
          // `<Tag/>` (citation / balise auto-fermée) : le nom ne doit PAS
          // garder le « / » (sinon une section fantôme « Tag/ » apparaît, et
          // le reformatage génère un `</Tag/>` — bug signalé par Eric).
          const name = m[2].trim().replace(/\/$/, '').trim();
          if (!name) continue;
          // ── <TEMPO n> : déclaration de tempo dans le texte ──────────────
          // Accepte `<TEMPO 141>`, `<TEMPO 172.65>`, `<TEMPO=141>` et
          // `<TEMPO:141>` ; borné à 20..300 BPM, 2 décimales max. La balise
          // ne crée ni section ni annotation.
          const tm = /^TEMPO\s*[:=]?\s*(\d{2,3}(?:[.,]\d{1,2})?)$/i.exec(name);
          if (tm) {
            const v = normalizeTempo(parseFloat(tm[1].replace(',', '.')));
            if (v >= 20 && v <= 300) tempoEvents.push({ beat, bpm: v });
            continue;
          }
          if (/^TEMPO$/i.test(name)) continue; // </TEMPO> ou <TEMPO> seul
          if (isLyricsTag(name)) inLyrics = m[1] !== '/';
          if (m[1] === '/') {
            // Fermeture : si une ANNOTATION encadrante de ce nom est ouverte
            // → on clôt SA PLAGE (end_beat) ; sinon → fermeture de section.
            const idx = annotStack.map(f => f.name).lastIndexOf(name);
            if (idx >= 0) {
              const f = annotStack.splice(idx, 1)[0];
              structure.push({ beat: f.start, mark: f.name, end_beat: beat, depth: f.depth });
            } else if (current) { sections.push(current); current = null; }
          } else if (isAnnotationWord(name)) {
            // ANNOTATION ENCADRANTE : ouvre une plage (profondeur = entrée de
            // la pile → la plus interne gagne côté serveur).
            annotStack.push({ name, start: beat, depth: annotStack.length });
          } else {
            // Balise de SECTION (Intro, Couplet, Refrain…).
            if (current) sections.push(current);
            current = { tag: name, lines: [] };
            structure.push({ beat, tag: name });
          }
        } else {
          const text = m[3].trim();
          if (text && current) current.lines.push(text);
        }
      }
      continue;
    }

    // Dans <Lyrics> : TEXTE LIBRE (les retours à la ligne sont conservés tels
    // quels, une ligne = un vers) — jamais parsé comme accords.
    if (inLyrics) {
      if (current) current.lines.push(line); else comments.push(line);
      continue;
    }

    // Ligne d'accords : contenu ajouté à la section courante + tokens.
    if (current) current.lines.push(line);
    for (const p of line.split(/\s+/)) {
      if (!p) continue;
      const { base, repeat } = parseRepeat(p);
      const c = parseChord(base);
      for (let i = 0; i < repeat; i++) {
        // Copie profonde : chaque occurrence est indépendante (notes et
        // midiValues ne sont jamais mutés, autant être propre).
        chords.push({ ...c, notes: [...c.notes], midiValues: [...c.midiValues] });
      }
      // Avance le curseur de structure : durée réelle des accords lus.
      beat += repeat * (4 / c.time);
    }
  }
  if (current) sections.push(current);
  // Annotations encadrantes jamais fermées → la plage court jusqu'à la fin.
  for (const f of annotStack) {
    structure.push({ beat: f.start, mark: f.name, end_beat: beat, depth: f.depth });
  }
  // Tempo en vigueur au beat 0 = dernier `<TEMPO>` placé à 0 ou avant.
  let tempoAt0: number | null = null;
  for (const e of tempoEvents) if (e.beat <= 1e-9) tempoAt0 = e.bpm;
  return {
    titre: 'Session', tempo: tempoAt0 ?? tempo, chords, sections, comments, structure,
    ...(tempoEvents.length ? { tempoMap: tempoEvents } : {}),
  };
}

/**
 * Extrait le facteur de répétition « xN » d'un token de grille.
 * Ex. "2:Cm7x3" → { base: "2:Cm7", repeat: 3 }. Sans « xN » : repeat 1.
 * N est clampé à ≥ 1 (x0 = 1 fois, jamais d'accord qui disparaît).
 */
export function parseRepeat(token: string): { base: string; repeat: number } {
  const m = token.match(/^(.*)x(\d+)$/);
  if (m) {
    return { base: m[1], repeat: Math.max(1, parseInt(m[2], 10)) };
  }
  return { base: token, repeat: 1 };
}

// ─── Groupes d'accords pour l'affichage (capsules, demandé Eric 08/09) ──

/** Un bloc d'accords pour l'affichage groupé en capsules : même section de
 *  structure (tag non null, ex. « Couplet ») ou accords HORS balise
 *  (tag null). Les indices correspondent 1:1 à GrilleData.chords. */
export interface GrilleChordGroup {
  tag: string | null;
  /** Index GLOBAUX (dans GrilleData.chords) des accords du bloc, ordre. */
  indices: number[];
}

/** Découpe les accords d'une grille en blocs ordonnés selon la structure du
 *  champ d'édition (balises <Intro>/<Couplet>/<Refrain>/<Pont>…) — MÊME
 *  grammaire ligne par ligne que parseGrille : les lignes avec balise(s) ne
 *  produisent AUCUN accord (leur texte n'est que le contenu de section) ;
 *  les lignes d'accords alimentent le bloc courant (section ouverte, sinon
 *  bloc hors balise). Les répétitions « xN » comptent pour N accords.
 *  Les blocs SANS accord sont omis. Le total des indices doit être égal à
 *  chords.length — l'appelant vérifie et replie sur un bloc unique sinon. */
export function grilleGroups(input: string): GrilleChordGroup[] {
  const groups: GrilleChordGroup[] = [];
  let current: GrilleChordGroup | null = null;
  let accIdx = 0;
  // CITATIONS de sections (`<Couplet/>`) : développées ICI AUSSI, sinon la
  // ligne de citation n'étant pas reconnue comme balise, elle comptait comme
  // un « accord » → les groupes par balise (et donc le design des capsules)
  // étaient perdus, et les indices ne correspondaient plus à parseGrille.
  const source = expandSectionCitations(input, isAnnotationWord);
  const flush = () => {
    if (current && current.indices.length > 0) groups.push(current);
    current = null;
  };
  /** Dans <Lyrics> : aucune ligne ne produit d'accord (texte libre), sinon le
   *  décompte des indices ne correspondrait plus à parseGrille. */
  let inLyrics = false;
  for (const rawLine of source.split('\n')) {
    const line = rawLine.trim();
    if (!line || isCommentLine(line)) continue;
    // Citation de section SANS définition (`<Couplet/>` orpheline) : pas des
    // accords — on la saute (le regroupement par balise reste intact).
    if (citationTagOn(line, isAnnotationWord)) continue;
    // Ligne avec balise(s) = ligne de STRUCTURE (jamais d'accords dessus).
    // ⚠️ Noms COMPOSÉS acceptés (`<NO SKANK>`, `<NAPPES PAD>`) : une regex
    // restrictive casserait la répartition/groupement des capsules.
    if (hasTag(line)) {
      for (const { close, name } of tagSegments(line)) {
        if (isLyricsTag(name)) inLyrics = !close;
        if (close) flush();
        else { flush(); current = { tag: name, indices: [] }; }
      }
      continue;
    }
    // Texte de paroles : ignoré pour les accords (le bloc reste ouvert).
    if (inLyrics) continue;
    // Ligne d'accords : alimente le bloc courant (ou en ouvre un hors balise).
    if (current === null) current = { tag: null, indices: [] };
    for (const p of line.split(/\s+/)) {
      if (!p) continue;
      const { repeat } = parseRepeat(p);
      for (let k = 0; k < repeat; k++) { current.indices.push(accIdx); accIdx += 1; }
    }
  }
  flush();
  return groups;
}

// ─── Regroupement des sections RÉPÉTÉES (rangement du ChordPanel, 08/09) ─

/** Une section AFFICHÉE après compactage : N passages consécutifs d'un
 *  même tag avec le même contenu (accords + durées) sont regroupés en un
 *  seul affichage « ×N » — le contenu (len accords) n'est dessiné qu'une
 *  fois. `end` = fin TOTALE (dernier passage) : le suivi de lecture
 *  s'appuie dessus, la durée du morceau n'est jamais modifiée. */
export interface DisplaySection {
  tag: string | null;
  /** Début (index chord) du premier passage affiché. */
  start: number;
  /** Taille d'un passage (accords) — le contenu affiché. */
  len: number;
  /** Nombre de passages identiques consécutifs regroupés. */
  count: number;
  /** Fin TOTALE (exclue) du dernier passage. */
  end: number;
}

/** Compare la séquence d'accords (durée + chiffrage) de deux plages. */
function sameChordSeq(chords: ChordData[], a: number, b: number, len: number): boolean {
  for (let i = 0; i < len; i++) {
    const x = chords[a + i];
    const y = chords[b + i];
    if (!x || !y) return false;
    if (x.time !== y.time || x.chiffrage !== y.chiffrage) return false;
  }
  return true;
}

/** Compacte les GROUPES en sections affichées : deux groupes CONSÉCUTIFS de
 *  même tag au contenu identique (même nature d'accords, mêmes durées —
 *  demande Eric 08/09) sont fusionnés en « ×N ». La lecture (chords) reste
 *  intacte ; seul l'affichage condense la redondance. Les groupes hors
 *  balise (tag null) ne sont jamais fusionnés. */
export function mergeRepeatedGroups(groups: GrilleChordGroup[], chords: ChordData[]): DisplaySection[] {
  const out: DisplaySection[] = [];
  for (const g of groups) {
    const len = g.indices.length;
    if (len === 0) continue;
    const start = g.indices[0];
    const end = g.indices[len - 1] + 1;
    if (g.tag === null) {
      out.push({ tag: null, start, len, count: 1, end });
      continue;
    }
    const prev = out[out.length - 1];
    if (prev && prev.tag === g.tag && prev.len === len && sameChordSeq(chords, prev.start, start, len)) {
      prev.count += 1;
      prev.end = end;
    } else {
      out.push({ tag: g.tag, start, len, count: 1, end });
    }
  }
  return out;
}

/** Figures rythmiques pour la notation de durée (N = diviseur de la mesure).
 * Dans une mesure de 4 temps : 1 = ronde (4 t), 2 = blanche (2 t),
 * 4 = noire (1 t), 6 = triolet de noire (2/3 t), 8 = croche (1/2 t),
 * 12 = triolet de croche (1/3 t), 16 = double croche, 24 = sextolet,
 * 32 = triple croche, 64 = quadruple croche.
 * Les diviseurs sans figure standard (3, 5, 7…) → « N par mesure ». */
export function durationLabel(time: number): string {
  const figures: Record<number, string> = {
    1: 'ronde', 2: 'blanche', 4: 'noire', 8: 'croche',
    16: 'double croche', 32: 'triple croche', 64: 'quadruple croche',
    3: '3 par mesure', 6: 'triolet de noire', 12: 'triolet de croche', 24: 'sextolet de croche',
  };
  return figures[time] ?? `${time} par mesure`;
}

// ─── Couleurs ───────────────────────────────────────────────────────────

/** Palette cyclique pour colorer les accords. */
export function getChordColor(idx: number): string {
  const colors = [
    '#3b82f6', '#ef4444', '#22c55e', '#eab308', '#f97316',
    '#a855f7', '#ec4899', '#14b8a6', '#8b5cf6', '#f43f5e',
  ];
  return colors[idx % colors.length];
}

/** Couleur par note (pour l'affichage des notes individuelles). */
export function getNoteColor(note: string): string {
  if (note.includes('#') || note.includes('b')) return '#60a5fa';
  const colors: Record<string, string> = {
    'C': '#ffffff', 'D': '#fbbf24', 'E': '#67e8f9',
    'F': '#86efac', 'G': '#fb923c', 'A': '#fca5a5', 'B': '#c4b5fd',
  };
  return colors[note] || '#d1d5db';
}

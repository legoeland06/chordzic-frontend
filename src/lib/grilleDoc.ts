/**
 * grilleDoc — sérialisation des projets chordZIC (format v3).
 *
 * Fonctions PURES, testables unitairement, partagées par :
 * - l'auto-sauvegarde locale (localStorage) ;
 * - la sauvegarde/chargement serveur (~/ChordZIC/grilles/*.json) ;
 * - l'export/import JSON ;
 * - la migration des anciennes grilles localStorage.
 *
 * Le document v3 contient TOUT le projet : grille texte, tempo, signature,
 * pistes, notes des piano rolls, réglages musicaux (pattern, 432 Hz, loop,
 * walking bass), boucle sample, volume, locators [L, R[ et nom du projet.
 */
import type { PianoNote } from './pianoRollTypes';
import type { SampleLoopCfg } from './browserSynth';
import type { TrackFx } from './audioEngine';
import type { AudioTrackDoc } from './audioClip';
import type { MarkerDoc } from './markers';
import { FX_ZERO } from './audioEngine';
import { DEFAULT_SAMPLE_VOLUME } from './sampleLoop';
import type { ReggaeVarsVals } from './reggaeVars';

/** Piste sérialisée (format v3, snake_case comme le backend). */
export interface GrilleTrackDoc {
  channel: number;
  program?: number;
  volume?: number;
  mute?: boolean;
  /** SOLO — restauré au chargement (les pistes non solo sont coupées si au
   *  moins une piste, MIDI ou audio, est en solo). */
  solo?: boolean;
  label?: string;
  drums?: boolean;
  bank_msb?: number;
  bank_lsb?: number;
  fx?: TrackFx;
  /** 🥁 Kit de batterie perso de CETTE piste de percussion (absent = kit
   *  global historique). Multi-kit par piste (Eric 15/09/2026). */
  kit?: string | null;
  /** TRANSPOSITION GLOBALE de la piste (demi-tons, −36..+36). Absent = 0. */
  transpose?: number;
  /** Répertoire (dossier UI) parent — absent = hors répertoire. */
  folderId?: string | null;
}

/** Document de projet complet et sérialisable (format v3). */
import type { AutomationByChannel } from './automation';
import type { ProjectFolder } from './folders';

export interface GrilleDoc {
  type: 'chordJAVA-grille';
  version: 3;
  input: string;
  tempo: number;
  sig: string;
  tracks?: GrilleTrackDoc[];
  /** RÉPERTOIRES (dossiers de pistes) — champ optionnel, ordre d'affichage. */
  folders?: ProjectFolder[];
  /** VARIABILITÉ du style reggae (panneau UI) — absente = défauts. */
  reggaeVars?: ReggaeVarsVals;
  /** VARIABILITÉ du style SALSA (18/10/2026) — absente = défauts. */
  salsaVars?: ReggaeVarsVals;
  /** VARIABILITÉ du style JAZZ (18/10/2026) — absente = défauts. */
  jazzVars?: ReggaeVarsVals;
  /** KIT DE BATTERIE PERSO (🥁 sampler maison) assigné à la piste Drums —
   * nom du kit stocké côté serveur (`~/samples/drums/kits/<nom>/`). */
  drumKit?: string;
  pattern?: string;
  groove?: 'ternaire' | 'binaire';
  use432Hz?: boolean;
  loopOn?: boolean;
  walkingBass?: boolean;
  /** 🎶 EXTENSIONS DIATONIQUES 9e/6e des accords (option commutable) —
   *  absente = approche standard (notes de l'accord uniquement). */
  diatonicExt?: boolean;
  sampleLoop?: SampleLoopCfg;
  projectName?: string | null;
  volume?: number;
  locL?: number;
  locR?: number;
  pianoNotes?: Record<number, PianoNote[]>;
  /** COURBES DE CONTRÔLE par canal MIDI (pitch-glissando, volume) — champ
   *  OPTIONNEL : absent = aucun contrôle (comportement historique). */
  automation?: AutomationByChannel;
  /** MESURES « propriété utilisateur » par canal (indices de mesure) : celles
   *  qu'il a écrites ou VOLONTAIREMENT vidées. Persistées pour qu'un
   *  rafraîchissement ne les regarnisse pas de notes seed (bug « une
   *  actualisation défait mes éditions », 22/11/2026). */
  editedBars?: Record<string, number[]>;
  /** Pistes entièrement possédées par l'utilisateur (vidées, dupliquées) —
   *  jamais régénérées par le pré-remplissage. */
  editedChannels?: number[];
  /** BLOCS MIDI par canal (régions éditables de la timeline, Option A du
   *  30/10/2026) — champ OPTIONNEL : absent = blocs dérivés du contenu au
   *  chargement (`deriveBlocks`), donc aucun projet antérieur ne casse. */
  midiBlocks?: Record<string, Array<{ id: string; startBeat: number; endBeat: number }>>;
  /** Pistes AUDIO (enregistrements d'instrument, mode Navig) — un clip par
   * piste (v1) ; le fichier WAV vit dans ~/ChordZIC/audio/. Champ optionnel
   * (v3, rétro-compatible : les grilles sans piste audio restent valides). */
  audioTracks?: AudioTrackDoc[];
  /** MANIFESTE des prises audio uploadées POUR ce projet, y compris celles
   * dont le clip a été supprimé. Sert à la purge par projet : on ne supprime
   * jamais un WAV utilisé par un autre projet. Optionnel/rétrocompatible. */
  audioTakes?: string[];
  /** 🚩 PISTE REPÈRES (marqueurs d'intervalle colorés) — absente = aucun
   * repère enregistré (les repères de STRUCTURE sont régénérés au chargement). */
  markers?: MarkerDoc[];
  name?: string;
  savedAt?: string;
  // Champs legacy v2 (drums/bass/arpeggios/nappes/instrument) — migrés.
  drums?: boolean;
  bass?: boolean;
  arpeggios?: boolean;
  nappes?: boolean;
  instrument?: number;
  [key: string]: unknown;
}

/**
 * Entrée de la liste « Grilles sauvegardées » : nom + métadonnées légères
 * (sans le contenu complet). Peut aussi porter le contenu complet dans le
 * cas du repli local (serveur injoignable).
 */
export interface GrilleEntry {
  file?: string;              // nom du fichier côté serveur
  name: string;
  date?: number | string;     // timestamp UNIX (serveur) ou date locale (ancien format)
  input?: string;
  /** Aperçu tronqué (120 chars + « … ») renvoyé par la liste LÉGÈRE du
   * serveur — JAMAIS le contenu réel : le document complet se charge via
   * GET /grilles/<nom> (bug « Load charge … dans le champ texte »). */
  inputPreview?: string;
  tempo?: number;
  sig?: string;
  pianoNotes?: Record<number, PianoNote[]>;
  /** VARIABILITÉ du style reggae (panneau UI) — absente = défauts. */
  reggaeVars?: ReggaeVarsVals;
  /** VARIABILITÉ du style SALSA (18/10/2026) — absente = défauts. */
  salsaVars?: ReggaeVarsVals;
  /** VARIABILITÉ du style JAZZ (18/10/2026) — absente = défauts. */
  jazzVars?: ReggaeVarsVals;
  /** Kit de batterie perso (🥁) assigné à la piste Drums. */
  drumKit?: string;
  audioTracks?: AudioTrackDoc[];
  tracks?: GrilleTrackDoc[];
  /** 🚩 Repères du projet (piste Repères). */
  markers?: MarkerDoc[];
  pattern?: string;
  groove?: 'ternaire' | 'binaire';
  use432Hz?: boolean;
  loopOn?: boolean;
  walkingBass?: boolean;
  diatonicExt?: boolean;
  sampleLoop?: SampleLoopCfg;
  projectName?: string | null;
  volume?: number;
  locL?: number;
  locR?: number;
}

/** État du projet (extrait des states de ChordApp) — source de sérialisation. */
export interface GrilleState {
  input: string;
  tempo: number;
  sig: string;
  tracks: Array<{ channel: number; program: number; volume: number; mute: boolean; solo?: boolean; label: string; drums?: boolean; bankMsb?: number; bankLsb?: number; fx?: TrackFx; kit?: string | null; transpose?: number; folderId?: string | null }>;
  /** Répertoires (dossiers de pistes) — contenu du projet. */
  folders?: ProjectFolder[];
  pattern: string;
  groove: 'ternaire' | 'binaire';
  use432: boolean;
  loopOn: boolean;
  walkingBass: boolean;
  /** 🎶 Extensions diatoniques 9e/6e (option commutable, Eric 18/09/2026). */
  diatonicExt?: boolean;
  sampleLoop: SampleLoopCfg;
  projectName: string | null;
  volume: number;
  locL: number;
  locR: number;
  reggaeVars?: ReggaeVarsVals;
  /** VARIABILITÉ salsa / jazz (18/10/2026). */
  salsaVars?: ReggaeVarsVals;
  jazzVars?: ReggaeVarsVals;
  /** Kit de batterie perso (🥁) assigné à la piste Drums (canal 9). */
  drumKit?: string;
  pianoNotes: Record<number, PianoNote[]>;
  /** BLOCS MIDI par canal (régions éditables, Option A du 30/10/2026). */
  midiBlocks?: Record<string, Array<{ id: string; startBeat: number; endBeat: number }>>;
  /** COURBES DE CONTRÔLE (pitch/volume) par canal — cf. lib/automation. */
  automation?: AutomationByChannel;
  /** Pistes audio (doc sérialisable — buffers/peaks restent hors du state
   * sérialisé, reconstruits au chargement). */
  audioTracks: AudioTrackDoc[];
  /** Manifeste des prises uploadées POUR ce projet (même si le clip a été
   *  supprimé) — purge par projet. Optionnel/rétrocompatible. */
  audioTakes?: string[];
  /** 🚩 Piste Repères (marqueurs d'intervalle) — absente = aucun. */
  markers?: MarkerDoc[];
}

/**
 * Sanitise un nom de grille en nom de fichier sûr — MÊME logique que le
 * serveur (grilles.rs) : caractères alphanumériques unicode + `_` + `-`,
 * suites de `_` réduites, bords retirés, repli « grille » si vide.
 */
export function sanitizeGrilleName(name: string): string {
  const cleaned = Array.from(name).map(c => {
    return /[\p{L}\p{N}]/u.test(c) || c === '_' || c === '-' ? c : '_';
  }).join('');
  let out = '';
  let prevUnderscore = false;
  for (const c of cleaned) {
    if (c === '_') {
      if (prevUnderscore) continue;
      prevUnderscore = true;
    } else {
      prevUnderscore = false;
    }
    out += c;
  }
  out = out.replace(/^_+|_+$/g, '');
  return out || 'grille';
}

/** Nom de fichier (sans .json) depuis une entrée de liste. */
export function fileNameOf(g: GrilleEntry): string {
  const f = g.file ?? '';
  return f.replace(/\.json$/i, '');
}

/**
 * Une entrée de la liste LÉGÈRE du serveur (métadonnées + inputPreview
 * tronqué) ? Les entrées COMPLÈTES (repli local, autosave, import) portent
 * `pianoNotes` ou `tracks`. ⚠️ Le champ `input` d'une entrée légère n'existe
 * PAS (serveur corrigé) — ne jamais l'utiliser comme contenu réel : charger
 * le document complet via GET /grilles/<nom> (bug « Load charge … dans le
 * champ texte », fix 01/09).
 */
export function isLightEntry(g: GrilleEntry): boolean {
  return g.pianoNotes === undefined && g.tracks === undefined;
}

/** Normalise une config de boucle sample chargée (autosave/Load/Import) :
 * les champs manquants d'un vieux document retombent sur les défauts. */
export function normalizeSampleLoop(raw: Partial<SampleLoopCfg> | undefined | null): SampleLoopCfg {
  return {
    enabled: raw?.enabled ?? false,
    sample: raw?.sample ?? '',
    volume: raw?.volume ?? DEFAULT_SAMPLE_VOLUME,
    offsetMs: raw?.offsetMs ?? 0,
  };
}

/** Battements par mesure depuis une signature « 4/4 » (numérateur), défaut 4. */
export function beatsPerBarOf(sig: string): number {
  return parseInt((sig || '4/4').split('/')[0] || '4', 10) || 4;
}

/** Construit le document v3 complet (partagé save/export/autosave). */
export function buildGrilleDoc(state: GrilleState, extra: Record<string, unknown> = {}): GrilleDoc {
  const hasPianoNotes = Object.keys(state.pianoNotes).length > 0 &&
    Object.values(state.pianoNotes).some(notes => notes.length > 0);
  return {
    type: 'chordJAVA-grille',
    version: 3,
    input: state.input,
    tempo: state.tempo,
    sig: state.sig,
    tracks: state.tracks.map(t => ({
      channel: t.channel,
      program: t.program,
      volume: t.volume,
      mute: t.mute,
      label: t.label,
      ...(t.solo ? { solo: true } : {}),
      drums: t.drums ?? false,
      bank_msb: t.bankMsb ?? 0,
      bank_lsb: t.bankLsb ?? 0,
      fx: t.fx ?? FX_ZERO,
      transpose: t.transpose ?? 0,
      ...(t.kit ? { kit: t.kit } : {}),
      ...(t.folderId ? { folderId: t.folderId } : {}),
    })),
    pattern: state.pattern,
    groove: state.groove,
    use432Hz: state.use432,
    loopOn: state.loopOn,
    walkingBass: state.walkingBass,
    ...(state.diatonicExt ? { diatonicExt: true } : {}),
    sampleLoop: state.sampleLoop,
    projectName: state.projectName,
    volume: state.volume,
    locL: state.locL,
    locR: state.locR,
    reggaeVars: state.reggaeVars,
    ...(state.salsaVars ? { salsaVars: state.salsaVars } : {}),
    ...(state.jazzVars ? { jazzVars: state.jazzVars } : {}),
    ...(state.drumKit ? { drumKit: state.drumKit } : {}),
    ...(hasPianoNotes ? { pianoNotes: state.pianoNotes } : {}),
    ...(state.audioTracks.length > 0 ? { audioTracks: state.audioTracks } : {}),
    ...(state.audioTakes && state.audioTakes.length > 0 ? { audioTakes: state.audioTakes } : {}),
    ...(state.folders && state.folders.length > 0 ? { folders: state.folders } : {}),
    ...(state.markers && state.markers.length > 0 ? { markers: state.markers } : {}),
    ...(state.midiBlocks && Object.keys(state.midiBlocks).length > 0 ? { midiBlocks: state.midiBlocks } : {}),
    ...(state.automation && Object.keys(state.automation).length > 0 ? { automation: state.automation } : {}),
    ...extra,
  };
}

/** Parse et valide un autosave localStorage. Retourne null si invalide. */
export function parseAutosave(raw: string | null): GrilleDoc | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object' || data.type !== 'chordJAVA-grille') return null;
    return data as GrilleDoc;
  } catch {
    return null;
  }
}

/** Parse et valide un JSON importé (fichier .json exporté).
 * Accepte les projets Navig : grille texte vide mais notes de piano roll
 * présentes (l'ancienne condition `&& data.input` les rejetait).
 * Retourne null si JSON invalide, mauvais type, ou ni grille ni notes. */
export function parseImportedGrille(raw: string): GrilleDoc | null {
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object' || data.type !== 'chordJAVA-grille') return null;
    const doc = data as GrilleDoc;
    const hasNotes = doc.pianoNotes
      ? Object.values(doc.pianoNotes).some((n: unknown) => Array.isArray(n) && n.length > 0)
      : false;
    // Un projet 100 % AUDIO (piste enregistrée, grille vide, aucune note)
    // est un projet valide — il doit pouvoir être importé/exporté.
    const hasAudio = Array.isArray(doc.audioTracks)
      && doc.audioTracks.some(t => !!t && Array.isArray(t.clips) && t.clips.length > 0);
    if (!doc.input && !hasNotes && !hasAudio) return null;
    return doc;
  } catch {
    return null;
  }
}

/**
 * Planifie la migration des anciennes grilles localStorage vers le serveur.
 * Une grille locale dont le nom SANITISÉ existe déjà côté serveur est en
 * COLLISION : elle n'est pas migrée (l'écraserait) et doit rester en local
 * (jamais de perte silencieuse).
 */
export function planMigration(
  local: GrilleEntry[],
  remoteFiles: Set<string>,
): { toMigrate: GrilleEntry[]; collisions: GrilleEntry[] } {
  const toMigrate: GrilleEntry[] = [];
  const collisions: GrilleEntry[] = [];
  for (const g of local) {
    if (!g.name) continue;
    const safe = sanitizeGrilleName(g.name);
    if (remoteFiles.has(`${safe}.json`) || remoteFiles.has(safe)) {
      collisions.push(g);
    } else {
      toMigrate.push(g);
    }
  }
  return { toMigrate, collisions };
}

/**
 * Convertit un ancien document (v2, champs drums/bass/arpeggios/nappes/
 * instrument) vers le format v3 : construit `tracks` si absent.
 * Mêmes règles que l'import v2 : mute = !flag, program = instrument.
 */
export function legacyToV3(doc: GrilleDoc): GrilleDoc {
  const out: GrilleDoc = { ...doc };
  if (Array.isArray(doc.tracks) && doc.tracks.length > 0) return out;

  const tracks: GrilleTrackDoc[] = [];
  const mk = (channel: number, program: number, muted: boolean, label: string): GrilleTrackDoc => ({
    channel, program, volume: 60, mute: muted, label, drums: false,
    bank_msb: 0, bank_lsb: 0, fx: FX_ZERO,
  });
  if (doc.drums !== undefined) tracks.push(mk(9, 1, !doc.drums, 'Drums'));
  if (doc.bass !== undefined) tracks.push(mk(2, 33, !doc.bass, 'Bass'));
  if (doc.arpeggios !== undefined) tracks.push(mk(0, 51, !doc.arpeggios, 'Lead'));
  if (doc.nappes !== undefined) tracks.push(mk(3, 48, !doc.nappes, 'Nappes'));
  if (doc.instrument !== undefined) {
    const existing = tracks.find(t => t.channel === 0);
    const program = Number(doc.instrument) || 51;
    if (existing) existing.program = program;
    else tracks.push(mk(0, program, false, 'Lead'));
  }
  if (tracks.length > 0) out.tracks = tracks;
  return out;
}

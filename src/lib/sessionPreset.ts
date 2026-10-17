/**
 * sessionPreset — PRESETS DE SESSION (chantier Eric 15/09/2026).
 *
 * Un preset mémorise les réglages de SESSION — kit(s) de batterie des pistes
 * de percussion, instruments de rendu (SFZ/VST3/SF2), pattern de batterie,
 * groove, walking bass, signature, variabilité reggae, FX des pistes, volumes
 * — mais PAS le contenu du morceau (grille et notes) : on applique « Reggae
 * Cool » ou « Jazz Trio » à n'importe quel projet, et le générateur régénère
 * les pistes dans le nouveau style.
 *
 * Fonctions PURES (testables) ; l'accès serveur vit dans `presetApi.ts`
 * (routes `/presets` — mêmes conventions que les grilles et les kits).
 */
import { createTrack, FX_ZERO, type TrackConfig, type TrackFx } from './audioEngine';
import { EMPTY_REGGAE_VARS, type ReggaeVarsVals } from './reggaeVars';
import type { RenderInstrument } from './liveInstrument';
import type { GrilleTrackDoc } from './grilleDoc';

export const PRESET_TYPE = 'chordZIC-preset';
export const PRESET_VERSION = 1;

/** Document de preset de session (format JSON, snake_case comme l'API). */
export interface SessionPreset {
  type: typeof PRESET_TYPE;
  version: number;
  name: string;
  savedAt?: string;
  file?: string;
  /** Preset d'usine (livré avec l'app) — non supprimable côté serveur. */
  factory?: boolean;
  pattern?: string;
  groove?: 'ternaire' | 'binaire';
  walkingBass?: boolean;
  sig?: string;
  use432Hz?: boolean;
  volume?: number;
  reggaeVars?: ReggaeVarsVals;
  /** VARIABILITÉ des styles SALSA et JAZZ (18/10/2026). */
  salsaVars?: ReggaeVarsVals;
  jazzVars?: ReggaeVarsVals;
  tracks?: GrilleTrackDoc[];
  /** Instruments de RENDU par canal (SFZ/VST3/SF2) — vide = FluidSynth (GM). */
  renderInstruments?: Record<number, RenderInstrument>;
}

/** État de session (extrait des states de ChordApp) — source du preset. */
export interface SessionPresetState {
  pattern: string;
  groove: 'ternaire' | 'binaire';
  walkingBass: boolean;
  sig: string;
  use432: boolean;
  volume: number;
  reggaeVars: ReggaeVarsVals;
  salsaVars?: ReggaeVarsVals;
  jazzVars?: ReggaeVarsVals;
  tracks: TrackConfig[];
  renderInstruments?: Record<number, RenderInstrument>;
}

/** Entrée LÉGÈRE de la liste serveur (badges affichés dans la modale). */
export interface PresetEntry {
  file: string;
  name: string;
  date?: number;
  pattern?: string;
  groove?: string;
  tracks?: number;
  kits?: string[];
  factory?: boolean;
}

/**
 * Sanitise un nom de preset en nom de fichier sûr — MÊME logique que le
 * serveur (`presets.rs`) : alphanumériques unicode + `_` + `-`, suites de `_`
 * réduites, bords retirés, repli « preset ».
 */
export function sanitizePresetName(name: string): string {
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
  return out || 'preset';
}

/** Piste → document sérialisable (snake_case, mêmes champs que le GrilleDoc). */
export function presetTrackDoc(t: TrackConfig): GrilleTrackDoc {
  return {
    channel: t.channel,
    program: t.program,
    volume: t.volume,
    mute: t.mute,
    label: t.label,
    drums: t.drums ?? false,
    bank_msb: t.bankMsb ?? 0,
    bank_lsb: t.bankLsb ?? 0,
    fx: t.fx ?? { ...FX_ZERO },
    transpose: t.transpose ?? 0,
    ...(t.kit ? { kit: t.kit } : { kit: null }),
  };
}

/** Document de piste → TrackConfig normalisée (factory de piste). */
export function presetTrackFromDoc(doc: GrilleTrackDoc): TrackConfig {
  return createTrack(doc.channel, {
    program: doc.program ?? 0,
    volume: doc.volume ?? 80,
    mute: doc.mute ?? false,
    ...(doc.label ? { label: doc.label } : {}),
    ...(doc.drums !== undefined ? { drums: doc.drums } : {}),
    ...(doc.bank_msb !== undefined ? { bankMsb: doc.bank_msb } : {}),
    ...(doc.bank_lsb !== undefined ? { bankLsb: doc.bank_lsb } : {}),
    fx: doc.fx ?? { ...FX_ZERO },
    ...(doc.transpose !== undefined ? { transpose: doc.transpose } : {}),
    kit: doc.kit ?? null,
  });
}

/**
 * FUSION des pistes d'un preset dans le projet courant — jamais de
 * suppression : une piste du projet absente du preset (ou une piste AUDIO)
 * est CONSERVÉE. Les pistes présentes dans le preset retrouvent leurs
 * valeurs mémorisées (instrument, volume, mute, FX, kit, banque) ; les
 * pistes du preset absentes du projet sont AJOUTÉES.
 */
export function mergePresetTracks(current: TrackConfig[], presetTracks: GrilleTrackDoc[]): TrackConfig[] {
  const byChannel = new Map(presetTracks.map(d => [d.channel, d]));
  const out: TrackConfig[] = current.map(t => {
    const doc = byChannel.get(t.channel);
    if (!doc) return t;
    byChannel.delete(t.channel);
    return {
      ...t,
      program: doc.program ?? t.program,
      volume: doc.volume ?? t.volume,
      mute: doc.mute ?? t.mute,
      label: doc.label ?? t.label,
      drums: doc.drums ?? t.drums,
      bankMsb: doc.bank_msb ?? t.bankMsb,
      bankLsb: doc.bank_lsb ?? t.bankLsb,
      fx: doc.fx ?? t.fx,
      transpose: doc.transpose ?? t.transpose,
      kit: doc.kit ?? null,
    };
  });
  // Pistes du preset absentes du projet → ajoutées (ordre du preset).
  for (const doc of byChannel.values()) out.push(presetTrackFromDoc(doc));
  return out;
}

/** Construit le preset de la session courante. */
export function buildSessionPreset(
  state: SessionPresetState,
  extra: Partial<SessionPreset> = {},
): SessionPreset {
  return {
    type: PRESET_TYPE,
    version: PRESET_VERSION,
    name: extra.name ?? 'Session',
    pattern: state.pattern,
    groove: state.groove,
    walkingBass: state.walkingBass,
    sig: state.sig,
    use432Hz: state.use432,
    volume: state.volume,
    reggaeVars: { ...(state.reggaeVars ?? EMPTY_REGGAE_VARS) },
    ...(state.salsaVars ? { salsaVars: { ...state.salsaVars } } : {}),
    ...(state.jazzVars ? { jazzVars: { ...state.jazzVars } } : {}),
    tracks: state.tracks.map(presetTrackDoc),
    ...(state.renderInstruments && Object.keys(state.renderInstruments).length > 0
      ? { renderInstruments: state.renderInstruments }
      : {}),
    ...extra,
  };
}

/** Parse et valide un preset (fichier serveur, import) — null si invalide. */
export function parseSessionPreset(raw: unknown): SessionPreset | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as SessionPreset;
  if (p.type !== PRESET_TYPE) return null;
  if (!Array.isArray(p.tracks) && p.pattern === undefined && p.groove === undefined) return null;
  return p;
}

/** Badges lisibles d'un preset (pattern, groove, walking, pistes, kits). */
export function presetBadges(p: Pick<SessionPreset, 'pattern' | 'groove' | 'walkingBass' | 'tracks'>): string[] {
  const out: string[] = [];
  if (p.pattern) out.push(`🥁 ${p.pattern}`);
  if (p.groove) out.push(p.groove === 'binaire' ? '♫ binaire' : '♪ ternaire');
  if (p.walkingBass) out.push('🎸 walking');
  const n = p.tracks?.length ?? 0;
  if (n > 0) out.push(`${n} piste${n > 1 ? 's' : ''}`);
  const kits = (p.tracks ?? []).map(t => t.kit).filter((k): k is string => !!k && k.trim() !== '');
  if (kits.length > 0) out.push(`🥁 ${Array.from(new Set(kits)).join(' + ')}`);
  return out;
}

/** Badges lisibles d'une entrée LÉGÈRE de la liste serveur. */
export function entryBadges(e: PresetEntry): string[] {
  const out: string[] = [];
  if (e.pattern) out.push(`🥁 ${e.pattern}`);
  if (e.groove) out.push(e.groove === 'binaire' ? '♫ binaire' : '♪ ternaire');
  const n = e.tracks ?? 0;
  if (n > 0) out.push(`${n} piste${n > 1 ? 's' : ''}`);
  for (const k of e.kits ?? []) out.push(`🥁 ${k}`);
  return out;
}

/** Horodatage lisible d'une entrée de liste (timestamp UNIX en secondes). */
export function presetDateLabel(entry: PresetEntry): string {
  if (!entry.date) return '';
  const d = new Date(entry.date * 1000);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
}

/** Pistes standard d'un projet (mêmes canaux que les DEFAULT_TRACKS de l'app). */
const T = (channel: number, label: string, program: number, volume: number, extra: Partial<GrilleTrackDoc> = {}): GrilleTrackDoc => ({
  channel, label, program, volume, mute: false, drums: false, bank_msb: 0, bank_lsb: 0, fx: { ...FX_ZERO }, kit: null, ...extra,
});

/**
 * PRESETS D'USINE — point de départ (l'utilisateur enregistre ensuite les
 * siens depuis la session courante, kits et instruments compris).
 */
export const FACTORY_PRESETS: SessionPreset[] = [
  {
    type: PRESET_TYPE,
    version: PRESET_VERSION,
    name: 'Reggae Cool',
    factory: true,
    pattern: 'reggae',
    groove: 'binaire',
    // ⚠️ Demande d'Eric (20/09/2026) : Reggae Cool = PAS de walking bass
    // (le style tient sur la basse reggae « drop » ; le walking est une
    // couleur jazz). La piste Percus, elle, fait partie du preset (canal 1,
    // kit) — elle est générée automatiquement dans ce style.
    walkingBass: false,
    sig: '4/4',
    use432Hz: false,
    volume: 127,
    reggaeVars: { ...EMPTY_REGGAE_VARS },
    tracks: [
      T(0, 'Lead', 27, 55),
      T(2, 'Bass', 33, 78),
      T(3, 'Nappes', 48, 60, { mute: true }),
      T(9, 'Drums', 1, 90),
      T(4, 'Accent', 2, 45),
      T(1, 'Percus', 0, 80, { drums: true }),
    ],
  },
  {
    type: PRESET_TYPE,
    version: PRESET_VERSION,
    name: 'Jazz Trio',
    factory: true,
    pattern: 'jazz',
    groove: 'ternaire',
    walkingBass: true,
    sig: '4/4',
    use432Hz: false,
    volume: 127,
    reggaeVars: { ...EMPTY_REGGAE_VARS },
    tracks: [
      T(0, 'Lead', 0, 72),
      T(2, 'Bass', 32, 76),
      T(3, 'Nappes', 48, 60, { mute: true }),
      T(9, 'Drums', 1, 76),
      T(4, 'Accent', 2, 50, { mute: true }),
      T(1, 'Percus', 0, 70, { drums: true, mute: true }),
    ],
  },
  {
    type: PRESET_TYPE,
    version: PRESET_VERSION,
    name: 'Salsa',
    factory: true,
    pattern: 'salsa',
    groove: 'binaire',
    walkingBass: false,
    sig: '4/4',
    use432Hz: false,
    volume: 127,
    reggaeVars: { ...EMPTY_REGGAE_VARS },
    tracks: [
      T(0, 'Lead', 0, 70),
      T(2, 'Bass', 33, 78),
      T(3, 'Nappes', 48, 55, { mute: true }),
      T(9, 'Drums', 1, 90),
      T(4, 'Accent', 2, 45, { mute: true }),
      T(1, 'Percus', 0, 80, { drums: true }),
    ],
  },
  {
    type: PRESET_TYPE,
    version: PRESET_VERSION,
    name: 'Rock',
    factory: true,
    pattern: 'rock',
    groove: 'binaire',
    walkingBass: false,
    sig: '4/4',
    use432Hz: false,
    volume: 127,
    reggaeVars: { ...EMPTY_REGGAE_VARS },
    tracks: [
      T(0, 'Lead', 30, 66),
      T(2, 'Bass', 34, 74),
      T(3, 'Nappes', 48, 52),
      T(9, 'Drums', 1, 92),
      T(4, 'Accent', 2, 55),
      T(1, 'Percus', 0, 70, { drums: true }),
    ],
  },
];

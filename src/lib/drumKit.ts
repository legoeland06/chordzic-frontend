/**
 * drumKit.ts — modèle du KIT DE BATTERIE PERSONNEL (sampler maison).
 *
 * Un kit = un mapping **note MIDI (table GM) → échantillon** + réglages par
 * pad (gain, pan, tune, boucle, groupe de choke). Les échantillons sont
 * stockés côté serveur (`~/samples/drums/kits/<kit>/`) et servis par
 * `GET /kit-file/<kit>/<file>` ; la lecture se fait en Web Audio
 * (`drumSampler.ts`).
 *
 * Formats acceptés à l'import : wav · mp3 · ogg · flac · m4a · aiff
 * (tous décodables nativement par le navigateur).
 *
 * Demande Eric 14/09/2026.
 */

/** Extensions acceptées à l'import (miroir du serveur `kits.rs`). */
export const KIT_ALLOWED_EXTS = ['wav', 'mp3', 'ogg', 'flac', 'm4a', 'aiff'] as const;

/** Taille maximale d'un échantillon (miroir serveur). */
export const KIT_MAX_BYTES = 25 * 1024 * 1024;

/** Un pad du kit : un échantillon mappé sur une note de percussion MIDI. */
export interface DrumSample {
  /** Note MIDI (table GM : 36 = grosse caisse, 38 = caisse claire…). */
  note: number;
  /** Nom de fichier STOCKÉ côté serveur (`smp_…wav`) — clé de lecture. */
  file: string;
  /** Nom d'origine (affichage) — optionnel. */
  name?: string;
  /** Gain linéaire (0..2). Défaut 1. */
  gain: number;
  /** Pan stéréo (−1..1). Défaut 0. */
  pan: number;
  /** Accordage en demi-tons (playbackRate = 2^(tune/12)). Défaut 0. */
  tune: number;
  /** Boucle le sample (défaut : one-shot). */
  loop?: boolean;
  /** Groupe de choke : un pad du même groupe COUPE les autres (ex. « hh »). */
  choke?: string | null;
  /** SENSIBILITÉ À LA VÉLOCITÉ (0..1) : 0 = toujours à plein niveau (pas de
   *  nuance), 1 = niveau proportionnel à la vélocité (touche d'un vrai sampler).
   *  Défaut 1. */
  velSens: number;
  /** DÉPART dans l'échantillon (ms) — saute l'attaque (ex. 30 ms). Défaut 0. */
  startMs: number;
  /** INVERSE la lecture du sample (reverse). Défaut false. */
  reverse?: boolean;
}

/** Un kit = un nom + ses pads. */
export interface DrumKit {
  name: string;
  samples: DrumSample[];
}

/** Info renvoyée par `GET /kits`. */
export interface KitInfo {
  name: string;
  samples: number;
}

/** Réglages par défaut d'un pad mappé. */
export const DEFAULT_PAD: Omit<DrumSample, 'note' | 'file'> = {
  gain: 1,
  pan: 0,
  tune: 0,
  loop: false,
  choke: null,
  velSens: 1,
  startMs: 0,
  reverse: false,
};

/** Groupes de pads proposés dans l'éditeur (notes GM usuelles).
 *  ⚠️ Doit couvrir TOUTES les notes que le générateur peut émettre
 *  (relevé empirique via /render-notes) — sinon des sons joués par
 *  l'arrangement n'ont pas de pad assignable (test de couverture).
 *  canal 9 : 36,37,38,40,42,43,44,45,46,47,48,49,50,51,52,53,55,57,59
 *  canal 1 (Percus) : 56,58,60,61,62,63,64,67,68,69,70,75,76,77 */
export const KIT_PAD_GROUPS: { label: string; notes: number[] }[] = [
  { label: 'Grosse caisse', notes: [36, 35] },
  { label: 'Caisse claire', notes: [38, 40, 37, 39] },
  { label: 'Charley', notes: [42, 44, 46] },
  { label: 'Cymbales', notes: [49, 57, 52, 55, 51, 53, 59] },
  { label: 'Toms', notes: [50, 48, 47, 45, 43, 41] },
  { label: 'Percussions', notes: [56, 58, 69, 70, 54, 60, 61, 62, 63, 64, 67, 68, 75, 76, 77, 81] },
];

/** Toutes les notes proposées dans l'éditeur (dédupliquées, triées). */
export function kitPadNotes(): number[] {
  return [...new Set(KIT_PAD_GROUPS.flatMap(g => g.notes))].sort((a, b) => a - b);
}

/** Groupe de choke PAR DÉFAUT d'une note (charley / ride / cymbales).
 *  ⚠️ Charley = 42 (fermé), 44 (pédale), 46 (ouvert) UNIQUEMENT — les toms
 *  43/45 ne doivent PAS être coupés par le charley. */
export function defaultChokeGroup(note: number): string | null {
  if (note === 42 || note === 44 || note === 46) return 'hh';
  if (note === 51 || note === 53 || note === 59) return 'ride';
  if (note === 49 || note === 52 || note === 55 || note === 57) return 'cym';
  return null;
}

/** Extension (minuscule) d'un nom de fichier. */
export function extOf(file: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(file);
  return m ? m[1].toLowerCase() : '';
}

/** Le fichier est-il d'un format audio accepté ? */
export function isAllowedAudio(file: string): boolean {
  return (KIT_ALLOWED_EXTS as readonly string[]).includes(extOf(file));
}

/** Taux de lecture Web Audio pour un accordage en demi-tons. */
export function playbackRateFor(tune: number): number {
  return Math.pow(2, (tune || 0) / 12);
}

/** Ramène une valeur dans [min, max] (et rejette NaN). */
function clamp(v: unknown, min: number, max: number, def: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : def;
  return Math.min(max, Math.max(min, n));
}

/** Normalise un pad issu du serveur (JSON tolérant → DrumSample sûr). */
export function parseSample(raw: unknown): DrumSample | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const note = typeof r.note === 'number' ? Math.round(r.note) : NaN;
  const file = typeof r.file === 'string' ? r.file : '';
  if (!Number.isFinite(note) || note < 0 || note > 127 || !file) return null;
  const chokeRaw = r.choke;
  const choke =
    typeof chokeRaw === 'string' && chokeRaw.trim() !== ''
      ? chokeRaw.trim()
      : chokeRaw === null || chokeRaw === undefined
        ? defaultChokeGroup(note)
        : null;
  return {
    note,
    file,
    name: typeof r.name === 'string' ? r.name : undefined,
    gain: clamp(r.gain, 0, 2, 1),
    pan: clamp(r.pan, -1, 1, 0),
    tune: clamp(r.tune, -24, 24, 0),
    loop: r.loop === true,
    // Migration : les toms 43/45 ont pu hériter du groupe « hh » par l'ancien
    // défaut (plage 42..46) — un tom ne doit pas être coupé par le charley.
    choke: (note === 43 || note === 45) && choke === 'hh' ? null : choke,
    velSens: clamp(r.velSens, 0, 1, 1),
    startMs: clamp(r.startMs, 0, 2000, 0),
    reverse: r.reverse === true,
  };
}

/** Normalise un kit issu du serveur. */
export function parseKit(raw: unknown, fallbackName = 'Kit'): DrumKit {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const name = typeof r.name === 'string' && r.name.trim() ? r.name.trim() : fallbackName;
  const list = Array.isArray(r.samples) ? r.samples : [];
  const samples: DrumSample[] = [];
  for (const s of list) {
    const p = parseSample(s);
    if (p && !samples.some(x => x.note === p.note)) samples.push(p);
  }
  samples.sort((a, b) => a.note - b.note);
  return { name, samples };
}

/** Le pad mappé sur une note (ou undefined). */
export function sampleForNote(kit: DrumKit, note: number): DrumSample | undefined {
  return kit.samples.find(s => s.note === note);
}

/** Ajoute / remplace le pad d'une note (immuable). */
export function withSample(kit: DrumKit, sample: DrumSample): DrumKit {
  const others = kit.samples.filter(s => s.note !== sample.note);
  const samples = [...others, sample].sort((a, b) => a.note - b.note);
  return { ...kit, samples };
}

/** Met à jour PARTIELLEMENT le pad d'une note (immuable ; no-op si absent). */
export function updateSample(
  kit: DrumKit,
  note: number,
  patch: Partial<Omit<DrumSample, 'note'>>,
): DrumKit {
  return {
    ...kit,
    samples: kit.samples.map(s => (s.note === note ? { ...s, ...patch, note } : s)),
  };
}

/** Retire le pad d'une note (immuable). */
export function withoutSample(kit: DrumKit, note: number): DrumKit {
  return { ...kit, samples: kit.samples.filter(s => s.note !== note) };
}

/** Le kit est-il vide (aucun échantillon) ? */
export function isEmptyKit(kit: DrumKit | null | undefined): boolean {
  return !kit || kit.samples.length === 0;
}

/** Groupes de choke PROPOSÉS dans l'éditeur (grille au lieu du texte libre). */
export const CHOKE_GROUPS: { value: string; label: string }[] = [
  { value: '', label: '— (aucun)' },
  { value: 'hh', label: 'Charley (hh)' },
  { value: 'ride', label: 'Ride' },
  { value: 'cym', label: 'Cymbales' },
  { value: 'open', label: 'Ouverts / fermés' },
];

/** Gain effectif d'un pad pour une vélocité donnée, selon sa sensibilité. */
export function velocityGain(velocity: number, velSens: number): number {
  const v = Math.min(1, Math.max(0, velocity));
  const s = Math.min(1, Math.max(0, velSens));
  return (1 - s) + s * v;
}

/** Résumé court (« 12 pads »). */
export function kitSummary(kit: DrumKit): string {
  const n = kit.samples.length;
  return n === 0 ? 'aucun pad' : `${n} pad${n > 1 ? 's' : ''}`;
}

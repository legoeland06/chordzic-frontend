/**
 * liveInstrument.ts — moteur live multi-source + instruments.
 *
 * Le pianiste joue sur le Roland et entend le son de la source choisie :
 *   - thru  : les notes reviennent au Roland (son GM interne) — défaut
 *   - vst3   : Surge XT → audio USB → haut-parleurs du Roland (637 presets)
 *   - fluid  : FluidSynth (SoundFont GM du serveur) — instrument GM au choix
 *
 * Le même sélecteur sert à l'assignation d'instruments par piste pour le
 * rendu WAV (SFZ, presets Surge, SoundFonts .sf2/.sf3, plugins VST3) — la
 * sélection est envoyée au serveur avec /render-wav au clic sur Play.
 */
import { backendUrl } from './chordUtils';

export type LiveSource = 'thru' | 'vst3' | 'fluid';

export interface LiveVst3Preset {
  name: string;
  path: string;
}

export interface LiveInstrumentState {
  source: LiveSource;
  vst3: { enabled: boolean; preset: LiveVst3Preset | null; error: string | null };
  fluid: { program: number | null; soundfont: string | null };
}

export interface SurgePreset {
  name: string;
  path: string;
  category: string;
  best: boolean;
}

export interface SoundfontInfo {
  name: string;
  path: string;
  kind: 'sf2' | 'sf3';
  size: number;
}

/** Instrument du rendu assigné à une piste — type **unique** (source :
 * `./browserSynth`, où vit aussi `deriveRenderEngine`). Évite deux
 * définitions qui pourraient diverger. */
export type { RenderInstrument } from './browserSynth';

/** Préférence persistée du moteur live. */
export interface SavedLiveInstrument {
  source: LiveSource;
  preset: string | null;
  program: number | null;
  /** Source fluid : banque .sf2/.sf3 (chemin, null = banque du serveur). */
  soundfont: string | null;
}

const STORAGE_KEY = 'chordzic_live_instrument';

/** Lit la préférence persistée (défaut : thru, rien). */
export function loadSavedLiveInstrument(): SavedLiveInstrument {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const v = JSON.parse(raw) as SavedLiveInstrument;
      const source: LiveSource =
        v.source === 'vst3' || v.source === 'fluid' ? v.source : 'thru';
      return {
        source,
        preset: typeof v.preset === 'string' ? v.preset : null,
        program: typeof v.program === 'number' ? v.program : null,
        soundfont: typeof v.soundfont === 'string' ? v.soundfont : null,
      };
    }
  } catch { /* stockage indisponible */ }
  return { source: 'thru', preset: null, program: null, soundfont: null };
}

/** Persiste la préférence du moteur live. */
export function saveLiveInstrument(saved: SavedLiveInstrument): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch { /* stockage indisponible */ }
}

/** État courant du moteur live côté serveur. */
export async function fetchLiveInstrument(): Promise<LiveInstrumentState> {
  const resp = await fetch(`${backendUrl()}/live-instrument`);
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return (await resp.json()) as LiveInstrumentState;
}

/** Options d'un changement de source. */
export interface LiveChangeOptions {
  /** Source vst3 : preset (chemin .fxp ou nom partiel). */
  preset?: string | null;
  /** Source fluid : instrument GM (0-127). */
  program?: number | null;
  /** Source fluid : SoundFont (chemin, None = celle du serveur). */
  soundfont?: string | null;
}

/**
 * Change la source du moteur live. Retourne l'état serveur ; lève une
 * erreur sinon (Roland débranché, FluidSynth absent, preset inconnu…).
 */
export async function setLiveInstrument(
  source: LiveSource,
  opts: LiveChangeOptions = {},
): Promise<LiveInstrumentState> {
  const body: Record<string, unknown> = { source };
  if (source === 'vst3' && opts.preset) body.preset = opts.preset;
  if (source === 'fluid') {
    if (opts.program != null) body.program = opts.program;
    if (opts.soundfont != null) body.soundfont = opts.soundfont;
  }
  const resp = await fetch(`${backendUrl()}/live-instrument`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await resp.json()) as { ok: boolean; error?: string; state?: LiveInstrumentState };
  if (!resp.ok || !data.ok) {
    throw new Error(data.error ?? `HTTP ${resp.status}`);
  }
  return data.state ?? { source: 'thru', vst3: { enabled: false, preset: null, error: null }, fluid: { program: null, soundfont: null } };
}

/** Liste des presets Surge (patches_factory), `best` pour le best-of ⭐. */
export async function fetchSurgePresets(): Promise<SurgePreset[]> {
  const resp = await fetch(`${backendUrl()}/vst3-presets`);
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return (await resp.json()) as SurgePreset[];
}

/** Liste des SoundFonts .sf2/.sf3 disponibles. */
export async function fetchSoundfonts(): Promise<SoundfontInfo[]> {
  const resp = await fetch(`${backendUrl()}/soundfonts-list`);
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return (await resp.json()) as SoundfontInfo[];
}

/** Regroupe les presets par catégorie (ordre du serveur conservé). */
export function groupPresets(presets: SurgePreset[]): { category: string; items: SurgePreset[] }[] {
  const map = new Map<string, SurgePreset[]>();
  for (const p of presets) {
    const list = map.get(p.category) ?? [];
    list.push(p);
    map.set(p.category, list);
  }
  return [...map.entries()].map(([category, items]) => ({ category, items }));
}

/** Filtre les presets par recherche (nom OU catégorie, insensible à la casse). */
export function filterPresets(presets: SurgePreset[], query: string): SurgePreset[] {
  const q = query.trim().toLowerCase();
  if (!q) return presets;
  return presets.filter(
    p => p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q),
  );
}

/**
 * Pas de navigation dans une liste (flèches ↑/↓) : retourne l'index du
 * prochain élément, avec rebouclage (wrap). `null` courant → premier/dernier.
 * Fonction pure (testable).
 */
export function stepInList(list: unknown[], current: unknown | null, delta: 1 | -1): number {
  if (list.length === 0) return -1;
  if (current === null) return delta === 1 ? 0 : list.length - 1;
  const idx = list.indexOf(current);
  if (idx === -1) return delta === 1 ? 0 : list.length - 1;
  return (idx + delta + list.length) % list.length;
}

/** Ordre de navigation des sources (flèches ←/→). */
export const SOURCES: LiveSource[] = ['thru', 'vst3', 'fluid'];

export function nextSource(s: LiveSource, delta: 1 | -1): LiveSource {
  const idx = SOURCES.indexOf(s);
  return SOURCES[(idx + delta + SOURCES.length) % SOURCES.length];
}

/** Noms des 128 instruments GM — source unique `./gmPrograms` (ré-export). */
import { GM_PROGRAMS } from './gmPrograms';
export { GM_PROGRAMS };

/** Formatte une taille de fichier en Ko/Mo lisible. */
export function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(0)} Mo`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} Ko`;
  return `${bytes} o`;
}

/**
 * Raccourcit un chemin pour l'affichage : le dossier personnel devient
 * `~` (ex. `/home/legoeland/soundfonts/gm.sf2` → `~/soundfonts/gm.sf2`).
 * Les autres chemins sont renvoyés tels quels.
 */
export function shortPath(path: string): string {
  const home = typeof process !== 'undefined' && process.env?.HOME
    ? process.env.HOME
    : '';
  // Repli navigateur : on ne connaît pas le HOME — on raccourcit les
  // chemins sous /home/<user>/ et /Users/<user>/ s'ils sont détectables.
  const m = /^\/(?:home\/|Users\/)([^/]+)\/(.+)$/.exec(path);
  if (home && path.startsWith(home)) return `~/${path.slice(home.length + 1)}`;
  if (m) return `~/${m[2]}`;
  return path;
}

/**
 * Libellé lisible du son actuel du moteur live (affiché sur le LivePiano
 * du moteur live) : la source + l'instrument choisi.
 */
export function liveInstrumentLabel(state: LiveInstrumentState): string {
  if (state.source === 'thru') return '🔌 Roland GM';
  if (state.source === 'vst3') {
    const p = state.vst3.preset;
    return `🎸 Surge — ${p ? p.name : 'preset par défaut'}`;
  }
  const prog = state.fluid.program ?? 0;
  // Banque explicite choisie → montrer son nom court (ex. AliceGM) ;
  // sinon la banque par défaut du serveur (MuseScore General).
  const sf = state.fluid.soundfont;
  const bank = sf ? sf.split('/').pop()?.replace(/\.(sf2|sf3)$/i, '') ?? 'FluidSynth' : 'FluidSynth';
  return `🎹 ${bank} — ${GM_PROGRAMS[prog] ?? 'GM'}`;
}

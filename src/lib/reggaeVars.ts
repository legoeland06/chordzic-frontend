/**
 * Paramètres de VARIABILITÉ du style reggae (miroir de `reggae::ReggaeVars`
 * côté serveur). Exposés dans l'UI pour élargir/réduire l'amplitude des
 * variations stylistiques (demande Eric 14/09/2026).
 *
 * Les valeurs par défaut reproduisent le comportement HISTORIQUE du
 * générateur — les noms de champs sont ceux attendus par l'API (snake_case).
 */

/** Valeurs des paramètres de variabilité reggae (0..100 sauf exception). */
export interface ReggaeVarsVals {
  fill_rate: number;
  breath_rate: number;
  hat_variety: number;
  /** Ornements de charley en DOUBLES-CROCHES (16es) — reggae BINAIRE (%). */
  hh16_rate: number;
  pedal_drop_rate: number;
  pedal_t1_rate: number;
  pedal_t4_rate: number;
  open_end_rate: number;
  open_t1_rate: number;
  ghost_rate_a: number;
  ghost_rate_b: number;
  kick_ghost_rate: number;
  ride_bell_rate: number;
  china_rate: number;
  splash_rate: number;
  bass_variety: number;
  /** Basse — notes sourdes (ghost) : une mesure sur N (2 = historique :
   *  une sur deux ; 1 = toutes ; 0 = aucune). */
  bass_ghost_every: number;
  /** Vélocité de la ghost (0..127). 127 = historique. */
  bass_ghost_vel: number;
  /** Durée de la ghost, en temps (0.125 = triple-croche, historique). */
  bass_ghost_dur: number;
  /** Nombre de VARIANTES actives des motifs (1 = toujours la même). */
  fill_variety: number;
  riff_variety: number;
  /** Humanisation du RIFF (0..100) : micro-timing, dynamique, articulation,
   *  respiration et ornements (0 = grille exacte). */
  riff_human: number;
  gimic_variety: number;
  break_variety: number;
  break2_variety: number;
}

/** Défauts = comportement historique (alignés sur le serveur). */
export const REGGAE_DEFAULTS: ReggaeVarsVals = {
  fill_rate: 25,
  breath_rate: 50,
  hat_variety: 5,
  hh16_rate: 35,
  pedal_drop_rate: 40,
  pedal_t1_rate: 15,
  pedal_t4_rate: 12,
  open_end_rate: 20,
  open_t1_rate: 12,
  ghost_rate_a: 30,
  ghost_rate_b: 55,
  kick_ghost_rate: 70,
  ride_bell_rate: 10,
  china_rate: 8,
  splash_rate: 8,
  bass_variety: 100,
  bass_ghost_every: 2,
  bass_ghost_vel: 127,
  bass_ghost_dur: 0.125,
  fill_variety: 5,
  riff_variety: 8,
  riff_human: 70,
  gimic_variety: 4,
  break_variety: 5,
  break2_variety: 4,
};

/** Métadonnées d'un paramètre (pour l'UI : libellé, groupe, bornes). */
export interface ReggaeField {
  key: keyof ReggaeVarsVals;
  label: string;
  group: string;
  min: number;
  max: number;
  /** Unité affichée (%, « variantes », ×). */
  unit?: string;
  hint?: string;
  /** Pas du curseur (défaut 1) — utile pour les valeurs décimales. */
  step?: number;
}

/** Groupes affichés dans le panneau, dans l'ordre. */
export const REGGAE_GROUPS = ['Structure', 'Charley', 'Ornements', 'Motifs', 'Basse'] as const;

export const REGGAE_FIELDS: ReggaeField[] = [
  { key: 'fill_rate', label: 'Fréquence des fills', group: 'Structure', min: 0, max: 100, unit: '%', hint: 'Mesures 3 & 6 — la batterie remplit, le reste respire' },
  { key: 'breath_rate', label: 'Respirations', group: 'Structure', min: 0, max: 100, unit: '%', hint: 'Mesures 4-5 allégées' },
  { key: 'hat_variety', label: 'Variantes de charley', group: 'Charley', min: 1, max: 5, unit: 'var.' },
  { key: 'hh16_rate', label: 'Ornements doubles-croches', group: 'Charley', min: 0, max: 100, unit: '%', hint: 'Ghosts de charley sur les 16es (richesse du jeu) — groove BINAIRE' },
  { key: 'pedal_drop_rate', label: 'Pédale sur le drop', group: 'Ornements', min: 0, max: 100, unit: '%' },
  { key: 'pedal_t1_rate', label: 'Pédale temps 1', group: 'Ornements', min: 0, max: 100, unit: '%' },
  { key: 'pedal_t4_rate', label: 'Pédale temps 4', group: 'Ornements', min: 0, max: 100, unit: '%' },
  { key: 'open_end_rate', label: 'Ouverte fin de phrase', group: 'Ornements', min: 0, max: 100, unit: '%' },
  { key: 'open_t1_rate', label: 'Ouverte temps 1', group: 'Ornements', min: 0, max: 100, unit: '%' },
  { key: 'ghost_rate_a', label: 'Ghost snare (1ʳᵉ moitié)', group: 'Ornements', min: 0, max: 100, unit: '%' },
  { key: 'ghost_rate_b', label: 'Ghost snare (2ᵉ moitié)', group: 'Ornements', min: 0, max: 100, unit: '%' },
  { key: 'kick_ghost_rate', label: 'Ghost grosse caisse', group: 'Ornements', min: 0, max: 100, unit: '%' },
  { key: 'ride_bell_rate', label: 'Ride-bell', group: 'Ornements', min: 0, max: 100, unit: '%' },
  { key: 'china_rate', label: 'China', group: 'Ornements', min: 0, max: 100, unit: '%' },
  { key: 'splash_rate', label: 'Splash', group: 'Ornements', min: 0, max: 100, unit: '%' },
  { key: 'bass_variety', label: 'Variété de la basse', group: 'Basse', min: 0, max: 300, unit: '%', hint: '100 = relevé R.json · 0 = sobre · >100 = plus libre' },
  { key: 'bass_ghost_every', label: 'Notes sourdes : 1 mesure sur', group: 'Basse', min: 0, max: 8, unit: 'm.', hint: 'Ghost de basse toutes les N mesures (2 = historique, 0 = aucune)' },
  { key: 'bass_ghost_vel', label: 'Vélocité de la ghost', group: 'Basse', min: 0, max: 127, unit: '/127', hint: '127 = la ghost claque au niveau des notes' },
  { key: 'bass_ghost_dur', label: 'Durée de la ghost', group: 'Basse', min: 0.05, max: 0.5, step: 0.025, unit: 'tps', hint: '0.125 = triple-croche (historique) — très courte = note sourde' },
  { key: 'fill_variety', label: 'Variantes de FILL', group: 'Motifs', min: 1, max: 5, unit: 'var.', hint: 'Nombre de motifs de fill actifs (1 = toujours le même)' },
  { key: 'riff_variety', label: 'Variantes de RIFF', group: 'Motifs', min: 1, max: 8, unit: 'var.' },
  { key: 'riff_human', label: 'Humanisation du RIFF', group: 'Motifs', min: 0, max: 100, unit: '%', hint: 'Micro-timing, dynamique, articulation, respiration et ornements du lead (0 = grille exacte)' },
  { key: 'gimic_variety', label: 'Figures de GIMIC', group: 'Motifs', min: 1, max: 4, unit: 'fig.' },
  { key: 'break_variety', label: 'Variantes de BREAK', group: 'Motifs', min: 1, max: 5, unit: 'var.' },
  { key: 'break2_variety', label: 'Variantes de BREAK2', group: 'Motifs', min: 1, max: 4, unit: 'var.' },
];

export interface ReggaePreset {
  key: string;
  label: string;
  vars: ReggaeVarsVals;
}

/** Presets proposés (repli local si le serveur ne répond pas). */
export const REGGAE_PRESETS: ReggaePreset[] = [
  { key: 'sobre', label: 'Sobre', vars: {
    fill_rate: 10, breath_rate: 25, hat_variety: 2, hh16_rate: 15,
    pedal_drop_rate: 20, pedal_t1_rate: 5, pedal_t4_rate: 4,
    open_end_rate: 8, open_t1_rate: 5, ghost_rate_a: 10, ghost_rate_b: 20,
    kick_ghost_rate: 30, ride_bell_rate: 4, china_rate: 2, splash_rate: 3, bass_variety: 50,
    bass_ghost_every: 3, bass_ghost_vel: 96, bass_ghost_dur: 0.125,
    fill_variety: 1, riff_variety: 1, riff_human: 25, break_variety: 1, break2_variety: 1, gimic_variety: 1 } },
  { key: 'historique', label: 'Historique', vars: { ...REGGAE_DEFAULTS } },
  { key: 'varie', label: 'Varié', vars: {
    fill_rate: 45, breath_rate: 65, hat_variety: 5, hh16_rate: 55,
    pedal_drop_rate: 60, pedal_t1_rate: 30, pedal_t4_rate: 25,
    open_end_rate: 40, open_t1_rate: 30, ghost_rate_a: 50, ghost_rate_b: 80,
    kick_ghost_rate: 88, ride_bell_rate: 25, china_rate: 20, splash_rate: 25, bass_variety: 150,
    bass_ghost_every: 2, bass_ghost_vel: 127, bass_ghost_dur: 0.125,
    fill_variety: 4, riff_variety: 6, riff_human: 85, break_variety: 4, break2_variety: 3, gimic_variety: 3 } },
  { key: 'max', label: 'Max', vars: {
    fill_rate: 70, breath_rate: 85, hat_variety: 5, hh16_rate: 75,
    pedal_drop_rate: 85, pedal_t1_rate: 50, pedal_t4_rate: 45,
    open_end_rate: 70, open_t1_rate: 55, ghost_rate_a: 80, ghost_rate_b: 100,
    kick_ghost_rate: 100, ride_bell_rate: 50, china_rate: 45, splash_rate: 50, bass_variety: 220,
    bass_ghost_every: 1, bass_ghost_vel: 127, bass_ghost_dur: 0.0625,
    fill_variety: 5, riff_variety: 8, riff_human: 100, break_variety: 5, break2_variety: 4, gimic_variety: 4 } },
];

/** Les paramètres sont-ils ceux par défaut (historique) ? */
export function isReggaeDefault(v: ReggaeVarsVals): boolean {
  return REGGAE_FIELDS.every(f => v[f.key] === REGGAE_DEFAULTS[f.key]);
}

/** Borne une valeur dans les limites de son champ. */
export function clampReggaeVars(v: Partial<ReggaeVarsVals>): ReggaeVarsVals {
  const out = { ...REGGAE_DEFAULTS };
  for (const f of REGGAE_FIELDS) {
    const val = v[f.key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      const clamp = Math.min(f.max, Math.max(f.min, val));
      const pas = f.step ?? 1;
      // Arrondi au PAS (décimal pour la durée de la ghost), sans dépasser.
      const arrondi = pas >= 1 ? Math.round(clamp) : Math.round(clamp / pas) * pas;
      out[f.key] = Math.min(f.max, Math.max(f.min, Number(arrondi.toFixed(3))));
    }
  }
  return out;
}

/** Chargée depuis le serveur (GET /reggae-vars) — défauts + presets. */
export interface ReggaeVarsCatalog {
  defaults: ReggaeVarsVals;
  presets: ReggaePreset[];
}

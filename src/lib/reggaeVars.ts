/**
 * Variabilité reggae — MIROIR du moteur (paramètres de style du générateur).
 *
 * ⚠️ DEPUIS le 24/09/2026, ce module ne contient PLUS aucun catalogue :
 * libellés, groupes, bornes, pas, unités, aides, valeurs par défaut et
 * presets sont servis par le MOTEUR (`GET /reggae-vars`, source unique
 * `reggae::fields_catalog`) — exactement comme les annotations
 * (`GET /annotations`). Conséquence : **ajouter un paramètre se fait
 * uniquement côté serveur** (1 champ + 1 entrée `KEYS` + 1 métadonnée, un
 * test de complétude échoue si l'un manque) ; l'UI suit toute seule.
 *
 * Avant, la table des champs (libellés/bornes/groupes) et les valeurs par
 * défaut étaient DUPLIQUÉES ici : une divergence passait inaperçue.
 */

/** Valeurs des paramètres (clés = celles servies par le moteur). */
export type ReggaeVarsVals = Record<string, number>;

/** Métadonnée d'un paramètre d'UI (miroir de `reggae::FieldInfo`). */
export interface ReggaeField {
  key: string;
  label: string;
  group: string;
  min: number;
  max: number;
  /** Pas du curseur (décimal pour les durées). */
  step: number;
  /** Unité affichée (« % », « var. », « m. », « tps »…). */
  unit: string;
  hint?: string;
}

export interface ReggaePreset {
  key: string;
  label: string;
  vars: ReggaeVarsVals;
}

/** Catalogue complet servi par `GET /reggae-vars`. */
export interface ReggaeVarsCatalog {
  defaults: ReggaeVarsVals;
  presets: ReggaePreset[];
  fields: ReggaeField[];
  groups: string[];
}

/** Amorçage AVANT le chargement du catalogue : objet VIDE. Le moteur applique
 *  ses propres défauts (`#[serde(default)]` sur `ReggaeVars`) — aucune valeur
 *  n'est dupliquée côté front. */
export const EMPTY_REGGAE_VARS: ReggaeVarsVals = {};

let cache: ReggaeVarsCatalog | null = null;

/** Efface le cache (tests / changement de serveur). */
export function resetReggaeCatalogCache(): void {
  cache = null;
}

/** Charge (une seule fois) le catalogue du moteur. */
export async function loadReggaeCatalog(url?: string): Promise<ReggaeVarsCatalog> {
  if (cache) return cache;
  const base = url ?? (typeof window !== 'undefined' ? `${location.protocol}//${location.hostname}:4000` : 'http://127.0.0.1:4000');
  const res = await fetch(`${base}/reggae-vars`);
  if (!res.ok) throw new Error(`GET /reggae-vars → HTTP ${res.status}`);
  const j = (await res.json()) as Partial<ReggaeVarsCatalog>;
  cache = {
    defaults: j.defaults ?? {},
    presets: j.presets ?? [],
    fields: j.fields ?? [],
    groups: j.groups ?? [],
  };
  return cache;
}

/** Vrai si les valeurs sont celles par défaut du moteur. */
export function isReggaeDefault(
  v: ReggaeVarsVals,
  fields: ReggaeField[],
  defaults: ReggaeVarsVals,
): boolean {
  return fields.every(f => (v[f.key] ?? defaults[f.key]) === defaults[f.key]);
}

/** Borne les valeurs dans les limites du catalogue (pas respecté → arrondi). */
export function clampReggaeVars(
  v: Partial<ReggaeVarsVals>,
  fields: ReggaeField[],
  defaults: ReggaeVarsVals,
): ReggaeVarsVals {
  const out: ReggaeVarsVals = { ...defaults };
  for (const f of fields) {
    const val = v[f.key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      const clamp = Math.min(f.max, Math.max(f.min, val));
      const pas = f.step > 0 ? f.step : 1;
      // Arrondi au PAS (décimal pour les durées), sans sortir des bornes.
      const arrondi = pas >= 1 ? Math.round(clamp) : Math.round(clamp / pas) * pas;
      out[f.key] = Math.min(f.max, Math.max(f.min, Number(arrondi.toFixed(3))));
    }
  }
  return out;
}

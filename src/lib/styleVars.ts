/**
 * styleVars — catalogues de VARIABILITÉ des styles SALSA et JAZZ.
 *
 * Même contrat que `reggaeVars` : le MOTEUR est la source unique des
 * métadonnées (libellés, groupes, bornes, pas, unités, aides, défauts,
 * presets). Le frontend ne recopie RIEN et génère ses curseurs depuis
 * `GET /salsa-vars` et `GET /jazz-vars`.
 *
 * Le composant d'affichage (`ReggaeVarsPanel`) est générique : il reçoit
 * le titre, l'icône et le catalogue de chaque style.
 */
import type { ReggaeVarsCatalog } from './reggaeVars';

export type StyleKey = 'salsa' | 'jazz';

const cache: Partial<Record<StyleKey, ReggaeVarsCatalog>> = {};

/** Efface le cache (tests / changement de serveur). */
export function resetStyleCatalogCache(): void {
  delete cache.salsa;
  delete cache.jazz;
}

/** Charge (une seule fois par style) le catalogue du moteur. */
export async function loadStyleCatalog(
  style: StyleKey,
  url?: string,
): Promise<ReggaeVarsCatalog> {
  const cached = cache[style];
  if (cached) return cached;
  const base = url ?? (typeof window !== 'undefined'
    ? `${location.protocol}//${location.hostname}:4000`
    : 'http://127.0.0.1:4000');
  const res = await fetch(`${base}/${style}-vars`);
  if (!res.ok) throw new Error(`GET /${style}-vars → HTTP ${res.status}`);
  const j = (await res.json()) as Partial<ReggaeVarsCatalog>;
  const cat: ReggaeVarsCatalog = {
    defaults: j.defaults ?? {},
    presets: j.presets ?? [],
    fields: j.fields ?? [],
    groups: j.groups ?? [],
  };
  cache[style] = cat;
  return cat;
}

/**
 * layoutPrefs — préférences de DISPOSITION de l'interface, **persistées par
 * appareil** (localStorage), sous une seule clé versionnée.
 *
 * Objectif (chantier CSS, 23/09/2026) : que la disposition survive à
 * l'actualisation et s'adapte au zoom / à l'écran du laptop, au lieu d'être
 * remise à zéro à chaque chargement. Prépare le socle des zones
 * redimensionnables / réordonnables (react-resizable-panels + reorder maison).
 *
 * ⚠️ RÈGLE : on ne persiste QUE des préférences de disposition (états
 * ouverts/repliés, onglet actif, ordre, tailles) — JAMAIS de données
 * musicales (elles vivent dans le document de projet).
 *
 * Toutes les opérations sont sûres : si localStorage est indisponible (mode
 * privé, quota, jsdom sans storage), on retombe silencieusement sur l'état en
 * mémoire sans jamais lever d'exception.
 */

import { useCallback, useState } from 'react';

const NS = 'chordzic_layout_v1';

/** Lit l'objet complet des préférences (jamais d'exception). */
export function readLayoutPrefs(): Record<string, unknown> {
  try {
    const raw = localStorage.getItem(NS);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Onglet actif du panneau supérieur. L'onglet 🎼 « Live » a été SUPPRIMÉ le
 *  24/09/2026 : une préférence persistée « live » — ou toute valeur inconnue —
 *  retombe sur 🎹 Piano (sinon le panneau s'ouvrirait sur du vide). */
export type PanelTab = 'piano' | 'mixer' | 'structure' | 'capsules' | 'vars' | 'learn';

export function normalizePanelTab(v: unknown): PanelTab {
  return v === 'mixer' || v === 'structure' || v === 'capsules' || v === 'vars' || v === 'learn'
    ? v
    : 'piano';
}

/** Valeur d'une préférence, ou `fallback` si absente/illisible. */
export function getLayoutPref<T>(key: string, fallback: T): T {
  const all = readLayoutPrefs();
  return Object.prototype.hasOwnProperty.call(all, key) ? (all[key] as T) : fallback;
}

/** Écrit une préférence (fusion avec l'existant). Renvoie `value`. */
export function setLayoutPref<T>(key: string, value: T): T {
  try {
    const all = readLayoutPrefs();
    all[key] = value;
    localStorage.setItem(NS, JSON.stringify(all));
  } catch {
    /* stockage indisponible : on garde la valeur en mémoire côté React */
  }
  return value;
}

/** Efface TOUTES les préférences de disposition (bouton « Réinitialiser »). */
export function resetLayoutPrefs(): void {
  try {
    localStorage.removeItem(NS);
  } catch {
    /* rien à faire */
  }
}

/** Valeurs par défaut de la disposition (source unique pour le reset).
 *  Typées explicitement : les booléens restent `boolean` (sinon `as const`
 *  les figerait en littéraux et casserait `set(v => !v)`), `panelTab`
 *  garde son union. */
export const LAYOUT_DEFAULTS: {
  panelOpen: boolean;
  panelTab: 'piano' | 'mixer' | 'structure' | 'capsules' | 'vars' | 'learn';
  reggaeVarsOpen: boolean;
  chordGridOpen: boolean;
  chordInputOpen: boolean;
  filesPanelOpen: boolean;
  serverAudio: boolean;
} = {
  panelOpen: true,
  panelTab: 'piano',
  reggaeVarsOpen: false,
  chordGridOpen: true,
  chordInputOpen: false,
  filesPanelOpen: true,
  serverAudio: false,
};

/**
 * Clé localStorage utilisée par react-resizable-panels pour un `autoSaveId`
 * donné (format interne de la lib : `react-resizable-panels:<autoSaveId>`).
 */
export function panelGroupStorageKey(autoSaveId: string): string {
  return `react-resizable-panels:${autoSaveId}`;
}

/**
 * Vrai si une disposition de panneaux a DÉJÀ été mémorisée (l'utilisateur a
 * glissé une poignée). Dans ce cas on ne doit PAS ré-appliquer le défaut en
 * pixels (sinon chaque redimensionnement de fenêtre écraserait son réglage).
 */
export function hasSavedPanelLayout(autoSaveId: string): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(panelGroupStorageKey(autoSaveId)) !== null;
  } catch {
    return false;
  }
}

/**
 * Convertit une taille en PIXELS en pourcentage — unité imposée par
 * react-resizable-panels (« All units must be in percentages; pixel values
 * should be pre-converted »).
 *
 * `targetPx` est borné par `minPx`/`maxPx` puis rapporté à `containerPx`.
 * Si le conteneur n'est pas (encore) mesuré (`containerPx <= 0`), on renvoie
 * `fallbackPct` : l'appelant réappliquera la conversion une fois la largeur
 * connue (mesure ResizeObserver).
 */
export function panelPctFromPx(
  targetPx: number,
  containerPx: number,
  opts: { minPx?: number; maxPx?: number; fallbackPct?: number } = {},
): number {
  const { minPx = 0, maxPx = Number.POSITIVE_INFINITY, fallbackPct = 14 } = opts;
  if (!(containerPx > 0)) return fallbackPct;
  const px = Math.min(Math.max(targetPx, minPx), Math.min(maxPx, containerPx));
  const pct = (px * 100) / containerPx;
  // Bornes dures : jamais une zone nulle ni quasi pleine.
  return Math.min(95, Math.max(1, Math.round(pct * 1000) / 1000));
}

/**
 * Efface les dispositions mémorisées d'un ou plusieurs groupes de panneaux
 * (clés internes de react-resizable-panels). À appeler depuis le bouton
 * « Réinitialiser la disposition ».
 */
export function resetPanelLayouts(autoSaveIds: readonly string[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    for (const id of autoSaveIds) localStorage.removeItem(panelGroupStorageKey(id));
  } catch {
    /* rien à faire */
  }
}

/**
 * useState persisté dans les préférences de disposition.
 * Même signature qu'un useState ; la valeur est relue au montage.
 */
export function useLayoutPref<T>(
  key: string,
  initial: T,
): [T, (next: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => getLayoutPref(key, initial));
  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      setValue((prev) => setLayoutPref(key, typeof next === 'function' ? (next as (p: T) => T)(prev) : next));
    },
    [key],
  );
  return [value, set];
}

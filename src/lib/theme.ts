/**
 * theme — thème clair / sombre de l'application.
 *
 * Le CSS est écrit avec des VARIABLES (`--c-panel`, `--c-line`, …) : le thème
 * se contente de changer leur valeur sur `<html data-theme="light|dark">`,
 * sans re-render React. Les échelles Tailwind (bg-gray-800, text-gray-300…)
 * sont également remappées par rôle en mode clair (voir `index.css`).
 *
 * Le choix est mémorisé dans localStorage ; à défaut, on suit la préférence
 * du système (`prefers-color-scheme`).
 */

import { useEffect, useState } from 'react';

export type Theme = 'dark' | 'light';

/** Événement émis à chaque changement de thème (canvas / SVG à redessiner). */
export const THEME_EVENT = 'chordzic:theme';

export const THEME_KEY = 'chordzic_theme';

/** Lit le thème mémorisé (tolérant : tests, stockage indisponible). */
export function lireTheme(): Theme | null {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === 'light' || v === 'dark' ? v : null;
  } catch {
    return null;
  }
}

/** Thème initial : préférence mémorisée, sinon celle du système. */
export function themeInitial(): Theme {
  const memorise = lireTheme();
  if (memorise) return memorise;
  try {
    return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

/** Applique le thème au document (attribut `data-theme` sur `<html>`). */
export function appliquerTheme(t: Theme): void {
  try {
    document.documentElement.dataset.theme = t;
    document.documentElement.style.colorScheme = t;
    // Prévient les composants qui dessinent en CANVAS (PianoRoll, accords) :
    // leurs couleurs sont en JS, il faut les redessiner.
    window.dispatchEvent(new CustomEvent<Theme>(THEME_EVENT, { detail: t }));
  } catch {
    /* pas de DOM (tests) : rien à faire */
  }
}

/** Mémorise + applique. */
export function definirTheme(t: Theme): void {
  try {
    localStorage.setItem(THEME_KEY, t);
  } catch {
    /* stockage indisponible : le thème ne vaut que pour la session */
  }
  appliquerTheme(t);
}

/** Inverse le thème courant. */
export function basculerTheme(t: Theme): Theme {
  const suivant: Theme = t === 'dark' ? 'light' : 'dark';
  definirTheme(suivant);
  return suivant;
}


/** Thème courant côté React (se met à jour à chaque bascule). */
export function useTheme(): Theme {
  const [t, setT] = useState<Theme>(() => {
    try {
      const v = document.documentElement.dataset.theme;
      return v === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  useEffect(() => {
    const onChange = (e: Event) => {
      const d = (e as CustomEvent<Theme>).detail;
      if (d === 'light' || d === 'dark') setT(d);
    };
    window.addEventListener(THEME_EVENT, onChange);
    return () => window.removeEventListener(THEME_EVENT, onChange);
  }, []);
  return t;
}

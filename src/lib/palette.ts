/**
 * palette — couleurs des surfaces dessinées en CANVAS (Piano Roll, graphe
 * d'accords). Le thème CSS ne les atteint pas : elles sont résolues ici par
 * thème, et les composants se redessinent sur l'événement `chordzic:theme`.
 */
import type { Theme } from './theme';

export type PaletteCanvas = {
  /** Fond du canvas. */
  fond: string;
  /** Grille fine (temps). */
  grille: string;
  /** Grille de mesure. */
  grilleForte: string;
  /** Graduations / texte discret. */
  texte: string;
  /** Touches noires du clavier. */
  toucheNoire: string;
  /** Touches blanches du clavier. */
  toucheBlanche: string;
  /** Filet des touches. */
  toucheFilet: string;
  /** Étiquette de touche (nom de note). */
  toucheTexte: string;
  /** Fond du panneau fermé (modal). */
  panneau: string;
};

const SOMBRE: PaletteCanvas = {
  fond: '#1a1b26',
  grille: '#2a2b3e',
  grilleForte: '#3a3b5e',
  texte: '#4a4b6e',
  toucheNoire: '#2d2d3f',
  toucheBlanche: '#3a3a4e',
  toucheFilet: '#4a4a5e',
  toucheTexte: '#d8d8ec',
  panneau: '#0e1016',
};

const CLAIR: PaletteCanvas = {
  fond: '#f8fafc',
  grille: '#e2e8f0',
  grilleForte: '#cbd5e1',
  texte: '#64748b',
  toucheNoire: '#dbe3ec',
  toucheBlanche: '#ffffff',
  toucheFilet: '#cbd5e1',
  toucheTexte: '#1e293b',
  panneau: '#eef2f7',
};

/** Palette canvas du thème demandé. */
export function paletteCanvas(t: Theme): PaletteCanvas {
  return t === 'light' ? CLAIR : SOMBRE;
}

/** Couleur de piste (identité des canaux) — assombrie en mode clair pour
 *  rester lisible sur fond blanc. */
export function couleurPiste(hex: string, t: Theme): string {
  if (t !== 'light') return hex;
  const m = hex.match(/^#([0-9a-f]{6})$/i);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const f = (v: number) => Math.round(v * 0.48);
  return `rgb(${f(r)}, ${f(g)}, ${f(b)})`;
}

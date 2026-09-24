//! Constantes et helpers d'affichage du DAW (extraits de DawView.tsx,
//! découpage du 24/09/2026) — aucune logique changée.

import { backendUrl } from '../../lib/chordUtils';
import type { PianoNote } from '../../lib/pianoRollTypes';

export const API_BASE = backendUrl();

// Tag unique de build — BUMPER À CHAQUE DÉPLOIEMENT pour vérifier le cache.
export const AUDIO_BUILD_TAG = 'dbg10-0135';

// ── Mini-panneau de débogage audio (coin bas droit, hors React) ─────────
// Journalise les transitions REC/STOP pour diagnostiquer à distance sans F12.
declare global {
  interface Window { __audioDbg?: (msg: string) => void }
}
export function audioDbgInit() {
  if (window.__audioDbg) return;
  const el = document.createElement('div');
  el.id = 'audio-dbg';
  el.style.cssText = 'position:fixed;right:6px;bottom:6px;z-index:9999;max-width:44vw;font:9px/1.35 monospace;color:#9fe8ff;background:rgba(0,0,0,.82);border:1px solid #2b4a55;border-radius:6px;padding:4px 6px;white-space:pre-wrap;pointer-events:none;';
  document.body.appendChild(el);
  const lines: string[] = [];
  window.__audioDbg = (msg: string) => {
    lines.push(`${new Date().toLocaleTimeString('fr-FR', { hour12: false })} ${msg}`);
    if (lines.length > 14) lines.shift();
    el.textContent = lines.join('\n');
  };
  window.__audioDbg(`build ${AUDIO_BUILD_TAG}`);
  // Capture les erreurs globales (crash muet = ligne dans le badge)
  window.addEventListener('error', (ev) => {
    window.__audioDbg?.('⚠️ window.onerror : ' + (ev.message || String(ev.error)));
  });
  window.addEventListener('unhandledrejection', (ev) => {
    window.__audioDbg?.('⚠️ rejet non géré : ' + (ev.reason instanceof Error ? ev.reason.message : String(ev.reason)));
  });
}
// ⚠️ Badge de logs = OUTIL DE DEV (Vite :5176) — jamais en prod (:4000),
// où il n'y a ni badge ni capture d'erreurs (règle Eric 20:14).
if (import.meta.env.DEV && typeof document !== 'undefined') audioDbgInit();
export const LANE_PPB = 24;
/** Zoom horizontal des lanes : plage 0.25× – 8× (6 à 192 px/beat). */
export const LANE_ZOOM_MAX = LANE_PPB * 8;

/** Métadonnées des ZONES du cœur (ordre personnalisable — phase 2).
 *  Source unique des tailles par défaut / bornes / repliabilité. */
export const ZONE_META: Record<string, { label: string; defaultSize: number; minSize: number; collapsible: boolean }> = {
  transport: { label: 'Transport', defaultSize: 12, minSize: 5, collapsible: true },
  controle: { label: 'Panneau de contrôle', defaultSize: 22, minSize: 8, collapsible: true },
  superieur: { label: 'Panneau supérieur (piano / mixer)', defaultSize: 22, minSize: 6, collapsible: true },
  timeline: { label: 'Pistes (timeline)', defaultSize: 40, minSize: 10, collapsible: false },
};
/** Ordre par DÉFAUT des zones du cœur (haut → bas). */
export const ZONE_ORDER_DEFAULT = ['transport', 'controle', 'superieur', 'timeline'];
/** Largeur par défaut (px) de la colonne des noms de pistes (timeline). */
export const TIMELINE_NAMES_PX = 168;
export const TIMELINE_NAMES_MIN_PX = 120;
export const TIMELINE_NAMES_MAX_PX = 460;
/** Pixels par demi-ton quand une lane est agrandie. */
export const PITCH_PX = 6;
/** Hauteur d'une lane fine (défaut). */
export const LANE_COMPACT_H = 26;
/** Hauteur d'une lane de piste AUDIO (waveform + boutons REC/STOP).
 * ≈ 1,5 × la lane MIDI compacte (30 px avec sa bordure) — les pistes
 * audio portent une waveform, elles méritent plus d'air (règle Eric). */
export const AUDIO_LANE_H = 45;
/** Hauteur d'une lane agrandie : accueille le PianoRoll intégré (éditable). */
export const LANE_PIANOROLL_H = 300;
/** Durée minimale affichée (beats). */
export const MIN_BEATS = 16;

/** Couleur d'une piste selon son canal (cohérent avec TrackPanel). */
export const trackColor = (ch: number) =>
  ch === 0 ? '#60a5fa'
  : ch === 2 ? '#fbbf24'
  : ch === 3 ? '#c084fc'
  : ch === 9 ? '#f87171'
  : ch === 4 ? '#34d399'
  : '#26d3ff';

/** Icône d'une piste selon son canal. */
export const trackIcon = (ch: number) =>
  ch === 0 ? '🎹' : ch === 2 ? '🎸' : ch === 3 ? '🎻' : ch === 9 ? '🥁' : '🎼';

/** Kits de percussion du Roland JUNO-D6/D7/D8 (ZEN-Core) — banques MIDI
 * (MSB/LSB) + program. Noms par défaut : PR-A / COMMON / USER + numéro
 * (identifiables à l'oreille sur le synthé). */
export const JUNO_DRUM_KITS = [
  ...Array.from({ length: 37 }, (_, i) => ({ key: `pra:${i + 1}`, label: `JUNO PR-A ${String(i + 1).padStart(2, '0')}`, msb: 70, lsb: 74, program: i + 1 })),
  ...Array.from({ length: 74 }, (_, i) => ({ key: `common:${i + 1}`, label: `JUNO COMMON ${String(i + 1).padStart(2, '0')}`, msb: 86, lsb: 65, program: i + 1 })),
  ...Array.from({ length: 16 }, (_, i) => ({ key: `user:${i + 1}`, label: `JUNO USER ${String(i + 1).padStart(2, '0')}`, msb: 70, lsb: 7, program: i + 1 })),
];

// ─── Props ─────────────────────────────────────────────────────────────

/** Tableau vide STABLE (même référence) — éviter les re-renders en boucle
 * quand une prop tableau est mémoïsée avec `?? EMPTY_NOTES`. */
export const EMPTY_NOTES: PianoNote[] = [];

/** Hauteur d'une lane selon son état (partagée entre le panneau des
 * labels et le panneau des canvas pour un alignement parfait).
 * Mode détail (défaut) : hauteur proportionnelle au registre des notes ;
 * piste vide = hauteur minimale. */
export function laneHeightFor(notes: PianoNote[], detailed: boolean): number {
  if (!detailed) return LANE_COMPACT_H;
  if (notes.length === 0) return 48;
  let mn = 127, mx = 0;
  for (const n of notes) { if (n.pitch < mn) mn = n.pitch; if (n.pitch > mx) mx = n.pitch; }
  return Math.max(48, (Math.min(127, mx + 2) - Math.max(0, mn - 2) + 1) * PITCH_PX);
}

/// Décompte d'enregistrement (temps) avant le premier clic du métronome.
export const REC_COUNTDOWN_BEATS = 4;

/** Hauteur de la barre des locators (px) — loge la règle graduée des mesures. */
export const LOC_BAR_H = 26;

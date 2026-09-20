/**
 * markers.ts — PISTE REPÈRES (marqueurs d'intervalle) du DAW.
 *
 * Demande Eric (18/09/2026) : « ajouter en amont de toutes les pistes une
 * piste Repères (éditable : nom du drapeau, début, fin, couleur). Cette piste
 * donne une couleur pour chaque nouvel intervalle créé. Les repères sont
 * déplaçables comme la tête de lecture et répondent aux exigences du
 * snapToGrid. Les intervalles ne peuvent pas se chevaucher ; lors du
 * déplacement d'un repère, les largeurs des bandes se mettent à jour
 * simultanément. Si la structure d'un morceau est donnée, des repères sont
 * automatiquement créés avant même que l'utilisateur n'en crée lui-même. »
 *
 * Fonctions PURES (testées) : création, régénération depuis la structure
 * (`<Intro>`, `<Couplet>`…), normalisation anti-chevauchement, déplacement
 * (bords / bande entière) avec snap-to-grid, sérialisation du document.
 */
import type { GrilleEvent } from '../types/chord';
import { snapToGrid } from './pianoRollTypes';

/** Un repère : un INTERVALLE nommé [startBeat, endBeat[ de la timeline. */
export interface MarkerDoc {
  id: string;
  /** Nom du drapeau (affiché sur la bande). */
  label: string;
  /** Début (beats). */
  startBeat: number;
  /** Fin (beats, exclusive). */
  endBeat: number;
  /** Couleur de la bande, « #rrggbb ». */
  color: string;
  /** true = repère GÉNÉRÉ depuis la structure (balises) — il est régénéré
   *  automatiquement ; toute édition de l'utilisateur le « détache » (auto
   *  passe à false) et il est conservé tel quel. */
  auto?: boolean;
}

/** Longueur minimale d'un repère (beats) — jamais un intervalle vide. */
export const MIN_MARKER_BEATS = 0.25;

/**
 * TOLÉRANCE de « dépassement » de fin de morceau (beats) — BUG du 20/09/2026.
 *
 * L'humanisation du moteur (micro-timing du riff ±0,05 temps, drums ±1/48)
 * fait finir une note une POUSSIÈRE après la dernière mesure : mesuré en réel,
 * une grille de 8 mesures (32 temps) produit des drums qui finissent à
 * **32,0146** au lieu de 32. Ce n'est pas du contenu, c'est du jeu.
 *
 * Sans cette tolérance, `Math.ceil` transformait ce cheveu en **33** → la piste
 * REPÈRES s'étirait d'un temps entier de trop (et le dépassement était
 * « systématique » : dès qu'il y a des notes générées, il apparaît — donc
 * après un Play, et il survit à l'actualisation puisqu'il est sauvegardé).
 * 1/16 de temps ≈ 31 ms à 120 BPM : large pour l'humanisation, étroit pour du
 * vrai contenu (une note posée au snap 1/4 ne sera jamais absorbée).
 */
export const MARKER_OVERHANG_TOL_BEATS = 1 / 16;

/**
 * Longueur du morceau (en beats, ENTIER) pour la piste REPÈRES.
 *
 * Prend le plus grand de : longueur des accords, fin de la dernière note,
 * minimum d'affichage — puis arrondit À L'ENTIER le plus proche EN ABSORBANT
 * le dépassement d'humanisation (< `MARKER_OVERHANG_TOL_BEATS`).
 */
export function markerTotalBeats(
  chordBeats: number,
  lastNoteEnd: number,
  minBeats = 16,
): number {
  const total = Math.max(minBeats, chordBeats, lastNoteEnd);
  const entier = Math.floor(total);
  return total - entier < MARKER_OVERHANG_TOL_BEATS ? entier : Math.ceil(total);
}

/** Palette par TYPE de section (les mêmes familles que les rubriques du PDF,
 *  éclaircies pour un fond sombre). */
export const MARKER_TAG_COLORS: Record<string, string> = {
  Intro: '#2f5bd8',
  Couplet: '#2f9e5f',
  Refrain: '#a05ce0',
  Pont: '#d97f2b',
  Lyrics: '#25b8c4',
  Titre: '#c8a24a',
};

/** Couleurs de repli (tags inconnus), dans l'ordre. */
export const MARKER_FALLBACK_COLORS = [
  '#2f5bd8', '#2f9e5f', '#a05ce0', '#d97f2b',
  '#25b8c4', '#c8a24a', '#e0576b', '#7d8fd8',
];

/** Identifiant unique d'un repère (compteur + horloge). */
let markerSeq = 0;
export function makeMarkerId(): string {
  markerSeq += 1;
  return `mk${Date.now().toString(36)}${markerSeq.toString(36)}`;
}

// ── Couleurs ─────────────────────────────────────────────────────────

function clamp255(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

/** « #rrggbb » → [r, g, b] (noir si invalide). */
export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex ?? '').trim());
  if (!m) return [0, 0, 0];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** [r, g, b] → « #rrggbb ». */
export function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map(v => clamp255(v).toString(16).padStart(2, '0')).join('')}`;
}

/** Éclaircit (t > 0) ou assombrit (t < 0) une couleur, t ∈ [-1, 1]. */
export function shadeHex(hex: string, t: number): string {
  const [r, g, b] = hexToRgb(hex);
  const f = (v: number) => (t >= 0 ? v + (255 - v) * t : v * (1 + t));
  return rgbToHex(f(r), f(g), f(b));
}

/** Couleur d'un repère selon le TAG de section et son OCCURRENCE (Couplet 1,
 *  Couplet 2… se distinguent par une nuance, la famille reste la même). */
export function colorForTag(tag: string, occurrence = 1): string {
  const base = MARKER_TAG_COLORS[tag] ?? MARKER_FALLBACK_COLORS[hashTag(tag) % MARKER_FALLBACK_COLORS.length];
  const n = Math.max(1, occurrence) - 1;
  if (n === 0) return base;
  // Alternance clair/sombre : lisible quel que soit le nombre de sections.
  const step = 0.14;
  return shadeHex(base, n % 2 === 1 ? step * Math.ceil(n / 2) : -step * (n / 2));
}

function hashTag(tag: string): number {
  let h = 2166136261;
  for (let i = 0; i < tag.length; i++) {
    h ^= tag.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/** Couleur « libre » suivante (création manuelle) : on évite de reprendre une
 *  couleur déjà utilisée, sinon on cycle la palette. */
export function nextMarkerColor(markers: Array<{ color: string }>): string {
  const used = new Set(markers.map(m => (m.color ?? '').toLowerCase()));
  const free = MARKER_FALLBACK_COLORS.find(c => !used.has(c));
  return free ?? MARKER_FALLBACK_COLORS[markers.length % MARKER_FALLBACK_COLORS.length];
}

// ── Création ─────────────────────────────────────────────────────────

/** Fabrique un repère (couleur fournie ou libre). */
export function makeMarker(
  label: string,
  startBeat: number,
  endBeat: number,
  opts: { color?: string; auto?: boolean; existing?: Array<{ color: string }> } = {},
): MarkerDoc {
  const start = Math.max(0, startBeat);
  const end = Math.max(start + MIN_MARKER_BEATS, endBeat);
  return {
    id: makeMarkerId(),
    label,
    startBeat: start,
    endBeat: end,
    color: opts.color ?? nextMarkerColor(opts.existing ?? []),
    ...(opts.auto ? { auto: true } : {}),
  };
}

// ── Génération depuis la structure ───────────────────────────────────

/** Repères AUTOMATIQUES depuis les événements de structure : chaque balise de
 *  section (`<Intro>`, `<Couplet>`…) ouvre un intervalle qui court jusqu'à la
 *  balise SUIVANTE (ou la fin du morceau). Ex. `<Intro>1:Cm 1:Dm</Intro>`
 *  (2 mesures en 4/4) → repère « Intro » de 0 à 8 beats = 1.1 → 3.1. */
export function autoMarkersFromStructure(
  structure: GrilleEvent[] | undefined | null,
  totalBeats: number,
): MarkerDoc[] {
  const tags = (structure ?? []).filter((e) => typeof e?.tag === 'string' && e.tag && Number.isFinite(e.beat));
  if (tags.length === 0) return [];
  const sorted = [...tags].sort((a, b) => a.beat - b.beat);
  const end = Math.max(0, Math.ceil(totalBeats));
  const occurrences = new Map<string, number>();
  const out: MarkerDoc[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const ev = sorted[i];
    const tag = String(ev.tag);
    const start = Math.max(0, ev.beat);
    // Fin = début de la balise suivante (intervalle des sections), sinon fin
    // du morceau — bornée pour rester cohérente si la grille change.
    const nextStart = i + 1 < sorted.length ? sorted[i + 1].beat : end;
    const stop = Math.min(Math.max(nextStart, start), Math.max(end, start + MIN_MARKER_BEATS));
    if (stop <= start) continue; // balises superposées → pas d'intervalle
    const occ = (occurrences.get(tag) ?? 0) + 1;
    occurrences.set(tag, occ);
    out.push({
      id: makeMarkerId(),
      label: tag,
      startBeat: start,
      endBeat: stop,
      color: colorForTag(tag, occ),
      auto: true,
    });
  }
  return out;
}

// ── Normalisation (tri, bornes, anti-chevauchement) ──────────────────

/** Trie par début (à égalité : les repères MANUELS d'abord), borne dans
 *  [0, totalBeats] et supprime les chevauchements : un intervalle ne peut
 *  jamais empiéter sur le suivant. Les repères impossibles sont écartés. */
export function normalizeMarkers(markers: MarkerDoc[], totalBeats: number): MarkerDoc[] {
  const end = Math.max(0, Math.floor(totalBeats));
  const sorted = [...markers].sort(
    (a, b) => a.startBeat - b.startBeat || Number(!!a.auto) - Number(!!b.auto),
  );
  const out: MarkerDoc[] = [];
  for (let k = 0; k < sorted.length; k++) {
    const m = sorted[k];
    const start = Math.max(0, Math.min(m.startBeat, Math.max(0, end - MIN_MARKER_BEATS)));
    // Fin bornée par le DÉBUT DU SUIVANT (le tri garantit qu'il est plus à droite).
    const nextStart = k + 1 < sorted.length ? sorted[k + 1].startBeat : Number.POSITIVE_INFINITY;
    const hardEnd = nextStart === Number.POSITIVE_INFINITY
      ? Math.max(start + MIN_MARKER_BEATS, end)
      : Math.max(start + MIN_MARKER_BEATS, nextStart);
    const stop = Math.max(start + MIN_MARKER_BEATS, Math.min(m.endBeat, hardEnd));
    out.push({ ...m, startBeat: start, endBeat: stop });
  }
  return out;
}

/** Fusionne les repères MANUELS conservés avec les repères automatiques
 *  régénérés depuis la structure (les manuels priment en cas de conflit). */
export function syncMarkers(
  current: MarkerDoc[],
  structure: GrilleEvent[] | undefined | null,
  totalBeats: number,
): MarkerDoc[] {
  const manual = current.filter(m => !m.auto);
  const auto = autoMarkersFromStructure(structure, totalBeats);
  return normalizeMarkers([...auto, ...manual], totalBeats);
}

// ── Déplacements (snap-to-grid, sans chevauchement) ──────────────────

export interface SnapOpts {
  /** Unité d'aimant (beats) — le MÊME réglage que les locators/notes. */
  snapUnit?: number;
  /** Aimant actif (défaut true). */
  snapEnabled?: boolean;
}

function snapBeat(beat: number, opts: SnapOpts): number {
  if (opts.snapEnabled === false) return beat;
  return snapToGrid(beat, opts.snapUnit);
}

function indexOf(markers: MarkerDoc[], id: string): number {
  return markers.findIndex(m => m.id === id);
}

/** Voisins immédiats (par position) : bornes de déplacement d'un repère. */
function neighbors(markers: MarkerDoc[], id: string): { prevEnd: number; nextStart: number; total?: number } {
  const me = markers[indexOf(markers, id)];
  if (!me) return { prevEnd: 0, nextStart: Number.POSITIVE_INFINITY };
  let prevEnd = 0;
  let nextStart = Number.POSITIVE_INFINITY;
  for (const m of markers) {
    if (m.id === id) continue;
    if (m.endBeat <= me.startBeat) prevEnd = Math.max(prevEnd, m.endBeat);
    if (m.startBeat >= me.endBeat) nextStart = Math.min(nextStart, m.startBeat);
  }
  return { prevEnd, nextStart };
}

/** Déplace un BORD d'un repère (début ou fin) : snap-to-grid puis bornage
 *  strict (jamais de chevauchement avec les voisins, jamais d'intervalle
 *  vide). Les bandes voisines ne bougent pas : seule la largeur change. */
export function moveMarkerEdge(
  markers: MarkerDoc[],
  id: string,
  side: 'start' | 'end',
  beatRaw: number,
  opts: SnapOpts = {},
): MarkerDoc[] {
  const i = indexOf(markers, id);
  if (i < 0) return markers;
  const m = markers[i];
  const snapped = snapBeat(beatRaw, opts);
  const { prevEnd, nextStart } = neighbors(markers, id);
  let start = m.startBeat;
  let end = m.endBeat;
  if (side === 'start') {
    start = Math.max(prevEnd, Math.min(snapped, m.endBeat - MIN_MARKER_BEATS));
  } else {
    end = Math.min(nextStart, Math.max(snapped, m.startBeat + MIN_MARKER_BEATS));
  }
  if (start === m.startBeat && end === m.endBeat) return markers;
  const out = [...markers];
  out[i] = { ...m, startBeat: start, endBeat: end, ...(m.auto ? { auto: false } : {}) };
  return out;
}

/** Déplace la BANDE ENTIÈRE (les deux bords) : la largeur est conservée,
 *  bornée par les voisins. */
export function moveMarkerWhole(
  markers: MarkerDoc[],
  id: string,
  deltaBeats: number,
  opts: SnapOpts = {},
): MarkerDoc[] {
  const i = indexOf(markers, id);
  if (i < 0) return markers;
  const m = markers[i];
  const width = m.endBeat - m.startBeat;
  const targetStart = snapBeat(m.startBeat + deltaBeats, opts);
  const { prevEnd, nextStart } = neighbors(markers, id);
  const maxStart = nextStart === Number.POSITIVE_INFINITY ? targetStart : nextStart - width;
  const start = Math.max(prevEnd, Math.min(targetStart, Math.max(prevEnd, maxStart)));
  const end = start + width;
  if (start === m.startBeat) return markers;
  const out = [...markers];
  out[i] = { ...m, startBeat: start, endBeat: end, ...(m.auto ? { auto: false } : {}) };
  return out;
}

/** Positionne un repère sur un intervalle ABSOLU [startRaw, endRaw] (drag
 *  des bords ou de la bande) : snap-to-grid, bornage strict entre les
 *  voisins et sur la durée du morceau, jamais d'intervalle vide. */
export function setMarkerRange(
  markers: MarkerDoc[],
  id: string,
  startBeatRaw: number,
  endBeatRaw: number,
  opts: SnapOpts & { totalBeats?: number } = {},
): MarkerDoc[] {
  const i = indexOf(markers, id);
  if (i < 0) return markers;
  const m = markers[i];
  const total = typeof opts.totalBeats === 'number' && Number.isFinite(opts.totalBeats)
    ? Math.max(0, opts.totalBeats)
    : Number.POSITIVE_INFINITY;
  const { prevEnd, nextStart } = neighbors(markers, id);
  const lo = Math.max(0, prevEnd);
  const hi = Math.min(total, nextStart);
  const start = Math.max(lo, Math.min(snapBeat(startBeatRaw, opts), Math.max(lo, hi - MIN_MARKER_BEATS)));
  const end = Math.max(start + MIN_MARKER_BEATS, Math.min(snapBeat(endBeatRaw, opts), Math.max(hi, start + MIN_MARKER_BEATS)));
  if (start === m.startBeat && end === m.endBeat) return markers;
  const out = [...markers];
  out[i] = { ...m, startBeat: start, endBeat: end, ...(m.auto ? { auto: false } : {}) };
  return out;
}

/** Édition directe d'un repère (nom, couleur, bornes saisies à la main). */
export function updateMarker(
  markers: MarkerDoc[],
  id: string,
  patch: Partial<Omit<MarkerDoc, 'id'>>,
  totalBeats: number,
): MarkerDoc[] {
  const i = indexOf(markers, id);
  if (i < 0) return markers;
  const next = [...markers];
  next[i] = { ...next[i], ...patch, auto: patch.auto ?? false };
  return normalizeMarkers(next, totalBeats);
}

/** Supprime un repère. */
export function removeMarker(markers: MarkerDoc[], id: string): MarkerDoc[] {
  const i = indexOf(markers, id);
  if (i < 0) return markers;
  return markers.filter(m => m.id !== id);
}

/** Ajoute un repère libre dans l'espace disponible autour de `beat` : la
 *  largeur demandée est réduite si un voisin occupe la place (jamais de
 *  chevauchement). Renvoie la liste + le repère créé (ou null si aucun
 *  espace). */
export function addMarkerAt(
  markers: MarkerDoc[],
  beatRaw: number,
  opts: SnapOpts & { widthBeats?: number; label?: string; color?: string; totalBeats?: number } = {},
): { markers: MarkerDoc[]; marker: MarkerDoc | null } {
  const total = Math.max(0, opts.totalBeats ?? 0);
  const snapped = Math.max(0, snapBeat(beatRaw, opts));
  const { prevEnd, nextStart } = freeSlotAt(markers, snapped);
  // Jamais DANS un repère existant : le nouveau part au plus tôt après la fin
  // du voisin de gauche (sinon son intervalle serait tronqué).
  const start = Math.max(snapped, prevEnd);
  const hardEnd = nextStart === Number.POSITIVE_INFINITY ? Math.max(start + MIN_MARKER_BEATS, total) : nextStart;
  const want = Math.max(MIN_MARKER_BEATS, opts.widthBeats ?? 4);
  const end = Math.min(hardEnd, start + want);
  if (end - start < MIN_MARKER_BEATS) return { markers, marker: null };
  const marker = makeMarker(opts.label ?? `Repère ${markers.length + 1}`, start, end, {
    ...(opts.color ? { color: opts.color } : {}),
    existing: markers,
  });
  return { markers: normalizeMarkers([...markers, marker], Math.max(total, end)), marker };
}

/** Espace libre autour d'un beat : ses voisins immédiats. Un beat situé
 *  DANS un repère renvoie un créneau vide (prevEnd = nextStart = fin du
 *  repère) : aucune création possible à l'intérieur. */
export function freeSlotAt(markers: MarkerDoc[], beat: number): { prevEnd: number; nextStart: number } {
  const inside = markerAtBeat(markers, beat);
  if (inside) return { prevEnd: inside.endBeat, nextStart: inside.endBeat };
  let prevEnd = 0;
  let nextStart = Number.POSITIVE_INFINITY;
  for (const m of markers) {
    if (m.endBeat <= beat) prevEnd = Math.max(prevEnd, m.endBeat);
    if (m.startBeat > beat) nextStart = Math.min(nextStart, m.startBeat);
  }
  return { prevEnd, nextStart };
}

/** Repère couvrant un beat (null si aucun) — ex. afficher la section courante. */
export function markerAtBeat(markers: MarkerDoc[], beat: number): MarkerDoc | null {
  for (const m of markers) {
    if (beat >= m.startBeat && beat < m.endBeat) return m;
  }
  return null;
}

// ── Sérialisation (document v3) ──────────────────────────────────────

/** Repères → document (retire les champs inutiles, valide les types). */
export function markersToDoc(markers: MarkerDoc[]) {
  return markers.map(m => ({
    id: m.id,
    label: m.label,
    startBeat: m.startBeat,
    endBeat: m.endBeat,
    color: m.color,
    ...(m.auto ? { auto: true } : {}),
  }));
}

/** Document → repères (défauts sûrs, ignorés si invalides). */
export function markersFromDoc(raw: unknown): MarkerDoc[] {
  if (!Array.isArray(raw)) return [];
  const out: MarkerDoc[] = [];
  for (const m of raw) {
    if (!m || typeof m !== 'object') continue;
    const d = m as Partial<MarkerDoc> & { id?: unknown };
    if (typeof d.startBeat !== 'number' || typeof d.endBeat !== 'number') continue;
    if (!(d.endBeat > d.startBeat)) continue;
    out.push({
      id: typeof d.id === 'string' && d.id ? d.id : makeMarkerId(),
      label: typeof d.label === 'string' ? d.label : 'Repère',
      startBeat: Math.max(0, d.startBeat),
      endBeat: Math.max(0, d.endBeat),
      color: typeof d.color === 'string' && /^#[0-9a-f]{6}$/i.test(d.color) ? d.color : MARKER_FALLBACK_COLORS[out.length % MARKER_FALLBACK_COLORS.length],
      ...(d.auto ? { auto: true } : {}),
    });
  }
  return out;
}

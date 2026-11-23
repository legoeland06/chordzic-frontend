/**
 * midiBlocks — BLOCS MIDI de la timeline (Option A validée par Eric 30/10/2026).
 *
 * Un bloc est une RÉGION NOMMÉE d'une piste MIDI : [startBeat, endBeat[. Il se
 * manipule comme un bloc audio (Scinder, Couper, Copier, Coller ici, Répéter
 * ×N, Supprimer) — mais les NOTES restent la seule source de vérité pour la
 * lecture : un bloc ne fait que délimiter une plage de notes.
 *
 * Persistance : champ OPTIONNEL `midiBlocks` du document de grille
 * (`Record<canal, MidiBlockDoc[]>`). Absent (projets antérieurs) = blocs
 * DÉRIVÉS du contenu au chargement (`deriveBlocks`) : aucune migration, aucun
 * projet ne casse.
 *
 * Toutes les fonctions sont PURES (testables sans DOM).
 */
import { snapToGrid, type PianoNote } from './pianoRollTypes';

/** Un bloc MIDI : intervalle [startBeat, endBeat[ de la piste. */
export interface MidiBlockDoc {
  id: string;
  startBeat: number;
  endBeat: number;
  /** Bloc muet : ses notes restent visibles/éditables mais ne sont ni
   *  jouées ni exportées. Absent = sonore. */
  muted?: boolean;
  /** Groupe : les blocs d'un même groupe se déplacent ensemble. Absent = seul. */
  groupId?: string;
}

/** Blocs par canal MIDI (clés en chaîne, comme le document). */
export type MidiBlocksByChannel = Record<string, MidiBlockDoc[]>;

/** Longueur minimale d'un bloc (beats) — jamais un bloc vide. */
export const MIDI_BLOCK_MIN_BEATS = 0.25;

let seq = 0;
/** Identifiant unique de bloc (stable dans le document). */
export function makeBlockId(): string {
  seq += 1;
  return `mb-${Date.now().toString(36)}-${seq.toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

/** Notes d'une plage, RECADRÉES sur le début du bloc (pour le presse-papier) :
 *  une note à cheval sur le bord est TRONQUÉE, jamais dupliquée ailleurs. */
export function notesInRange(
  notes: PianoNote[],
  startBeat: number,
  endBeat: number,
): PianoNote[] {
  const out: PianoNote[] = [];
  for (const n of notes) {
    const nStart = n.startTime;
    const nEnd = n.startTime + n.duration;
    if (nEnd <= startBeat || nStart >= endBeat) continue;
    out.push({
      ...n,
      startTime: Math.max(nStart, startBeat) - startBeat,
      duration: Math.min(nEnd, endBeat) - Math.max(nStart, startBeat),
    });
  }
  return out;
}

/** Coupe les notes qui TRAVERSENT `beat` en deux notes distinctes — geste
 *  Scinder : la note de gauche garde son id, celle de droite en reçoit un. */
export function splitNotesAt(notes: PianoNote[], beat: number): PianoNote[] {
  const out: PianoNote[] = [];
  let k = 0;
  for (const n of notes) {
    const end = n.startTime + n.duration;
    if (beat <= n.startTime || beat >= end) { out.push(n); continue; }
    k += 1;
    out.push({ ...n, duration: beat - n.startTime });
    out.push({ ...n, id: `${n.id}~s${k}`, startTime: beat, duration: end - beat });
  }
  return out;
}

/** Supprime les notes ENTIÈREMENT dans [start, end[ ; celles qui dépassent sont
 *  TRONQUÉES (une note à cheval perd seulement la partie dans le bloc). */
export function removeNotesInRange(notes: PianoNote[], startBeat: number, endBeat: number): PianoNote[] {
  const out: PianoNote[] = [];
  for (const n of notes) {
    const nStart = n.startTime;
    const nEnd = n.startTime + n.duration;
    if (nEnd <= startBeat || nStart >= endBeat) { out.push(n); continue; }
    // Recouvrement total -> supprimée
    if (nStart >= startBeat && nEnd <= endBeat) continue;
    if (nStart < startBeat && nEnd > endBeat) {
      // La note traverse le bloc : deux morceaux
      out.push({ ...n, duration: startBeat - nStart });
      out.push({ ...n, id: `${n.id}~b`, startTime: endBeat, duration: nEnd - endBeat });
      continue;
    }
    // Tronquée d'un côté
    if (nStart < startBeat) out.push({ ...n, duration: startBeat - nStart });
    else out.push({ ...n, id: `${n.id}~t`, startTime: endBeat, duration: nEnd - endBeat });
  }
  return out;
}

/** Colle un presse-papier (positions RELATIVES à son ancien début) à `atBeat`.
 *  Les notes reçoivent de NOUVEAUX ids : jamais de collision avec la source. */
export function pasteNotes(
  notes: PianoNote[],
  clip: PianoNote[],
  atBeat: number,
): PianoNote[] {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const copies = clip.map((n, i) => ({
    ...n,
    id: `paste-${stamp}-${i}`,
    startTime: atBeat + n.startTime,
  }));
  return [...notes, ...copies];
}

/** Répète le contenu [start, end[ `times` fois à la suite (le bloc d'origine
 *  compte pour 1). Renvoie les notes et la nouvelle fin. */
export function repeatNotesInRange(
  notes: PianoNote[],
  startBeat: number,
  endBeat: number,
  times: number,
): { notes: PianoNote[]; endBeat: number } {
  const len = endBeat - startBeat;
  const n = Math.max(0, Math.floor(times));
  if (len <= 0 || n <= 1) return { notes, endBeat };
  const clip = notesInRange(notes, startBeat, endBeat);
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const out = [...notes];
  for (let k = 1; k < n; k++) {
    for (let i = 0; i < clip.length; i++) {
      out.push({
        ...clip[i],
        id: `rep-${stamp}-${k}-${i}`,
        startTime: clip[i].startTime + startBeat + k * len,
      });
    }
  }
  return { notes: out, endBeat: startBeat + n * len };
}

/** Déplace toutes les notes de [start, end[ de `deltaBeats` (glisser un bloc). */
export function moveNotesInRange(
  notes: PianoNote[],
  startBeat: number,
  endBeat: number,
  deltaBeats: number,
): PianoNote[] {
  if (!deltaBeats) return notes;
  return notes.map(n => {
    const inside = n.startTime >= startBeat && n.startTime < endBeat;
    return inside ? { ...n, startTime: Math.max(0, n.startTime + deltaBeats) } : n;
  });
}

// ── Blocs ────────────────────────────────────────────────────────────────

/** Blocs DÉRIVÉS du contenu (projet sans `midiBlocks`) : une région par
 *  groupe de MESURES contiguës contenant des notes. Une mesure vide sépare
 *  deux blocs — c'est ce qui donne des blocs distincts comme les clips audio. */
export function deriveBlocks(
  notes: PianoNote[],
  totalBeats: number,
  barBeats = 4,
  /** Préfixe d'identifiants (ex. `c0-`) : rend les ids DÉTERMINISTES pour une
   *  piste. ⚠️ Indispensable : avec des ids aléatoires, un bloc dérivé change
   *  d'identité à CHAQUE rendu, et un glisser perd sa cible (mesuré le
   *  30/10 : aperçu déplacé, puis retour à la position d'origine). */
  idPrefix = '',
): MidiBlockDoc[] {
  if (notes.length === 0 || totalBeats <= 0 || barBeats <= 0) return [];
  const bars = Math.max(1, Math.ceil(totalBeats / barBeats));
  const used = new Array<boolean>(bars).fill(false);
  for (const n of notes) {
    const from = Math.max(0, Math.floor(n.startTime / barBeats));
    const to = Math.max(from, Math.ceil((n.startTime + n.duration) / barBeats) - 1);
    for (let b = from; b <= Math.min(to, bars - 1); b++) used[b] = true;
  }
  const out: MidiBlockDoc[] = [];
  let start = -1;
  for (let b = 0; b < bars; b++) {
    if (used[b] && start < 0) start = b;
    if (!used[b] && start >= 0) {
      out.push({ id: `mb-${idPrefix}${start * barBeats}-${b * barBeats}`, startBeat: start * barBeats, endBeat: b * barBeats });
      start = -1;
    }
  }
  if (start >= 0) {
    out.push({
      id: `mb-${idPrefix}${start * barBeats}-${Math.min(totalBeats, bars * barBeats)}`,
      startBeat: start * barBeats,
      endBeat: Math.min(totalBeats, bars * barBeats),
    });
  }
  return out;
}

/** Normalise une liste de blocs : tri, longueur minimale, pas de
 *  chevauchement, bornes [0, totalBeats]. */
export function normalizeBlocks(blocks: MidiBlockDoc[], totalBeats: number): MidiBlockDoc[] {
  const bounded = blocks
    .map(b => ({
      id: b.id || makeBlockId(),
      startBeat: Math.max(0, Math.min(totalBeats, b.startBeat)),
      endBeat: Math.max(0, Math.min(totalBeats, b.endBeat)),
      ...(b.muted ? { muted: true } : {}),
      ...(b.groupId ? { groupId: b.groupId } : {}),
    }))
    .filter(b => b.endBeat - b.startBeat >= MIDI_BLOCK_MIN_BEATS)
    .sort((a, b) => a.startBeat - b.startBeat);
  const out: MidiBlockDoc[] = [];
  for (const b of bounded) {
    const prev = out[out.length - 1];
    if (prev && b.startBeat < prev.endBeat) {
      // Chevauchement : on garde le plus long (la suite est ignorée).
      if (b.endBeat > prev.endBeat) prev.endBeat = b.endBeat;
      continue;
    }
    out.push({ ...b });
  }
  return out;
}

/** Point de COUPE d'un clic dans un bloc.
 *
 * La grille (locators) est utilisée SI le point aimanté tombe à l'intérieur du
 * bloc ; sinon on retombe sur le clic BRUT, borné à [start+MIN, end-MIN].
 *
 * ⚠️ Sans ce repli (mesuré le 22/11/2026) : les blocs DÉRIVÉS sont alignés sur
 * la mesure (ex. [0,4]) ; avec un aimant de 1 mesure, tout clic à l'intérieur
 * était ramené sur la BORNE → `splitBlockAt` refusait (coupure à 0 beat du
 * bord) → « Scinder ici » ne faisait RIEN, sans message.
 */
export function cutBeatForBlock(
  block: MidiBlockDoc,
  rawBeat: number,
  snapUnit = 0,
): number {
  const min = MIDI_BLOCK_MIN_BEATS;
  const lo = block.startBeat + min;
  const hi = block.endBeat - min;
  // Bloc trop court pour une coupure sûre : on rend le clic borné au bloc
  // (la découpe refusera, mais l'appelant garde un point cohérent).
  if (hi <= lo) return Math.min(block.endBeat, Math.max(block.startBeat, rawBeat));
  if (snapUnit > 0) {
    const snapped = snapToGrid(rawBeat, snapUnit);
    if (snapped >= lo && snapped <= hi) return snapped;
  }
  return Math.min(hi, Math.max(lo, rawBeat));
}

/** Bloc contenant `beat` (bornes [start, end[), ou null. */
export function blockAtBeat(blocks: MidiBlockDoc[], beat: number): MidiBlockDoc | null {
  for (const b of blocks) if (beat >= b.startBeat && beat < b.endBeat) return b;
  return null;
}

/** Scinde le bloc contenant `beat` en deux (la coupure devient une frontière). */
export function splitBlockAt(blocks: MidiBlockDoc[], beat: number): MidiBlockDoc[] {
  const b = blockAtBeat(blocks, beat);
  if (!b) return blocks;
  if (beat - b.startBeat < MIDI_BLOCK_MIN_BEATS || b.endBeat - beat < MIDI_BLOCK_MIN_BEATS) return blocks;
  const out: MidiBlockDoc[] = [];
  for (const x of blocks) {
    if (x.id !== b.id) { out.push(x); continue; }
    out.push({ ...x, id: x.id, endBeat: beat });
    out.push({ ...x, id: makeBlockId(), startBeat: beat, endBeat: x.endBeat });
  }
  return out;
}

/** Retire le bloc contenant `beat`. */
export function removeBlockAt(blocks: MidiBlockDoc[], beat: number): MidiBlockDoc[] {
  const b = blockAtBeat(blocks, beat);
  return b ? blocks.filter(x => x.id !== b.id) : blocks;
}

/** Ajoute un bloc [start, end[ (collage / répétition). */
export function insertBlock(blocks: MidiBlockDoc[], startBeat: number, endBeat: number): MidiBlockDoc[] {
  if (endBeat - startBeat < MIDI_BLOCK_MIN_BEATS) return blocks;
  return [...blocks, { id: makeBlockId(), startBeat, endBeat }];
}

/** Décale un bloc (glisser) : le bloc ET ses notes.
 *
 * ⚠️ BUTÉE contre les voisins (mesuré le 22/11/2026) : sans elle, glisser un
 * bloc sur son voisin produisait un CHEVAUCHEMENT que `normalizeBlocks`
 * fusionnait ensuite → le bloc déplacé DISPARAISSAIT (absorbé, id perdu).
 * Le bloc s'arrête donc au contact du précédent / du suivant ; s'il n'y a
 * aucun espace, il ne bouge pas (même tableau, pas de re-render inutile). */
export function moveBlock(
  blocks: MidiBlockDoc[],
  id: string,
  deltaBeats: number,
  totalBeats: number,
): MidiBlockDoc[] {
  const i = blocks.findIndex(b => b.id === id);
  if (i < 0) return blocks;
  const b = blocks[i];
  const len = b.endBeat - b.startBeat;
  const prev = blocks[i - 1];
  const next = blocks[i + 1];
  const floor = prev ? prev.endBeat : 0;
  const ceil = next ? next.startBeat - len : totalBeats - len;
  if (ceil < floor) return blocks; // aucun espace entre les voisins
  const start = Math.max(floor, Math.min(ceil, b.startBeat + deltaBeats));
  if (start === b.startBeat) return blocks;
  const out = [...blocks];
  out[i] = { ...b, startBeat: start, endBeat: start + len };
  return out;
}

// ── (Dé)sérialisation document ───────────────────────────────────────────

/** Document -> blocs par canal (ignore tout ce qui est invalide). */
export function midiBlocksFromDoc(raw: unknown, totalBeats: number): MidiBlocksByChannel {
  if (!raw || typeof raw !== 'object') return {};
  const out: MidiBlocksByChannel = {};
  for (const [ch, list] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    const blocks = list
      .filter((b): b is { id?: string; startBeat: number; endBeat: number } =>
        !!b && typeof b === 'object'
        && typeof (b as { startBeat?: unknown }).startBeat === 'number'
        && typeof (b as { endBeat?: unknown }).endBeat === 'number')
      .map(b => {
        const groupId = (b as { groupId?: unknown }).groupId;
        return {
          id: typeof b.id === 'string' && b.id ? b.id : makeBlockId(),
          startBeat: b.startBeat, endBeat: b.endBeat,
          ...((b as { muted?: unknown }).muted === true ? { muted: true } : {}),
          ...(typeof groupId === 'string' && groupId ? { groupId } : {}),
        };
      });
    const norm = normalizeBlocks(blocks, totalBeats);
    // Une liste VIDE est un choix EXPLICITE (« aucun bloc sur ce canal ») :
    // la conserver, sinon `blocksOf` re-dérive les blocs et le dernier bloc
    // supprimé RÉAPPARAÎT au rechargement (mesuré le 22/11/2026).
    out[ch] = norm;
  }
  return out;
}

/** Blocs -> document (forme stable, sans champs inutiles). */
export function midiBlocksToDoc(map: MidiBlocksByChannel) {
  const out: Record<string, Array<{ id: string; startBeat: number; endBeat: number; muted?: boolean }>> = {};
  for (const [ch, blocks] of Object.entries(map)) {
    // Écrire même les listes vides : c'est le marqueur « ce canal a été
    // édité » qui empêche la re-dérivation au chargement.
    out[ch] = blocks.map(b => ({
      id: b.id, startBeat: b.startBeat, endBeat: b.endBeat,
      ...(b.muted ? { muted: true } : {}),
      ...(b.groupId ? { groupId: b.groupId } : {}),
    }));
  }
  return out;
}

/**
 * Notes EFFECTIVES pour la LECTURE (trim NON destructif — Option A, règle
 * validée le 30/10/2026, alignée sur Ableton/Logic/Reaper) :
 * - une note qui COMMENCE hors d'un bloc ne joue pas ;
 * - une note qui DÉPASSE la borne est coupée à cette borne ;
 * - `blocks` vide = aucune fenêtre : toutes les notes jouent (comportement
 *   historique, et blocs dérivés qui couvrent tout le contenu).
 *
 * Le DOCUMENT n'est jamais modifié : c'est le même tableau de notes, filtré.
 * Rallonger le bloc fait donc réapparaître les notes — comme dans un DAW.
 */
export function clampNotesToBlocks(notes: PianoNote[], blocks: MidiBlockDoc[]): PianoNote[] {
  if (blocks.length === 0) return notes;
  const out: PianoNote[] = [];
  for (const n of notes) {
    const b = blocks.find(x => n.startTime >= x.startBeat && n.startTime < x.endBeat);
    if (!b) continue;
    const end = Math.min(n.startTime + n.duration, b.endBeat);
    const duration = Math.max(1 / 64, end - n.startTime);
    out.push(duration === n.duration ? n : { ...n, duration });
  }
  return out;
}

/**
 * Déplace UNE BORNE d'un bloc (poignée gauche/droite) — TRIM NON DESTRUCTIF :
 * aucun note n'est touchée, seule la fenêtre de lecture change.
 * Refusé si la borne franchit le bloc voisin ou descend sous la longueur
 * minimale (le bloc reste alors inchangé).
 */
export function resizeBlockEdge(
  blocks: MidiBlockDoc[],
  id: string,
  edge: 'left' | 'right',
  beat: number,
): MidiBlockDoc[] {
  const i = blocks.findIndex(b => b.id === id);
  if (i < 0) return blocks;
  const b = blocks[i];
  const prev = blocks[i - 1];
  const next = blocks[i + 1];
  const floor = prev ? prev.endBeat : 0;
  const ceil = next ? next.startBeat : Number.POSITIVE_INFINITY;
  if (edge === 'left') {
    const start = Math.max(floor, Math.min(b.endBeat - MIDI_BLOCK_MIN_BEATS, beat));
    if (start === b.startBeat) return blocks;
    const out = [...blocks];
    out[i] = { ...b, startBeat: start };
    return out;
  }
  const end = Math.min(ceil, Math.max(b.startBeat + MIDI_BLOCK_MIN_BEATS, beat));
  if (end === b.endBeat) return blocks;
  const out = [...blocks];
  out[i] = { ...b, endBeat: end };
  return out;
}

/**
 * AGRANDIT les blocs pour contenir une note éditée (demande Eric 30/10/2026 :
 * « si elles sont réactivées ou que d'autres notes les remplacent, il faut
 * ré-agrandir le bloc »).
 *
 * La note est rattachée au bloc le PLUS PROCHE (à défaut : un nouveau bloc
 * d'une mesure autour d'elle). Les notes restent la source de vérité : on ne
 * fait qu'étendre la fenêtre qui les rend audibles et visibles.
 */
export function growBlocksToInclude(
  blocks: MidiBlockDoc[],
  note: Pick<PianoNote, 'startTime' | 'duration'>,
  totalBeats: number,
  barBeats = 4,
): MidiBlockDoc[] {
  const start = note.startTime;
  const end = note.startTime + note.duration;
  if (blocks.some(b => start >= b.startBeat && start < b.endBeat)) return blocks;
  if (blocks.length === 0) {
    const from = Math.max(0, Math.floor(start / barBeats) * barBeats);
    const to = Math.min(totalBeats, Math.max(from + barBeats, Math.ceil(end)));
    return [{ id: makeBlockId(), startBeat: from, endBeat: to }];
  }
  // Bloc le plus proche (distance à l'intervalle, 0 si chevauchement)
  let best = 0;
  let bestD = Number.POSITIVE_INFINITY;
  blocks.forEach((b, i) => {
    const d = start < b.startBeat ? b.startBeat - start : start >= b.endBeat ? start - b.endBeat : 0;
    if (d < bestD) { bestD = d; best = i; }
  });
  const b = blocks[best];
  const out = [...blocks];
  if (start < b.startBeat) out[best] = { ...b, startBeat: Math.max(0, Math.min(start, b.startBeat)) };
  else out[best] = { ...b, endBeat: Math.max(b.endBeat, Math.min(totalBeats, end)) };
  return out;
}

/** Notes effectivement JOUÉES : retire celles qui commencent dans un bloc muet.
 *  Le bloc muet reste une région éditable — seules les notes sont tues. */
export function dropNotesInMutedBlocks(notes: PianoNote[], blocks: MidiBlockDoc[]): PianoNote[] {
  const muted = blocks.filter(b => b.muted);
  if (muted.length === 0) return notes;
  return notes.filter(n => !muted.some(b => n.startTime >= b.startBeat && n.startTime < b.endBeat));
}

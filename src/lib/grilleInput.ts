/**
 * grilleInput — logique pure de la grille d'accords texte.
 *
 * Extraite de ChordApp (drag & drop, reconstruction de l'input) pour être
 * testable : déplacer un accord et reconstruire la chaîne « temps:chiffrage ».
 * Depuis le 08/09 : la reconstruction PRÉSERVE la structure du champ
 * d'édition (balises <Couplet>…, commentaires **, lignes) quand la grille
 * (vue Piano) réordonne/supprime/édite des accords.
 */
import { citationTagOn, collapseDuplicateSections, expandSectionCitations } from './sectionRefs';
import type { ChordData } from '../types/chord';
import { hasTag, isAnnotationWord, isLyricsTag, parseRepeat, tagSegments } from '../types/chord';

/** Reconstruit la chaîne de saisie depuis les accords (ordre courant). */
export function inputFromChords(chords: ChordData[]): string {
  return chords.map(c => `${c.time}:${c.chiffrage}`).join(' ');
}

/** Déplace un accord de `from` vers `to` (nouveau tableau, original intact). */
export function moveChord<T>(chords: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= chords.length || to >= chords.length) {
    return chords;
  }
  const next = [...chords];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** Déplace une PLAGE [start, end[ d'éléments pour l'insérer À LA POSITION
 *  de l'élément `targetIdx` (avant lui) — utilisé par le drag des capsules
 *  FUSIONNÉES (un run d'accords identiques se déplace entier). Si la cible
 *  est dans la plage déplacée (ou juste après), rien ne bouge.
 *  Nouveau tableau, original intact. */
export function moveRange<T>(chords: T[], start: number, end: number, targetIdx: number): T[] {
  const n = chords.length;
  if (start < 0 || end > n || start >= end) return chords;
  if (targetIdx >= start && targetIdx <= end) return chords; // dans/contre le run
  const next = [...chords];
  const moved = next.splice(start, end - start);
  const ins = targetIdx > start ? targetIdx - (end - start) : targetIdx;
  next.splice(Math.max(0, Math.min(ins, next.length)), 0, ...moved);
  return next;
}

// ─── Reconstruction structurée (préserve balises & lignes) ───────────────

/**
 * Segment du champ d'édition, dans l'ordre du texte :
 * - « raw » : ligne conservée TELLE QUELLE (balises, commentaire `**`,
 *   ligne vide) ;
 * - « chords » : ligne d'accords appartenant à un BLOC (une occurrence de
 *   section : <Couplet> 1, <Couplet> 2 et les plages hors balise sont des
 *   blocs distincts) ; capacity = nombre d'accords produits (les « xN »
 *   comptent pour N).
 */
export interface InputSegment {
  kind: 'raw' | 'chords';
  /** Ligne brute (kind = raw). */
  text?: string;
  /** Clé du bloc d'accords (kind = chords) : `tag<sep>occurrence`. */
  block?: string;
  /** Nombre d'accords que la ligne produisait (kind = chords). */
  capacity?: number;
}

const BLOCK_SEP = '\u0000';
const nullBlockKey = (occ: number) => `${BLOCK_SEP}${occ}`;
const tagBlockKey = (tag: string, occ: number) => `${tag}${BLOCK_SEP}${occ}`;

/** Découpe l'input en segments, MÊME grammaire ligne par ligne que
 *  parseGrille : commentaires `**`, lignes vides et lignes portant une
 *  balise → « raw » (les balises ouvrent/ferment la section courante) ;
 *  lignes d'accords → « chords » avec le BLOC courant. Chaque ouverture
 *  d'une balise démarre une nouvelle occurrence de son tag ; les plages
 *  hors balise reçoivent aussi des occurrences distinctes (séparées par
 *  une ligne de balise) — la reconstruction ne mélange donc jamais deux
 *  blocs de même tag (Couplet 1 ≠ Couplet 2). */
export function inputSegments(input: string): InputSegment[] {
  // Les CITATIONS de sections sont développées AVANT la segmentation : sans
  // cela, une ligne `<Couplet/>` (non reconnue comme balise) serait comptée
  // comme un accord → décalage d'indices et corruption à la réécriture.
  const source = expandSectionCitations(input, isAnnotationWord);
  const segs: InputSegment[] = [];
  const occ = new Map<string, number>();
  let current: { block: string; tag: string | null } | null = null;
  let nullOcc = 0;
  let afterTag = false; // une ligne de balise vient de clore le contexte
  /** Dans <Lyrics> : chaque ligne est du TEXTE (raw), jamais des accords. */
  let inLyrics = false;
  for (const rawLine of source.split('\n')) {
    const line = rawLine.trim();
    if (!line) { segs.push({ kind: 'raw', text: rawLine }); continue; }
    // Citation SANS définition : conservée comme ligne brute (jamais comptée
    // comme des accords).
    if (citationTagOn(line, isAnnotationWord)) { segs.push({ kind: 'raw', text: rawLine }); continue; }
    // Commentaire (lyrics…) — AVANT la détection de balise : une ligne `**`
    // reste un commentaire même si elle contient un « < » (même ordre que
    // `parseGrille`). La section courante reste ouverte.
    if (/^\s*\*\*/.test(line)) { segs.push({ kind: 'raw', text: rawLine }); continue; }
    // Ligne avec balise(s) : conservée telle quelle + suivi des sections.
    // ⚠️ Noms COMPOSÉS acceptés (`<NO SKANK>`, `<NAPPES PAD>`) — même grammaire
    // que `parseGrille` (une regex restrictive décalerait les indices).
    if (hasTag(line)) {
      for (const { close, name } of tagSegments(line)) {
        if (isLyricsTag(name)) inLyrics = !close;
        if (close) {
          current = null;
        } else {
          const o = (occ.get(name) ?? 0) + 1;
          occ.set(name, o);
          current = { block: tagBlockKey(name, o), tag: name };
        }
      }
      afterTag = true;
      segs.push({ kind: 'raw', text: rawLine });
      continue;
    }
    // Ligne de PAROLES (<Lyrics>) : conservée telle quelle, jamais comptée.
    if (inLyrics) { segs.push({ kind: 'raw', text: rawLine }); continue; }

    // Ligne d'accords.
    let capacity = 0;
    for (const p of line.split(/\s+/)) {
      if (!p) continue;
      capacity += parseRepeat(p).repeat;
    }
    if (current === null) {
      // Nouvelle plage hors balise (début de texte, ou après une balise).
      if (afterTag || nullOcc === 0) { nullOcc += 1; afterTag = false; }
      segs.push({ kind: 'chords', block: nullBlockKey(nullOcc), capacity });
    } else {
      segs.push({ kind: 'chords', block: current.block, capacity });
    }
  }
  return segs;
}

/** Reconstruit le texte de l'éditeur après une édition de la grille
 *  (réordonner, supprimer, modifier un accord) en PRÉSERVANT la structure :
 *  les lignes de balises, commentaires et lignes vides sont conservées à
 *  l'identique ; les lignes d'accords sont réécrites depuis les accords de
 *  leur BLOC d'origine (chaque accord garde son bloc — par référence
 *  d'objet pour le drag/la suppression, par position pour l'édition d'un
 *  accord), en respectant la capacité de chaque ligne. Deux blocs de même
 *  tag (Couplet 1, Couplet 2) ne sont JAMAIS mélangés. Une ligne d'accords
 *  qui n'a plus d'accords est omise (une section vidée laisse ses balises).
 *  Garde-fou : si un accord ne peut pas être replacé (incohérence), repli
 *  sur l'ancien aplatissement — aucun accord n'est jamais perdu. */
export function structuredInputFromChords(
  prevInput: string,
  prevChords: ChordData[],
  nextChords: ChordData[],
): string {
  // Rien à préserver.
  if (prevChords.length === 0) return inputFromChords(nextChords);
  const segs = inputSegments(prevInput);
  // Bloc d'origine de chaque accord précédent : on découpe prevChords le
  // long des segments « chords » (même grammaire que parseGrille).
  const objToBlock = new Map<ChordData, string>();
  let pos = 0;
  for (const seg of segs) {
    if (seg.kind !== 'chords') continue;
    const take = Math.min(seg.capacity ?? 0, prevChords.length - pos);
    for (let k = 0; k < take; k++) {
      objToBlock.set(prevChords[pos + k], seg.block!);
    }
    pos += take;
  }
  const sameLength = nextChords.length === prevChords.length;
  // Bloc d'un accord APRÈS édition : par référence d'objet ; les objets
  // neufs (édition d'un accord) héritent du bloc de la MÊME position.
  const blockOf = (c: ChordData, i: number): string | null => {
    const byObj = objToBlock.get(c);
    if (byObj) return byObj;
    if (sameLength && i < prevChords.length) {
      const prev = prevChords[i];
      const b = prev ? objToBlock.get(prev) : undefined;
      if (b) return b;
    }
    return null;
  };
  // Files des NOUVEAUX accords par bloc, dans l'ordre global.
  const nextByBlock = new Map<string, ChordData[]>();
  nextChords.forEach((c, i) => {
    const b = blockOf(c, i);
    if (b === null) return; // bloc introuvable → garde-fou final
    const arr = nextByBlock.get(b);
    if (arr) arr.push(c); else nextByBlock.set(b, [c]);
  });
  // Sérialisation : chaque ligne d'accords pioche dans la file de son bloc.
  const cursor = new Map<string, number>();
  const out: string[] = [];
  let written = 0;
  for (const seg of segs) {
    if (seg.kind === 'raw') { out.push(seg.text ?? ''); continue; }
    const list = nextByBlock.get(seg.block!) ?? [];
    const posCursor = cursor.get(seg.block!) ?? 0;
    const take = Math.min(seg.capacity ?? 0, list.length - posCursor);
    if (take > 0) {
      out.push(list.slice(posCursor, posCursor + take).map(c => `${c.time}:${c.chiffrage}`).join(' '));
      cursor.set(seg.block!, posCursor + take);
      written += take;
    }
    // take === 0 : la ligne n'a plus d'accords → omise.
  }
  if (written !== nextChords.length) {
    console.warn('structuredInputFromChords : repli aplati (accords non replacés)');
    return inputFromChords(nextChords);
  }
  // Les sections redevenues IDENTIQUES à une autre du même tag redeviennent des CITATIONS (`<Tag/>`) : la forme condensée est préservée après un drag/✕.
  return collapseDuplicateSections(out.join('\n'), isAnnotationWord);
}

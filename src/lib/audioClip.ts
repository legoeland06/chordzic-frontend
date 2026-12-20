/**
 * audioClip — pistes AUDIO du mode Navig : modèle, persistance et lecture.
 *
 * Une piste audio contient UN OU PLUSIEURS CLIPS (blocs waveform). Chaque
 * clip est une PRISE enregistrée (son propre fichier WAV 24 bits dans
 * ~/ChordZIC/audio/) et une FENÊTRE éditable sur son buffer :
 *  - DÉPLACER (drag) → startBeat ;
 *  - RÉDUIRE / ÉLARGIR (bords) → srcStartSec/srcEndSec (le contenu coupé
 *    reste disponible) ;
 *  - COUPER (✂️) → deux clips (même fichier) ;
 *  - chaque « ● REC » AJOUTE une nouvelle prise (bloc) — les précédentes
 *    restent (règle Eric 19:40 : plus de remplacement silencieux).
 *
 * Fonctions PURES (testables) : fenêtres, déplacement/trim/coupe, ajout de
 * prise, planification des lectures, migration des anciens formats.
 */
import type { GrilleDoc } from './grilleDoc';
import { effectiveMute } from './solo';

/** Clip sérialisé (doc v3). Fenêtre en SECONDES sur le buffer du clip. */
export interface AudioClipDoc {
  id: string;
  /** Fichier WAV de la prise (~/ChordZIC/audio/). Vide = prise non uploadée. */
  file: string;
  /** Position du début du bloc sur la timeline (beats). */
  startBeat: number;
  /** Début de la fenêtre dans le buffer (secondes). */
  srcStartSec: number;
  /** Fin de la fenêtre (secondes) — durée = srcEndSec − srcStartSec. */
  srcEndSec: number;
  /** Bloc muet : le contenu reste visible et éditable, mais n'est PAS joué
   *  (ni dans le mix, ni à l'export). Absent = sonore. */
  muted?: boolean;
  /** Groupe : les blocs d'un même groupe se déplacent ensemble. Absent = seul. */
  groupId?: string;
}

/** Piste audio sérialisée dans le document v3. */
export interface AudioTrackDoc {
  id: string;
  name: string;
  /** Volume 0-100. */
  volume: number;
  mute: boolean;
  /** SOLO — un seul drapeau par piste ; si AU MOINS une piste (MIDI ou
   *  audio) est en solo, les autres sont coupées (voir lib/solo.ts). */
  solo?: boolean;
  /** Panoramique −1 (gauche) … +1 (droite), 0 = centre (absent = centre). */
  pan?: number;
  /** Blocs (prises/fenêtres). Piste vierge = clips vides. */
  clips: AudioClipDoc[];
  /** Répertoire (dossier) parent — absent = hors répertoire. */
  folderId?: string | null;
  /** Compresseur/limiteur (insert du mixeur) — absent = désactivé. */
  compressor?: AudioCompressorCfg;
}

/** Clip en mémoire : le doc + son buffer décodé (non sérialisé). */
export interface AudioClipState extends AudioClipDoc {
  buffer: AudioBuffer | null;
}

/** Clip avec buffer ÉVENTUEL (état mémoire pas encore chargé, presse-papiers
 * — le buffer voyage avec la copie pour que le contenu suive le cadre). */
export type MaybeBufferedClip = AudioClipDoc & { buffer?: AudioBuffer | null };

/** Piste audio en mémoire (état projet). */
export interface AudioTrackState extends AudioTrackDoc {
  clips: AudioClipState[];
}

/** Clip prêt pour le moteur de lecture (BrowserSynth). */
export interface EngineAudioClip {
  id: string;
  /** Piste porteuse (groupe de vumètre dans le graphe audio). */
  trackId: string;
  /** Compresseur/limiteur de la piste (undefined = désactivé). */
  compressor?: AudioCompressorCfg;
  /** Panoramique de la piste (−1..+1). */
  pan: number;
  buffer: AudioBuffer;
  /** Position de début du bloc (secondes dans le morceau). */
  startSec: number;
  /** Début de la fenêtre dans le buffer (secondes). */
  srcStartSec: number;
  /** Durée audible du clip (secondes). */
  durationSec: number;
  /** Volume 0-100. */
  volume: number;
}

/** Lecture planifiée d'un clip dans la passe courante. */
export interface ClipPlay {
  id: string;
  offsetSec: number;
  delaySec: number;
  durationSec: number;
}

/** Durée minimum d'un clip (secondes). */
export const AUDIO_CLIP_MIN_SEC = 0.05;

/** Normalise un panoramique : clamp [−1, +1], défaut 0 (centre). */
export function normalizePan(p?: number | null): number {
  return typeof p === 'number' && Number.isFinite(p) ? Math.max(-1, Math.min(1, p)) : 0;
}

/** Compresseur/limiteur de la piste audio (insert du mixeur, appliqué en
 * lecture par un DynamicsCompressorNode dans le graphe Web Audio). */
export interface AudioCompressorCfg {
  enabled: boolean;
  /** Seuil en dB (−60…0). */
  threshold: number;
  /** Ratio (1…20 ; élevé = limiteur). */
  ratio: number;
}

/** Compresseur par défaut (désactivé). */
export const DEFAULT_COMPRESSOR: AudioCompressorCfg = { enabled: false, threshold: -24, ratio: 4 };

/** Id unique (clip ou piste). */
export function makeAudioTrackId(): string {
  return `aud-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** Beats → secondes au tempo (BPM). */
export function startSecFromBeats(beats: number, tempo: number): number {
  return (Math.max(0, beats) * 60) / Math.max(1, tempo);
}

/** Secondes → beats au tempo (BPM). */
export function beatsFromSec(sec: number, tempo: number): number {
  return (Math.max(0, sec) * Math.max(1, tempo)) / 60;
}

/** Secondes → beats SANS clamp (deltas signés — trim, coupe). */
export function deltaBeatsFromSec(sec: number, tempo: number): number {
  return (sec * Math.max(1, tempo)) / 60;
}

/** Durée d'un clip (secondes). */
export function clipDurationSec(c: Pick<AudioClipDoc, 'srcStartSec' | 'srcEndSec'>): number {
  return Math.max(0, c.srcEndSec - c.srcStartSec);
}

/** Durée d'un clip en beats au tempo courant. */
export function clipDurationBeats(c: Pick<AudioClipDoc, 'srcStartSec' | 'srcEndSec'>, tempo: number): number {
  return beatsFromSec(clipDurationSec(c), tempo);
}

/** Nouvelle PRISE (bloc plein sur son fichier) — chaque REC ajoute un bloc. */
export function takeClip(file: string, startBeat: number, durationSec: number): AudioClipDoc {
  return {
    id: makeAudioTrackId(),
    file,
    startBeat: Math.max(0, startBeat),
    srcStartSec: 0,
    srcEndSec: Math.max(AUDIO_CLIP_MIN_SEC, durationSec),
  };
}

/** Ajoute une prise (ou n'importe quel clip) à une piste — les autres restent. */
export function addClip(clips: AudioClipDoc[], clip: AudioClipDoc): AudioClipDoc[] {
  return [...clips, clip];
}

/**
 * DUPLIQUE un bloc par CONCATÉNATION (demande Eric 18/09/2026) : le bloc est
 * répété `factor` fois À LA SUITE de lui-même — les copies se collent bout à
 * bout (chacune décalée de la DURÉE du bloc), même fichier et même fenêtre.
 *
 * `factor` = nombre de copies AJOUTÉES (1 → le bloc est doublé ; 2 → triplé).
 * Les copies sont de NOUVEAUX clips (identifiants neufs) : elles se déplacent,
 * se découpent et se suppriment indépendamment du bloc d'origine.
 *
 * Renvoie la MÊME liste si le clip est introuvable ou si `factor` < 1.
 */
export function duplicateClipConcat(
  clips: AudioClipDoc[],
  clipId: string,
  factor = 1,
  tempo = 120,
): AudioClipDoc[] {
  const src = clips.find(c => c.id === clipId);
  if (!src) return clips;
  const n = Math.floor(factor);
  if (!Number.isFinite(n) || n < 1) return clips;
  const durBeats = clipDurationBeats(src, tempo);
  if (!(durBeats > 0)) return clips;
  const out = [...clips];
  for (let k = 1; k <= n; k++) {
    // Les copies sont INDÉPENDANTES : pas de `groupId` hérité (sinon elles
    // se déplaceraient avec le groupe de l'original).
    const { groupId: _g, ...rest } = src;
    out.push({ ...rest, id: makeAudioTrackId(), startBeat: src.startBeat + k * durBeats });
  }
  return out;
}

/** Attache un buffer décodé à un clip (état mémoire, non sérialisé). */
export function withClipBuffer(c: AudioClipDoc, buffer: AudioBuffer | null): AudioClipState {
  return { ...c, buffer };
}

/** Ré-attache les buffers après une opération d'édition (move/trim/coupe/
 * suppression) : les clips conservent le buffer de leur FICHIER (une coupe
 * crée deux clips du même fichier → même buffer).
 *
 * ⚠️ Un clip qui ARRIVE avec son buffer (collage : le presse-papiers
 * transporte les buffers des fichiers inconnus de la piste cible) le
 * GARDE — sans cela le collage inter-pistes posait des cadres sans
 * waveform ni son (fix 07/09). */
export function rebindClipBuffers(clips: AudioClipDoc[], prev: AudioClipState[]): AudioClipState[] {
  const byFile = new Map<string, AudioBuffer | null>();
  for (const c of prev) if (!byFile.has(c.file)) byFile.set(c.file, c.buffer);
  return clips.map(c => {
    const carried = (c as AudioClipState).buffer;
    if (carried) return { ...c, buffer: carried };
    const b = byFile.get(c.file);
    return { ...c, buffer: b !== undefined ? b : null };
  });
}

/** Applique les buffers TRANSPORTÉS par le presse-papiers audio (map
 * fichier → buffer) aux clips qui n'en ont pas encore — un collage dans
 * une AUTRE piste amène des fichiers inconnus de la piste cible : sans
 * transport, le contenu (waveform + son) ne suivait pas le cadre
 * (fix 07/09). Les clips déjà bufferisés sont laissés intacts ; un
 * fichier transporté à null = pas encore chargé dans la SOURCE (le
 * colleur le re-fetche depuis le serveur). */
export function applyCarriedBuffers(
  clips: MaybeBufferedClip[],
  carried: Record<string, AudioBuffer | null>,
): MaybeBufferedClip[] {
  const keys = Object.keys(carried);
  if (keys.length === 0) return clips.map(c => ({ ...c }));
  return clips.map(c => {
    const b = (c as AudioClipState).buffer;
    if (b) return { ...c, buffer: b };
    if (Object.prototype.hasOwnProperty.call(carried, c.file)) {
      return { ...c, buffer: carried[c.file] ?? null };
    }
    return { ...c };
  });
}

/** Fichiers d'un collage (liste dédupliquée, vides exclus) qui restent
 * SANS buffer après le rebind — la copie avait été faite AVANT le
 * chargement du fichier dans la piste source (affichage « chargement… »).
 * Le colleur les re-fetche depuis le serveur (attachAudioBuffers). */
export function stillUnbuffered(
  files: string[],
  clips: { file: string; buffer: AudioBuffer | null }[],
): string[] {
  const wanted = new Set(files.filter(f => !!f));
  const out = new Set<string>();
  for (const c of clips) if (wanted.has(c.file) && !c.buffer) out.add(c.file);
  return [...out];
}

/** Attache des buffers décodés (map fichier → buffer, ex. re-fetch serveur)
 * aux clips qui en MANQUENT, sur TOUTES les pistes. Les clips déjà
 * bufferisés et les fichiers absents de la map sont laissés intacts. */
export function attachBuffersByFile(
  tracks: AudioTrackState[],
  byFile: Map<string, AudioBuffer | null>,
): AudioTrackState[] {
  if (byFile.size === 0) return tracks;
  return tracks.map(t => ({
    ...t,
    clips: t.clips.map(c =>
      byFile.has(c.file) && !c.buffer ? { ...c, buffer: byFile.get(c.file) ?? null } : c,
    ),
  }));
}

/** Déplace un bloc (startBeat) — fenêtre inchangée. */
export function moveClip(
  clips: AudioClipDoc[],
  clipId: string,
  newStartBeat: number,
): AudioClipDoc[] {
  return clips.map(c =>
    c.id === clipId ? { ...c, startBeat: Math.max(0, newStartBeat) } : c,
  );
}

/** Déplace un bloc avec SNAP : le nouveau beat de départ est aimanté sur
 * la grille. unit ≤ 0 → placement libre. */
export function moveClipSnap(
  clips: AudioClipDoc[],
  clipId: string,
  startBeatRaw: number,
  unit: number,
): AudioClipDoc[] {
  return clips.map(c =>
    c.id === clipId ? { ...c, startBeat: Math.max(0, snapBeatToGrid(startBeatRaw, unit)) } : c,
  );
}

/** Supprime un clip — les autres restent. */
export function removeClip(clips: AudioClipDoc[], clipId: string): AudioClipDoc[] {
  return clips.filter(c => c.id !== clipId);
}

/** Redimensionne le BORD DROIT d'un clip (réduire/élargir la fin). */
export function trimClipRight(
  clips: AudioClipDoc[],
  clipId: string,
  deltaSec: number,
  bufferDurSec: number,
): AudioClipDoc[] {
  return clips.map(c => {
    if (c.id !== clipId) return c;
    const next = Math.min(bufferDurSec, c.srcEndSec + deltaSec);
    const end = Math.max(c.srcStartSec + AUDIO_CLIP_MIN_SEC, next);
    return { ...c, srcEndSec: roundSec(end) };
  });
}

/** Aimante un beat sur la grille (unité en beats, ex. 1 = temps, 0,5 = croche).
 * unit ≤ 0 → aucun aimant (placement libre). */
export function snapBeatToGrid(beat: number, unit: number): number {
  return unit > 0 ? Math.round(beat / unit) * unit : beat;
}

/** Trim du BORD DROIT avec SNAP : le beat de FIN est aimanté sur la grille
 * (le début du bloc est fixe). `endBeatRaw` = beat brut sous le curseur. */
export function trimClipRightSnap(
  clips: AudioClipDoc[],
  clipId: string,
  endBeatRaw: number,
  unit: number,
  tempo: number,
  bufferDurSec: number,
): AudioClipDoc[] {
  return clips.map(c => {
    if (c.id !== clipId) return c;
    const bps = Math.max(1, tempo) / 60;
    const endBeat = snapBeatToGrid(endBeatRaw, unit);
    const end = Math.max(
      c.srcStartSec + AUDIO_CLIP_MIN_SEC,
      Math.min(bufferDurSec, c.srcStartSec + (endBeat - c.startBeat) / bps),
    );
    return { ...c, srcEndSec: roundSec(end) };
  });
}

/** Trim du BORD GAUCHE avec SNAP : le beat de DÉBUT du bloc est aimanté, le
 * contenu reste calé (srcStart et startBeat bougent ensemble). */
export function trimClipLeftSnap(
  clips: AudioClipDoc[],
  clipId: string,
  startBeatRaw: number,
  unit: number,
  tempo: number,
  bufferDurSec: number,
): AudioClipDoc[] {
  return clips.map(c => {
    if (c.id !== clipId) return c;
    const bps = Math.max(1, tempo) / 60;
    const startBeat = snapBeatToGrid(startBeatRaw, unit);
    const srcStart = Math.max(0, Math.min(bufferDurSec - AUDIO_CLIP_MIN_SEC, c.srcStartSec + (startBeat - c.startBeat) / bps));
    const srcEnd = Math.max(srcStart + AUDIO_CLIP_MIN_SEC, c.srcEndSec);
    const finalBeat = Math.max(0, c.startBeat + (srcStart - c.srcStartSec) * bps);
    return {
      ...c,
      srcStartSec: roundSec(srcStart),
      srcEndSec: roundSec(srcEnd),
      startBeat: roundSec(finalBeat),
    };
  });
}

/** Redimensionne le BORD GAUCHE d'un clip : srcStart ET startBeat bougent
 * ensemble (le contenu à droite du curseur reste calé sur la grille). */
export function trimClipLeft(
  clips: AudioClipDoc[],
  clipId: string,
  deltaSec: number,
  bufferDurSec: number,
  tempo: number,
): AudioClipDoc[] {
  return clips.map(c => {
    if (c.id !== clipId) return c;
    const nextStart = c.srcStartSec + deltaSec;
    const srcStart = Math.max(0, Math.min(bufferDurSec - AUDIO_CLIP_MIN_SEC, nextStart));
    const srcEnd = Math.max(srcStart + AUDIO_CLIP_MIN_SEC, c.srcEndSec);
    const shiftBeats = deltaBeatsFromSec(srcStart - c.srcStartSec, tempo);
    return {
      ...c,
      srcStartSec: roundSec(srcStart),
      srcEndSec: roundSec(srcEnd),
      startBeat: roundSec(Math.max(0, c.startBeat + shiftBeats)),
    };
  });
}

/** Coupe un clip en deux au beat `cutBeat` (strictement à l'intérieur). */
export function cutClipAt(
  clips: AudioClipDoc[],
  clipId: string,
  cutBeat: number,
  tempo: number,
): AudioClipDoc[] {
  const clip = clips.find(c => c.id === clipId);
  if (!clip) return clips;
  const durBeats = clipDurationBeats(clip, tempo);
  const minBeat = beatsFromSec(AUDIO_CLIP_MIN_SEC, tempo);
  if (cutBeat <= clip.startBeat + minBeat || cutBeat >= clip.startBeat + durBeats - minBeat) {
    return clips;
  }
  const cutSec = clip.srcStartSec + (cutBeat - clip.startBeat) / beatsFromSec(1, tempo);
  const left: AudioClipDoc = {
    id: makeAudioTrackId(),
    file: clip.file,
    startBeat: clip.startBeat,
    srcStartSec: clip.srcStartSec,
    srcEndSec: roundSec(cutSec),
    ...(clip.groupId ? { groupId: clip.groupId } : {}),
  };
  const right: AudioClipDoc = {
    id: makeAudioTrackId(),
    file: clip.file,
    startBeat: roundSec(cutBeat),
    srcStartSec: roundSec(cutSec),
    srcEndSec: clip.srcEndSec,
    ...(clip.groupId ? { groupId: clip.groupId } : {}),
  };
  const out: AudioClipDoc[] = [];
  for (const c of clips) {
    if (c.id === clipId) {
      out.push(left, right);
    } else {
      out.push(c);
    }
  }
  return out;
}

function roundSec(x: number): number {
  return Math.round(x * 1e6) / 1e6;
}

/** Coupe un clip au beat BRUT aimanté sur la grille choisie (snapToGrid).
 * unit ≤ 0 → coupe au beat brut exact. La coupe reste refusée hors bloc ou
 * trop près des bords (cf. cutClipAt). */
export function cutClipAtSnap(
  clips: AudioClipDoc[],
  clipId: string,
  cutBeatRaw: number,
  unit: number,
  tempo: number,
): AudioClipDoc[] {
  return cutClipAt(clips, clipId, snapBeatToGrid(cutBeatRaw, unit), tempo);
}

/** Copie de clips pour le presse-papiers : positions ABSOLUES et fenêtres
 * inchangées (le collage régénère les ids — même règle que les notes). */
export function copyAudioClips(clips: AudioClipDoc[]): AudioClipDoc[] {
  return clips.map(c => ({ ...c }));
}

/** startBeat minimal d'une liste de clips (0 si vide). */
export function minStartOf(clips: AudioClipDoc[]): number {
  let m = Infinity;
  for (const c of clips) m = Math.min(m, c.startBeat);
  return Number.isFinite(m) ? m : 0;
}

/** Portion d'un clip à jouer dans une fenêtre d'EXPORT [w0, w1[ (secondes). */
export interface WindowClipPlay {
  clipId: string;
  trackId: string;
  volume: number;
  /** Panoramique de la piste (−1..+1) — appliqué au mixage d'export. */
  pan: number;
  compressor?: AudioCompressorCfg;
  buffer: AudioBuffer;
  /** Début de la portion dans la fenêtre d'export (secondes). */
  startInWindowSec: number;
  /** Début de lecture dans le BUFFER (srcStart + éventuel pré-roll). */
  srcOffsetSec: number;
  /** Durée audible dans la fenêtre (secondes). */
  durationSec: number;
}

/** Planifie les clips (moteur) dont la fenêtre audible coupe [w0, w1[ —
 * pour le MIXAGE D'EXPORT (morceau entier ou section entre locators).
 * Fonction PURE : le mixage OfflineAudioContext consomme cette liste. */
export function planWindowClips(
  clips: { id: string; trackId: string; volume: number; pan?: number; compressor?: AudioCompressorCfg; buffer: AudioBuffer; startSec: number; srcStartSec: number; durationSec: number }[],
  w0: number,
  w1: number,
): WindowClipPlay[] {
  const out: WindowClipPlay[] = [];
  for (const c of clips) {
    if (!c.buffer || !(c.durationSec > 0)) continue;
    const end = c.startSec + c.durationSec;
    const vis0 = Math.max(c.startSec, w0);
    const vis1 = Math.min(end, w1);
    if (vis1 <= vis0) continue;
    out.push({
      clipId: c.id,
      trackId: c.trackId,
      volume: c.volume,
      pan: normalizePan(c.pan),
      compressor: c.compressor,
      buffer: c.buffer,
      startInWindowSec: Math.max(0, vis0 - w0),
      srcOffsetSec: c.srcStartSec + (vis0 - c.startSec),
      durationSec: vis1 - vis0,
    });
  }
  return out.sort((a, b) => a.startInWindowSec - b.startInWindowSec || a.clipId.localeCompare(b.clipId));
}

/** Collage de clips copiés dans une piste : nouveaux ids, fenêtres et
 * fichier identiques à la source.
 *  - mode 'mirror' : positions ABSOLUES identiques (autre piste) ;
 *  - mode 'relative' : minStart de la copie posé sur `anchorBeatRaw`
 *    (aimanté à la grille si unit > 0) — collage « à l'endroit cliqué »
 *    dans la piste d'origine.
 * `makeId` est injecté pour rester pur/testable. */
export function pasteAudioClips(
  clips: AudioClipDoc[],
  source: AudioClipDoc[],
  mode: 'mirror' | 'relative',
  anchorBeatRaw: number,
  unit: number,
  makeId: () => string,
): AudioClipDoc[] {
  if (source.length === 0) return clips;
  const minStart = minStartOf(source);
  const offset = mode === 'relative' ? snapBeatToGrid(anchorBeatRaw, unit) - minStart : 0;
  // Groupes RECRÉÉS : coller ne doit pas rattacher les copies au groupe
  // d'origine. Un même groupe source garde son unité dans le collage.
  const remap = new Map<string, string>();
  const added: AudioClipDoc[] = source.map(c => {
    const { groupId: oldGroup, ...rest } = c;
    let groupId: string | undefined;
    if (oldGroup) {
      if (!remap.has(oldGroup)) remap.set(oldGroup, `grp-${makeId()}`);
      groupId = remap.get(oldGroup);
    }
    return {
      ...rest,
      id: makeId(),
      startBeat: roundSec(Math.max(0, c.startBeat + offset)),
      ...(groupId ? { groupId } : {}),
    };
  });
  return [...clips, ...added];
}

/**
 * Planifie la lecture d'un clip dans la passe courante [posSec, passEndSec[.
 */
export function planClipPlay(
  id: string,
  startSec: number,
  durationSec: number,
  posSec: number,
  passEndSec: number,
): ClipPlay | null {
  if (!(durationSec > 0)) return null;
  const end = startSec + durationSec;
  if (posSec >= end || posSec >= passEndSec) return null;
  if (startSec >= passEndSec) return null;
  const from = Math.max(posSec, startSec);
  const audibleEnd = Math.min(end, passEndSec);
  if (audibleEnd <= from) return null;
  return {
    id,
    offsetSec: Math.max(0, from - startSec),
    delaySec: Math.max(0, from - posSec),
    durationSec: audibleEnd - from,
  };
}

/** Planifie tous les clips pour la passe courante, triés par délai. */
export function planClips(
  clips: { id: string; startSec: number; durationSec: number }[],
  posSec: number,
  passEndSec: number,
): ClipPlay[] {
  const out: ClipPlay[] = [];
  for (const c of clips) {
    const p = planClipPlay(c.id, c.startSec, c.durationSec, posSec, passEndSec);
    if (p) out.push(p);
  }
  return out.sort((a, b) => a.delaySec - b.delaySec || a.offsetSec - b.offsetSec);
}

/** Clips du moteur : chaque clip joue SON buffer (fenêtre).
 *  `opts.solo` : un solo est actif → les pistes NON solo sont coupées
 *  (indissociable du solo des pistes MIDI — voir lib/solo.ts). */
export function clipsForEngine(
  audioTracks: AudioTrackState[],
  tempo: number,
  opts: { solo?: boolean } = {},
): EngineAudioClip[] {
  const soloOn = opts.solo ?? false;
  const out: EngineAudioClip[] = [];
  for (const t of audioTracks) {
    if (effectiveMute(t, soloOn)) continue;
    for (const c of t.clips) {
      if (c.muted) continue;           // bloc muet : jamais planifié
      const dur = clipDurationSec(c);
      if (!c.buffer || dur <= 0) continue;
      out.push({
        id: c.id,
        trackId: t.id,
        compressor: normalizeCompressor(t.compressor),
        pan: normalizePan(t.pan),
        buffer: c.buffer,
        startSec: startSecFromBeats(c.startBeat, tempo),
        srcStartSec: c.srcStartSec,
        durationSec: dur,
        volume: t.volume,
      });
    }
  }
  return out;
}

/** Normalise une config compresseur (défauts + clamps). */
export function normalizeCompressor(c?: Partial<AudioCompressorCfg> | null): AudioCompressorCfg {
  return {
    enabled: !!c?.enabled,
    threshold: typeof c?.threshold === 'number' ? Math.max(-60, Math.min(0, c.threshold)) : DEFAULT_COMPRESSOR.threshold,
    ratio: typeof c?.ratio === 'number' ? Math.max(1, Math.min(20, c.ratio)) : DEFAULT_COMPRESSOR.ratio,
  };
}

/** Nom de piste lisible pour un IMPORT audio : nom du fichier sans son
 * extension (.wav/.mp3, insensible à la casse), espaces conservés, tronqué
 * à `max` caractères (« … » ajouté si besoin). Repli : « Audio importé ». */
export function importedTrackName(fileName: string, max = 30): string {
  const stem = fileName.replace(/\.(wav|mp3|wave|mpeg)$/i, '').trim();
  const name = stem.length > 0 ? stem : 'Audio importé';
  if (name.length <= max) return name;
  const cut = name.slice(0, Math.max(1, max - 1)).trimEnd();
  return (cut.length > 0 ? cut : name.slice(0, max)) + '…';
}

/** Construit la PISTE créée par un IMPORT de fichier audio local
 * (wav/mp3) : un seul bloc PLEIN (fenêtre = buffer entier) posé à
 * `startBeat`, volume 100, buffer déjà décodé (waveform immédiate). */
export function importedAudioTrack(
  name: string,
  file: string,
  startBeat: number,
  durationSec: number,
  buffer: AudioBuffer | null,
): AudioTrackState {
  return {
    id: makeAudioTrackId(),
    name,
    volume: 100,
    mute: false,
    clips: [
      {
        id: makeAudioTrackId(),
        file,
        startBeat: Math.max(0, startBeat),
        srcStartSec: 0,
        srcEndSec: Math.max(AUDIO_CLIP_MIN_SEC, durationSec),
        buffer,
      },
    ],
  };
}

/** Piste audio → doc sérialisable v3 (sans buffers). */
export function audioTrackToDoc(t: AudioTrackState): AudioTrackDoc {
  const pan = normalizePan(t.pan);
  return {
    id: t.id,
    name: t.name,
    volume: t.volume,
    mute: t.mute,
    ...(t.solo ? { solo: true } : {}),
    ...(t.folderId ? { folderId: t.folderId } : {}),
    ...(pan !== 0 ? { pan: Math.round(pan * 100) / 100 } : {}),
    ...(t.compressor ? { compressor: normalizeCompressor(t.compressor) } : {}),
    clips: t.clips.map(c => ({
      id: c.id,
      file: c.file,
      startBeat: c.startBeat,
      srcStartSec: c.srcStartSec,
      srcEndSec: c.srcEndSec,
      ...(c.muted ? { muted: true } : {}),
      ...(c.groupId ? { groupId: c.groupId } : {}),
    })),
  };
}

/** Doc v3 → pistes audio (défauts sûrs + MIGRATION des anciens formats :
 *  - v3 « clips » récents : chaque clip a son `file` ;
 *  - v2 du jour (piste.file + clips sans file) : le fichier de piste est
 *    recopié sur chaque clip ;
 *  - v1 (piste = clip plein : file/startBeat/durationSec au niveau piste). */
export function audioTracksFromDoc(doc: GrilleDoc): AudioTrackDoc[] {
  const raw = doc.audioTracks;
  if (!Array.isArray(raw)) return [];
  const out: AudioTrackDoc[] = [];
  for (const t of raw) {
    if (!t || typeof t !== 'object') continue;
    const d = t as Partial<AudioTrackDoc> & {
      file?: unknown;
      startBeat?: unknown;
      durationSec?: unknown;
    };
    if (typeof d.id !== 'string') continue;
    const trackFile = typeof d.file === 'string' ? d.file : '';
    let clips: AudioClipDoc[] = [];
    if (Array.isArray(d.clips)) {
      for (const c of d.clips) {
        if (!c || typeof c !== 'object') continue;
        const cc = c as Partial<AudioClipDoc>;
        if (typeof cc.id !== 'string') continue;
        clips.push({
          id: cc.id,
          file: typeof cc.file === 'string' ? cc.file : trackFile,
          startBeat: typeof cc.startBeat === 'number' ? cc.startBeat : 0,
          srcStartSec: typeof cc.srcStartSec === 'number' ? Math.max(0, cc.srcStartSec) : 0,
          srcEndSec: typeof cc.srcEndSec === 'number' ? Math.max(0, cc.srcEndSec) : 0,
          ...(cc.muted ? { muted: true } : {}),
          ...(typeof cc.groupId === 'string' && cc.groupId ? { groupId: cc.groupId } : {}),
        });
      }
    } else if (typeof d.startBeat === 'number' || typeof d.durationSec === 'number') {
      const dur = typeof d.durationSec === 'number' ? d.durationSec : 0;
      const beat = typeof d.startBeat === 'number' ? d.startBeat : 0;
      if (dur > 0 && trackFile) {
        clips = [{ id: makeAudioTrackId(), file: trackFile, startBeat: beat, srcStartSec: 0, srcEndSec: dur }];
      }
    }
    const rawComp = (d as { compressor?: unknown }).compressor;
    out.push({
      id: d.id,
      name: typeof d.name === 'string' && d.name.trim() ? d.name : 'Audio',
      volume: typeof d.volume === 'number' ? Math.max(0, Math.min(100, d.volume)) : 100,
      mute: !!d.mute,
      solo: !!d.solo,
      pan: normalizePan(d.pan),
      ...(typeof d.folderId === 'string' && d.folderId ? { folderId: d.folderId } : {}),
      clips,
      ...(rawComp && typeof rawComp === 'object'
        ? { compressor: normalizeCompressor(rawComp as Partial<AudioCompressorCfg>) }
        : {}),
    });
  }
  return out;
}

/**
 * audioClip — pistes AUDIO du mode Navig : modèle, persistance et lecture.
 *
 * Une piste audio porte un fichier enregistré (UNE prise par piste, WAV
 * 24 bits dans ~/ChordZIC/audio/) + un ou plusieurs CLIPS : des fenêtres
 * éditable sur le buffer (bloc waveform dans la lane). Chaque clip est un
 * bloc que l'on peut :
 *  - DÉPLACER (drag) → `startBeat` change, la fenêtre reste identique ;
 *  - RÉDUIRE / ÉLARGIR (drag des bords) → la fenêtre [srcStartSec,
 *    srcEndSec[ est ajustée sur le buffer COMPLET (le contenu coupé reste
 *    disponible : élargir le restaure) ;
 *  - COUPER (✂️) → le clip est scindé en deux blocs au point de coupe
 *    (deux clips sur la même piste, même fichier).
 *
 * Fonctions PURES (testables) : conversions beats↔secondes, fenêtres,
 * déplacement/trim/coupe, planification des lectures par passe, migration
 * des grilles sauvegardées avant les clips (v1 du jour).
 */
import type { GrilleDoc } from './grilleDoc';

/** Clip sérialisé (doc v3). Fenêtre exprimée en SECONDES sur le buffer de
 * la piste (la fréquence d'échantillonnage n'est connue qu'au chargement). */
export interface AudioClipDoc {
  id: string;
  /** Position du début du bloc sur la timeline (beats). */
  startBeat: number;
  /** Début de la fenêtre dans le buffer de la piste (secondes). */
  srcStartSec: number;
  /** Fin de la fenêtre (secondes) — durée = srcEndSec − srcStartSec. */
  srcEndSec: number;
}

/** Piste audio sérialisée dans le document v3 (snake_case backend-like). */
export interface AudioTrackDoc {
  id: string;
  name: string;
  /** Nom du fichier WAV côté serveur (~/ChordZIC/audio/) — la prise. */
  file: string;
  /** Volume 0-100. */
  volume: number;
  mute: boolean;
  /** Blocs (fenêtres) sur la prise — un enregistrement crée 1 clip, la
   * coupe en crée d'autres. Piste vierge = clips vides. */
  clips: AudioClipDoc[];
}

/** Piste audio en mémoire (état projet) : le doc + le buffer décodé. */
export interface AudioTrackState extends AudioTrackDoc {
  /** Buffer de la prise (décodé) — null tant que le fichier n'est pas
   * chargé (Load d'une grille sauvegardée). */
  buffer: AudioBuffer | null;
}

/** Clip prêt pour le moteur de lecture (BrowserSynth). */
export interface EngineAudioClip {
  id: string;
  /** Piste porteuse (groupe de vumètre dans le graphe audio). */
  trackId: string;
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
  /** Décalage dans le clip au démarrage (secondes) — > 0 si on rejoint le
   * bloc en cours de lecture. */
  offsetSec: number;
  /** Délai avant le démarrage (secondes, depuis maintenant). */
  delaySec: number;
  /** Durée audible (secondes) — tronquée à la fin de passe (locator R). */
  durationSec: number;
}

/** Durée minimum d'un clip (secondes) — évite les blocs de taille nulle. */
export const AUDIO_CLIP_MIN_SEC = 0.05;

/** Id unique (clip ou piste) — même style que les notes de piano roll. */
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

/** Secondes → beats SANS clamp (pour les DELTAS signés — trim, coupe). */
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

/** Clip unique couvrant TOUTE la prise (pose d'un enregistrement). */
export function takeClip(startBeat: number, durationSec: number): AudioClipDoc {
  return {
    id: makeAudioTrackId(),
    startBeat: Math.max(0, startBeat),
    srcStartSec: 0,
    srcEndSec: Math.max(AUDIO_CLIP_MIN_SEC, durationSec),
  };
}

/** Déplace un bloc (startBeat) — la fenêtre est inchangée. */
export function moveClip(
  clips: AudioClipDoc[],
  clipId: string,
  newStartBeat: number,
): AudioClipDoc[] {
  return clips.map(c =>
    c.id === clipId ? { ...c, startBeat: Math.max(0, newStartBeat) } : c,
  );
}

/** Redimensionne le BORD DROIT d'un clip (réduire/élargir la fin).
 * `deltaSec` : > 0 élargit (jusqu'à la fin du buffer), < 0 réduit (durée
 * minimum AUDIO_CLIP_MIN_SEC). Le début (startBeat + srcStart) est fixe. */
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

/** Redimensionne le BORD GAUCHE d'un clip (réduire/élargir le début) : le
 * contenu à droite du curseur reste calé sur la grille — srcStart ET
 * startBeat bougent ensemble. `deltaSec` > 0 coupe le début (la tête du
 * bloc glisse vers la droite), < 0 le restaure (si la fenêtre le permet). */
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

/** Coupe un clip en deux au beat `cutBeat` (doit être STRICTEMENT à
 * l'intérieur du bloc). Retourne la nouvelle liste (le clip d'origine est
 * remplacé par deux clips gauche/droite). */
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
    return clips; // coupe trop près d'un bord (ou hors bloc) → refus
  }
  const cutSec = clip.srcStartSec + (cutBeat - clip.startBeat) / beatsFromSec(1, tempo);
  const left: AudioClipDoc = {
    id: makeAudioTrackId(),
    startBeat: clip.startBeat,
    srcStartSec: clip.srcStartSec,
    srcEndSec: roundSec(cutSec),
  };
  const right: AudioClipDoc = {
    id: makeAudioTrackId(),
    startBeat: roundSec(cutBeat),
    srcStartSec: roundSec(cutSec),
    srcEndSec: clip.srcEndSec,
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

/**
 * Planifie la lecture d'un clip dans la passe courante [posSec, passEndSec[.
 * - clip déjà entièrement passé (`posSec >= end`) → null ;
 * - clip entièrement APRÈS la fin de passe → null (sonnera au tour suivant) ;
 * - reprise en cours de clip → partie restante (offset) ;
 * - troncature par la fin de passe (locator R) → règle locators stricte.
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
  if (posSec >= end || posSec >= passEndSec) return null; // déjà passé
  if (startSec >= passEndSec) return null; // pas audible dans cette passe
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

/** Construit les clips du moteur depuis l'état projet (tempo courant).
 * Une piste mute est ignorée ; sans buffer → ignorée. */
export function clipsForEngine(
  audioTracks: AudioTrackState[],
  tempo: number,
): EngineAudioClip[] {
  const out: EngineAudioClip[] = [];
  for (const t of audioTracks) {
    if (!t.buffer || t.mute) continue;
    for (const c of t.clips) {
      const dur = clipDurationSec(c);
      if (dur <= 0) continue;
      out.push({
        id: c.id,
        trackId: t.id,
        buffer: t.buffer,
        startSec: startSecFromBeats(c.startBeat, tempo),
        srcStartSec: c.srcStartSec,
        durationSec: dur,
        volume: t.volume,
      });
    }
  }
  return out;
}

/** Supprime un clip (bloc) d'une piste — les autres blocs sont conservés. */
export function removeClip(clips: AudioClipDoc[], clipId: string): AudioClipDoc[] {
  return clips.filter(c => c.id !== clipId);
}

/** Piste audio → doc sérialisable v3 (sans buffer). */
export function audioTrackToDoc(t: AudioTrackState): AudioTrackDoc {
  return {
    id: t.id,
    name: t.name,
    file: t.file,
    volume: t.volume,
    mute: t.mute,
    clips: t.clips.map(c => ({ ...c })),
  };
}

/** Doc v3 → liste de pistes audio (avec défauts sûrs + MIGRATION des
 * grilles sauvegardées avant les clips — v1 du 04/09 : les champs
 * file/startBeat/durationSec étaient portés par la piste). */
export function audioTracksFromDoc(doc: GrilleDoc): AudioTrackDoc[] {
  const raw = doc.audioTracks;
  if (!Array.isArray(raw)) return [];
  const out: AudioTrackDoc[] = [];
  for (const t of raw) {
    if (!t || typeof t !== 'object') continue;
    const d = t as Partial<AudioTrackDoc> & {
      startBeat?: unknown; durationSec?: unknown; file?: unknown; clips?: unknown;
    };
    if (typeof d.id !== 'string' || typeof d.file !== 'string') continue;
    let clips: AudioClipDoc[] = [];
    if (Array.isArray(d.clips)) {
      for (const c of d.clips) {
        if (!c || typeof c !== 'object') continue;
        const cc = c as Partial<AudioClipDoc>;
        if (typeof cc.id !== 'string') continue;
        clips.push({
          id: cc.id,
          startBeat: typeof cc.startBeat === 'number' ? cc.startBeat : 0,
          srcStartSec: typeof cc.srcStartSec === 'number' ? Math.max(0, cc.srcStartSec) : 0,
          srcEndSec: typeof cc.srcEndSec === 'number' ? Math.max(0, cc.srcEndSec) : 0,
        });
      }
    } else if (typeof d.startBeat === 'number' || typeof d.durationSec === 'number') {
      // MIGRATION v1 : piste = un clip plein sur la prise.
      const dur = typeof d.durationSec === 'number' ? d.durationSec : 0;
      const beat = typeof d.startBeat === 'number' ? d.startBeat : 0;
      if (dur > 0) {
        clips = [{
          id: makeAudioTrackId(),
          startBeat: beat,
          srcStartSec: 0,
          srcEndSec: dur,
        }];
      }
    }
    out.push({
      id: d.id,
      name: typeof d.name === 'string' && d.name.trim() ? d.name : 'Audio',
      file: d.file,
      volume: typeof d.volume === 'number' ? Math.max(0, Math.min(100, d.volume)) : 100,
      mute: !!d.mute,
      clips,
    });
  }
  return out;
}

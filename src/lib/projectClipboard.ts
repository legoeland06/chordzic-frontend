/**
 * projectClipboard — presse-papiers GLOBAL du projet (partagé entre les
 * Piano Rolls des différentes pistes).
 *
 * Permet de copier les notes d'une piste (piste_Origine) et de les coller
 * dans une autre piste (piste_Destination) aux MÊMES emplacements et
 * valeurs (startTime, pitch, duration, velocity inchangés).
 *
 * Singleton en mémoire + petit système de souscription pour que les
 * boutons de l'UI (Copier / Coller) reflètent l'état du presse-papiers.
 */

import type { PianoNote } from './pianoRollTypes';
import type { AudioClipDoc } from './audioClip';

/** Clip copié avec son éventuel buffer (état mémoire) — la copie transporte
 * les buffers décodés pour que le collage dans une AUTRE piste garde le
 * contenu (la piste cible ne connaît pas les fichiers copiés). */
export type CopiedAudioClip = AudioClipDoc & { buffer?: AudioBuffer | null };

export interface ProjectClipboard {
  /** Notes copiées — positions ABSOLUES (startTime/pitch/duration/velocity).
   * Vide pour une copie de blocs AUDIO (cf. audioClips). */
  notes: PianoNote[];
  /** Blocs audio copiés — positions ABSOLUES (startBeat/srcStartSec/
   * srcEndSec/file inchangés). Sans buffers : ils voyagent dans
   * `audioBuffers` (fix 07/09 — le contenu doit suivre le cadre). */
  audioClips?: AudioClipDoc[];
  /** Buffers décodés par fichier (copie de blocs AUDIO uniquement) —
   * rattachés aux clips collés dans une autre piste. Fichier → null =
   * pas encore chargé dans la source (le colleur re-fetche). */
  audioBuffers?: Record<string, AudioBuffer | null>;
  /** Piste audio d'origine de la copie (copie audio uniquement). */
  sourceTrackId?: string;
  /** startTime minimal de la copie (pour le collage relatif dans la piste source). */
  minStart: number;
  /** Canal de la piste d'origine (notes). −1 pour une copie audio. */
  sourceChannel: number;
  /** Nom de la piste d'origine (affichage). */
  sourceLabel: string;
  /** true si TOUTE la piste a été copiée (pas seulement une sélection). */
  wholeTrack: boolean;
  /** Horodatage de la copie. */
  copiedAt: number;
}

/** Vrai si le presse-papiers contient des blocs AUDIO (et pas des notes). */
export function isAudioClipboard(clip: ProjectClipboard | null): clip is ProjectClipboard & { audioClips: AudioClipDoc[] } {
  return !!clip && Array.isArray(clip.audioClips) && clip.audioClips.length > 0;
}

/** Construit un presse-papiers AUDIO (blocs d'une piste audio). Les docs
 * sérialisés voyagent dans `audioClips` ; les buffers décodés (par fichier)
 * dans `audioBuffers` — un collage inter-pistes doit pouvoir rejouer le
 * contenu sans re-fetch (fix 07/09). */
export function makeAudioClipboard(
  clips: CopiedAudioClip[],
  sourceTrackId: string,
  sourceLabel: string,
  wholeTrack: boolean,
): ProjectClipboard {
  const audioBuffers: Record<string, AudioBuffer | null> = {};
  const docs: AudioClipDoc[] = clips.map(c => {
    const { buffer: _buf, ...doc } = c;
    if (c.file) audioBuffers[c.file] = c.buffer ?? null;
    return doc;
  });
  return {
    notes: [],
    audioClips: docs,
    audioBuffers,
    sourceTrackId,
    sourceLabel,
    minStart: clips.length > 0 ? Math.min(...clips.map(c => c.startBeat)) : 0,
    sourceChannel: -1,
    wholeTrack,
    copiedAt: Date.now(),
  };
}

let current: ProjectClipboard | null = null;

/** Souscripteurs (fonctions appelées à chaque changement). */
const listeners = new Set<() => void>();

function notify() {
  for (const fn of listeners) fn();
}

/** Contenu courant du presse-papiers (null = vide). */
export function getProjectClipboard(): ProjectClipboard | null {
  return current;
}

/** Remplace le contenu du presse-papiers (null = vider). */
export function setProjectClipboard(clip: ProjectClipboard | null): void {
  current = clip;
  notify();
}

/** S'abonne aux changements ; retourne la fonction de désabonnement. */
export function subscribeProjectClipboard(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

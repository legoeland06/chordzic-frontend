/**
 * audioClip — pistes AUDIO du mode Navig : modèle, persistance et lecture.
 *
 * Une piste audio porte un CLIP unique (v1) : l'enregistrement d'une prise,
 * positionné sur la timeline à l'endroit où le Rec a démarré (`startBeat`),
 * rejoué par le navigateur en parallèle du rendu WAV (même horloge Web
 * Audio que la boucle sample → synchro échantillon-précise).
 *
 * Fonctions PURES (testables) :
 * - conversions beats ↔ secondes (tempo constant d'une grille) ;
 * - planification des lectures de clip dans une passe de lecture
 *   (décalage/offset/durée audibles, troncature aux locators) ;
 * - sérialisation v3 (doc ↔ état projet).
 */
import type { PeakData } from './peaks';
import type { GrilleDoc } from './grilleDoc';

/** Piste audio sérialisée dans le document v3 (snake_case, comme le
 * backend). Un clip = UNE prise (v1). */
export interface AudioTrackDoc {
  id: string;
  name: string;
  /** Nom du fichier WAV côté serveur (~/ChordZIC/audio/). */
  file: string;
  /** Position du début du clip (beats) — l'endroit où Rec a démarré. */
  startBeat: number;
  /** Volume 0-100. */
  volume: number;
  mute: boolean;
  /** Durée de la prise (secondes). */
  durationSec: number;
}

/** Piste audio en mémoire (état projet) : le doc sérialisable + les objets
 * Web Audio non sérialisables (buffer décodé, peaks pour la waveform). */
export interface AudioTrackState extends AudioTrackDoc {
  /** Buffer décodé (lecture + waveform) — null tant que le fichier n'est
   * pas chargé (Load d'une grille sauvegardée). */
  buffer: AudioBuffer | null;
  /** Pics de waveform pré-calculés (affichage lane). */
  peaks: PeakData | null;
}

/** Clip prêt pour le moteur de lecture (BrowserSynth). */
export interface EngineAudioClip {
  id: string;
  buffer: AudioBuffer;
  /** Position de début du clip dans le morceau (secondes). */
  startSec: number;
  /** Volume 0-100. */
  volume: number;
  mute: boolean;
}

/** Lecture planifiée d'un clip dans la passe courante. */
export interface ClipPlay {
  id: string;
  /** Décalage dans le buffer du clip au démarrage (secondes) — > 0 si on
   * rejoint le clip en cours de lecture (déjà commencé). */
  offsetSec: number;
  /** Délai avant le démarrage (secondes, depuis maintenant). */
  delaySec: number;
  /** Durée audible (secondes) — tronquée à la fin de passe (locator R). */
  durationSec: number;
}

/** Id unique de piste audio (même style que les notes de piano roll). */
export function makeAudioTrackId(): string {
  return `aud-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** Beats → secondes au tempo (BPM). */
export function startSecFromBeats(beats: number, tempo: number): number {
  return (Math.max(0, beats) * 60) / Math.max(1, tempo);
}

/**
 * Planifie la lecture d'un clip dans la passe courante [posSec, passEndSec[.
 *
 * - clip déjà entièrement passé (`posSec >= end`) → null ;
 * - clip entièrement APRÈS la fin de passe (`startSec >= passEndSec`) → null
 *   (il sonnera à la passe suivante, après resynchronisation) ;
 * - reprise en cours de clip (`posSec` dans [start, end[) → on joue la
 *   PARTIE RESTANTE (offset = pos − start) — pas de re-déclenchement ;
 * - clip tronqué par la fin de passe (locator R / fin de boucle) → durée
 *   audible réduite à `passEnd − from` (règle locators stricte du projet) ;
 * - clip entièrement dans la passe → lecture complète.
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
 * Les pistes sans buffer (pas encore chargées) sont ignorées. */
export function clipsForEngine(
  audioTracks: AudioTrackState[],
  tempo: number,
): EngineAudioClip[] {
  const out: EngineAudioClip[] = [];
  for (const t of audioTracks) {
    if (!t.buffer || t.mute) continue;
    out.push({
      id: t.id,
      buffer: t.buffer,
      startSec: startSecFromBeats(t.startBeat, tempo),
      volume: t.volume,
      mute: false,
    });
  }
  return out;
}

/** Piste audio → doc sérialisable v3 (sans buffer/peaks). */
export function audioTrackToDoc(t: AudioTrackState): AudioTrackDoc {
  return {
    id: t.id,
    name: t.name,
    file: t.file,
    startBeat: t.startBeat,
    volume: t.volume,
    mute: t.mute,
    durationSec: t.durationSec,
  };
}

/** Doc v3 → liste de pistes audio sérialisables (avec défauts sûrs).
 * Retourne [] si absent/malformé (grille sans piste audio). */
export function audioTracksFromDoc(doc: GrilleDoc): AudioTrackDoc[] {
  const raw = doc.audioTracks;
  if (!Array.isArray(raw)) return [];
  const out: AudioTrackDoc[] = [];
  for (const t of raw) {
    if (!t || typeof t !== 'object') continue;
    const d = t as Partial<AudioTrackDoc>;
    if (typeof d.id !== 'string' || typeof d.file !== 'string') continue;
    out.push({
      id: d.id,
      name: typeof d.name === 'string' && d.name.trim() ? d.name : 'Audio',
      file: d.file,
      startBeat: typeof d.startBeat === 'number' ? d.startBeat : 0,
      volume: typeof d.volume === 'number' ? Math.max(0, Math.min(100, d.volume)) : 80,
      mute: !!d.mute,
      durationSec: typeof d.durationSec === 'number' ? d.durationSec : 0,
    });
  }
  return out;
}

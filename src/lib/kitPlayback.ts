/**
 * kitPlayback.ts — LECTURE DU KIT PAR LE NAVIGATEUR pendant la lecture du DAW.
 *
 * Objectif (Eric) : quand un kit de batterie perso est assigné, la piste
 * batterie du DAW est jouée **par le sampler navigateur** (Web Audio), en
 * synchronisation avec la tête de lecture — sans passer par le rendu serveur.
 * L'export audio (WAV/MP3/bounce) continue de passer par le serveur, qui mixe
 * les mêmes échantillons.
 *
 * Ce module ne fait AUCUNE E/S : il calcule seulement QUOI jouer et QUAND
 * (logique pure, testée). Le déclenchement réel passe par `DrumSampler`.
 */
import type { PianoNote } from './pianoRollTypes';

/** Une note de percussion à déclencher par le sampler. */
export interface KitTrigger {
  /** Canal MIDI de la piste de percussion (routage multi-kit). */
  channel: number;
  /** Note MIDI (table GM : 36 kick, 38 snare, 42/46 charley…). */
  pitch: number;
  /** Vélocité 0-127. */
  velocity: number;
  /** Instant en TEMPS (beats) depuis le début du morceau. */
  atBeat: number;
}

/** Intervalle de boucle [start, end[ (beats) ou null = morceau entier. */
export interface KitLoop {
  start: number;
  end: number;
}

/** Tolérance (beats) : une note pile à la position de départ est jouée. */
const EPS = 1e-9;

/**
 * Notes de percussion à jouer depuis les piano rolls du DAW : toutes les notes
 * des pistes de percussion (canal 9 et pistes `drums`), triées par instant.
 */
export function kitNotesFromPianoRolls(
  pianoNotes: Record<number, PianoNote[]> | null | undefined,
  drumChannels: number[],
  /** État de PISTE par canal — le sampler doit refléter le MIXEUR : une piste
   *  MUTÉE ne joue pas, et le volume du canal pondère les vélocités. */
  mix?: Record<number, { volume: number; mute?: boolean }>,
): KitTrigger[] {
  const out: KitTrigger[] = [];
  for (const ch of drumChannels) {
    const t = mix?.[ch];
    if (t?.mute) continue; // piste muette → silence (comme le rendu serveur)
    const vol = t?.volume ?? 127;
    for (const n of pianoNotes?.[ch] ?? []) {
      out.push({
        channel: ch,
        pitch: n.pitch,
        velocity: Math.max(0, Math.min(127, Math.round((n.velocity * vol) / 127))),
        atBeat: n.startTime,
      });
    }
  }
  out.sort((a, b) => a.atBeat - b.atBeat || a.pitch - b.pitch);
  return out;
}

/** Canaux de percussion d'après la config des pistes (canal 9 ou `drums`). */
export function drumChannelsOf(
  tracks: Array<{ channel: number; drums?: boolean }>,
): number[] {
  return tracks.filter(t => t.channel === 9 || t.drums).map(t => t.channel);
}

/**
 * Notes à déclencher quand la tête de lecture passe de `fromBeat` (exclu) à
 * `toBeat` (inclus). En boucle, la plage se réfère à l'intervalle [start, end[
 * (les notes sont transposées modulo la boucle).
 *
 * Retourne les déclencheurs avec leur instant ABSOLU (beats, non bouclé) —
 * l'appelant en déduit le temps audio.
 */
export function dueTriggers(
  notes: KitTrigger[],
  fromBeat: number,
  toBeat: number,
  loop: KitLoop | null = null,
): KitTrigger[] {
  if (toBeat <= fromBeat) return [];
  const out: KitTrigger[] = [];
  for (const n of notes) {
    if (!loop) {
      if (n.atBeat > fromBeat && n.atBeat <= toBeat) out.push(n);
      continue;
    }
    const span = loop.end - loop.start;
    if (span <= 0) continue;
    // Position de la note dans la boucle [0, span[.
    const inLoop = ((n.atBeat - loop.start) % span + span) % span;
    // Instants absolus possibles : k tours.
    for (let k = 0; ; k++) {
      const abs = loop.start + k * span + inLoop;
      if (abs > toBeat) break;
      if (abs > fromBeat) out.push({ ...n, atBeat: abs });
    }
  }
  out.sort((a, b) => a.atBeat - b.atBeat);
  return out;
}

/** Planificateur : consomme une position de lecture et programme le sampler. */
export class KitTrackPlayer {
  private notes: KitTrigger[] = [];
  /** FRONTIÈRE de planification (beats) : on a programmé jusqu'ici. */
  private lastBeat = Number.NEGATIVE_INFINITY;
  /** Dernière POSITION de lecture vue (beats) — sert à détecter le retour de
   *  boucle / un seek arrière (la frontière, elle, est dans le futur). */
  private lastPos = Number.NEGATIVE_INFINITY;
  private running = false;

  constructor(
    private readonly trigger: (n: KitTrigger, when: number) => void,
    /** Réglage : avance d'analyse (beats) — programme un peu en avance pour
     *  que le son tombe pile (le sampler planifie au `when` audio exact). */
    private readonly lookaheadBeats = 0,
  ) {}

  /** (Re)définit les notes à jouer. */
  setNotes(notes: KitTrigger[]): void {
    this.notes = [...notes];
  }

  get noteCount(): number {
    return this.notes.length;
  }

  /** Démarre / reprend à la position donnée (beats). Une note pile À la
   *  position de départ est jouée (d'où l'epsilon). */
  start(beat: number): void {
    this.lastBeat = beat - EPS;
    this.lastPos = beat;
    this.running = true;
  }

  /** RECALE la frontière sur une nouvelle position SANS rejouer les coups
   *  sautés. Indispensable au déplacement de la tête : `tick()` programme
   *  tous les coups de `from` à `to`, donc un saut en avant déclenchait d'un
   *  coup toute la plage sautée — le « mur de son » du kit ZicKit (15/11). */
  seek(beat: number): void {
    this.lastBeat = beat - EPS;
    this.lastPos = beat;
  }

  stop(): void {
    this.running = false;
    this.lastBeat = Number.NEGATIVE_INFINITY;
    this.lastPos = Number.NEGATIVE_INFINITY;
  }

  /**
   * Appelé régulièrement pendant la lecture.
   * `beatNow` : position courante (beats) ; `secPerBeat` : durée d'un temps ;
   * `audioNow` : `AudioContext.currentTime` courant.
   * Programme chaque note échue à son instant audio EXACT.
   * Retourne le nombre de notes programmées.
   *
   * ⚠️ On avance `lastBeat` jusqu'au BORD DE FENÊTRE (`to`, beatNow + avance),
   * pas jusqu'à `beatNow` : sinon la fenêtre suivante recouvre la précédente et
   * les notes déjà programmées sont RE-déclenchées quelques ms plus tard
   * (flam/doublon de charley).
   */
  tick(beatNow: number, secPerBeat: number, audioNow: number, loop: KitLoop | null = null): number {
    if (!this.running || this.notes.length === 0) return 0;
    // Retour de boucle (ou seek arrière) : la FRONTIÈRE repart en arrière.
    // ⚠️ Comparer à `lastPos` (et pas à `lastBeat`, qui est dans le futur à
    // cause de l'avance) — sinon la garde se déclenche à CHAQUE tick et
    // reprogramme les mêmes notes (deux charleys décalés de quelques ms).
    if (beatNow < this.lastPos) this.lastBeat = beatNow - EPS;
    const from = this.lastBeat;
    const to = beatNow + (this.lookaheadBeats || 0);
    const due = dueTriggers(this.notes, from, to, loop);
    let fired = 0;
    for (const n of due) {
      const when = audioNow + Math.max(0, (n.atBeat - beatNow) * secPerBeat);
      this.trigger(n, when);
      fired++;
    }
    // La frontière ne recule JAMAIS (sauf retour de boucle traité plus haut).
    this.lastBeat = Math.max(from, to);
    this.lastPos = beatNow;
    return fired;
  }
}

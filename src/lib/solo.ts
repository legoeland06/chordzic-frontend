/**
 * solo.ts — MUTE / SOLO des pistes (MIDI et AUDIO **indissociables**).
 *
 * Demande Eric (18/09/2026) : « les pistes jouées (MIDI ou audio WAV) ont
 * toutes une fonctionnalité de mute ; il faut leur ajouter le SOLO, les deux
 * types de pistes étant indissociés pendant l'activation d'un solo ».
 *
 * Règle métier (une seule source de vérité) :
 *  - si AU MOINS UNE piste (MIDI **ou** audio) est en solo, alors toute piste
 *    NON solo est silencieuse — même si son propre mute est à false ;
 *  - le mute explicite d'une piste reste prioritaire (une piste mutée ET
 *    solo reste muette ? NON : convention des DAW — le solo prime sur le
 *    mute de la piste elle-même, mais une piste non solo est muette) ;
 *  - silence total si une piste est en solo.
 *
 * Ce module est PUR (aucune E/S) et testé : il est consommé par le moteur
 * (payloads serveur), les clips audio, le sampler de batterie, le mixeur,
 * et la construction des documents de projet.
 */

/** Piste minimale portant les deux drapeaux (TrackConfig, AudioTrackDoc…). */
export interface MuteSolo {
  mute?: boolean;
  solo?: boolean;
}

/** Une piste est-elle en SOLO ? */
export function isSolo(t: MuteSolo | undefined | null): boolean {
  return !!t?.solo;
}

/** Y a-t-il AU MOINS un solo dans cette liste ? */
export function hasSolo(items: Array<MuteSolo | undefined | null>): boolean {
  return items.some(isSolo);
}

/** Solo actif quelque part — MIDI **ou** audio (les deux sont indissociés :
 *  un solo sur une piste audio coupe les pistes MIDI et réciproquement). */
export function anySolo(
  midi: Array<MuteSolo | undefined | null>,
  audio: Array<MuteSolo | undefined | null> = [],
): boolean {
  return hasSolo(midi) || hasSolo(audio);
}

/**
 * Mute EFFECTIF d'une piste : son mute explicite, ou (si un solo est actif)
 * « pas solo ». Le solo prime sur le mute propre d'une piste solo (comme
 * dans tous les DAW : une piste en solo s'entend).
 */
export function effectiveMute(t: MuteSolo | undefined | null, soloOn: boolean): boolean {
  if (!t) return true;
  // Le solo PRIME : une piste solo s'entend (son mute propre est ignoré),
  // une piste non solo est silencieuse. Sans solo actif, le mute décide.
  if (soloOn) return !t.solo;
  return !!t.mute;
}

/** La piste est-elle audible dans l'état de mixage courant ? */
export function isAudible(t: MuteSolo | undefined | null, soloOn: boolean): boolean {
  return !effectiveMute(t, soloOn);
}

/** Copie de la liste avec les mutes EFFECTIFS appliqués (payloads serveur,
 *  exports, mixages). Renvoie les objets d'origine si rien ne change. */
export function withEffectiveMutes<T extends MuteSolo>(items: T[], soloOn: boolean): T[] {
  if (!soloOn) return items;
  let changed = false;
  const out = items.map(i => {
    const m = effectiveMute(i, true);
    if (!!i.mute === m) return i;
    changed = true;
    return { ...i, mute: m };
  });
  return changed ? out : items;
}

/** Pistes audibles seulement (clips audio, boucles…). */
export function audibleOnly<T extends MuteSolo>(items: T[], soloOn: boolean): T[] {
  return items.filter(i => isAudible(i, soloOn));
}

/**
 * Nouvel état d'un drapeau de solo basculé : bascule un seul drapeau (les
 * autres pistes ne sont jamais modifiées — le solo est un état transitoire
 * calculé, jamais écrit dans le mute des autres pistes).
 */
export function toggleSolo(item: MuteSolo): boolean {
  return !item.solo;
}

/** Nombre de pistes en solo (affichage : « 2 solos »). */
export function countSolo(items: Array<MuteSolo | undefined | null>): number {
  return items.filter(isSolo).length;
}

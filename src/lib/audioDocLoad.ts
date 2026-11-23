/**
 * audioDocLoad — règle de conservation des PISTES AUDIO au chargement d'un
 * document de projet.
 *
 * Constat (22/11/2026) : `applyGrilleDoc` ne remplaçait les pistes audio que
 * si le document portait un champ `audioTracks`. Une grille ANTÉRIEURE au
 * format v3 (ou une session minimale) n'a pas ce champ → les pistes audio
 * restées en mémoire étaient conservées et se retrouvaient donc **injectées
 * dans le projet nouvellement chargé** (et ré-enregistrées avec lui).
 *
 * La décision dépend maintenant de l'ORIGINE du document :
 * - `load`    : ouverture/chargement d'un projet → le document fait foi,
 *               même s'il n'a pas de champ audio (on repart de zéro) ;
 * - `session` : mise à jour du MÊME projet (autosave restauré, session
 *               partagée entre postes) → l'absence du champ ne doit pas
 *               effacer les prises locales non encore publiées.
 */

/** Origine d'un document appliqué au projet courant. */
export type AudioTracksLoadMode = 'load' | 'session';

/** 'replace' = on hydrate depuis le document (éventuellement vide) ;
 *  'keep'    = on conserve les pistes audio locales. */
export type AudioTracksLoadAction = 'replace' | 'keep';

export function audioTracksOnLoadAction(
  docHasAudioTracks: boolean,
  mode: AudioTracksLoadMode,
): AudioTracksLoadAction {
  // Un document qui décrit des pistes audio est TOUJOURS appliqué tel quel.
  if (docHasAudioTracks) return 'replace';
  // Document sans champ audio : seule une mise à jour de session du même
  // projet peut légitimement conserver les pistes locales.
  return mode === 'session' ? 'keep' : 'replace';
}

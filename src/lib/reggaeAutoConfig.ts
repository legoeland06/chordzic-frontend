/**
 * reggaeAutoConfig.ts — décisions PURES de l'AUTO-CONFIGURATION REGGAE.
 *
 * Quand on sélectionne le pattern `reggae`, l'app force une configuration de
 * session (instruments, volumes, boucle) — c'est la « couleur » du style.
 * Cette configuration suppose une piste **PERCUS** (elle est générée
 * automatiquement dans ce style : bongos, congas, cabasa, cowbell…).
 *
 * Demande d'Eric (20/09/2026) : « il faut ajouter la piste percus » — sur un
 * projet qui n'en a pas (grille ancienne, piste supprimée), la configuration
 * reggae doit la CRÉER.
 *
 * Règles de prudence (testées) :
 *   • on n' AJOUTE que si le **canal 1 est LIBRE** — sinon on convertirait une
 *     piste mélodique existante en percussion (destructif) ;
 *   • on n'ajoute rien si le projet a DÉJÀ une piste de percussion (autre que
 *     le kit du canal 9) — pas de doublon de percus.
 */
export interface TrackLike {
  channel: number;
  drums?: boolean;
}

/** Canal de la piste Percus (réservé depuis le 19/09/2026). */
export const PERCUS_CHANNEL = 1;

/** Canal du kit de batterie (GM percussion). */
export const DRUMS_CHANNEL = 9;

/** Faut-il créer la piste Percus ? (voir les règles ci-dessus) */
export function shouldAddReggaePercus(tracks: TrackLike[]): boolean {
  const canalLibre = !tracks.some(t => t.channel === PERCUS_CHANNEL);
  const dejaUnePercus = tracks.some(t => t.drums && t.channel !== DRUMS_CHANNEL);
  return canalLibre && !dejaUnePercus;
}

/** Configuration de la piste Percus créée par l'auto-config reggae. */
export const REGGAE_PERCUS_PATCH = {
  label: 'Percus',
  program: 0,
  volume: 80,
  mute: false,
  drums: true,
} as const;

/**
 * Patchs FORCÉS par la configuration reggae (mêmes valeurs que la version
 * historique — extraites ici pour être lisibles et testées d'un bloc).
 */
export const REGGAE_TRACK_PATCHES: ReadonlyArray<{
  channel: number;
  patch: Record<string, number | string | boolean>;
}> = [
  { channel: 0, patch: { program: 16, volume: 114 } },  // Lead  → Drawbar Organ
  { channel: 4, patch: { program: 4,  volume: 114 } },  // Accent→ Electric Piano 1
  { channel: 2, patch: { program: 32, volume: 109 } },  // Bass  → Acoustic Bass
  { channel: 9, patch: { volume: 127 } },               // Drums → vol max
  { channel: 3, patch: { program: 0, volume: 80, mute: false } }, // Nappes → Piano GM
];

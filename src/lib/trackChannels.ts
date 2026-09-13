/**
 * trackChannels — choix des canaux MIDI pour les pistes dynamiques.
 *
 * Logique extraite de ChordApp.addTrack : le canal 9 est réservé aux drums
 * (prioritaire si libre), sinon un canal libre parmi la liste disponible.
 */
import type { TrackConfig } from './audioEngine';

export const AVAILABLE_CHANNELS = [1, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15];

export type TrackKind = 'inst' | 'drums';

/** Canal MIDI pour une nouvelle piste, ou undefined si plus aucun libre. */
export function nextChannel(used: number[], kind: TrackKind): number | undefined {
  const usedSet = new Set(used);
  if (kind === 'drums') {
    if (!usedSet.has(9)) return 9;
    return AVAILABLE_CHANNELS.find(c => !usedSet.has(c));
  }
  return AVAILABLE_CHANNELS.find(c => !usedSet.has(c));
}

/**
 * Duplique une piste : copie sa configuration (instrument, volume, mute,
 * effets, banque drums…) sur un CANAL LIBRE, avec le libellé suffixé
 * « (copie) ». Retourne `null` si aucun canal n'est disponible.
 *
 * Fonction PURE (ne touche ni au moteur ni à l'état React) : ChordApp
 * s'occupe de l'insertion dans la liste, du moteur et des notes du roll.
 */
export function duplicateTrackConfig(
  tracks: Array<Pick<TrackConfig, 'channel' | 'drums'>>,
  source: TrackConfig,
): { track: TrackConfig; channel: number } | null {
  const channel = nextChannel(
    tracks.map(t => t.channel),
    source.drums ? 'drums' : 'inst',
  );
  if (channel === undefined) return null;
  return {
    channel,
    track: {
      ...source,
      channel,
      label: `${source.label} (copie)`,
      // Copie INDÉPENDANTE des effets (sinon les deux pistes partageraient
      // le même objet et un knob modifierait l'original).
      fx: source.fx ? { ...source.fx } : undefined,
    },
  };
}

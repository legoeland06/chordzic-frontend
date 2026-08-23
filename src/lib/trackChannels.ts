/**
 * trackChannels — choix des canaux MIDI pour les pistes dynamiques.
 *
 * Logique extraite de ChordApp.addTrack : le canal 9 est réservé aux drums
 * (prioritaire si libre), sinon un canal libre parmi la liste disponible.
 */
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

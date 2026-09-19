/**
 * trackChannels — choix des canaux MIDI pour les pistes dynamiques.
 *
 * Logique extraite de ChordApp.addTrack : le canal 9 est réservé aux drums
 * (prioritaire si libre), sinon un canal libre parmi la liste disponible.
 */
import type { TrackConfig } from './audioEngine';

export const AVAILABLE_CHANNELS = [1, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15];

/**
 * Canaux proposés à un NOUVEL INSTRUMENT MÉLODIQUE : [1] est EXCLU, il est
 * réservé à la piste PERCUS (convention de l'app : la Percus est une piste
 * de percussion portée par le canal 1, `drums: true`, dont les notes sont
 * routées vers le canal 9 — le kit — à la lecture comme à l'export).
 * Sans cette réservation, le premier instrument ajouté à une grille sans
 * Percus prenait le canal 1 et empêchait la Percus d'y vivre (15 grilles
 * corrigées le 19/09/2026).
 */
export const MELODIC_CHANNELS = [5, 6, 7, 8, 10, 11, 12, 13, 14, 15];

/**
 * Les 16 canaux MIDI (0 → 15), pour le SÉLECTEUR DE CANAL du mixeur.
 * (Le canal 9 est le canal percussion GM : une piste qui y va sonne avec le
 * kit — c'est le comportement voulu par le synthé, pas une erreur.)
 */
export const ALL_MIDI_CHANNELS = Array.from({ length: 16 }, (_, i) => i);

/** Libellé lisible d'un canal MIDI (1 → 16 pour l'utilisateur). */
export function channelLabel(c: number): string {
  if (c === 9) return 'Canal 10 · percussion (GM)';
  return `Canal ${c + 1}`;
}

/** Canal occupé par une AUTRE piste ? (le canal courant est évidemment pris par soi) */
export function isChannelTaken(
  tracks: Array<Pick<TrackConfig, 'channel'>>,
  channel: number,
  exceptChannel?: number,
): boolean {
  return tracks.some(t => t.channel === channel && t.channel !== exceptChannel);
}

/** Déplace une clé de canal dans une map indexée par canal (notes, instruments). */
export function moveChannelKey<T>(
  map: Record<number, T>,
  from: number,
  to: number,
): Record<number, T> {
  if (from === to || !(from in map)) return map;
  const next: Record<number, T> = {};
  for (const [k, v] of Object.entries(map)) {
    const ch = Number(k);
    next[ch === from ? to : ch] = v;
  }
  return next;
}

/**
 * CHANGE LE CANAL MIDI d'une piste (demande Eric 19/09/2026, mixeur) :
 * la configuration de la piste, ses NOTES et son instrument de rendu suivent
 * le canal. Fonction PURE : elle ne touche ni au moteur ni à l'état React.
 *
 * Retourne `null` si le déplacement est impossible (canal déjà pris).
 */
export function changeTrackChannel<T extends { channel: number }, N, R>(
  tracks: T[],
  pianoNotes: Record<number, N>,
  renderInstruments: Record<number, R>,
  from: number,
  to: number,
): { tracks: T[]; pianoNotes: Record<number, N>; renderInstruments: Record<number, R> } | null {
  if (from === to) return null;
  if (!ALL_MIDI_CHANNELS.includes(to)) return null;
  if (isChannelTaken(tracks, to, from)) return null;
  if (!tracks.some(t => t.channel === from)) return null;
  return {
    tracks: tracks.map(t => (t.channel === from ? { ...t, channel: to } : t)),
    pianoNotes: moveChannelKey(pianoNotes, from, to),
    renderInstruments: moveChannelKey(renderInstruments, from, to),
  };
}

export type TrackKind = 'inst' | 'drums';

/** Canal MIDI pour une nouvelle piste, ou undefined si plus aucun libre. */
export function nextChannel(used: number[], kind: TrackKind): number | undefined {
  const usedSet = new Set(used);
  if (kind === 'drums') {
    // Percussion : le canal 9 (drums GM) d'abord, puis le canal 1 (porteur
    // historique de la Percus), puis n'importe quel canal libre.
    if (!usedSet.has(9)) return 9;
    return AVAILABLE_CHANNELS.find(c => !usedSet.has(c));
  }
  // Instrument MÉLODIQUE : jamais le canal 1 (réservé à la Percus).
  return MELODIC_CHANNELS.find(c => !usedSet.has(c));
}

/** Vrai pour une piste de PERCUSSION (canal 9 ou indicateur `drums`). */
export function isPercussion(track: { channel: number; drums?: boolean }): boolean {
  return track.channel === 9 || !!track.drums;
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

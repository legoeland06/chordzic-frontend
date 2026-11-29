/**
 * backendRequests — construction des corps de requêtes envoyés au serveur.
 *
 * `tracksToApi` était dupliqué 4× dans ChordApp (lecture MIDI, play-along,
 * bounce PostProd, export de section) : extrait ici en fonction pure testée.
 */
import type { TrackConfig } from './audioEngine';
import { FX_ZERO } from './audioEngine';
import { effectiveMute } from './solo';
import { normalizeBankValue } from './bankValue';

/** Piste au format API (snake_case, comme attendu par le backend Rust). */
export interface ApiTrack {
  channel: number;
  program: number;
  volume: number;
  mute: boolean;
  drums: boolean;
  bank_msb?: number;
  bank_lsb?: number;
  effects: TrackConfig['fx'] extends infer F ? NonNullable<F> : never;
  /** TRANSPOSITION GLOBALE de la piste (demi-tons, −36..+36) — 0 par défaut. */
  transpose?: number;
  /** Libellé de la piste — NOMME les pistes de l'export MIDI (Lead, Drums…). */
  label?: string;
}

/**
 * Convertit les pistes du projet au format API.
 * `banks` (défaut true) : inclut bank_msb/lsb — le rendu de section
 * (/render-wav) n'en a pas besoin, la lecture MIDI si.
 * `solo` (défaut false) : un SOLO est actif (MIDI ou audio) → le mute envoyé
 * est le mute EFFECTIF (les pistes non solo sont coupées) — voir lib/solo.ts.
 */
export function tracksToApi(
  tracks: TrackConfig[],
  opts: { banks?: boolean; solo?: boolean } = {},
): ApiTrack[] {
  const withBanks = opts.banks ?? true;
  const soloOn = opts.solo ?? false;
  return tracks.map(t => ({
    channel: t.channel,
    program: t.program,
    volume: t.volume,
    mute: soloOn ? effectiveMute(t, true) : t.mute,
    drums: t.drums ?? false,
    ...(withBanks ? { bank_msb: normalizeBankValue(t.bankMsb), bank_lsb: normalizeBankValue(t.bankLsb) } : {}),
    effects: t.fx ?? FX_ZERO,
    transpose: t.transpose ?? 0,
    ...(t.label ? { label: t.label } : {}),
  }));
}

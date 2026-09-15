/**
 * backendRequests — construction des corps de requêtes envoyés au serveur.
 *
 * `tracksToApi` était dupliqué 4× dans ChordApp (lecture MIDI, play-along,
 * bounce PostProd, export de section) : extrait ici en fonction pure testée.
 */
import type { TrackConfig } from './audioEngine';
import { FX_ZERO } from './audioEngine';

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
  /** Libellé de la piste — NOMME les pistes de l'export MIDI (Lead, Drums…). */
  label?: string;
}

/**
 * Convertit les pistes du projet au format API.
 * `banks` (défaut true) : inclut bank_msb/lsb — le rendu de section
 * (/render-wav) n'en a pas besoin, la lecture MIDI si.
 */
export function tracksToApi(tracks: TrackConfig[], opts: { banks?: boolean } = {}): ApiTrack[] {
  const withBanks = opts.banks ?? true;
  return tracks.map(t => ({
    channel: t.channel,
    program: t.program,
    volume: t.volume,
    mute: t.mute,
    drums: t.drums ?? false,
    ...(withBanks ? { bank_msb: t.bankMsb ?? 0, bank_lsb: t.bankLsb ?? 0 } : {}),
    effects: t.fx ?? FX_ZERO,
    ...(t.label ? { label: t.label } : {}),
  }));
}

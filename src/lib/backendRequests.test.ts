/**
 * Tests de la construction des corps de requêtes backend.
 * Couvre les features Lecture MIDI / Play-along / Bounce / Export de section
 * (le mapping des pistes vers le format API était dupliqué 4× dans ChordApp).
 */
import { describe, expect, it } from 'vitest';
import { tracksToApi } from './backendRequests';
import type { TrackConfig } from './audioEngine';

function track(partial: Partial<TrackConfig> & { channel: number }): TrackConfig {
  return {
    label: `P${partial.channel}`, program: 1, volume: 100, mute: false,
    ...partial,
  } as TrackConfig;
}

describe('tracksToApi', () => {
  it('mappe les champs au format snake_case attendu par le backend', () => {
    const api = tracksToApi([
      track({ channel: 0, program: 51, volume: 60, mute: true, drums: true, bankMsb: 1, bankLsb: 2 }),
    ]);
    expect(api[0]).toEqual({
      channel: 0, program: 51, volume: 60, mute: true, drums: true,
      bank_msb: 0, bank_lsb: 1,
      effects: { reverb: 0, chorus: 0, delay: 0, drive: 0 },
      transpose: 0,
      label: 'P0',
    });
  });

  it('transmet le libellé de la piste (nommage de l’export MIDI)', () => {
    const api = tracksToApi([track({ channel: 9, label: 'Drums' })]);
    expect(api[0].label).toBe('Drums');
  });

  it('sans libellé : champ absent (pas de nom vide envoyé)', () => {
    const api = tracksToApi([{ ...track({ channel: 0 }), label: '' }]);
    expect(api[0]).not.toHaveProperty('label');
  });

  it('drums et banks par défaut quand absents', () => {
    const api = tracksToApi([track({ channel: 2 })]);
    expect(api[0].drums).toBe(false);
    expect(api[0].bank_msb).toBe(0);
    expect(api[0].bank_lsb).toBe(0);
  });

  it('banques 1-based du sélecteur : décrémentées à l’envoi (128 → 127)', () => {
    const api = tracksToApi([track({ channel: 9, drums: true, bankMsb: 128, bankLsb: 1 })]);
    expect(api[0].bank_msb).toBe(127);
    expect(api[0].bank_lsb).toBe(0);
  });

  it('les effets de piste sont conservés', () => {
    const fx = { reverb: 40, chorus: 0, delay: 25, drive: 10 };
    const api = tracksToApi([track({ channel: 5, fx })]);
    expect(api[0].effects).toEqual(fx);
  });

  it('la transposition GLOBALE de piste est transmise (défaut 0)', () => {
    const api = tracksToApi([
      track({ channel: 0, transpose: 12 }),
      track({ channel: 2 }),
    ]);
    expect(api[0].transpose).toBe(12);
    expect(api[1].transpose).toBe(0);
  });

  it('opts.banks=false : pas de bank_msb/lsb (rendu de section /render-wav)', () => {
    const api = tracksToApi([track({ channel: 0 })], { banks: false });
    expect(api[0]).not.toHaveProperty('bank_msb');
    expect(api[0]).not.toHaveProperty('bank_lsb');
  });

  it('liste vide → liste vide', () => {
    expect(tracksToApi([])).toEqual([]);
  });

  it('opts.solo : les pistes NON solo sont mutées (solo actif)', () => {
    const api = tracksToApi([
      track({ channel: 0, mute: false }),
      track({ channel: 2, mute: false, solo: true }),
      track({ channel: 3, mute: true }),
    ], { solo: true });
    expect(api.map(t => t.mute)).toEqual([true, false, true]);
  });

  it('opts.solo : la piste solo s’entend même si son mute explicite est actif', () => {
    const api = tracksToApi([track({ channel: 2, mute: true, solo: true })], { solo: true });
    expect(api[0].mute).toBe(false);
  });

  it('sans opts.solo : mutes explicites inchangés', () => {
    const api = tracksToApi([track({ channel: 2, mute: true, solo: true })]);
    expect(api[0].mute).toBe(true);
  });
});

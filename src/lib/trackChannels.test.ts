/**
 * Tests du choix des canaux MIDI pour les pistes dynamiques.
 * Couvre la feature « Pistes dynamiques » (ajout instrument/drums).
 */
import { describe, expect, it } from 'vitest';
import { AVAILABLE_CHANNELS, MELODIC_CHANNELS, duplicateTrackConfig, isPercussion, nextChannel } from './trackChannels';
import type { TrackConfig } from './audioEngine';

describe('nextChannel', () => {
  it('instrument mélodique : premier canal libre, JAMAIS le canal 1 (réservé Percus)', () => {
    expect(nextChannel([], 'inst')).toBe(5);
    expect(nextChannel([5, 6], 'inst')).toBe(7);
    expect(nextChannel([1, 5, 6], 'inst')).toBe(7);
    expect(MELODIC_CHANNELS).not.toContain(1);
  });

  it('drums : canal 9 prioritaire s’il est libre', () => {
    expect(nextChannel([], 'drums')).toBe(9);
    expect(nextChannel([0, 2, 3, 4], 'drums')).toBe(9);
  });

  it('drums : canal 9 occupé → premier canal libre', () => {
    expect(nextChannel([9], 'drums')).toBe(1);
    expect(nextChannel([1, 9], 'drums')).toBe(5);
  });

  it('tous les canaux utilisés → undefined (message « tous les canaux »)', () => {
    expect(nextChannel([...MELODIC_CHANNELS], 'inst')).toBeUndefined();
    expect(nextChannel([9, ...AVAILABLE_CHANNELS], 'drums')).toBeUndefined();
  });

  it('le canal 1 reste offert à une piste de PERCUSSION (porteur de la Percus)', () => {
    expect(nextChannel([9], 'drums')).toBe(1);
  });

  it('isPercussion : canal 9 ou indicateur drums', () => {
    expect(isPercussion({ channel: 9 })).toBe(true);
    expect(isPercussion({ channel: 1, drums: true })).toBe(true);
    expect(isPercussion({ channel: 5 })).toBe(false);
  });

  it('les canaux 0/2/3/4 (pistes par défaut) ne bloquent pas le canal 9 drums', () => {
    expect(nextChannel([0, 2, 3, 4], 'drums')).toBe(9);
  });
});

describe('duplicateTrackConfig', () => {
  const lead: TrackConfig = {
    channel: 0, label: 'Lead', program: 16, volume: 114, mute: false,
    fx: { reverb: 10, chorus: 0, delay: 0, drive: 0 },
  };
  const drums: TrackConfig = { channel: 9, label: 'Drums', program: 1, volume: 127, mute: false, drums: true };

  it('copie la config sur un canal libre et suffixe le libellé', () => {
    const dup = duplicateTrackConfig([lead, drums], lead);
    expect(dup).not.toBeNull();
    expect(dup!.channel).toBe(5);
    expect(dup!.track).toMatchObject({
      channel: 5, label: 'Lead (copie)', program: 16, volume: 114, mute: false,
    });
  });

  it('duplique une piste drums vers un canal libre (9 occupé)', () => {
    const dup = duplicateTrackConfig([lead, drums], drums);
    expect(dup!.channel).toBe(1);
    expect(dup!.track.drums).toBe(true);
  });

  it('les effets sont des copies INDÉPENDANTES (pas de partage d’objet)', () => {
    const dup = duplicateTrackConfig([lead], lead)!;
    dup.track.fx!.reverb = 99;
    expect(lead.fx!.reverb).toBe(10);
    expect(dup.track.fx).not.toBe(lead.fx);
  });

  it('aucun canal libre → null', () => {
    const busy: TrackConfig[] = [...AVAILABLE_CHANNELS, 9]
      .map((c, i) => ({ channel: c, label: `T${i}`, program: 0, volume: 80, mute: false }));
    expect(duplicateTrackConfig(busy, busy[0])).toBeNull();
  });
});

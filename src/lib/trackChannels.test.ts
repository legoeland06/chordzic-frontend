/**
 * Tests du choix des canaux MIDI pour les pistes dynamiques.
 * Couvre la feature « Pistes dynamiques » (ajout instrument/drums).
 */
import { describe, expect, it } from 'vitest';
import { AVAILABLE_CHANNELS, nextChannel } from './trackChannels';

describe('nextChannel', () => {
  it('premier canal libre pour un instrument', () => {
    expect(nextChannel([], 'inst')).toBe(1);
    expect(nextChannel([1, 5, 6], 'inst')).toBe(7);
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
    const all = [...AVAILABLE_CHANNELS];
    expect(nextChannel(all, 'inst')).toBeUndefined();
    expect(nextChannel([9, ...AVAILABLE_CHANNELS], 'drums')).toBeUndefined();
  });

  it('les canaux 0/2/3/4 (pistes par défaut) ne bloquent pas le canal 9 drums', () => {
    expect(nextChannel([0, 2, 3, 4], 'drums')).toBe(9);
  });
});

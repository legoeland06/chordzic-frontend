// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Encodeur MP3 factice : jsdom n'a ni Web Audio ni lamejs réel.
vi.mock('@breezystack/lamejs', () => ({
  Mp3Encoder: class {
    encodeBuffer() { return new Uint8Array([1, 2, 3]); }
    flush() { return new Uint8Array([4]); }
  },
}));

import { sanitizeFileName, wavBlobToMp3 } from './wavToMp3';

describe('sanitizeFileName — nom de fichier sûr', () => {
  it('remplace les caractères invalides par des underscores', () => {
    expect(sanitizeFileName('Ma Grille! (funk)')).toBe('Ma_Grille_funk');
    expect(sanitizeFileName('Fm7-Cm7')).toBe('Fm7-Cm7');
    expect(sanitizeFileName('  espaces  ')).toBe('espaces');
    expect(sanitizeFileName('accents éàç')).toBe('accents');
  });

  it('ne laisse jamais de underscores en double ni aux extrémités', () => {
    expect(sanitizeFileName('a!!b')).toBe('a_b');
    expect(sanitizeFileName('!a!')).toBe('a');
    expect(sanitizeFileName('')).toBe('');
  });
});

describe('wavBlobToMp3 — encodage NON bloquant (Export4Musicians)', () => {
  const win = globalThis as { window: { AudioContext?: unknown } };
  let saved: unknown;

  beforeEach(() => {
    saved = win.window.AudioContext;
    class FakeCtx {
      decodeAudioData() {
        return Promise.resolve({
          numberOfChannels: 1,
          sampleRate: 44100,
          length: 4000,
          duration: 4000 / 44100,
          getChannelData: () => new Float32Array(4000),
        } as unknown as AudioBuffer);
      }
      close() { return Promise.resolve(); }
    }
    win.window.AudioContext = FakeCtx;
  });

  afterEach(() => {
    if (saved === undefined) delete win.window.AudioContext;
    else win.window.AudioContext = saved;
  });

  it('signale l’avancement et rend la main entre les frames', async () => {
    const ratios: number[] = [];
    const blob = new Blob([new Uint8Array([0, 1, 2, 3])]);
    const out = await wavBlobToMp3(blob, { yieldEvery: 1, onProgress: r => ratios.push(r) });

    expect(out.type).toBe('audio/mpeg');
    // 4 frames (4000 éch. / 1152) → au moins une pause, puis 100 %.
    expect(ratios.length).toBeGreaterThan(1);
    expect(ratios[ratios.length - 1]).toBe(1);
    for (let i = 1; i < ratios.length; i++) {
      expect(ratios[i]).toBeGreaterThanOrEqual(ratios[i - 1]);
    }
  });

  it('sans option, l’encodage reste d’un bloc (rétro-compatible)', async () => {
    const blob = new Blob([new Uint8Array([0, 1, 2, 3])]);
    const out = await wavBlobToMp3(blob);
    expect(out.type).toBe('audio/mpeg');
  });
});

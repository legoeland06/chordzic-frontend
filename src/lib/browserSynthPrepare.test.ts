/**
 * Tests de la PRÉPARATION du rendu Navig (browserSynth.prepareGrille) —
 * environnement jsdom avec un AudioContext factice.
 *
 * Objectif métier : chauffer le cache SANS jouer, pour que le play-along d'un
 * enregistrement démarre PILE après le décompte (le rendu FluidSynth de 1-3 s
 * est fait AVANT le décompte — c'était le « lapse » qui désalignait tout).
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrowserSynth } from './browserSynth';
import { parseChord } from '../types/chord';

/** Buffer audio factice (ce que decodeAudioData renverrait). */
class FakeBuffer {
  duration = 2;
  length = 96000;
  sampleRate = 48000;
  numberOfChannels = 2;
  getChannelData() {
    return new Float32Array(16);
  }
  copyToChannel() {}
}

/** AudioContext minimal : juste ce que le rendu utilise. */
class FakeCtx {
  state = 'running';
  currentTime = 0;
  sampleRate = 48000;
  destination = {};
  async resume() {}
  async decodeAudioData() {
    return new FakeBuffer();
  }
  createGain() {
    return {
      gain: {
        value: 1,
        setValueAtTime() {},
        exponentialRampToValueAtTime() {},
        linearRampToValueAtTime() {},
      },
      connect() {},
      disconnect() {},
    };
  }
  createBufferSource() {
    return {
      buffer: null, loop: false, onended: null,
      connect() {}, disconnect() {}, start() {}, stop() {},
    };
  }
  createBuffer() {
    return new FakeBuffer();
  }
  close() {}
}

(globalThis as { AudioContext?: unknown }).AudioContext = FakeCtx;

/** fetch simulé : /click (config du clic) + le rendu WAV. */
function mockFetch(): ReturnType<typeof vi.fn> {
  const f = vi.fn(async (url: string) => {
    if (String(url).endsWith('/click')) {
      return {
        ok: true,
        json: async () => ({
          volume: 0, accent: true, sound: 0, in_render: false, out_device: null, delay_ms: 0,
        }),
      };
    }
    return {
      ok: true,
      arrayBuffer: async () => new ArrayBuffer(64),
      text: async () => '',
    };
  });
  vi.stubGlobal('fetch', f);
  return f;
}

const GRILLE = { titre: 'Session', tempo: 120, chords: [parseChord('Cm7'), parseChord('Fm7')] };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('prepareGrille — cache chaud sans lecture', () => {
  it('envoie le rendu marqué prepare_only et ne joue RIEN', async () => {
    const f = mockFetch();
    const synth = new BrowserSynth();
    await synth.prepareGrille(GRILLE, 120, false, { tempo: 120 });

    const render = f.mock.calls.find((c) => String(c[0]).includes('render'));
    expect(render, 'un rendu a été demandé').toBeTruthy();
    const body = JSON.parse(String((render![1] as RequestInit).body));
    expect(body.prepare_only).toBe(true);
    expect(body.tempo).toBe(120);

    // Aucune lecture, mais le buffer est en cache (prêt pour un démarrage
    // instantané) : c'est tout l'intérêt de la préparation.
    expect(synth.isPlaying).toBe(false);
    expect(synth.getDuration()).toBeGreaterThan(0);
  });

  it('la lecture normale ne porte PAS le marqueur prepare_only', async () => {
    const f = mockFetch();
    const synth = new BrowserSynth();
    await synth.playGrille(GRILLE, 120, false, { tempo: 120 });

    const render = f.mock.calls.find((c) => String(c[0]).includes('render'));
    const body = JSON.parse(String((render![1] as RequestInit).body));
    expect(body.prepare_only).toBeUndefined();
  });
});

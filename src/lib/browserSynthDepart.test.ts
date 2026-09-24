/**
 * Contrat de DÉPART du buffer navig (playBufferFrom) : c'est lui qui garantit
 * que le morceau tombe PILE sur le clic du métronome pendant un REC audio.
 *
 * ⚠️ Historique du bug : le 3e argument (`whenSec`) était passé tel quel à
 * `source.start()` → interprété comme un temps depuis la CRÉATION du contexte
 * (donc « immédiat » en pratique) ; il ne planifiait rien. Il est désormais un
 * DÉLAI (secondes) appliqué sur `ctx.currentTime`, et les tests ci-dessous
 * figent les deux cas (avec et sans délai).
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrowserSynth } from './browserSynth';
import { parseChord } from '../types/chord';

class FakeBuffer {
  duration = 2;
  length = 96000;
  sampleRate = 48000;
  numberOfChannels = 2;
  getChannelData() { return new Float32Array(16); }
  copyToChannel() {}
}

/** Départs enregistrés : [when, offset] de chaque `source.start`. */
const departs: Array<[number, number]> = [];

class FakeCtx {
  state = 'running';
  currentTime = 10;          // contexte déjà « chaud » (≠ 0 : l'ancien code se trompait là)
  sampleRate = 48000;
  destination = {};
  async resume() {}
  async decodeAudioData() { return new FakeBuffer(); }
  createGain() {
    return {
      gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} },
      connect() {}, disconnect() {},
    };
  }
  createBufferSource() {
    return {
      buffer: null, loop: false, loopStart: 0, loopEnd: 0, onended: null,
      connect() {}, disconnect() {},
      start(when: number, offset: number) { departs.push([when, offset]); },
      stop() {},
    };
  }
  createBuffer() { return new FakeBuffer(); }
  close() {}
}

(globalThis as { AudioContext?: unknown }).AudioContext = FakeCtx;

function mockFetch() {
  const f = vi.fn(async (url: string) => {
    if (String(url).endsWith('/click')) {
      return { ok: true, json: async () => ({ volume: 0, accent: true, sound: 0, in_render: false, out_device: null, delay_ms: 0 }) };
    }
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(64), text: async () => '' };
  });
  vi.stubGlobal('fetch', f);
  return f;
}

const GRILLE = { titre: 'Session', tempo: 120, chords: [parseChord('Cm7'), parseChord('Fm7')] };

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); departs.length = 0; });

describe('playBufferFrom — départ planifié sur l’horloge audio', () => {
  async function synthAvecBuffer(): Promise<BrowserSynth> {
    mockFetch();
    const s = new BrowserSynth();
    await s.prepareGrille(GRILLE as never, 120, false);
    return s;
  }

  it('sans délai : start(0, offset) — comportement HISTORIQUE inchangé', async () => {
    const s = await synthAvecBuffer();
    s.playBufferFrom(0, false);
    expect(departs).toHaveLength(1);
    expect(departs[0]).toEqual([0, 0]);
  });

  it('avec délai : start(ctx.currentTime + délai, offset) — échantillon-planifié', async () => {
    const s = await synthAvecBuffer();
    s.playBufferFrom(0, false, 0.25);
    expect(departs[0][0]).toBeCloseTo(10.25, 6);   // currentTime (10) + 0.25
    expect(departs[0][1]).toBe(0);
  });

  it('démarre au décalage demandé SANS sauter dans le morceau', async () => {
    const s = await synthAvecBuffer();
    s.playBufferFrom(3, false, 0.5);
    expect(departs[0][0]).toBeCloseTo(10.5, 6);
    expect(departs[0][1]).toBe(3);                 // offset conservé
  });
});

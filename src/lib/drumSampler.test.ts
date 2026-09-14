/**
 * Tests du lecteur de kit de batterie (drumSampler.ts) — Web Audio MOCKÉ.
 *
 * jsdom n'a pas d'AudioContext : on injecte un faux contexte et une chaîne
 * de traitement instrumentée (gain/pan capturés) pour vérifier le graphe,
 * l'accordage (playbackRate), les chokes et les arrêts.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DrumSampler } from './drumSampler';
import type { DrumKit, DrumSample } from './drumKit';

interface FakeVoice {
  buffer: unknown;
  playbackRate: { value: number };
  loop: boolean;
  onended: (() => void) | null;
  started: number[];
  stopped: number;
}

function makeCtx() {
  const voices: FakeVoice[] = [];
  const ctx = {
    state: 'running',
    currentTime: 0,
    destination: {},
    createBufferSource: () => {
      const v: FakeVoice = {
        buffer: null,
        playbackRate: { value: 1 },
        loop: false,
        onended: null,
        started: [],
        stopped: 0,
      };
      (v as unknown as { connect: () => void }).connect = () => {};
      (v as unknown as { start: (t: number) => void }).start = (t: number) => v.started.push(t);
      (v as unknown as { stop: () => void }).stop = () => {
        v.stopped++;
        v.onended?.();
      };
      voices.push(v);
      return v;
    },
    createGain: () => {
      const g = { gain: { value: 1 }, connect: () => {} };
      return g;
    },
    createStereoPanner: () => ({ pan: { value: 0 }, connect: () => {} }),
    decodeAudioData: async () => ({ duration: 0.5 }),
  };
  return { ctx: ctx as unknown as AudioContext, voices };
}

/** Chaîne instrumentée : capture (gain, pan) sans toucher au contexte. */
function chainRecorder() {
  const calls: { gain: number; pan: number }[] = [];
  const chain = (_ctx: AudioContext, gain: number, pan: number) => {
    calls.push({ gain, pan });
    const node = { connect: () => {} } as unknown as GainNode;
    return { gain: node, input: node };
  };
  return { calls, chain };
}

const pad = (note: number, over: Partial<DrumSample> = {}): DrumSample => ({
  note,
  file: `smp_${note}.wav`,
  gain: 1,
  pan: 0,
  tune: 0,
  choke: null,
  ...over,
});

const KIT: DrumKit = {
  name: 'K',
  samples: [pad(36), pad(42, { choke: 'hh' }), pad(46, { choke: 'hh' })],
};

function mockAudioFetch(ok = true) {
  globalThis.fetch = vi.fn(async () =>
    ({ ok, arrayBuffer: async () => new ArrayBuffer(8) }) as unknown as Response,
  ) as unknown as typeof fetch;
}

afterEach(() => vi.restoreAllMocks());

describe('DrumSampler — chargement', () => {
  it('décode les pads du kit et compte les réussites', async () => {
    mockAudioFetch(true);
    const { ctx } = makeCtx();
    const s = new DrumSampler(ctx);
    expect(await s.loadKit(KIT, f => `/kit/K/${f}`)).toBe(3);
    expect(s.loadedPads).toBe(3);
    expect(s.has(36)).toBe(true);
    expect(s.has(99)).toBe(false);
  });

  it('ignore les fichiers en erreur (un pad corrompu ne casse pas le kit)', async () => {
    mockAudioFetch(false);
    const { ctx } = makeCtx();
    const s = new DrumSampler(ctx);
    expect(await s.loadKit(KIT, f => `/kit/K/${f}`)).toBe(0);
    expect(s.loadedPads).toBe(0);
  });
});

describe('DrumSampler — déclenchement', () => {
  it('refuse une note non mappée', async () => {
    mockAudioFetch(true);
    const { ctx, voices } = makeCtx();
    const s = new DrumSampler(ctx);
    await s.loadKit(KIT, f => f);
    expect(s.noteOn(49, pad(49))).toBe(false);
    expect(voices).toHaveLength(0);
  });

  it('applique gain, pan, accordage et démarre la source', async () => {
    mockAudioFetch(true);
    const { ctx, voices } = makeCtx();
    const rec = chainRecorder();
    const s = new DrumSampler(ctx, rec.chain);
    await s.loadKit(KIT, f => f);

    const ok = s.noteOn(36, pad(36, { gain: 0.5, pan: -0.4, tune: 12 }), 0.8);
    expect(ok).toBe(true);
    expect(rec.calls[0].gain).toBeCloseTo(0.4, 6); // velocity 0.8 × gain 0.5
    expect(rec.calls[0].pan).toBeCloseTo(-0.4, 6);
    expect(voices[0].playbackRate.value).toBeCloseTo(2, 6); // +12 demi-tons
    expect(voices[0].started).toHaveLength(1);
    expect(s.activeVoices).toBe(1);
  });

  it('boucle quand le pad est marqué loop', async () => {
    mockAudioFetch(true);
    const { ctx, voices } = makeCtx();
    const s = new DrumSampler(ctx);
    await s.loadKit(KIT, f => f);
    s.noteOn(36, pad(36, { loop: true }));
    expect(voices[0].loop).toBe(true);
  });

  it('choke : le charley fermé coupe le charley ouvert (même groupe)', async () => {
    mockAudioFetch(true);
    const { ctx, voices } = makeCtx();
    const s = new DrumSampler(ctx);
    await s.loadKit(KIT, f => f);

    s.noteOn(46, pad(46, { choke: 'hh' }));  // ouvert
    expect(s.activeVoices).toBe(1);
    s.noteOn(42, pad(42, { choke: 'hh' }));  // fermé → coupe l'ouvert
    expect(s.activeVoices).toBe(1);
    expect(voices[0].stopped).toBe(1);       // l'ouvert a été arrêté
    expect(voices[1].stopped).toBe(0);
  });

  it('un pad SANS choke ne coupe pas les autres', async () => {
    mockAudioFetch(true);
    const { ctx } = makeCtx();
    const s = new DrumSampler(ctx);
    await s.loadKit(KIT, f => f);
    s.noteOn(36, pad(36));
    s.noteOn(36, pad(36));
    expect(s.activeVoices).toBe(2);
  });

  it('noteOff et stopAll coupent les voix', async () => {
    mockAudioFetch(true);
    const { ctx, voices } = makeCtx();
    const s = new DrumSampler(ctx);
    await s.loadKit(KIT, f => f);
    s.noteOn(36, pad(36));
    s.noteOn(46, pad(46, { choke: 'hh' }));
    s.noteOff(36);
    expect(s.activeVoices).toBe(1);
    s.stopAll();
    expect(s.activeVoices).toBe(0);
    expect(voices.every(v => v.stopped >= 1)).toBe(true);
  });
});

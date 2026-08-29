/**
 * Tests de padBank.ts : dégradés de couleurs, API, labels, retrigger.
 */
import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  PAD_COUNT,
  EMPTY_PAD_COLOR,
  PadPlayer,
  PadSlot,
  clearPadColors,
  detectTempo,
  emptyPads,
  isPadOff,
  labelFromFilename,
  padColor,
  paintPad,
  setPadTempo,
  slotColor,
  swapPadSlots,
  setPadGroup,
  clearPadGroups,
  groupIndicesOf,
  groupNumber,
} from './padBank';
import { tempoMicrosPerBeat } from './sampleLoop';

describe('dégradés de couleurs des pads', () => {
  it('solide : toutes les pads ont la même couleur', () => {
    const c0 = padColor(220, 0, 'solid');
    const c27 = padColor(220, 27, 'solid');
    const c63 = padColor(220, 63, 'solid');
    expect(c0).toBe(c27);
    expect(c0).toBe(c63);
    expect(c0).toContain('220');
  });

  it('horizontal : luminosité décroissante de gauche à droite', () => {
    const l = (i: number) => parseInt(padColor(120, i, 'h').match(/hsl\(120, 85%, (\d+)%\)/)![1]);
    // Ligne 0 : colonne 0 (luminosité max) → colonne 7 (min)
    expect(l(0)).toBeGreaterThan(l(7));
    expect(l(0)).toBeGreaterThan(l(3));
    expect(l(3)).toBeGreaterThan(l(7));
    // Ligne 1 identique à la ligne 0 (dégradé horizontal pur)
    expect(l(8)).toBe(l(0));
  });

  it('vertical : luminosité décroissante de bas en haut', () => {
    const l = (i: number) => parseInt(padColor(0, i, 'v').match(/hsl\(0, 85%, (\d+)%\)/)![1]);
    expect(l(7)).toBeGreaterThan(l(56)); // bas (ligne 0) plus clair que haut (ligne 7)
    expect(l(0)).toBe(l(7)); // même ligne → même couleur
  });

  it('diagonal : coin bas-gauche clair, haut-droite sombre', () => {
    const l = (i: number) => parseInt(padColor(270, i, 'diag').match(/hsl\(270, 85%, (\d+)%\)/)![1]);
    expect(l(63)).toBeLessThan(l(0)); // haut-droite sombre, bas-gauche clair
    expect(l(7)).toBe(l(56)); // symétrie diagonale (col+row constant)
  });

  it('blanc (hue -1) : pads éteints', () => {
    expect(padColor(-1, 0, 'diag')).toBe('#e9e9e9');
    expect(isPadOff(-1)).toBe(true);
    expect(isPadOff(220)).toBe(false);
  });

  it('64 pads sur une grille 8×8', () => {
    expect(PAD_COUNT).toBe(64);
    expect(emptyPads()).toHaveLength(64);
    expect(emptyPads().every(p => p.file === null && p.label === '' && p.hue === null)).toBe(true);
  });
});

describe('couleur par pad (mode peinture)', () => {
  const global = { hue: 220, mode: 'diag' as const };

  it('slotColor : hue null = dégradé global, hue posé = couleur solide du pad', () => {
    const auto = { file: null, label: '', hue: null, tempo: null };
    const blue = { file: null, label: '', hue: 220, tempo: null };
    const red = { file: null, label: '', hue: 0, tempo: null };
    // Auto : suit le dégradé global (diag) — varie selon l'index
    expect(slotColor(auto, 0, global)).toBe(padColor(220, 0, 'diag'));
    expect(slotColor(auto, 63, global)).toBe(padColor(220, 63, 'diag'));
    expect(slotColor(auto, 0, global)).not.toBe(slotColor(auto, 63, global));
    // Posé : SOLIDE, indépendant de l'index et du mode global
    expect(slotColor(blue, 0, global)).toBe(padColor(220, 0, 'solid'));
    expect(slotColor(blue, 63, global)).toBe(slotColor(blue, 0, global));
    expect(slotColor(red, 5, global)).toContain('hsl(0, 85%');
    // Blanc éteint
    const off = { file: null, label: '', hue: -1, tempo: null };
    expect(slotColor(off, 12, global)).toBe('#e9e9e9');
  });

  it('paintPad pose la couleur sur UN pad sans muter les autres (copie)', () => {
    const slots = emptyPads();
    slots[0] = { file: 'pad_1.wav', label: 'kick', hue: null, tempo: null };
    const painted = paintPad(slots, 0, 0); // rouge sur le pad 1
    expect(painted[0].hue).toBe(0);
    expect(painted[0].file).toBe('pad_1.wav'); // le sample est conservé
    expect(painted[1].hue).toBeNull();
    expect(slots[0].hue).toBeNull(); // l'original n'est pas muté
    expect(painted).not.toBe(slots); // copie
  });

  it('paintPad peut peindre un pad vide (crée la couleur sans sample)', () => {
    const slots = emptyPads();
    const painted = paintPad(slots, 42, 120);
    expect(painted[42].hue).toBe(120);
    expect(painted[42].file).toBeNull();
  });

  it('clearPadColors remet tous les pads au dégradé global', () => {
    let slots = emptyPads();
    slots = paintPad(slots, 3, 0);
    slots = paintPad(slots, 10, 120);
    const cleared = clearPadColors(slots);
    expect(cleared.every(s => s.hue === null)).toBe(true);
    expect(slots[3].hue).toBe(0); // original non muté
  });

  it('migration : un slot sans champ hue (ancienne version) → auto (null)', () => {
    const old = { file: 'pad_2.wav', label: 'snare' } as PadSlot; // pas de hue
    expect(old.hue).toBeUndefined();
    expect(EMPTY_PAD_COLOR.hue).toBe(220);
    // Le composant fait : typeof s.hue === 'number' ? s.hue : null
    const migrated = { file: old.file, label: old.label, hue: typeof old.hue === 'number' ? old.hue : null, tempo: typeof old.tempo === 'number' ? old.tempo : null };
    expect(migrated.hue).toBeNull();
    expect(migrated.tempo).toBeNull(); // pas de tempo importé non plus
  });
});

describe('tempo importé (tempo_imported)', () => {
  it('setPadTempo pose le tempo d un pad (copie, borné 40-240)', () => {
    const slots = emptyPads();
    const s = setPadTempo(slots, 5, 128);
    expect(s[5].tempo).toBe(128);
    expect(slots[5].tempo).toBeNull(); // original non muté
    expect(setPadTempo(slots, 0, 12)[0].tempo).toBe(40); // borne basse
    expect(setPadTempo(slots, 0, 999)[0].tempo).toBe(240); // borne haute
  });

  it('detectTempo : impulsions à 120 BPM → 120', () => {
    const sr = 8000;
    const dur = 6; // 6 s → 12 battements
    const samples = new Float32Array(sr * dur);
    // Une impulsion (64 échantillons) toutes les 0.5 s (120 BPM)
    for (let beat = 0; beat < dur * 2; beat++) {
      const at = Math.floor(beat * sr * 0.5);
      for (let i = 0; i < 64; i++) samples[at + i] = 0.9;
    }
    expect(detectTempo(samples, sr)).toBe(120);
  });

  it('detectTempo : silence / signal plat → null', () => {
    const sr = 8000;
    expect(detectTempo(new Float32Array(sr * 2), sr)).toBeNull();
    const flat = new Float32Array(sr * 2);
    flat.fill(0.01);
    expect(detectTempo(flat, sr)).toBeNull();
  });
});

describe('PadPlayer — métronome & quantification', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function makeCtx() {
    const sources: { start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; loop: boolean }[] = [];
    const ctx = {
      destination: {},
      currentTime: 0,
      sampleRate: 8000,
      createGain: () => ({ gain: { value: 0 }, connect: vi.fn() }),
      createBuffer: (_ch: number, len: number, _sr: number) => ({ getChannelData: () => new Float32Array(len) }),
      createBufferSource: () => {
        const s = { buffer: null, connect: vi.fn(), start: vi.fn(), stop: vi.fn(), disconnect: vi.fn(), onended: null, loop: false };
        sources.push(s);
        return s;
      },
      decodeAudioData: vi.fn(),
    } as unknown as AudioContext & { currentTime: number };
    return { ctx, sources };
  }

  it('premier appui : démarre le métronome au tempo du pad et joue IMMÉDIATEMENT', () => {
    vi.useFakeTimers();
    const { ctx, sources } = makeCtx();
    const player = new PadPlayer(ctx);
    player.buffers[0] = {} as AudioBuffer;
    const res = player.playQuantized(0, 132);
    expect(res).toBe('immediate');
    expect(player.isMetronomeRunning()).toBe(true);
    expect(player.bpm).toBe(132); // tempo importé du pad
    expect(sources[0].start).toHaveBeenCalledWith(0); // coup d'ancre immédiat
    player.stopMetronome();
  });

  it('appuis suivants : ARMÉS, joués au prochain battement (quantification)', () => {
    vi.useFakeTimers();
    const { ctx, sources } = makeCtx();
    const player = new PadPlayer(ctx);
    player.buffers[0] = {} as AudioBuffer;
    player.buffers[1] = {} as AudioBuffer;
    const beats: number[] = [];
    player.onBeat = (b) => { beats.push(b); };
    player.playQuantized(0, 120); // ancre, métronome démarré (nextBeat = 0.04)
    const res = player.playQuantized(1, 120);
    expect(res).toBe('armed');
    expect(player.isArmed(1)).toBe(true);
    // Le prochain battement arrive à 0.04 + 0.5 = 0.54 s
    ctx.currentTime = 0.6;
    vi.advanceTimersByTime(30); // un tick du scheduler
    expect(player.isArmed(1)).toBe(false); // le pad a joué
    const armedStart = sources.find(s => (s.start.mock.calls[0] ?? [])[0] === 0.54);
    expect(armedStart).toBeDefined(); // joué au battement, pas avant
    expect(player.isMetronomeRunning()).toBe(true);
    player.stopMetronome();
  });

  it('stopMetronome arrête le métronome et désarme', () => {
    vi.useFakeTimers();
    const { ctx } = makeCtx();
    const player = new PadPlayer(ctx);
    player.buffers[0] = {} as AudioBuffer;
    player.playQuantized(0, 120);
    player.playQuantized(0, 120); // armé
    expect(player.isArmed(0)).toBe(true);
    player.stopMetronome();
    expect(player.isMetronomeRunning()).toBe(false);
    expect(player.isArmed(0)).toBe(false);
  });

  it('playQuantized : le mode LOOP est appliqué à la source (défaut true, false si désactivé)', () => {
    vi.useFakeTimers();
    const { ctx, sources } = makeCtx();
    const player = new PadPlayer(ctx);
    player.buffers[0] = {} as AudioBuffer;
    player.playQuantized(0, 120); // loop par défaut
    expect(sources[0].loop).toBe(true);
    player.stopMetronome();
    // Loop désactivé : nouvelle ancre → source one-shot
    player.buffers[0] = {} as AudioBuffer;
    player.playQuantized(0, 120, false);
    expect(sources[1].loop).toBe(false);
    player.stopMetronome();
  });

  it('playGroup : premier lancement → TOUS les pads du groupe jouent au MÊME instant', () => {
    vi.useFakeTimers();
    const { ctx, sources } = makeCtx();
    const player = new PadPlayer(ctx);
    player.buffers[0] = {} as AudioBuffer;
    player.buffers[2] = {} as AudioBuffer;
    const res = player.playGroup([0, 2], 132);
    expect(res).toBe('immediate');
    expect(player.isMetronomeRunning()).toBe(true);
    expect(player.bpm).toBe(132); // tempo du groupe (premier pad)
    // Deux sources créées, calées au MÊME instant (0 = maintenant) : aucun
    // pad du groupe n'attend le battement suivant.
    expect(sources).toHaveLength(2);
    expect(sources[0].start).toHaveBeenCalledWith(0);
    expect(sources[1].start).toHaveBeenCalledWith(0);
    player.stopMetronome();
  });

  it('playGroup : métronome en route → tout le groupe ARMÉ, joué au MÊME battement', () => {
    vi.useFakeTimers();
    const { ctx, sources } = makeCtx();
    const player = new PadPlayer(ctx);
    player.buffers[0] = {} as AudioBuffer;
    player.buffers[1] = {} as AudioBuffer;
    player.buffers[3] = {} as AudioBuffer;
    player.playQuantized(0, 120); // ancre, métronome démarré (nextBeat = 0.04)
    const res = player.playGroup([1, 3], 120);
    expect(res).toBe('armed');
    expect(player.isArmed(1)).toBe(true);
    expect(player.isArmed(3)).toBe(true);
    ctx.currentTime = 0.6;
    vi.advanceTimersByTime(30); // un tick du scheduler
    expect(player.isArmed(1)).toBe(false);
    expect(player.isArmed(3)).toBe(false);
    // Les 2 pads du groupe ont joué au MÊME battement (0.54), pas l'un
    // après l'autre.
    const groupStarts = sources.filter(s => (s.start.mock.calls[0] ?? [])[0] === 0.54);
    expect(groupStarts).toHaveLength(2);
    player.stopMetronome();
  });

  it('playGroup : aucun buffer chargé → rien ne démarre (armed, métronome intact)', () => {
    vi.useFakeTimers();
    const { ctx, sources } = makeCtx();
    const player = new PadPlayer(ctx);
    const res = player.playGroup([0, 1], 120);
    expect(res).toBe('armed');
    expect(player.isMetronomeRunning()).toBe(false);
    expect(sources).toHaveLength(0);
    player.stopMetronome();
  });

  it('métronome audible : un clic est programmé à chaque battement (accent au temps 1)', () => {
    vi.useFakeTimers();
    const { ctx, sources } = makeCtx();
    const player = new PadPlayer(ctx);
    player.setMetroAudible(true);
    player.startMetronome(120);
    // Beat 0 (accent) programmé immédiatement à 0.04 ; beat 1 à 0.54
    expect(sources.length).toBe(1);
    expect(sources[0].start).toHaveBeenCalledWith(0.04);
    ctx.currentTime = 0.6;
    vi.advanceTimersByTime(30);
    expect(sources.length).toBeGreaterThanOrEqual(2);
    player.stopMetronome();
  });

  it('le métronome avance par pas EFFECTIF (tempo MIDI µs arrondi) — la grille du WAV', () => {
    // À 133 BPM : une noire effective = floor(60e6/133) = 451127 µs = 0,451127 s
    // (et non 60/133 = 0,4511278 s flottant, ni une quantification échantillon
    // qui faisait dériver le clic du temps réel). Le clic et les boucles de
    // sample partagent cette grille → alignés sur le WAV de la séquence.
    vi.useFakeTimers();
    const { ctx, sources } = makeCtx();
    const player = new PadPlayer(ctx);
    player.setMetroAudible(true);
    player.startMetronome(133);
    const step = tempoMicrosPerBeat(133) / 1e6;
    expect(sources[0].start).toHaveBeenCalledWith(0.04);
    ctx.currentTime = 0.04 + step + 0.05;
    vi.advanceTimersByTime(30);
    expect(sources[1].start.mock.calls[0][0]).toBeCloseTo(0.04 + step, 6);
    player.stopMetronome();
  });
});

describe('labels et API', () => {
  it('labelFromFilename retire le chemin et l extension', () => {
    expect(labelFromFilename('kick.wav')).toBe('kick');
    expect(labelFromFilename('C:/Users/x/boom.mp3')).toBe('boom');
    expect(labelFromFilename('snare.avec.points.ogg')).toBe('snare.avec.points');
  });
});

describe('PadPlayer (retrigger)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('trigger coupe la source précédente du pad et en crée une nouvelle', () => {
    // Contexte audio factice
    const fakeCtx = {
      destination: {},
      createGain: () => ({ gain: { value: 0 }, connect: vi.fn() }),
      createBufferSource: () => ({
        buffer: null,
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        disconnect: vi.fn(),
        onended: null,
      }),
      decodeAudioData: vi.fn(),
    } as unknown as AudioContext;
    const player = new PadPlayer(fakeCtx);
    player.buffers[3] = {} as AudioBuffer;

    player.trigger(3);
    const src1 = player.sources[3];
    expect(src1).not.toBeNull();

    player.trigger(3); // retrigger
    expect(player.sources[3]).not.toBe(src1); // nouvelle source
    expect(src1!.stop).toHaveBeenCalled(); // l'ancienne a été coupée
  });

  it('trigger sans sample : rien ne se passe', () => {
    const fakeCtx = {
      destination: {},
      createGain: () => ({ gain: { value: 0 }, connect: vi.fn() }),
      createBufferSource: () => ({
        start: vi.fn(), stop: vi.fn(), connect: vi.fn(), disconnect: vi.fn(),
      }),
    } as unknown as AudioContext;
    const player = new PadPlayer(fakeCtx);
    player.trigger(5); // buffer null
    expect(player.sources[5]).toBeNull();
  });

  it('stopAll coupe tout', () => {
    const stops: ReturnType<typeof vi.fn>[] = [];
    const fakeCtx = {
      destination: {},
      createGain: () => ({ gain: { value: 0 }, connect: vi.fn() }),
      createBufferSource: () => {
        const stop = vi.fn();
        stops.push(stop);
        return { start: vi.fn(), stop, connect: vi.fn(), disconnect: vi.fn(), onended: null };
      },
    } as unknown as AudioContext;
    const player = new PadPlayer(fakeCtx);
    player.buffers[0] = {} as AudioBuffer;
    player.buffers[1] = {} as AudioBuffer;
    player.trigger(0);
    player.trigger(1);
    player.stopAll();
    expect(stops).toHaveLength(2);
    expect(stops[0]).toHaveBeenCalled();
    expect(stops[1]).toHaveBeenCalled();
    expect(player.sources.every(s => s === null)).toBe(true);
  });

  it('load décode et stocke le buffer', async () => {
    const buf = {} as AudioBuffer;
    const decode = vi.fn().mockResolvedValue(buf);
    const fakeCtx = {
      destination: {},
      createGain: () => ({ gain: { value: 0 }, connect: vi.fn() }),
      decodeAudioData: decode,
    } as unknown as AudioContext;
    const player = new PadPlayer(fakeCtx);
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: async () => new ArrayBuffer(8),
    }) as unknown as typeof fetch;

    const ok = await player.load(2, 'http://x/pad_1.wav');
    expect(ok).toBe(true);
    expect(decode).toHaveBeenCalled();
    expect(player.buffers[2]).toBe(buf);
  });
});

describe('swapPadSlots — glisser-déposer des pads (swap)', () => {
  const slot = (file: string | null, label = '') => ({ file, label, hue: null, tempo: null });
  const slots = () => [slot('pad_a.wav', 'A'), slot('pad_b.wav', 'B'), slot(null), slot('pad_c.wav', 'C')];

  it('échange les contenus des deux pads (arrivée ↔ départ)', () => {
    const out = swapPadSlots(slots(), 0, 3);
    expect(out[0].file).toBe('pad_c.wav');
    expect(out[3].file).toBe('pad_a.wav');
    // Les autres pads sont intacts
    expect(out[1].file).toBe('pad_b.wav');
    expect(out[2].file).toBeNull();
  });

  it('ne modifie rien si même pad ou index invalide', () => {
    const s = slots();
    expect(swapPadSlots(s, 2, 2)).toBe(s); // même référence (pas de copie)
    expect(swapPadSlots(s, -1, 0)).toBe(s);
    expect(swapPadSlots(s, 0, 99)).toBe(s);
  });
});

describe('PadPlayer — boucle recadrée sur la grille métronomique', () => {
  it('en loop, le buffer joué dure un multiple exact de la mesure', () => {
    // Contexte factice avec createBuffer (le recadrage copie les canaux)
    const mkBuf = (channels: number, len: number, sr: number) => ({
      numberOfChannels: channels,
      length: len,
      sampleRate: sr,
      duration: len / sr,
      getChannelData: (_ch: number) => new Float32Array(len),
    });
    const fakeCtx = {
      destination: {},
      sampleRate: 44100,
      currentTime: 0,
      createGain: () => ({ gain: { value: 0 }, connect: vi.fn() }),
      createBuffer: (ch: number, len: number, sr: number) => mkBuf(ch, len, sr),
      createBufferSource: () => ({
        buffer: null,
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        disconnect: vi.fn(),
        onended: null,
      }),
      decodeAudioData: vi.fn(),
    } as unknown as AudioContext;
    const player = new PadPlayer(fakeCtx);
    // Sample de 1,3 s : à 120 BPM la mesure (4/4) = 2 s → période = 2 s
    const raw = mkBuf(2, Math.round(1.3 * 44100), 44100) as unknown as AudioBuffer;
    player.buffers[0] = raw;
    player.bpm = 120;
    const aligned = (player as unknown as { loopBufferFor: (i: number, b: AudioBuffer, t: number) => AudioBuffer }).loopBufferFor(0, raw, 120);
    expect(aligned.duration).toBeCloseTo(2.0, 2); // 1 mesure à 120 BPM
    // Le cache est réutilisé au même tempo (même référence)
    const again = (player as unknown as { loopBufferFor: (i: number, b: AudioBuffer, t: number) => AudioBuffer }).loopBufferFor(0, raw, 120);
    expect(again).toBe(aligned);
    // Tempo changé → buffer reconstruit (durée différente : 1,3 s → 4 s ? non :
    // à 60 BPM la mesure = 4 s → 1,3 s → période 4 s (1 mesure, silence ajouté))
    const slow = (player as unknown as { loopBufferFor: (i: number, b: AudioBuffer, t: number) => AudioBuffer }).loopBufferFor(0, raw, 60);
    expect(slow.duration).toBeCloseTo(4.0, 2);
  });

  it('la période de boucle est un multiple de la MESURE EFFECTIVE (≤ 0,5 éch de dérive par boucle)', () => {
    // Même contexte factice (sr 44100) : la période du buffer aligné doit être
    // le multiple de la MESURE RÉELLE (tempo MIDI µs arrondi) le plus proche —
    // la même grille que le métronome (qui avance au pas effectif EXACT) et que
    // le WAV de la séquence. La dérive par boucle est bornée à ±0,5 échantillon
    // (≈ 11 µs) : inaudible même sur 20 loops, et le métronome, lui, ne dérive
    // JAMAIS du temps réel (contrairement à la quantification échantillon).
    const mkBuf = (channels: number, len: number, sr: number) => ({
      numberOfChannels: channels,
      length: len,
      sampleRate: sr,
      duration: len / sr,
      getChannelData: (_ch: number) => new Float32Array(len),
    });
    const fakeCtx = {
      destination: {},
      sampleRate: 44100,
      currentTime: 0,
      createGain: () => ({ gain: { value: 0 }, connect: vi.fn() }),
      createBuffer: (ch: number, len: number, sr: number) => mkBuf(ch, len, sr),
      createBufferSource: () => ({
        buffer: null,
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        disconnect: vi.fn(),
        onended: null,
      }),
      decodeAudioData: vi.fn(),
    } as unknown as AudioContext;
    const player = new PadPlayer(fakeCtx);
    const bpm = 133;
    player.bpm = bpm;
    // Sample ≈ 8 mesures théoriques à 133 BPM (14,436 s)
    const raw = mkBuf(2, Math.round(8 * (4 * 60 / bpm) * 44100), 44100) as unknown as AudioBuffer;
    player.buffers[0] = raw;
    const loopBufferFor = (player as unknown as { loopBufferFor: (i: number, b: AudioBuffer, t: number) => AudioBuffer }).loopBufferFor.bind(player);
    const aligned = loopBufferFor(0, raw, bpm);
    // Grille effective : une noire = floor(60e6/133) µs
    const beatSec = tempoMicrosPerBeat(bpm) / 1e6;
    const measureSamples = 4 * beatSec * 44100; // 79578,8 éch (non entier)
    // La période est le multiple de la mesure le plus proche (8 mesures) :
    // l'écart à 8 × mesure effective est ≤ 0,5 échantillon.
    expect(Math.abs(aligned.length - 8 * measureSamples)).toBeLessThanOrEqual(0.5 + 1e-6);
    // 20 loops : dérive cumulée < 0,25 ms (inaudible), et le métronome avance
    // au pas effectif EXACT (dérive nulle vs le WAV de la séquence).
    const driftPerLoop = Math.abs(aligned.length / 44100 - 8 * 4 * beatSec);
    expect(driftPerLoop * 20).toBeLessThan(0.00025);
  });
});

describe('groupes de pads (groupage par sélection successive)', () => {
  const slot = (file: string | null, gid?: string | null) => ({ file, label: file ?? '', hue: null, tempo: null, groupId: gid ?? null });
  const slots = () => [slot('pad_a.wav'), slot('pad_b.wav'), slot('pad_c.wav'), slot('pad_d.wav')];

  it('setPadGroup assigne le même groupId aux pads sélectionnés', () => {
    const out = setPadGroup(slots(), [0, 2], 'g1');
    expect(out[0].groupId).toBe('g1');
    expect(out[2].groupId).toBe('g1');
    expect(out[1].groupId).toBeNull();
    expect(out[3].groupId).toBeNull();
  });

  it('groupIndicesOf retourne tous les pads du groupe (lui compris)', () => {
    const s = setPadGroup(slots(), [0, 2], 'g1');
    expect(groupIndicesOf(s, 0)).toEqual([0, 2]);
    expect(groupIndicesOf(s, 2)).toEqual([0, 2]);
    expect(groupIndicesOf(s, 1)).toEqual([]); // pad libre
  });

  it('clearPadGroups retire les pads sélectionnés de leur groupe', () => {
    const s = setPadGroup(slots(), [0, 2], 'g1');
    const out = clearPadGroups(s, [2]);
    expect(out[2].groupId).toBeNull();
    expect(out[0].groupId).toBe('g1');
  });

  it('groupNumber extrait le numéro du groupId', () => {
    expect(groupNumber('g3')).toBe(3);
    expect(groupNumber('g12')).toBe(12);
    expect(groupNumber(null)).toBeNull();
    expect(groupNumber(undefined)).toBeNull();
    expect(groupNumber('autre')).toBeNull();
  });
});

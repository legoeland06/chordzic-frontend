/**
 * drumSampler.ts — LECTURE du kit de batterie perso en Web Audio.
 *
 * Rôle : charger les échantillons d'un `DrumKit` (décodage Web Audio) et
 * déclencher les notes MIDI de percussion avec les réglages du pad
 * (gain, pan, tune, boucle) et les GROUPES DE CHOKE (un pad du même groupe
 * coupe les autres — ex. le charley fermé coupe l'ouvert).
 *
 * Le `AudioContext` et le résolveur d'URL sont INJECTÉS → testable sans
 * navigateur. La v1 lit côté navigateur ; le rendu serveur viendra ensuite.
 */
import { DrumKit, DrumSample, playbackRateFor, velocityGain } from './drumKit';

/** Voix en cours de lecture (un pad peut se superposer). */
interface Voice {
  note: number;
  choke: string | null;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

/** Fabrique le graphe de lecture : gain (volume) → panoramique → sortie. */
type ChainFactory = (ctx: AudioContext, gainValue: number, pan: number) => {
  gain: GainNode;
  input: AudioNode;
};

const DEFAULT_CHAIN: ChainFactory = (ctx, gainValue, pan) => {
  const gain = ctx.createGain();
  gain.gain.value = gainValue;
  // StereoPanner n'existe pas partout (Safari ancien) → repli direct.
  if (typeof (ctx as AudioContext).createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    gain.connect(panner);
    return { gain, input: gain };
  }
  return { gain, input: gain };
};

/** Copie INVERSÉE d'un AudioBuffer (reverse) — Web Audio n'a pas de lecture
 *  inversée native : on retourne les échantillons à la construction. */
function reversedBuffer(ctx: AudioContext, buf: AudioBuffer): AudioBuffer {
  const out = ctx.createBuffer(buf.numberOfChannels, buf.length, buf.sampleRate);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const src = buf.getChannelData(c);
    const dst = out.getChannelData(c);
    for (let i = 0; i < src.length; i++) dst[i] = src[src.length - 1 - i];
  }
  return out;
}

export class DrumSampler {
  private buffers = new Map<number, AudioBuffer>();
  private voices: Voice[] = [];

  constructor(
    private readonly ctx: AudioContext,
    private readonly chain: ChainFactory = DEFAULT_CHAIN,
  ) {}

  /** Nombre de pads chargés (prêts à jouer). */
  get loadedPads(): number {
    return this.buffers.size;
  }

  /** Toutes les voix en cours. */
  get activeVoices(): number {
    return this.voices.length;
  }

  /** Charge (décode) tout le kit. `urlFor(kitName, file)` → URL du fichier.
   *  Retourne le nombre de pads décodés. Les erreurs de décodage sont
   *  ignorées pad par pad (un fichier corrompu ne casse pas le kit). */
  async loadKit(kit: DrumKit, urlFor: (file: string) => string): Promise<number> {
    this.buffers.clear();
    let ok = 0;
    for (const s of kit.samples) {
      try {
        const resp = await fetch(urlFor(s.file));
        if (!resp.ok) continue;
        const arr = await resp.arrayBuffer();
        let buf = await this.ctx.decodeAudioData(arr);
        if (s.reverse) buf = reversedBuffer(this.ctx, buf);
        this.buffers.set(s.note, buf);
        ok++;
      } catch {
        /* pad ignoré */
      }
    }
    return ok;
  }

  /** Horloge audio courante (s) — sert à programmer les déclenchements. */
  get currentTime(): number {
    return this.ctx.currentTime;
  }

  /** Le pad de cette note est-il chargé ? */
  has(note: number): boolean {
    return this.buffers.has(note);
  }

  /** Déclenche une note. `velocity` 0..1 (défaut 1). Retourne false si le pad
   *  n'est pas mappé/chargé. `sample` = réglages du pad (gain/pan/tune/choke). */
  noteOn(note: number, sample: DrumSample | undefined, velocity = 1, when?: number): boolean {
    const buffer = this.buffers.get(note);
    if (!buffer || !sample) return false;
    const ctx = this.ctx as AudioContext & { resume?: () => Promise<void> };
    if (ctx.state === 'suspended') void ctx.resume?.();

    // Choke : un pad du même groupe coupe les voix du groupe.
    if (sample.choke) this.stopChokeGroup(sample.choke);

    const t = when ?? ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = playbackRateFor(sample.tune);
    if (sample.loop) src.loop = true;
    // Niveau : vélocité pondérée par la SENSIBILITÉ du pad (velSens), × gain.
    const vel = Math.max(0, Math.min(1, velocity));
    const { gain, input } = this.chain(ctx, velocityGain(vel, sample.velSens ?? 1) * sample.gain, sample.pan);
    input.connect(ctx.destination);
    src.connect(gain);

    const voice: Voice = { note, choke: sample.choke ?? null, source: src, gain };
    src.onended = () => {
      this.voices = this.voices.filter(v => v !== voice);
    };
    this.voices.push(voice);
    // DÉPART dans l'échantillon (ms) → offset de lecture.
    const offset = Math.max(0, (sample.startMs ?? 0) / 1000);
    src.start(t, Math.min(offset, Math.max(0, buffer.duration - 0.001)));
    return true;
  }

  /** Coupe toutes les voix du groupe de choke donné. */
  stopChokeGroup(group: string): void {
    for (const v of [...this.voices]) {
      if (v.choke === group) this.stopVoice(v);
    }
  }

  /** Coupe les voix d'une note (les percussions sont one-shot : un off
   *  explicite n'arrive qu'en cas de silence/Stop). */
  noteOff(note: number): void {
    for (const v of [...this.voices]) {
      if (v.note === note) this.stopVoice(v);
    }
  }

  /** Coupe TOUTES les voix (Stop / changement de kit). */
  stopAll(): void {
    for (const v of [...this.voices]) this.stopVoice(v);
    this.voices = [];
  }

  private stopVoice(v: Voice): void {
    try {
      v.source.stop();
    } catch {
      /* déjà arrêtée */
    }
    this.voices = this.voices.filter(x => x !== v);
  }
}

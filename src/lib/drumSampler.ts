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

/** Niveau de référence visé pour un échantillon (crête) — miroir du serveur
 *  (`kits::KIT_PEAK`) : évite que des samples à pleine échelle saturent le mix
 *  et garde une échelle cohérente entre lecture navigateur et export. */
export const KIT_PEAK = 0.6;

/** Ramène la crête d'un AudioBuffer à `KIT_PEAK` (no-op si silence). */
function normalizeBufferPeak(buf: AudioBuffer, peak = KIT_PEAK): void {
  let max = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) {
      const a = Math.abs(d[i]);
      if (a > max) max = a;
    }
  }
  if (max <= 1e-6) return;
  const k = peak / max;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] *= k;
  }
}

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
  /** Callback appelé à CHAQUE coup joué (note MIDI) — sert à faire clignoter
   *  les pads de l'éditeur pendant la lecture. */
  onTrigger?: (note: number, velocity: number) => void;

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
        // Niveau de référence (crête) : cohérent avec le rendu serveur.
        normalizeBufferPeak(buf);
        if (s.reverse) buf = reversedBuffer(this.ctx, buf);
        this.buffers.set(s.note, buf);
        ok++;
      } catch {
        /* pad ignoré */
      }
    }
    return ok;
  }

  /** État du contexte audio (`running` / `suspended`) — diagnostic à l'écran. */
  get state(): string {
    return this.ctx.state;
  }

  /** Reprend le contexte audio si nécessaire (les navigateurs le mettent en
   *  « suspended » tant qu'aucun geste utilisateur n'a eu lieu). */
  async resume(): Promise<void> {
    const ctx = this.ctx as AudioContext & { resume?: () => Promise<void> };
    if (ctx.state === 'suspended') {
      try { await ctx.resume?.(); } catch { /* ignore */ }
    }
  }

  /** Durée (s) de l'échantillon d'un pad (0 si non chargé). */
  durationOf(note: number): number {
    return this.buffers.get(note)?.duration ?? 0;
  }

  /** Enveloppe (crêtes normalisées 0..1) d'un pad, pour l'affichage du
   *  waveform dans l'éditeur. `null` si le pad n'est pas chargé. */
  getPeaks(note: number, buckets = 120): number[] | null {
    const buf = this.buffers.get(note);
    if (!buf || buckets <= 0) return null;
    const data = buf.getChannelData(0);
    const per = Math.max(1, Math.floor(data.length / buckets));
    const out: number[] = [];
    let max = 0;
    for (let b = 0; b < buckets; b++) {
      const start = b * per;
      const end = Math.min(data.length, start + per);
      let p = 0;
      for (let i = start; i < end; i++) p = Math.max(p, Math.abs(data[i]));
      out.push(p);
      if (p > max) max = p;
    }
    return max > 1e-6 ? out.map(v => v / max) : out;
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
   *  n'est pas mappé/chargé. `sample` = réglages du pad (gain/pan/tune/choke).
   *  `extraGain` : gain GLOBAL supplémentaire (master volume, etc.). */
  noteOn(
    note: number,
    sample: DrumSample | undefined,
    velocity = 1,
    when?: number,
    extraGain = 1,
  ): boolean {
    const buffer = this.buffers.get(note);
    if (!buffer || !sample) return false;
    const ctx = this.ctx as AudioContext & { resume?: () => Promise<void> };
    if (ctx.state === 'suspended') void ctx.resume?.();

    // Choke : un pad du même groupe coupe les voix du groupe — COUPÉ à
    // l'instant exact du nouveau coup (sinon l'ancien charley est tronqué
    // trop tôt quand on planifie en avance).
    const t = when ?? ctx.currentTime;
    if (sample.choke) this.stopChokeGroup(sample.choke, t);

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = playbackRateFor(sample.tune);
    if (sample.loop) src.loop = true;
    // Niveau : vélocité pondérée par la SENSIBILITÉ du pad (velSens), × gain.
    const vel = Math.max(0, Math.min(1, velocity));
    const { gain, input } = this.chain(
      ctx,
      velocityGain(vel, sample.velSens ?? 1) * sample.gain * Math.max(0, extraGain),
      sample.pan,
    );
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
    this.onTrigger?.(note, vel);
    return true;
  }

  /** Coupe toutes les voix du groupe de choke donné (à l'instant `when` si
   *  fourni — pour couper pile quand le nouveau coup démarre). */
  stopChokeGroup(group: string, when?: number): void {
    for (const v of [...this.voices]) {
      if (v.choke === group) this.stopVoice(v, when);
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

  private stopVoice(v: Voice, when?: number): void {
    try {
      if (when !== undefined) v.source.stop(when);
      else v.source.stop();
    } catch {
      /* déjà arrêtée */
    }
    this.voices = this.voices.filter(x => x !== v);
  }
}

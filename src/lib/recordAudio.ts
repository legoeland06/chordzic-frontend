/**
 * recordAudio — enregistrement d'une piste AUDIO (instrument, mode Navig).
 *
 * Le module capture ce que joue le pianiste via getUserMedia + AudioWorklet
 * (PCM Float32), accumule les chunks par canal puis encode un WAV (16 ou
 * 24 bits — le Roland FP-60X est natif 24 bits, le 24 conserve toute
 * l'information). Les fonctions sont PURES et testables sans Web Audio :
 * l'orchestration navigateur (AudioContext, worklet, media stream) reste
 * dans les composants, comme BrowserSynth pour la lecture.
 *
 * Calibrage (règle Eric 04/09) : niveau d'entrée à calibrer pour ne perdre
 * aucune information (trop bas) ni saturer (trop haut). Zone cible des
 * crêtes : −18 à −6 dBFS ; alerte saturation ≥ −1 dBFS. Pas d'AGC : le
 * niveau capté = niveau réel du piano.
 */
import type { PeakData } from './peaks';
import { computePeaksFromChannels } from './peaks';

/** Formats d'encodage WAV pris en charge. */
export type WavBits = 16 | 24;

type F32 = Float32Array<ArrayBufferLike>;

/** Acc cumule les chunks Float32 d'un enregistrement (un par canal, émis par
 * le worklet ~128-256 échantillons) et les consolide en canaux contigus.
 * Classe PURE : aucun accès à AudioContext/MediaStream — testable.
 * ⚠️ Le compteur utilise la LONGUEUR réelle des chunks (jamais un offset
 * cumulé : un offset additionné donnait une taille délirante → RangeError
 * « offset is out of bounds » — bug POC 04/09). */
export class ChunkAccumulator {
  private ch0: F32[] = [];
  private ch1: F32[] = [];
  private n = 0;

  /** Ajoute un bloc de samples. `ch1` absent → le canal 1 duplique ch0
   * (entrée mono capturée sur 2 canaux). */
  push(ch0: F32, ch1?: F32 | null): void {
    if (ch0.length === 0) return;
    this.ch0.push(ch0);
    this.ch1.push(ch1 && ch1.length === ch0.length ? ch1 : ch0);
    this.n += ch0.length;
  }

  /** Nombre total d'échantillons PAR CANAL (taille exacte des canaux). */
  get sampleCount(): number {
    return this.n;
  }

  /** Consolide en deux canaux Float32 contigus (stéréo) de taille exacte. */
  toChannels(): { chL: Float32Array<ArrayBuffer>; chR: Float32Array<ArrayBuffer> } {
    const chL = new Float32Array(this.n);
    const chR = new Float32Array(this.n);
    let off = 0;
    for (let i = 0; i < this.ch0.length; i++) {
      chL.set(this.ch0[i], off);
      chR.set(this.ch1[i], off);
      off += this.ch0[i].length;
    }
    return { chL, chR };
  }

  reset(): void {
    this.ch0 = [];
    this.ch1 = [];
    this.n = 0;
  }
}

/** Durée (secondes) d'un enregistrement de `samples` échantillons. */
export function samplesToDurationSec(samples: number, sampleRate: number): number {
  return sampleRate > 0 ? samples / sampleRate : 0;
}

/** RMS d'un chunk Float32 (fenêtre du vu-mètre) — 0 si vide. */
export function rmsOf(chunk: F32): number {
  if (chunk.length === 0) return 0;
  let sum = 0;
  const step = Math.max(1, Math.floor(chunk.length / 64));
  let count = 0;
  for (let i = 0; i < chunk.length; i += step) {
    sum += chunk[i] * chunk[i];
    count++;
  }
  return Math.sqrt(sum / count);
}

/** Échantillon float → entier signé PCM (arrondi, clampé ±1).
 * bits=16 : −1→−32768, +1→+32767. bits=24 : −1→−0x800000, +1→+0x7FFFFF. */
export function floatToPcm(sample: number, bits: WavBits): number {
  const s = Math.max(-1, Math.min(1, sample));
  const pos = bits === 16 ? 0x7fff : 0x7fffff;
  const neg = bits === 16 ? 0x8000 : 0x800000;
  return s < 0 ? Math.round(s * neg) : Math.round(s * pos);
}

/** Encode des canaux Float32 en WAV PCM (16 ou 24 bits), entrelacé.
 * `channels` : un Float32Array par canal (même longueur). */
export function encodeWavPcm(
  channels: F32[],
  sampleRate: number,
  bits: WavBits = 24,
): Blob {
  const numCh = Math.max(1, channels.length);
  const frames = channels[0]?.length ?? 0;
  const bytesPerSample = bits / 8;
  const blockAlign = numCh * bytesPerSample;
  const dataSize = frames * blockAlign;
  const ab = new ArrayBuffer(44 + dataSize);
  const view = new DataView(ab);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numCh, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bits, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let off = 44;
  if (bits === 16) {
    for (let i = 0; i < frames; i++) {
      for (let c = 0; c < numCh; c++) {
        view.setInt16(off, floatToPcm(channels[c][i], 16), true);
        off += 2;
      }
    }
  } else {
    for (let i = 0; i < frames; i++) {
      for (let c = 0; c < numCh; c++) {
        const v = floatToPcm(channels[c][i], 24);
        // 3 octets petit-boutiste (S24_3LE — le format natif du Roland)
        view.setUint8(off, v & 0xff);
        view.setUint8(off + 1, (v >> 8) & 0xff);
        view.setUint8(off + 2, (v >> 16) & 0xff);
        off += 3;
      }
    }
  }
  return new Blob([ab], { type: 'audio/wav' });
}


/** Chaîne de gain APPLIQUÉE À L'ENREGISTREMENT (mode Navig, règle Eric
 * 04/09 : « +6/+12 dB numériques sans risque, ou normalisation au choix »).
 * Les canaux sont modifiés EN PLACE (les tableaux appartiennent à la prise).
 *
 * 1. gainDb : gain numérique pur (facteur 10^(db/20)) — la capture reste
 *    brute, le gain est appliqué après, SANS toucher à la dynamique du 24 bits.
 * 2. normalize : ramène la crête à `targetPeak` (défaut −1 dBFS ≈ 0,8913),
 *    dans les DEUX sens (réduit une prise chaude, gonfle une prise faible),
 *    avec un boost plafonné (ne jamais amplifier du silence/bruit en bouillie).
 * L'encodeur WAV clampe de toute façon à ±1 : aucun risque de wrap.
 */
export const REC_GAIN_DEFAULT_DB = 0;
export const REC_GAIN_MAX_DB = 24;
export const REC_NORM_TARGET = 0.8913; // −1 dBFS

export function gainFactorDb(db: number): number {
  return Math.pow(10, Math.max(-60, Math.min(60, db)) / 20);
}

/** Applique gain puis normalisation sur des canaux Float32 (en place). */
export function applyRecordGain(
  channels: F32[],
  opts: { gainDb?: number; normalize?: boolean },
): void {
  const gain = gainFactorDb(opts.gainDb ?? 0);
  const norm = !!opts.normalize;
  if (gain === 1 && !norm) return;
  let peak = 0;
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) {
      const v = gain === 1 ? ch[i] : ch[i] * gain;
      ch[i] = v;
      const a = Math.abs(v);
      if (a > peak) peak = a;
    }
  }
  if (norm && peak > 0) {
    const factor = Math.min(8, REC_NORM_TARGET / peak);
    if (factor !== 1) {
      for (const ch of channels) {
        for (let i = 0; i < ch.length; i++) ch[i] *= factor;
      }
    }
  }
}
/** Pics de waveform depuis des canaux Float32 (affichage de la lane audio).
 * Réutilise le calcul de peaks.ts (même rendu que le mode PostProd). */
export function peaksFromChannels(
  chL: F32,
  chR: F32,
  sampleRate: number,
  bucketsPerSec = 40,
): PeakData {
  const sampleLength = Math.max(chL.length, chR.length);
  return computePeaksFromChannels(
    [chL, chR],
    sampleLength,
    samplesToDurationSec(sampleLength, sampleRate),
    bucketsPerSec,
  );
}

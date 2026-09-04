/**
 * Tests recordAudio — encodeur WAV 16/24 bits, accumulateur de chunks, RMS.
 */
import { describe, expect, it } from 'vitest';
import {
  ChunkAccumulator,
  applyRecordGain,
  encodeWavPcm,
  floatToPcm,
  peaksFromChannels,
  rmsOf,
  samplesToDurationSec,
} from './recordAudio';

/** Lit un champ d'un WAV (helper de test, comme decodeAudioData ferait). */
async function wavHeader(blob: Blob): Promise<{ riffSize: number; ch: number; sr: number; byteRate: number; blockAlign: number; bits: number; dataSize: number }> {
  const bytes = await blobBytes(blob);
  const dv = new DataView(bytes.buffer);
  return {
    riffSize: dv.getUint32(4, true),
    ch: dv.getUint16(22, true),
    sr: dv.getUint32(24, true),
    byteRate: dv.getUint32(28, true),
    blockAlign: dv.getUint16(32, true),
    bits: dv.getUint16(34, true),
    dataSize: dv.getUint32(40, true),
  };
}

async function blobBytes(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer());
}

describe('encodeWavPcm — en-têtes WAV', () => {
  it('16 bits stéréo : en-têtes exacts (RIFF, fmt, data)', async () => {
    const blob = encodeWavPcm([new Float32Array(10), new Float32Array(10)], 44100, 16);
    const h = await wavHeader(blob);
    const bytes = await blobBytes(blob);
    expect(new TextDecoder().decode(bytes.subarray(0, 4))).toBe('RIFF');
    expect(new TextDecoder().decode(bytes.subarray(8, 12))).toBe('WAVE');
    expect(h.ch).toBe(2);
    expect(h.sr).toBe(44100);
    expect(h.bits).toBe(16);
    expect(h.blockAlign).toBe(4);
    expect(h.byteRate).toBe(44100 * 4);
    expect(h.dataSize).toBe(10 * 4);
    expect(h.riffSize).toBe(36 + 40);
    expect(blob.size).toBe(44 + 40);
  });

  it('24 bits stéréo : blockAlign 6, byteRate sr×6 (format natif Roland)', async () => {
    const blob = encodeWavPcm([new Float32Array(5), new Float32Array(5)], 48000, 24);
    const h = await wavHeader(blob);
    expect(h.bits).toBe(24);
    expect(h.blockAlign).toBe(6);
    expect(h.byteRate).toBe(48000 * 6);
    expect(h.dataSize).toBe(5 * 6);
    expect(blob.size).toBe(44 + 30);
  });

  it('mono 16 bits : 1 canal, blockAlign 2', async () => {
    const blob = encodeWavPcm([new Float32Array(8)], 22050, 16);
    const h = await wavHeader(blob);
    expect(h.ch).toBe(1);
    expect(h.blockAlign).toBe(2);
    expect(h.byteRate).toBe(22050 * 2);
  });
});

describe('encodeWavPcm — échantillons', () => {
  it('floatToPcm 16 bits : −1→−32768, +1→+32767, 0→0, clamp', () => {
    expect(floatToPcm(0, 16)).toBe(0);
    expect(floatToPcm(1, 16)).toBe(32767);
    expect(floatToPcm(-1, 16)).toBe(-32768);
    expect(floatToPcm(2, 16)).toBe(32767);   // clampé
    expect(floatToPcm(-2, 16)).toBe(-32768); // clampé
    expect(floatToPcm(0.5, 16)).toBe(16384); // 32767×0.5 arrondi
  });

  it('floatToPcm 24 bits : +1→0x7FFFFF, −1→−0x800000, 0.5→0x400000', () => {
    expect(floatToPcm(1, 24)).toBe(0x7fffff);
    expect(floatToPcm(-1, 24)).toBe(-0x800000);
    expect(floatToPcm(0.5, 24)).toBe(0x400000);
    expect(floatToPcm(-0.5, 24)).toBe(-0x400000);
  });

  it('16 bits : entrelacement stéréo L0,R0,L1,R1…', async () => {
    const chL = Float32Array.from([0.5, -1]);
    const chR = Float32Array.from([-0.5, 1]);
    const blob = encodeWavPcm([chL, chR], 44100, 16);
    const bytes = await blobBytes(blob);
    const dv = new DataView(bytes.buffer);
    const read = (i: number) => dv.getInt16(44 + i * 2, true);
    // 0.5 → 16384 ; −1 → −32768 ; −0.5 → −16384 ; 1 → 32767
    expect(read(0)).toBe(16384);
    expect(read(1)).toBe(-16384);
    expect(read(2)).toBe(-32768);
    expect(read(3)).toBe(32767);
  });

  it('24 bits : chaque échantillon tient sur 3 octets petit-boutiste', async () => {
    const chL = Float32Array.from([1, -1, 0]);
    const blob = encodeWavPcm([chL], 44100, 24);
    const bytes = await blobBytes(blob);
    // +0x7FFFFF → FF FF 7F ; −0x800000 → 00 00 80 ; 0 → 00 00 00
    expect(Array.from(bytes.subarray(44, 47))).toEqual([0xff, 0xff, 0x7f]);
    expect(Array.from(bytes.subarray(47, 50))).toEqual([0x00, 0x00, 0x80]);
    expect(Array.from(bytes.subarray(50, 53))).toEqual([0x00, 0x00, 0x00]);
  });
});

describe('ChunkAccumulator — comptage exact (bug offset cumulé)', () => {
  it('additionne les LONGUEURS réelles, taille exacte par canal', () => {
    const acc = new ChunkAccumulator();
    acc.push(new Float32Array(128));
    acc.push(new Float32Array(128));
    acc.push(new Float32Array(37)); // dernier bloc partiel
    expect(acc.sampleCount).toBe(293);
    const { chL, chR } = acc.toChannels();
    expect(chL.length).toBe(293);
    expect(chR.length).toBe(293);
  });

  it('préserve les valeurs et l ordre (aucun sample perdu/dupliqué)', () => {
    const acc = new ChunkAccumulator();
    acc.push(Float32Array.from([1, 2]), Float32Array.from([10, 20]));
    acc.push(Float32Array.from([3]), Float32Array.from([30]));
    const { chL, chR } = acc.toChannels();
    expect(Array.from(chL)).toEqual([1, 2, 3]);
    expect(Array.from(chR)).toEqual([10, 20, 30]);
  });

  it('canal 1 manquant → duplique le canal 0 (entrée mono)', () => {
    const acc = new ChunkAccumulator();
    acc.push(Float32Array.from([0.25, 0.5]));
    const { chL, chR } = acc.toChannels();
    expect(Array.from(chR)).toEqual(Array.from(chL));
  });

  it('ignore les chunks vides et reset repart à zéro', () => {
    const acc = new ChunkAccumulator();
    acc.push(new Float32Array(0));
    expect(acc.sampleCount).toBe(0);
    acc.push(new Float32Array(64));
    acc.reset();
    expect(acc.sampleCount).toBe(0);
    expect(acc.toChannels().chL.length).toBe(0);
  });
});

describe('rmsOf / samplesToDurationSec', () => {
  it('RMS exact d un chunk constant', () => {
    expect(rmsOf(Float32Array.from([0.5, 0.5, 0.5, 0.5]))).toBeCloseTo(0.5, 6);
    expect(rmsOf(new Float32Array(0))).toBe(0);
    expect(rmsOf(new Float32Array(64))).toBe(0);
  });

  it('durée depuis le nombre d échantillons', () => {
    expect(samplesToDurationSec(48000, 48000)).toBe(1);
    expect(samplesToDurationSec(0, 48000)).toBe(0);
    expect(samplesToDurationSec(100, 0)).toBe(0);
  });
});

describe('peaksFromChannels — waveform réutilisable', () => {
  it('produit des peaks min/max bornés sur la durée', () => {
    const n = 48000;
    const chL = new Float32Array(n);
    for (let i = 0; i < n; i++) chL[i] = Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.8;
    const peaks = peaksFromChannels(chL, new Float32Array(n), 48000);
    expect(peaks.duration).toBeCloseTo(1, 6);
    expect(peaks.buckets).toBeGreaterThanOrEqual(64);
    let mx = 0;
    for (let i = 0; i < peaks.buckets; i++) mx = Math.max(mx, peaks.max[i]);
    expect(mx).toBeGreaterThan(0.5);
    expect(mx).toBeLessThanOrEqual(0.81); // tolérance arrondi Float32 (0.8 → 0.80000001)
  });
});

describe('applyRecordGain — gain d enregistrement / normalisation', () => {
  const mk = (vals: number[]) => Float32Array.from(vals);

  it('gain 0 dB sans normalisation → aucun changement', () => {
    const a = mk([0.5, -0.25]);
    applyRecordGain([a], { gainDb: 0, normalize: false });
    expect(Array.from(a)).toEqual([0.5, -0.25]);
  });

  it('+6 dB ≈ ×1,995 ; +12 dB ≈ ×3,98', () => {
    const a = mk([0.25]);
    applyRecordGain([a], { gainDb: 6 });
    expect(a[0]).toBeCloseTo(0.25 * 1.995, 3);
    const b = mk([0.25]);
    applyRecordGain([b], { gainDb: 12 });
    expect(b[0]).toBeCloseTo(0.25 * 3.981, 3);
  });

  it('normalisation : crête ramenée à −1 dBFS (boost d une prise faible)', () => {
    const a = mk([0.5, -0.2]);
    applyRecordGain([a], { normalize: true });
    expect(Math.max(...Array.from(a).map(Math.abs))).toBeCloseTo(0.8913, 4);
  });

  it('normalisation RÉDUIT une prise trop chaude (pas de saturation)', () => {
    const a = mk([1.0, -0.9]);
    applyRecordGain([a], { normalize: true });
    expect(Math.max(...Array.from(a).map(Math.abs))).toBeCloseTo(0.8913, 4);
  });

  it('gain puis normalisation : la crête finale reste à −1 dBFS', () => {
    const a = mk([0.2, -0.3]);
    applyRecordGain([a], { gainDb: 12, normalize: true });
    expect(Math.max(...Array.from(a).map(Math.abs))).toBeCloseTo(0.8913, 4);
  });

  it('silence total : normalisation sans NaN (facteur plafonné)', () => {
    const a = mk([0, 0, 0]);
    applyRecordGain([a], { gainDb: 24, normalize: true });
    expect(Array.from(a)).toEqual([0, 0, 0]);
  });
});

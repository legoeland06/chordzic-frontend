/**
 * wavToMp3.ts — conversion WAV → MP3 dans le navigateur (lamejs, zéro
 * dépendance serveur : fonctionne aussi en standalone Mac sans ffmpeg).
 *
 * Encodage 320 kbit/s (comme les autres exports MP3 du projet), même
 * fréquence d'échantillonnage que le WAV source, stéréo préservée.
 */
import { Mp3Encoder } from '@breezystack/lamejs';

/** Float32 [-1, 1] → Int16 PCM. */
function floatTo16(v: number): number {
  const clamped = Math.max(-1, Math.min(1, v));
  return clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
}

/** Convertit un blob WAV en blob MP3 (audio/mpeg). */
export async function wavBlobToMp3(wav: Blob): Promise<Blob> {
  const arrayBuffer = await wav.arrayBuffer();
  const Ctor: typeof AudioContext =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctor();
  let audioBuffer: AudioBuffer;
  try {
    audioBuffer = await ctx.decodeAudioData(arrayBuffer);
  } finally {
    // Le contexte ne sert qu'au décodage : on le ferme tout de suite.
    void ctx.close().catch(() => {});
  }

  const channels = audioBuffer.numberOfChannels;
  const sampleRate = audioBuffer.sampleRate;
  const encoder = new Mp3Encoder(channels, sampleRate, 320);
  const left = audioBuffer.getChannelData(0);
  const right = channels > 1 ? audioBuffer.getChannelData(1) : null;
  const samples = left.length;
  const blockSize = 1152; // échantillons par frame MP3

  const chunks: BlobPart[] = [];
  for (let i = 0; i < samples; i += blockSize) {
    const end = Math.min(i + blockSize, samples);
    const len = end - i;
    const l = new Int16Array(len);
    for (let j = 0; j < len; j++) l[j] = floatTo16(left[i + j]);
    let r: Int16Array | null = null;
    if (right) {
      r = new Int16Array(len);
      for (let j = 0; j < len; j++) r[j] = floatTo16(right[i + j]);
    }
    const mp3 = encoder.encodeBuffer(l, r ?? undefined);
    if (mp3 && mp3.length > 0) chunks.push(mp3 as BlobPart);
  }
  const tail = encoder.flush();
  if (tail && tail.length > 0) chunks.push(tail as BlobPart);

  return new Blob(chunks, { type: 'audio/mpeg' });
}

/** Assainit un nom de fichier (remplace les caractères invalides). */
export function sanitizeFileName(name: string): string {
  return name.replace(/[^\w\-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
}

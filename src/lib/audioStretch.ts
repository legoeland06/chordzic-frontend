/**
 * audioStretch — client de la route serveur /audio-stretch (WSOLA).
 *
 * Le serveur étire la fenêtre source d'un WAV SANS changer le pitch et écrit
 * un nouveau fichier audio_*.wav ; l'original reste intact. Le bloc audio
 * pointe ensuite sur ce nouveau fichier (srcStart=0, srcEnd=durée étirée).
 */
import { backendUrl } from './chordUtils';

export const STRETCH_MIN = 0.25;
export const STRETCH_MAX = 4.0;

export interface StretchAudioResult {
  file: string;
  durationSec: number;
  ratio: number;
}

/** Demande au serveur d'étirer [srcStartSec, srcEndSec[ du fichier de 'ratio'. */
export async function stretchAudioWindow(
  file: string,
  srcStartSec: number,
  srcEndSec: number,
  ratio: number,
  apiBase = backendUrl(),
): Promise<StretchAudioResult> {
  const r = Math.max(STRETCH_MIN, Math.min(STRETCH_MAX, ratio));
  const resp = await fetch(apiBase + '/audio-stretch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      file,
      src_start_sec: srcStartSec,
      src_end_sec: srcEndSec,
      ratio: r,
    }),
  });
  let j: unknown = null;
  try { j = await resp.json(); } catch { /* réponse non JSON */ }
  const obj = (j && typeof j === 'object' ? j : {}) as {
    ok?: boolean; file?: string; duration_sec?: number; ratio?: number; error?: string;
  };
  if (!resp.ok || obj.ok !== true || !obj.file || typeof obj.duration_sec !== 'number') {
    throw new Error(obj.error || ('étirement audio impossible (HTTP ' + resp.status + ')'));
  }
  return { file: obj.file, durationSec: obj.duration_sec, ratio: obj.ratio ?? r };
}

/** Décode un WAV du serveur (~/ChordZIC/audio/) en AudioBuffer. */
export async function decodeServerAudioFile(
  file: string,
  apiBase = backendUrl(),
): Promise<AudioBuffer | null> {
  try {
    const resp = await fetch(apiBase + '/audio-file/' + encodeURIComponent(file));
    if (!resp.ok) return null;
    const data = await resp.arrayBuffer();
    const Ctx = window.AudioContext
      || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    try {
      return await ctx.decodeAudioData(data);
    } finally {
      try { await ctx.close(); } catch { /* ignore */ }
    }
  } catch {
    return null;
  }
}

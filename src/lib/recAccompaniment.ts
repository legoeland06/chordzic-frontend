/**
 * recAccompaniment — accompagnement de PRISE rendu en WAV avec les MÊMES
 * instruments que la lecture (sf2/sf3/sfz), pour que le son pendant
 * l'enregistrement soit identique au son de la lecture.
 *
 * Cache chaud par signature : préparation en tâche de fond (fetch asynchrone,
 * le rendu lourd est côté serveur) ; au clic REC, si la signature est chaude,
 * le décompte part immédiatement.
 *
 * ACTIVATION : flag localStorage `chordzic_rec_wav` = '1' (désactivé par
 * défaut → le chemin MIDI historique reste utilisé).
 */
import { backendUrl } from './chordUtils';

let ctx: AudioContext | null = null;
let cache: { sig: string; buffer: AudioBuffer } | null = null;
let inflight: { sig: string; promise: Promise<AudioBuffer | null> } | null = null;

export function recWavEnabled(): boolean {
  try { return localStorage.getItem('chordzic_rec_wav') === '1'; } catch { return false; }
}

function getCtx(): AudioContext {
  if (!ctx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new Ctx();
  }
  return ctx;
}

/** Rend l'accompagnement une seule fois par signature (réponses périmées ignorées). */
export async function prepareAccompaniment(
  sig: string,
  body: Record<string, unknown>,
): Promise<AudioBuffer | null> {
  if (cache?.sig === sig) return cache.buffer;
  if (inflight?.sig === sig) return inflight.promise;
  const promise = (async () => {
    try {
      const resp = await fetch(`${backendUrl()}/render-wav`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!resp.ok) return null;
      const ab = await resp.arrayBuffer();
      const buf = await getCtx().decodeAudioData(ab);
      cache = { sig, buffer: buf };
      return buf;
    } catch {
      return null;
    } finally {
      if (inflight?.sig === sig) inflight = null;
    }
  })();
  inflight = { sig, promise };
  return promise;
}

export function getAccompaniment(sig: string): AudioBuffer | null {
  return cache?.sig === sig ? cache.buffer : null;
}

/** Joue le buffer à `delaySec`, en démarrant à `offsetSec` dans le morceau. */
export function playAccompaniment(buffer: AudioBuffer, offsetSec: number, delaySec = 0): void {
  const c = getCtx();
  const src = c.createBufferSource();
  src.buffer = buffer;
  const g = c.createGain();
  g.gain.value = 1;
  src.connect(g);
  g.connect(c.destination);
  const when = c.currentTime + Math.max(0, delaySec);
  src.start(when, Math.max(0, Math.min(offsetSec, Math.max(0, buffer.duration - 0.01))));
}

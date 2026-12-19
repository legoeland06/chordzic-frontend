/**
 * detectTempo — détection du tempo d'une piste audio côté serveur
 * (beat_this, POST /detect-tempo). Le serveur répond :
 *   { ok, bpm, bpmRounded, beatCount, downbeatCount, beats[], downbeats[] }
 */
import { backendUrl } from './chordUtils';

export interface TempoDetection {
  ok: boolean;
  bpm: number;
  bpmRounded: number;
  beatCount: number;
  downbeatCount: number;
  firstBeatSec?: number;
  lastBeatSec?: number;
  intervals?: { median: number; std: number };
  beats?: number[];
  downbeats?: number[];
  file?: string;
}

/** Détecte le tempo d'un fichier stocké dans ~/ChordZIC/audio/ (nom de fichier). */
export async function detectTempoForFile(file: string): Promise<TempoDetection> {
  const r = await fetch(`${backendUrl()}/detect-tempo`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ file }),
  });
  let j: unknown = null;
  try { j = await r.json(); } catch { /* réponse non JSON */ }
  const obj = (j && typeof j === 'object' ? j : {}) as Partial<TempoDetection> & { error?: string };
  if (!r.ok || obj.ok !== true) {
    throw new Error(obj.error || ('détection du tempo échouée (HTTP ' + r.status + ')'));
  }
  return obj as TempoDetection;
}

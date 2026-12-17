/**
 * demucsClient — client du service web Demucs Studio (http://127.0.0.1:4050).
 *
 * Utilisé par la modale « Isoler les éléments audio » de chordZIC :
 *  - upload du WAV de la piste audio (déjà sur ~/ChordZIC/audio/) vers Demucs ;
 *  - séparation (2 pistes choisies, 4 pistes htdemucs ou 6 pistes htdemucs_6s) ;
 *  - suivi du job (pourcentage lu dans le journal Demucs) ;
 *  - récupération des stems WAV produits.
 *
 * Le service Demucs autorise le CORS local (origine http://127.0.0.1:<port>).
 * Aucune dépendance React ici (testable en isolation).
 */
import { backendUrl } from './chordUtils';

/** URL du service Demucs Studio (port 4050). */
export const DEMUCS_BASE = 'http://127.0.0.1:4050';

export type IsolationModeId = 'vocals' | 'drums' | 'bass' | 'other' | 'four' | 'six';

export interface IsolationMode {
  id: IsolationModeId;
  icon: string;
  label: string;
  desc: string;
  /** Modèle Demucs à utiliser. */
  model: string;
  /** Option --two-stems (absent = séparation multi-pistes). */
  twoStems?: string;
  /** Nombre de pistes produites (indicatif pour l'UI). */
  outCount: number;
}

export const ISOLATION_MODES: IsolationMode[] = [
  { id: 'vocals', icon: '🎤', label: 'Voix + accompagnement', desc: 'La voix seule, puis tout le reste dans une 2e piste', model: 'htdemucs', twoStems: 'vocals', outCount: 2 },
  { id: 'drums', icon: '🥁', label: 'Batterie + reste', desc: 'La batterie seule, puis tout le reste dans une 2e piste', model: 'htdemucs', twoStems: 'drums', outCount: 2 },
  { id: 'bass', icon: '🎸', label: 'Basse + reste', desc: 'La basse seule, puis tout le reste dans une 2e piste', model: 'htdemucs', twoStems: 'bass', outCount: 2 },
  { id: 'other', icon: '🎹', label: 'Autres instruments + reste', desc: 'Ce qui n’est ni voix, ni batterie, ni basse — et le reste', model: 'htdemucs', twoStems: 'other', outCount: 2 },
  { id: 'four', icon: '🎛️', label: '4 pistes complètes', desc: 'Voix, batterie, basse, autres — séparées', model: 'htdemucs', outCount: 4 },
  { id: 'six', icon: '🎼', label: '6 pistes (guitare & piano)', desc: 'Voix, batterie, basse, autres + guitare et piano (htdemucs_6s)', model: 'htdemucs_6s', outCount: 6 },
];

/** Libellé français d’un stem Demucs (nom de fichier ou clé). */
export const STEM_LABELS: Record<string, string> = {
  vocals: 'Voix',
  no_vocals: 'Accompagnement',
  drums: 'Batterie',
  no_drums: 'Sans batterie',
  bass: 'Basse',
  no_bass: 'Sans basse',
  other: 'Autres',
  no_other: 'Sans autres',
  guitar: 'Guitare',
  no_guitar: 'Sans guitare',
  piano: 'Piano',
  no_piano: 'Sans piano',
};

/** Ordre d’affichage des stems (utile pour créer les pistes dans un ordre logique). */
const STEM_ORDER = ['vocals', 'drums', 'bass', 'other', 'guitar', 'piano', 'no_vocals', 'no_drums', 'no_bass', 'no_other', 'no_guitar', 'no_piano'];

export function stemKey(fileOrStem: string): string {
  const base = String(fileOrStem || '').split('/').pop() ?? '';
  return base.replace(/\.[^.]+$/, '');
}

export function stemLabel(fileOrStem: string): string {
  const key = stemKey(fileOrStem);
  return STEM_LABELS[key] || key;
}

/** Trie des stems (noms de fichiers) dans l’ordre logique voix → autres → « no_* ». */
export function sortStems<T extends { name: string }>(stems: T[]): T[] {
  const rank = (n: string) => {
    const i = STEM_ORDER.indexOf(stemKey(n));
    return i === -1 ? 999 : i;
  };
  return [...stems].sort((a, b) => rank(a.name) - rank(b.name));
}

/** Pourcentage (0-100) lu dans les dernières lignes du journal Demucs. */
export function parseDemucsProgress(logTail: unknown): number | null {
  if (!Array.isArray(logTail)) return null;
  let best: number | null = null;
  for (const line of logTail) {
    const m = /(\d{1,3}(?:\.\d+)?)%/.exec(String(line));
    if (m) best = Math.max(0, Math.min(100, parseFloat(m[1])));
  }
  return best;
}

export interface DemucsJob {
  id: string;
  status: 'running' | 'done' | 'failed' | 'cancelled';
  elapsedMs: number;
  error?: string | null;
  logTail?: string[];
}

async function jfetch<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  const txt = await r.text();
  let data: unknown = null;
  try { data = txt ? JSON.parse(txt) : null; } catch { /* réponses non JSON (ffprobe, etc.) */ }
  if (!r.ok) {
    const msg = data && typeof data === 'object' && 'error' in data
      ? String((data as { error?: unknown }).error)
      : ('HTTP ' + r.status);
    throw new Error(msg);
  }
  return data as T;
}

/** Le service Demucs répond-il ? */
export async function demucsHealth(): Promise<boolean> {
  try {
    const r = await fetch(DEMUCS_BASE + '/health');
    return r.ok;
  } catch {
    return false;
  }
}

/** Envoie un blob audio vers Demucs (upload binaire) → chemin local sur la machine. */
export async function demucsUpload(blob: Blob, name: string): Promise<{ file: string; probe?: { durationSec?: number } }> {
  const url = DEMUCS_BASE + '/api/upload?name=' + encodeURIComponent(name);
  return jfetch(url, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: blob });
}

/** Lance une séparation asynchrone → jobId. */
export async function demucsSeparate(inputPath: string, mode: IsolationMode): Promise<{ jobId: string; model: string; track: string }> {
  return jfetch(DEMUCS_BASE + '/api/separate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      input: inputPath,
      model: mode.model,
      device: 'cpu',
      ...(mode.twoStems ? { twoStems: mode.twoStems } : {}),
    }),
  });
}

export async function demucsJob(jobId: string): Promise<DemucsJob> {
  return jfetch(DEMUCS_BASE + '/api/jobs/' + encodeURIComponent(jobId));
}

export async function demucsCancel(jobId: string): Promise<void> {
  await jfetch(DEMUCS_BASE + '/api/jobs/' + encodeURIComponent(jobId) + '/cancel', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
}

export interface DemucsStem { name: string; file: string; sizeBytes: number }

/** Liste les stems produits pour un couple modèle/morceau Demucs. */
export async function demucsOutputsFor(model: string, track: string): Promise<DemucsStem[]> {
  const d = await jfetch<{ models?: Array<{ model: string; tracks?: Array<{ track: string; stems?: DemucsStem[] }> }> }>(DEMUCS_BASE + '/api/outputs');
  for (const m of d.models ?? []) {
    if (m.model !== model) continue;
    for (const t of m.tracks ?? []) {
      if (t.track === track) return sortStems(t.stems ?? []);
    }
  }
  return [];
}

/** Récupère un fichier audio produit par Demucs (blob). */
export async function demucsFetchBlob(filePath: string): Promise<Blob> {
  const r = await fetch(DEMUCS_BASE + '/api/file?path=' + encodeURIComponent(filePath));
  if (!r.ok) throw new Error('Téléchargement Demucs impossible (HTTP ' + r.status + ')');
  return r.blob();
}

/** Uploade un stem WAV dans chordZIC (~/ChordZIC/audio/) → nom de fichier stocké. */
export async function uploadStemToChordZic(blob: Blob, hint: string): Promise<string> {
  // Le backend exige un hint ASCII (sinon les accents deviennent « _ ») : on
  // translittère côté client pour un nom lisible dans ~/ChordZIC/audio/.
  const safeHint = hint
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 44) || 'demucs';
  const r = await fetch(`${backendUrl()}/audio-upload`, {
    method: 'POST',
    headers: { 'x-filename': safeHint, 'content-type': 'audio/wav' },
    body: blob,
  });
  if (!r.ok) throw new Error('Upload dans chordZIC refusé (HTTP ' + r.status + ')');
  const j = (await r.json()) as { name?: unknown };
  if (typeof j.name !== 'string' || !j.name) throw new Error('Réponse chordZIC inattendue');
  return j.name;
}

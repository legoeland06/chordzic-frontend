/**
 * midiExport — EXPORT MIDI de l'arrangement (chantier Eric 15/09/2026).
 *
 * Le WAV est rendu par FluidSynth via un SMF **format 0** (toutes les pistes
 * mêlées) : inutilisable pour récupérer l'arrangement dans un séquenceur.
 * La route serveur `POST /export-midi` renvoie :
 *  - **SMF format 1** (une piste par piste du projet, nommée) quand aucune
 *    piste n'est visée → « multi-pistes » ;
 *  - **SMF format 0** d'UNE piste quand `midi_channel` est fourni → boutons
 *    « par piste ».
 *
 * Ce module contient les helpers PURS (nommage de fichiers, lecture du
 * Content-Disposition) et l'appel réseau.
 */
import { backendUrl } from './chordUtils';

export interface MidiExportOptions {
  /** Inclure aussi les pistes MUETTES (défaut : non — on exporte ce qu'on entend). */
  includeMuted?: boolean;
  /** Canal SOURCE d'UNE piste (bouton « par piste »). Absent = multi-pistes. */
  channel?: number;
  /** Nom du morceau (piste conducteur + nom de fichier). */
  filename?: string;
}

export interface MidiExportResult {
  blob: Blob;
  /** Nom de fichier proposé par le serveur (ou reconstruit côté client). */
  filename: string;
}

/**
 * Nom de fichier sûr — MÊME logique que `safe_file_stem` (serveur) : lettres,
 * chiffres, `_` et `-`, suites de `_` réduites, repli « morceau ».
 */
export function midiFileStem(name: string, fallback = 'morceau'): string {
  const cleaned = Array.from(name ?? '').map(c =>
    /[\p{L}\p{N}]/u.test(c) || c === '_' || c === '-' ? c : '_',
  ).join('');
  let out = '';
  let prevUnderscore = false;
  for (const c of cleaned) {
    if (c === '_') {
      if (prevUnderscore) continue;
      prevUnderscore = true;
    } else {
      prevUnderscore = false;
    }
    out += c;
  }
  out = out.replace(/^_+|_+$/g, '');
  return out || fallback;
}

/** Nom du fichier téléchargé : « Morceau.mid » ou « Morceau_Lead.mid ». */
export function midiDownloadName(song: string, trackLabel?: string): string {
  const base = midiFileStem(song || 'morceau');
  const t = trackLabel ? midiFileStem(trackLabel) : '';
  return t ? `${base}_${t}.mid` : `${base}.mid`;
}

/** Nom de fichier lu dans un en-tête Content-Disposition (null si absent). */
export function filenameFromDisposition(cd: string | null): string | null {
  if (!cd) return null;
  const m = /filename\s*=\s*"?([^";]+)"?/i.exec(cd);
  const name = m?.[1]?.trim();
  return name ? name : null;
}

/** Déclenche le téléchargement d'un Blob (ancre temporaire). */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Demande l'export MIDI au serveur. `body` = corps de rendu habituel
 * (séquence d'accords, pistes, pattern, structure, notes du PianoRoll…).
 */
export async function exportMidi(
  body: Record<string, unknown>,
  opts: MidiExportOptions = {},
): Promise<MidiExportResult> {
  const resp = await fetch(`${backendUrl()}/export-midi`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...body,
      ...(opts.includeMuted ? { include_muted: true } : {}),
      ...(opts.channel !== undefined ? { midi_channel: opts.channel } : {}),
      ...(opts.filename ? { filename: opts.filename } : {}),
    }),
  });
  if (!resp.ok) {
    const txt = await resp.text().catch(() => '');
    let msg = txt;
    try { msg = (JSON.parse(txt) as { error?: string }).error ?? txt; } catch { /* texte brut */ }
    throw new Error(msg || `export MIDI impossible (${resp.status})`);
  }
  const blob = await resp.blob();
  const fromHeader = filenameFromDisposition(resp.headers.get('content-disposition'));
  return { blob, filename: fromHeader ?? midiDownloadName(opts.filename ?? 'morceau') };
}

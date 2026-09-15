/**
 * presetApi — accès serveur aux PRESETS DE SESSION.
 *
 * Routes (serveur Rust, `presets.rs`) :
 *  - GET    /presets             → liste légère [{ file, name, date, pattern, groove, tracks, kits }]
 *  - GET    /presets/<nom>       → document complet
 *  - POST   /presets/<nom>       → écrit/écrase (body = document JSON)
 *  - DELETE /presets/<nom>       → supprime
 */
import { backendUrl } from './chordUtils';
import { parseSessionPreset, sanitizePresetName, type PresetEntry, type SessionPreset } from './sessionPreset';

/** Liste les presets enregistrés (presets d'usine = côté frontend). */
export async function listPresets(): Promise<PresetEntry[]> {
  const r = await fetch(`${backendUrl()}/presets`);
  if (!r.ok) throw new Error(`liste des presets indisponible (${r.status})`);
  const v = await r.json();
  return Array.isArray(v) ? (v as PresetEntry[]) : [];
}

/** Charge un preset complet. `null` si introuvable/invalide. */
export async function loadPreset(file: string): Promise<SessionPreset | null> {
  const name = encodeURIComponent(file.replace(/\.json$/i, ''));
  const r = await fetch(`${backendUrl()}/presets/${name}`);
  if (!r.ok) return null;
  return parseSessionPreset(await r.json());
}

/** Enregistre (crée/écrase) un preset sous `name`. */
export async function savePreset(name: string, preset: SessionPreset): Promise<PresetEntry | null> {
  const safe = sanitizePresetName(name);
  const r = await fetch(`${backendUrl()}/presets/${encodeURIComponent(safe)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...preset, name }),
  });
  const txt = await r.text();
  if (!r.ok) throw new Error(txt || `sauvegarde du preset impossible (${r.status})`);
  try {
    const v = JSON.parse(txt) as { file?: string };
    return { file: v.file ?? `${safe}.json`, name, pattern: preset.pattern, groove: preset.groove, tracks: preset.tracks?.length };
  } catch {
    return { file: `${safe}.json`, name };
  }
}

/** Supprime un preset. */
export async function deletePreset(file: string): Promise<void> {
  const name = encodeURIComponent(file.replace(/\.json$/i, ''));
  const r = await fetch(`${backendUrl()}/presets/${name}`, { method: 'DELETE' });
  if (!r.ok) throw new Error(`suppression du preset impossible (${r.status})`);
}

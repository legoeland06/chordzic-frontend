/**
 * drumKitApi.ts — accès serveur aux KITS DE BATTERIE (sampler maison).
 *
 * Routes (serveur Rust, `kits.rs`) :
 *  - GET    /kits                        → [{ name, samples }]
 *  - GET    /kit/<name>                  → mapping JSON
 *  - POST   /kit/<name>                  → enregistre le mapping
 *  - DELETE /kit/<name>                  → supprime le kit (mapping + samples)
 *  - POST   /kit/<name>/duplicate        → DUPLIQUE le kit sous un autre nom
 *  - POST   /kit/<name>/sample           → upload brut (header `x-filename`)
 *  - DELETE /kit/<name>/sample/<file>    → retire un échantillon
 *  - GET    /kit-file/<kit>/<file>       → sert l'audio (Web Audio)
 */
import { backendUrl } from './chordUtils';
import { DrumKit, KitInfo, parseKit } from './drumKit';

/** Liste les kits disponibles. */
export async function listKits(): Promise<KitInfo[]> {
  const r = await fetch(`${backendUrl()}/kits`);
  if (!r.ok) throw new Error(`liste des kits indisponible (${r.status})`);
  const v = await r.json();
  return Array.isArray(v) ? (v as KitInfo[]) : [];
}

/** Charge le mapping d'un kit (kit vide si introuvable). */
export async function loadKit(name: string): Promise<DrumKit> {
  const r = await fetch(`${backendUrl()}/kit/${encodeURIComponent(name)}`);
  if (r.status === 404) return { name, samples: [] };
  if (!r.ok) throw new Error(`chargement du kit impossible (${r.status})`);
  return parseKit(await r.json(), name);
}

/** Enregistre le mapping d'un kit (crée le dossier au besoin). */
export async function saveKit(kit: DrumKit): Promise<void> {
  const r = await fetch(`${backendUrl()}/kit/${encodeURIComponent(kit.name)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: kit.name, samples: kit.samples }),
  });
  if (!r.ok) throw new Error(`sauvegarde du kit impossible (${r.status})`);
}

/** Supprime un kit (mapping + échantillons). */
export async function deleteKit(name: string): Promise<void> {
  const r = await fetch(`${backendUrl()}/kit/${encodeURIComponent(name)}`, { method: 'DELETE' });
  if (!r.ok) throw new Error(`suppression du kit impossible (${r.status})`);
}

/** DUPLIQUE un kit (mapping + échantillons) sous un nouveau nom. */
export async function duplicateKit(from: string, to: string): Promise<void> {
  const r = await fetch(`${backendUrl()}/kit/${encodeURIComponent(from)}/duplicate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: to }),
  });
  const txt = await r.text();
  if (!r.ok) throw new Error(txt || `duplication impossible (${r.status})`);
}

/** Importe un échantillon (body brut + `x-filename`) → nom stocké serveur. */
export async function uploadKitSample(kitName: string, file: File): Promise<string> {
  const r = await fetch(`${backendUrl()}/kit/${encodeURIComponent(kitName)}/sample`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'x-filename': file.name,
    },
    body: file,
  });
  const txt = await r.text();
  if (!r.ok) throw new Error(txt || `import impossible (${r.status})`);
  const v = JSON.parse(txt) as { file?: string };
  if (!v.file) throw new Error('réponse serveur invalide');
  return v.file;
}

/** Retire un échantillon d'un kit. */
export async function deleteKitSample(kitName: string, file: string): Promise<void> {
  const r = await fetch(
    `${backendUrl()}/kit/${encodeURIComponent(kitName)}/sample/${encodeURIComponent(file)}`,
    { method: 'DELETE' },
  );
  if (!r.ok) throw new Error(`suppression du sample impossible (${r.status})`);
}

/** URL du fichier audio d'un échantillon (lecture Web Audio). */
export function kitFileUrl(kitName: string, file: string): string {
  return `${backendUrl()}/kit-file/${encodeURIComponent(kitName)}/${encodeURIComponent(file)}`;
}

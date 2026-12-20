/**
 * folders — pistes RÉPERTOIRE (dossiers) : regroupement de pistes MIDI/audio,
 * repli/dépli, ordre d'affichage. Logique pure et testable.
 *
 * Un répertoire est stocké dans le document (champ folders) et chaque piste
 * porte un folderId optionnel. Les enfants d'un répertoire replié ne sont PAS
 * rendus (colonnes des noms ET lanes) : les deux colonnes consomment le même
 * buildDawRows() et restent donc alignées.
 */

export interface ProjectFolder {
  id: string;
  name: string;
  collapsed?: boolean;
}

/** Hauteur d'une ligne répertoire (identique colonne des noms et lanes). */
export const FOLDER_ROW_H = 28;

export interface FolderTrackLike {
  folderId?: string | null;
}

export type DawRow<M, A> =
  | { kind: 'folder'; folder: ProjectFolder; count: number; collapsed: boolean }
  | { kind: 'midi'; track: M }
  | { kind: 'audio'; track: A };

export function makeFolderId(): string {
  return 'fold-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

/** Nombre de répertoire libre : « Répertoire 1 », « Répertoire 2 »… */
export function defaultFolderName(folders: ProjectFolder[]): string {
  const names = new Set(folders.map(f => f.name));
  let n = 1;
  while (names.has('Répertoire ' + n)) n++;
  return 'Répertoire ' + n;
}

export function createFolder(folders: ProjectFolder[]): ProjectFolder {
  return { id: makeFolderId(), name: defaultFolderName(folders), collapsed: false };
}

/** Lecture tolérante du document (ids uniques, noms non vides, collapsed bool). */
export function normalizeFolders(raw: unknown): ProjectFolder[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: ProjectFolder[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const f = item as Partial<ProjectFolder>;
    const id = typeof f.id === 'string' && f.id ? f.id : makeFolderId();
    if (seen.has(id)) continue;
    seen.add(id);
    const name = typeof f.name === 'string' && f.name.trim() ? f.name.trim() : 'Répertoire';
    out.push({ id, name, ...(f.collapsed ? { collapsed: true } : {}) });
  }
  return out;
}

/**
 * Ordre unifié de la timeline :
 *  1. chaque répertoire (dans l'ordre de folders), suivi de ses pistes
 *     (MIDI puis audio, ordre relatif des tableaux) — rien si replié ;
 *  2. les pistes MIDI hors répertoire, puis les pistes audio hors répertoire.
 */
export function buildDawRows<
  M extends FolderTrackLike,
  A extends FolderTrackLike,
>(folders: ProjectFolder[], midi: M[], audio: A[]): DawRow<M, A>[] {
  const known = new Set(folders.map(f => f.id));
  const inFolder = (t: FolderTrackLike, id: string) => t.folderId === id && known.has(id);
  const belongs = (t: FolderTrackLike) => !!t.folderId && known.has(t.folderId);
  const rows: DawRow<M, A>[] = [];
  for (const folder of folders) {
    const kidsM = midi.filter(t => inFolder(t, folder.id));
    const kidsA = audio.filter(t => inFolder(t, folder.id));
    const collapsed = !!folder.collapsed;
    rows.push({ kind: 'folder', folder, count: kidsM.length + kidsA.length, collapsed });
    if (!collapsed) {
      for (const track of kidsM) rows.push({ kind: 'midi', track });
      for (const track of kidsA) rows.push({ kind: 'audio', track });
    }
  }
  for (const track of midi) if (!belongs(track)) rows.push({ kind: 'midi', track });
  for (const track of audio) if (!belongs(track)) rows.push({ kind: 'audio', track });
  return rows;
}

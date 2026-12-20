import { describe, expect, it } from 'vitest';
import { buildDawRows, createFolder, defaultFolderName, normalizeFolders, FOLDER_ROW_H } from './folders';

const midi = [
  { channel: 0, folderId: 'f1' },
  { channel: 2, folderId: null },
  { channel: 3, folderId: 'f2' },
];
const audio = [
  { id: 'a1', folderId: 'f1' },
  { id: 'a2' },
  { id: 'a3', folderId: 'f2' },
];
const folders = [
  { id: 'f1', name: 'Répertoire_MIDI', collapsed: false },
  { id: 'f2', name: 'Répertoire_AUDIO', collapsed: true },
];

describe('folders — pistes répertoire', () => {
  it('noms par défaut uniques et création', () => {
    expect(defaultFolderName([])).toBe('Répertoire 1');
    expect(defaultFolderName([{ id: 'a', name: 'Répertoire 1' }, { id: 'b', name: 'Répertoire 3' }])).toBe('Répertoire 2');
    const f = createFolder([{ id: 'a', name: 'Répertoire 1' }]);
    expect(f.name).toBe('Répertoire 2');
    expect(f.id).toBeTruthy();
    expect(f.collapsed).toBe(false);
  });

  it('normalise un document (ids uniques, noms vides, collapsed)', () => {
    const out = normalizeFolders([
      { id: 'x', name: ' MIDI ', collapsed: true },
      { id: 'x', name: 'doublon' },
      { name: '  ' },
      null,
    ]);
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual({ id: 'x', name: 'MIDI', collapsed: true });
    expect(out[1].name).toBe('Répertoire');
    expect(normalizeFolders('nope')).toEqual([]);
  });

  it('ordonne les répertoires, enfants et pistes hors répertoire', () => {
    const rows = buildDawRows(folders, midi, audio);
    expect(rows.map(r => r.kind === 'folder' ? 'F:' + r.folder.id + ':' + r.count : r.kind[0] + ':' + ('channel' in r.track ? r.track.channel : r.track.id)))
      .toEqual(['F:f1:2', 'm:0', 'a:a1', 'F:f2:2', 'm:2', 'a:a2']);
  });

  it('un répertoire replié masque ses enfants mais reste compté', () => {
    const rows = buildDawRows([{ id: 'f1', name: 'M', collapsed: true }], midi, audio);
    expect(rows[0]).toMatchObject({ kind: 'folder', count: 2, collapsed: true });
    expect(rows.some(r => r.kind === 'midi' && (r.track as { channel: number }).channel === 0)).toBe(false);
    expect(rows.some(r => r.kind === 'audio' && (r.track as { id: string }).id === 'a1')).toBe(false);
    expect(rows.some(r => r.kind === 'midi' && (r.track as { channel: number }).channel === 2)).toBe(true);
  });

  it('folderId orphelin (répertoire supprimé) traité comme hors répertoire', () => {
    const rows = buildDawRows([], [{ channel: 0, folderId: 'disparu' }], []);
    expect(rows).toHaveLength(1);
    expect(rows[0].kind).toBe('midi');
  });

  it('hauteur de ligne répertoire constante', () => {
    expect(FOLDER_ROW_H).toBe(28);
  });
});

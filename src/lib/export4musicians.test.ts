import { describe, expect, it } from 'vitest';
import {
  audioItemId,
  allSelected,
  excludeAudioClips,
  export4FileName,
  exportableTracks,
  midiItemId,
  mutedAudioTrackIds,
  mutedMidiChannels,
  selectAll,
  someSelected,
  toggleItem,
  withMutedChannels,
  type Export4TrackItem,
} from './export4musicians';

const MIDI = [
  { channel: 0, label: 'Lead', mute: false },
  { channel: 2, label: 'Bass', mute: true },
  { channel: 9, label: 'Drums', mute: false, drums: true },
];
const AUDIO = [
  { id: 'a1', name: 'Guitare rythm', mute: false },
  { id: 'a2', name: 'Voix', mute: false },
];

describe('exportableTracks — liste cochable', () => {
  it('liste les pistes MIDI (ordre du projet) puis les pistes audio', () => {
    const items = exportableTracks(MIDI, AUDIO);
    expect(items.map(i => i.id)).toEqual([
      'midi:0', 'midi:2', 'midi:9', 'audio:a1', 'audio:a2',
    ]);
    expect(items[0]).toMatchObject({ kind: 'midi', label: 'Lead', channel: 0, muted: false });
    expect(items[1].muted).toBe(true); // Bass est muette dans le projet
    expect(items[2].drums).toBe(true);
    expect(items[3]).toMatchObject({ kind: 'audio', label: 'Guitare rythm', trackId: 'a1' });
  });

  it('sans piste audio, la liste ne contient que le MIDI', () => {
    expect(exportableTracks(MIDI)).toHaveLength(3);
  });

  it('replie le libellé d’une piste audio sans nom sur « Audio »', () => {
    const items = exportableTracks([], [{ id: 'x', name: '   ' }]);
    expect(items[0].label).toBe('Audio');
  });

  it('les générateurs d’identifiants sont stables et préfixés', () => {
    expect(midiItemId(9)).toBe('midi:9');
    expect(audioItemId('abc')).toBe('audio:abc');
  });
});

describe('sélection', () => {
  const items = exportableTracks(MIDI, AUDIO);

  it('toggleItem ajoute/retire sans muter la sélection d’origine', () => {
    const s0: string[] = [];
    const s1 = toggleItem(s0, 'midi:2');
    expect(s1).toEqual(['midi:2']);
    expect(s0).toEqual([]); // immuable
    expect(toggleItem(s1, 'midi:2')).toEqual([]);
  });

  it('selectAll coche/décoche tout, someSelected et allSelected suivent', () => {
    expect(selectAll(items, true)).toEqual(items.map(i => i.id));
    expect(selectAll(items, false)).toEqual([]);
    expect(allSelected(items, items.map(i => i.id))).toBe(true);
    expect(allSelected(items, ['midi:0'])).toBe(false);
    expect(someSelected(items, ['midi:0'])).toBe(true);
    expect(someSelected(items, [])).toBe(false);
    expect(allSelected([], [])).toBe(false); // liste vide ≠ « tout coché »
  });
});

describe('mutes appliqués au rendu', () => {
  it('sépare les canaux MIDI des pistes audio', () => {
    const selected: Export4TrackItem[] = [
      { id: 'midi:2', kind: 'midi', label: 'Bass', channel: 2 },
      { id: 'audio:a1', kind: 'audio', label: 'Guitare', trackId: 'a1' },
    ];
    expect(mutedMidiChannels(selected)).toEqual([2]);
    expect(mutedAudioTrackIds(selected)).toEqual(['a1']);
  });

  it('withMutedChannels force le mute des canaux visés (copie immuable)', () => {
    const api = [
      { channel: 0, mute: false },
      { channel: 2, mute: false },
      { channel: 9, mute: true },
    ];
    const out = withMutedChannels(api, [2]);
    expect(out).toEqual([
      { channel: 0, mute: false },
      { channel: 2, mute: true },
      { channel: 9, mute: true },
    ]);
    expect(api[1].mute).toBe(false); // original intact
  });

  it('withMutedChannels renvoie le MÊME tableau si aucun canal visé', () => {
    const api = [{ channel: 0, mute: false }];
    expect(withMutedChannels(api, [])).toBe(api);
  });

  it('excludeAudioClips retire les clips des pistes audio cochées', () => {
    const clips = [
      { id: 'c1', trackId: 'a1' },
      { id: 'c2', trackId: 'a2' },
      { id: 'c3', trackId: 'a1' },
    ];
    expect(excludeAudioClips(clips, ['a1']).map(c => c.id)).toEqual(['c2']);
    expect(excludeAudioClips(clips, []).length).toBe(3);
  });
});

describe('export4FileName — nom de fichier', () => {
  it('compose <morceau>_<tempo>_<piste>_LESS.mp3', () => {
    expect(export4FileName('Ma Chanson', 128, 'Bass')).toBe('Ma_Chanson_128_Bass_LESS.mp3');
  });

  it('assainit les caractères invalides et conserve les accents', () => {
    expect(export4FileName('Funk! (v2)', 90, 'Percus bongos')).toBe('Funk_v2_90_Percus_bongos_LESS.mp3');
    expect(export4FileName('Grève', 120, 'Accent')).toBe('Grève_120_Accent_LESS.mp3');
  });

  it('replie sur des valeurs par défaut si vide', () => {
    expect(export4FileName('', 120, '')).toBe('morceau_120_piste_LESS.mp3');
  });
});

import { describe, expect, it } from 'vitest';
import {
  missingOnlyTracks, missingStyleTracks,
  onlyChannelsFromStructure, onlyTrackDefaults, parseOnlyTag,
  parseStyleTag,
  requiredChannels,
  styleTagsFromStructure,
} from './styleTags';

describe('parseStyleTag', () => {
  it('reconnaît les styles et les portées', () => {
    expect(parseStyleTag('REGGAE')).toEqual({ style: 'reggae', scope: 'all' });
    expect(parseStyleTag('Reggae Drums')).toEqual({ style: 'reggae', scope: 'drums' });
    expect(parseStyleTag('REGGAE BASSE')).toEqual({ style: 'reggae', scope: 'bass' });
    expect(parseStyleTag('JAZZ')).toEqual({ style: 'jazz', scope: 'all' });
    expect(parseStyleTag('JAZZ BASS')).toEqual({ style: 'jazz', scope: 'bass' });
    expect(parseStyleTag('SALSA')).toEqual({ style: 'salsa', scope: 'all' });
    expect(parseStyleTag('Salsa drums')).toEqual({ style: 'salsa', scope: 'drums' });
    // Variantes T (ternaire) / B (binaire) : le groove est géré par le
    // moteur, la portée reste la même pour la création des pistes.
    expect(parseStyleTag('REGGAE T')).toEqual({ style: 'reggae', scope: 'all' });
    expect(parseStyleTag('REGGAE DRUMS T')).toEqual({ style: 'reggae', scope: 'drums' });
    expect(parseStyleTag('JAZZ BASSE B')).toEqual({ style: 'jazz', scope: 'bass' });
    expect(parseStyleTag('SALSA B')).toEqual({ style: 'salsa', scope: 'all' });
  });

  it('ignore les autres annotations', () => {
    expect(parseStyleTag('FILL')).toBeNull();
    expect(parseStyleTag('WB')).toBeNull();
    expect(parseStyleTag('')).toBeNull();
    expect(parseStyleTag(null)).toBeNull();
  });

  it('extrait les balises d’une structure', () => {
    const tags = styleTagsFromStructure([
      { mark: 'REGGAE DRUMS' },
      { mark: null },
      { mark: 'JAZZ' },
    ]);
    expect(tags).toEqual([
      { style: 'reggae', scope: 'drums' },
      { style: 'jazz', scope: 'all' },
    ]);
  });
});

describe('requiredChannels / missingStyleTracks', () => {
  it('drums → canal 9 seulement ; basse → canal 2', () => {
    expect(requiredChannels([{ style: 'reggae', scope: 'drums' }])).toEqual([9]);
    expect(requiredChannels([{ style: 'reggae', scope: 'bass' }])).toEqual([2]);
  });

  it('style global → tous les canaux du style', () => {
    expect(requiredChannels([{ style: 'salsa', scope: 'all' }])).toEqual([0, 1, 2, 3, 4, 9]);
  });

  it('ne crée que les pistes manquantes', () => {
    const out = missingStyleTracks(
      [{ style: 'reggae', scope: 'drums' }, { style: 'reggae', scope: 'bass' }],
      [{ channel: 9 }],
    );
    expect(out.map(t => t.channel)).toEqual([2]);
    expect(out[0].label).toBe('Bass');
    expect(out[0].program).toBe(33);
  });

  it('crée la batterie pour <REGGAE DRUMS> quand elle manque', () => {
    const out = missingStyleTracks([{ style: 'reggae', scope: 'drums' }], []);
    expect(out.map(t => t.channel)).toEqual([9]);
    expect(out[0].label).toBe('Drums');
    expect(out[0].program).toBe(1);
  });

  it('ne duplique pas une piste existante', () => {
    const out = missingStyleTracks([{ style: 'jazz', scope: 'all' }], [{ channel: 9 }, { channel: 2 }]);
    expect(out.map(t => t.channel)).toEqual([0, 1, 3, 4]);
  });
});


describe('isolations ONLY — pistes manquantes', () => {
  it('parseOnlyTag cible le bon canal', () => {
    expect(parseOnlyTag('BASS ONLY')).toBe(2);
    expect(parseOnlyTag('ONLY BASSE')).toBe(2);
    expect(parseOnlyTag('NAPPES ONLY')).toBe(3);
    expect(parseOnlyTag('ONLY NAPPES')).toBe(3);
    expect(parseOnlyTag('LEAD ONLY')).toBe(0);
    expect(parseOnlyTag('SKANK ONLY')).toBe(0);
    expect(parseOnlyTag('PERCUS ONLY')).toBe(1);
    expect(parseOnlyTag('ACCENT ONLY')).toBe(4);
    expect(parseOnlyTag('DRUMS ONLY')).toBe(9);
    expect(parseOnlyTag('FILL')).toBeNull();
  });

  it('onlyChannelsFromStructure déduplique les canaux', () => {
    const ch = onlyChannelsFromStructure([
      { mark: 'BASS ONLY' }, { mark: 'ONLY BASS' }, { mark: 'NAPPES ONLY' }, { mark: null },
    ]);
    expect(ch).toEqual([2, 3]);
  });

  it('crée les pistes absentes, non muettes', () => {
    const out = missingOnlyTracks(
      [{ mark: 'BASS ONLY' }, { mark: 'NAPPES ONLY' }, { mark: 'DRUMS ONLY' }],
      [{ channel: 9 }],
    );
    expect(out.map(t => t.channel)).toEqual([2, 3]);
    expect(out[0].label).toBe('Bass');
    expect(out[1].mute).toBe(false);
    expect(onlyTrackDefaults(3).program).toBe(48);
  });
});

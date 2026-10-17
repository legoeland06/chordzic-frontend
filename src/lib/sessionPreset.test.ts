/**
 * Tests des PRESETS DE SESSION : sanitisation des noms, construction depuis la
 * session courante, fusion des pistes (jamais de suppression), badges,
 * presets d'usine, validation du parsing.
 */
import { describe, expect, it } from 'vitest';
import {
  buildSessionPreset,
  entryBadges,
  FACTORY_PRESETS,
  mergePresetTracks,
  parseSessionPreset,
  presetBadges,
  presetTrackDoc,
  presetTrackFromDoc,
  PRESET_TYPE,
  sanitizePresetName,
  type SessionPresetState,
} from './sessionPreset';
import { createTrack } from './audioEngine';
import { EMPTY_REGGAE_VARS } from './reggaeVars';

const state = (over: Partial<SessionPresetState> = {}): SessionPresetState => ({
  pattern: 'reggae',
  groove: 'binaire',
  walkingBass: true,
  sig: '4/4',
  use432: false,
  volume: 127,
  reggaeVars: { ...EMPTY_REGGAE_VARS },
  tracks: [
    createTrack(0, { label: 'Lead', program: 27, volume: 55 }),
    createTrack(9, { label: 'Drums', program: 1, volume: 90, kit: 'ZicKit' }),
  ],
  ...over,
});

describe('sanitizePresetName', () => {
  it('équivaut à la logique serveur (presets.rs)', () => {
    expect(sanitizePresetName('Reggae Cool')).toBe('Reggae_Cool');
    expect(sanitizePresetName('Jazz Trio!')).toBe('Jazz_Trio');
    expect(sanitizePresetName('  preset  ')).toBe('preset');
    expect(sanitizePresetName('???')).toBe('preset');
    expect(sanitizePresetName('a___b')).toBe('a_b');
    expect(sanitizePresetName('Démo 1')).toBe(sanitizePresetName('Démo_1'));
  });
});

describe('buildSessionPreset', () => {
  it('capture pattern, groove, walking, signature, volume, variabilité, kits', () => {
    const p = buildSessionPreset(state(), { name: 'Reggae Cool' });
    expect(p.type).toBe(PRESET_TYPE);
    expect(p.name).toBe('Reggae Cool');
    expect(p.pattern).toBe('reggae');
    expect(p.groove).toBe('binaire');
    expect(p.walkingBass).toBe(true);
    expect(p.sig).toBe('4/4');
    expect(p.volume).toBe(127);
    expect(p.reggaeVars).toEqual(EMPTY_REGGAE_VARS);
    // Pistes sérialisées en snake_case + kit conservé
    expect(p.tracks?.map(t => t.channel)).toEqual([0, 9]);
    expect(p.tracks?.[1].kit).toBe('ZicKit');
    expect(p.tracks?.[1].drums).toBe(false);
  });

  it('recopie la variabilité reggae (le bornage est fait par le CATALOGUE à l’application)', () => {
    // Depuis le 24/09/2026 le catalogue (libellés, bornes, défauts) vient du
    // MOTEUR : le bornage est assuré par `clampReggaeVars` avec le catalogue
    // reçu (cf. reggaeVars.test.ts) — le preset applique les valeurs telles
    // quelles.
    const p = buildSessionPreset(state({
      reggaeVars: { ...EMPTY_REGGAE_VARS, fill_rate: 80 },
    }));
    expect(p.reggaeVars?.fill_rate).toBe(80);
  });

  it('round-trip : parse(build(x)) rend le même document', () => {
    const p = buildSessionPreset(state(), { name: 'Test' });
    const back = parseSessionPreset(JSON.parse(JSON.stringify(p)));
    expect(back).not.toBeNull();
    expect(back?.name).toBe('Test');
    expect(back?.tracks?.length).toBe(2);
  });
});

describe('parseSessionPreset', () => {
  it('refuse un document étranger ou vide', () => {
    expect(parseSessionPreset(null)).toBeNull();
    expect(parseSessionPreset('texte')).toBeNull();
    expect(parseSessionPreset({ type: 'chordJAVA-grille', version: 3 })).toBeNull();
    // Un preset sans pistes NI pattern/groove n'est pas exploitable
    expect(parseSessionPreset({ type: PRESET_TYPE, version: 1, name: 'X' })).toBeNull();
    expect(parseSessionPreset({ type: PRESET_TYPE, version: 1, name: 'X', pattern: 'rock' })).not.toBeNull();
  });
});

describe('mergePresetTracks', () => {
  it('met à jour les pistes présentes sans toucher aux autres', () => {
    const current = [
      createTrack(0, { label: 'Lead', program: 51, volume: 60 }),
      createTrack(3, { label: 'Nappes', program: 48, volume: 60 }),
      createTrack(9, { label: 'Drums', program: 1, volume: 90, kit: 'ZicKit' }),
    ];
    const merged = mergePresetTracks(current, [
      { channel: 0, program: 27, volume: 55, label: 'Lead' },
      { channel: 9, program: 1, volume: 80, kit: null },
    ]);
    expect(merged.map(t => t.channel)).toEqual([0, 3, 9]);
    expect(merged[0].program).toBe(27);
    expect(merged[0].volume).toBe(55);
    // Nappes conservée telle quelle (absente du preset → jamais supprimée)
    expect(merged[1].program).toBe(48);
    expect(merged[1].label).toBe('Nappes');
    // Kit du preset appliqué (null = pas de kit perso)
    expect(merged[2].kit).toBeNull();
  });

  it('ajoute les pistes du preset absentes du projet (kit + drums + banque)', () => {
    const merged = mergePresetTracks([createTrack(0)], [
      { channel: 1, label: 'Percus', program: 0, volume: 80, drums: true, kit: 'LegoelandKit', bank_msb: 128 },
    ]);
    expect(merged.map(t => t.channel)).toEqual([0, 1]);
    expect(merged[1].drums).toBe(true);
    expect(merged[1].kit).toBe('LegoelandKit');
    expect(merged[1].bankMsb).toBe(128);
    expect(merged[1].label).toBe('Percus');
  });

  it('ne modifie rien quand le preset n’a pas de pistes', () => {
    const current = [createTrack(0, { program: 51 })];
    expect(mergePresetTracks(current, [])).toEqual(current);
  });
});

describe('presetTrackDoc / presetTrackFromDoc', () => {
  it('sont symétriques (config → doc → config)', () => {
    const cfg = createTrack(9, { label: 'Drums', program: 1, volume: 88, kit: 'ZicKit', drums: true, bankMsb: 128 });
    const back = presetTrackFromDoc(presetTrackDoc(cfg));
    expect(back.channel).toBe(9);
    expect(back.program).toBe(1);
    expect(back.volume).toBe(88);
    expect(back.kit).toBe('ZicKit');
    expect(back.drums).toBe(true);
    expect(back.bankMsb).toBe(128);
  });
});

describe('badges', () => {
  it('décrit un preset complet', () => {
    const p = buildSessionPreset(state(), { name: 'Reggae Cool' });
    const badges = presetBadges(p);
    expect(badges).toContain('🥁 reggae');
    expect(badges).toContain('♫ binaire');
    expect(badges).toContain('🎸 walking');
    expect(badges).toContain('2 pistes');
    expect(badges).toContain('🥁 ZicKit');
  });

  it('décrit une entrée légère de la liste serveur', () => {
    const b = entryBadges({ file: 'a.json', name: 'A', pattern: 'jazz', groove: 'ternaire', tracks: 6, kits: ['ZicKit'] });
    expect(b).toEqual(['🥁 jazz', '♪ ternaire', '6 pistes', '🥁 ZicKit']);
  });
});

describe('FACTORY_PRESETS', () => {
  it('contient Reggae Cool, Jazz Trio, Salsa et Rock — valides et avec pistes', () => {
    expect(FACTORY_PRESETS.map(p => p.name)).toEqual(['Reggae Cool', 'Jazz Trio', 'Salsa', 'Rock']);
    for (const p of FACTORY_PRESETS) {
      expect(p.factory).toBe(true);
      expect(parseSessionPreset(p)).not.toBeNull();
      expect(p.tracks?.length).toBeGreaterThan(0);
      expect(p.pattern).toBeTruthy();
      expect(p.groove).toBeTruthy();
    }
    // Jazz Trio = pattern jazz + walking
    const jazz = FACTORY_PRESETS.find(p => p.name === 'Jazz Trio');
    expect(jazz?.pattern).toBe('jazz');
    expect(jazz?.walkingBass).toBe(true);
  });

  it('n’impose aucun kit perso (aucune dépendance à un kit serveur)', () => {
    for (const p of FACTORY_PRESETS) {
      for (const t of p.tracks ?? []) expect(t.kit ?? null).toBeNull();
    }
  });

  it('REGRESSION (20/09/2026) : Reggae Cool = walking OFF + piste PERCUS présente', () => {
    const reggae = FACTORY_PRESETS.find(p => p.name === 'Reggae Cool')!;
    // Demande d'Eric : le reggae tient sur la basse « drop », pas sur le walking.
    expect(reggae.walkingBass).toBe(false);
    // …et la percussion fait partie du preset (canal 1, kit drums, non muette).
    const percus = (reggae.tracks ?? []).find(t => t.channel === 1);
    expect(percus).toBeDefined();
    expect(percus?.label).toBe('Percus');
    expect(percus?.drums).toBe(true);
    expect(percus?.mute).toBe(false);
  });

  it('Reggae Cool est appliqué SANS perdre la Percus sur un projet qui ne l’a pas', () => {
    const projetSansPercus = [
      { channel: 0, label: 'Lead', program: 51, volume: 60, mute: false, drums: false, solo: false, fx: {} },
      { channel: 2, label: 'Bass', program: 33, volume: 70, mute: false, drums: false, solo: false, fx: {} },
    ] as never;
    const reggae = FACTORY_PRESETS.find(p => p.name === 'Reggae Cool')!;
    const apres = mergePresetTracks(projetSansPercus, reggae.tracks ?? []);
    const ajoutee = apres.find((t: { channel: number }) => t.channel === 1);
    expect(ajoutee).toBeDefined();
    expect((ajoutee as { drums?: boolean }).drums).toBe(true);
  });
});

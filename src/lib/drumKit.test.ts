/**
 * Tests du modèle de kit de batterie perso (drumKit.ts).
 */
import { describe, expect, it } from 'vitest';
import {
  CHOKE_GROUPS,
  DEFAULT_PAD,
  KIT_ALLOWED_EXTS,
  KIT_PAD_GROUPS,
  defaultChokeGroup,
  extOf,
  isEmptyKit,
  isAllowedAudio,
  kitPadNotes,
  kitSummary,
  parseKit,
  parseSample,
  playbackRateFor,
  sampleForNote,
  updateSample,
  velocityGain,
  withSample,
  withoutSample,
  type DrumKit,
} from './drumKit';

describe('drumKit — extensions & accordage', () => {
  it('extOf extrait l’extension en minuscules', () => {
    expect(extOf('Kick.WAV')).toBe('wav');
    expect(extOf('cloche.flac')).toBe('flac');
    expect(extOf('sans_extension')).toBe('');
  });

  it('accepte wav/mp3/ogg/flac/m4a/aiff, refuse le reste', () => {
    for (const ext of KIT_ALLOWED_EXTS) expect(isAllowedAudio(`x.${ext}`)).toBe(true);
    expect(isAllowedAudio('x.exe')).toBe(false);
    expect(isAllowedAudio('x.txt')).toBe(false);
    expect(isAllowedAudio('x')).toBe(false);
  });

  it('playbackRateFor : 0 → 1, ±12 demi-tons → ×2 / ÷2', () => {
    expect(playbackRateFor(0)).toBe(1);
    expect(playbackRateFor(12)).toBeCloseTo(2, 6);
    expect(playbackRateFor(-12)).toBeCloseTo(0.5, 6);
  });

  it('groupes de choke par défaut (charley / ride / cymbales)', () => {
    expect(defaultChokeGroup(42)).toBe('hh');
    expect(defaultChokeGroup(46)).toBe('hh');
    expect(defaultChokeGroup(44)).toBe('hh');
    // ⚠️ Les toms 43/45 ne sont PAS dans le groupe charley (sinon coupés à tort).
    expect(defaultChokeGroup(43)).toBeNull();
    expect(defaultChokeGroup(45)).toBeNull();
    expect(defaultChokeGroup(51)).toBe('ride');
    expect(defaultChokeGroup(49)).toBe('cym');
    expect(defaultChokeGroup(36)).toBeNull();
  });
});

describe('drumKit — parseSample', () => {
  it('applique les défauts et le choke par défaut', () => {
    const s = parseSample({ note: 42, file: 'smp_1_2.wav' })!;
    expect(s.gain).toBe(1);
    expect(s.pan).toBe(0);
    expect(s.tune).toBe(0);
    expect(s.loop).toBe(false);
    expect(s.choke).toBe('hh'); // charley → choke par défaut
  });

  it('borne gain/pan/tune et garde un choke explicite', () => {
    const s = parseSample({ note: 36, file: 'k.wav', gain: 9, pan: -5, tune: 99, choke: 'cuivre' })!;
    expect(s.gain).toBe(2);
    expect(s.pan).toBe(-1);
    expect(s.tune).toBe(24);
    expect(s.choke).toBe('cuivre');
  });

  it('choke: "" → null explicite (pas de choke)', () => {
    expect(parseSample({ note: 42, file: 'a.wav', choke: '' })!.choke).toBeNull();
  });

  it('réglages avancés : défauts + bornes (velSens, startMs, reverse)', () => {
    const def = parseSample({ note: 36, file: 'k.wav' })!;
    expect(def.velSens).toBe(1);
    expect(def.startMs).toBe(0);
    expect(def.reverse).toBe(false);
    const p = parseSample({ note: 36, file: 'k.wav', velSens: 5, startMs: -20, reverse: true })!;
    expect(p.velSens).toBe(1);   // borné
    expect(p.startMs).toBe(0);   // borné
    expect(p.reverse).toBe(true);
  });

  it('velocityGain : sensibilité 0 = plein niveau, 1 = proportionnel', () => {
    expect(velocityGain(0.25, 0)).toBe(1);
    expect(velocityGain(1, 0)).toBe(1);
    expect(velocityGain(0.25, 1)).toBeCloseTo(0.25, 6);
    expect(velocityGain(0.5, 0.5)).toBeCloseTo(0.75, 6);
    expect(velocityGain(2, 1)).toBe(1); // borné
  });

  it('CHOKE_GROUPS propose « aucun » + les familles', () => {
    expect(CHOKE_GROUPS[0].value).toBe('');
    expect(CHOKE_GROUPS.map(g => g.value)).toContain('hh');
  });

  it('migre le choke « hh » hérité sur les toms 43/45 (ancien défaut trop large)', () => {
    expect(parseSample({ note: 43, file: 'a.wav', choke: 'hh' })!.choke).toBeNull();
    expect(parseSample({ note: 45, file: 'a.wav', choke: 'hh' })!.choke).toBeNull();
    expect(parseSample({ note: 43, file: 'a.wav' })!.choke).toBeNull(); // défaut = aucun
    expect(parseSample({ note: 42, file: 'a.wav' })!.choke).toBe('hh'); // le charley reste
  });

  it('rejette les entrées invalides', () => {
    expect(parseSample(null)).toBeNull();
    expect(parseSample('x')).toBeNull();
    expect(parseSample({ note: 36 })).toBeNull();            // fichier manquant
    expect(parseSample({ file: 'a.wav' })).toBeNull();        // note manquante
    expect(parseSample({ note: 200, file: 'a.wav' })).toBeNull(); // hors 0..127
  });
});

describe('drumKit — parseKit', () => {
  it('normalise, déduplique par note et trie', () => {
    const kit = parseKit({
      name: 'Mon Kit',
      samples: [
        { note: 38, file: 's.wav' },
        { note: 36, file: 'k.wav' },
        { note: 36, file: 'k2.wav' }, // doublon → ignoré
        { note: 'x', file: 'bad.wav' },
      ],
    });
    expect(kit.name).toBe('Mon Kit');
    expect(kit.samples.map(s => s.note)).toEqual([36, 38]);
    expect(kit.samples[0].file).toBe('k.wav');
  });

  it('tolère un JSON vide / inattendu', () => {
    expect(parseKit(null, 'Fallback')).toEqual({ name: 'Fallback', samples: [] });
    expect(parseKit({}, 'Fallback').name).toBe('Fallback');
    expect(parseKit({ name: '  ', samples: 'nope' }, 'Fallback').name).toBe('Fallback');
  });
});

describe('drumKit — édition immuable', () => {
  const base: DrumKit = {
    name: 'K',
    samples: [
      { note: 36, file: 'k.wav', ...DEFAULT_PAD },
      { note: 38, file: 's.wav', ...DEFAULT_PAD },
    ],
  };

  it('withSample ajoute et maintient le tri, sans muter la source', () => {
    const next = withSample(base, { note: 42, file: 'hh.wav', ...DEFAULT_PAD, choke: 'hh' });
    expect(next.samples.map(s => s.note)).toEqual([36, 38, 42]);
    expect(base.samples).toHaveLength(2);
  });

  it('withSample remplace le pad existant de la même note', () => {
    const next = withSample(base, { note: 36, file: 'k2.wav', ...DEFAULT_PAD });
    expect(next.samples.filter(s => s.note === 36)).toHaveLength(1);
    expect(sampleForNote(next, 36)!.file).toBe('k2.wav');
  });

  it('updateSample patche partiellement, sans effet si absent', () => {
    const next = updateSample(base, 38, { gain: 1.5, pan: -0.3 });
    expect(sampleForNote(next, 38)).toMatchObject({ gain: 1.5, pan: -0.3, file: 's.wav' });
    expect(updateSample(base, 99, { gain: 0.2 }).samples).toHaveLength(2);
  });

  it('withoutSample retire le pad', () => {
    expect(withoutSample(base, 36).samples.map(s => s.note)).toEqual([38]);
  });

  it('kitSummary / isEmptyKit', () => {
    expect(kitSummary(base)).toBe('2 pads');
    expect(kitSummary({ name: 'V', samples: [] })).toBe('aucun pad');
    expect(isEmptyKit({ name: 'V', samples: [] })).toBe(true);
    expect(isEmptyKit(base)).toBe(false);
  });
});

describe('drumKit — COUVERTURE des pads (bug « assignations MIDI fausses »)', () => {
  /** Notes réellement émises par le générateur (relevé empirique via
   *  POST /render-notes, tous styles + fills/breaks) :
   *   - canal 9 (batterie) : rock/pop/bossa 36-38-42, reggae 36-37-38-42-44-46-49-52-53-55,
   *     jazz 36-38-40-43-44-46-47-49-51-59, fills (toms 45-47-48-50, crash 57),
   *     breaks (49/57 + toms + 38) ;
   *   - canal 1 (Percus) : 56, 58, 60, 61, 62, 63, 64, 69 (+70,75,76,77 selon variantes).
   *  Chaque note DOIT avoir un pad assignable dans l'éditeur. */
  const NOTES_GENEREES = [
    36, 37, 38, 40, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 55, 57, 59,
    56, 58, 60, 61, 62, 63, 64, 69, 70, 75, 76, 77,
  ];

  it('chaque note émise par l’arrangement a un pad dans l’éditeur', () => {
    const pads = kitPadNotes();
    const manquants = NOTES_GENEREES.filter(n => !pads.includes(n));
    expect(manquants).toEqual([]);
  });

  it('les pads sont uniques et triés, et couvrent les groupes GM', () => {
    const pads = kitPadNotes();
    expect(new Set(pads).size).toBe(pads.length);
    expect([...pads].sort((a, b) => a - b)).toEqual(pads);
    // Les familles attendues sont présentes.
    expect(KIT_PAD_GROUPS.map(g => g.label)).toEqual([
      'Grosse caisse', 'Caisse claire', 'Charley', 'Cymbales', 'Toms', 'Percussions',
    ]);
    // Ride 2 (59, utilisé par le JAZZ) et Vibraslap/Cabasa (58/69, percus) présents.
    expect(pads).toContain(59);
    expect(pads).toContain(58);
    expect(pads).toContain(69);
  });
});

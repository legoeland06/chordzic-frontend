/**
 * Tests de la sérialisation des projets (format v3) — grilleDoc.ts.
 * Couvre : sanitisation des noms (équivalence serveur), document complet
 * (volume + locators inclus), round-trip JSON, autosave, planification de
 * la migration (collisions jamais perdues), conversion legacy → v3.
 */
import { describe, expect, it } from 'vitest';
import {
  buildGrilleDoc,
  parseAutosave,
  parseImportedGrille,
  planMigration,
  legacyToV3,
  sanitizeGrilleName,
  fileNameOf,
  isLightEntry,
  GrilleState,
} from './grilleDoc';

const baseState: GrilleState = {
  input: '1:Fm9 1:Cm9',
  tempo: 120,
  sig: '4/4',
  tracks: [
    { channel: 0, program: 51, volume: 60, mute: false, label: 'Lead', drums: false, bankMsb: 0, bankLsb: 0, fx: { reverb: 0, chorus: 0, delay: 0, drive: 0 } },
    { channel: 2, program: 33, volume: 70, mute: false, label: 'Bass', drums: false },
  ],
  pattern: 'rock',
  groove: 'ternaire',
  use432: false,
  loopOn: true,
  walkingBass: false,
  sampleLoop: { enabled: false, sample: '', volume: 70, offsetMs: 0 },
  projectName: 'Demo',
  volume: 100,
  locL: 8,
  locR: 16,
  pianoNotes: {},
  audioTracks: [],
};

describe('sanitizeGrilleName', () => {
  it('espaces et ponctuation → underscores (comme le serveur)', () => {
    expect(sanitizeGrilleName('Autumn Leaves')).toBe('Autumn_Leaves');
    expect(sanitizeGrilleName('Grille: Test!')).toBe('Grille_Test');
  });

  it('conserve les caractères unicode alphanumériques', () => {
    expect(sanitizeGrilleName('Beauté de grille')).toBe('Beauté_de_grille');
  });

  it('réduit les suites de _ et retire les bords', () => {
    expect(sanitizeGrilleName('  grille  ')).toBe('grille');
    expect(sanitizeGrilleName('a___b')).toBe('a_b');
  });

  it('repli « grille » si le nom ne contient rien d’utilisable', () => {
    expect(sanitizeGrilleName('???')).toBe('grille');
    expect(sanitizeGrilleName('')).toBe('grille');
  });

  it('deux noms qui donnent le même fichier sont détectés', () => {
    // « Démo 1 » et « Démo_1 » → même fichier sanitisé
    expect(sanitizeGrilleName('Démo 1')).toBe(sanitizeGrilleName('Démo_1'));
  });
});

describe('buildGrilleDoc', () => {
  it('inclut volume, locators et projectName (persistance complète)', () => {
    const doc = buildGrilleDoc(baseState);
    expect(doc.volume).toBe(100);
    expect(doc.locL).toBe(8);
    expect(doc.locR).toBe(16);
    expect(doc.projectName).toBe('Demo');
  });

  it('mappe les pistes au format serveur (bank_msb/bank_lsb/fx)', () => {
    const doc = buildGrilleDoc(baseState);
    expect(doc.tracks?.[0]).toMatchObject({
      channel: 0, program: 51, volume: 60, mute: false, label: 'Lead', drums: false,
      bank_msb: 0, bank_lsb: 0,
    });
    expect(doc.tracks?.[1]).toMatchObject({ channel: 2, drums: false, bank_msb: 0 });
  });

  it('persiste la TRANSPOSITION GLOBALE de piste (défaut 0, round-trip)', () => {
    const state: GrilleState = {
      ...baseState,
      tracks: [{ ...baseState.tracks[0], transpose: 12 }, baseState.tracks[1]],
    };
    const doc = buildGrilleDoc(state);
    expect(doc.tracks?.[0].transpose).toBe(12);
    expect(doc.tracks?.[1].transpose).toBe(0); // défaut quand absent
    const back = parseAutosave(JSON.stringify(doc));
    expect(back?.tracks?.[0].transpose).toBe(12);
  });

  it('n’inclut pianoNotes que s’il y a des notes', () => {
    expect(buildGrilleDoc(baseState).pianoNotes).toBeUndefined();
    const withNotes = buildGrilleDoc({ ...baseState, pianoNotes: { 0: [{ id: 'a', startTime: 0, pitch: 60, duration: 1, velocity: 100 }] } });
    expect(withNotes.pianoNotes?.[0]).toHaveLength(1);
  });

  it('round-trip JSON → parseAutosave : toutes les valeurs survivent', () => {
    const state: GrilleState = {
      ...baseState,
      input: '', // projet Navig (grille vide autorisée)
      pianoNotes: { 0: [{ id: 'a', startTime: 0, pitch: 60, duration: 1, velocity: 100 }] },
      use432: true,
      walkingBass: true,
      groove: 'binaire',
      sampleLoop: { enabled: true, sample: 'loop.wav', volume: 55, offsetMs: 120 },
    };
    const json = JSON.stringify(buildGrilleDoc(state, { savedAt: '2026-08-23T00:00:00Z' }));
    const doc = parseAutosave(json);
    expect(doc).not.toBeNull();
    expect(doc!.input).toBe('');
    expect(doc!.tempo).toBe(120);
    expect(doc!.use432Hz).toBe(true);
    expect(doc!.walkingBass).toBe(true);
    expect(doc!.groove).toBe('binaire');
    expect(doc!.volume).toBe(100);
    expect(doc!.locL).toBe(8);
    expect(doc!.locR).toBe(16);
    expect(doc!.projectName).toBe('Demo');
    expect(doc!.sampleLoop).toEqual({ enabled: true, sample: 'loop.wav', volume: 55, offsetMs: 120 });
    expect(doc!.pianoNotes?.[0]).toHaveLength(1);
  });
});

describe('parseAutosave', () => {
  it('null si rien, JSON corrompu ou mauvais type', () => {
    expect(parseAutosave(null)).toBeNull();
    expect(parseAutosave('')).toBeNull();
    expect(parseAutosave('{pas du json')).toBeNull();
    expect(parseAutosave(JSON.stringify({ type: 'autre-chose' }))).toBeNull();
  });

  it('accepte un document v3 avec grille vide (projet Navig)', () => {
    const doc = parseAutosave(JSON.stringify({ type: 'chordJAVA-grille', version: 3, input: '', tempo: 90, sig: '4/4' }));
    expect(doc?.input).toBe('');
  });
});

describe('parseImportedGrille (export/import JSON)', () => {
  it('accepte un document v3 complet', () => {
    const doc = parseImportedGrille(JSON.stringify({ type: 'chordJAVA-grille', version: 3, input: '1:Cmaj7', tempo: 120, sig: '4/4' }));
    expect(doc?.input).toBe('1:Cmaj7');
  });

  it('accepte un projet Navig (grille vide + notes)', () => {
    const doc = parseImportedGrille(JSON.stringify({
      type: 'chordJAVA-grille', version: 3, input: '', tempo: 90, sig: '4/4',
      pianoNotes: { 0: [{ id: 'a', startTime: 0, pitch: 60, duration: 1, velocity: 100 }] },
    }));
    expect(doc?.pianoNotes?.[0]).toHaveLength(1);
  });

  it('PRÉSERVE les pistes audio (round-trip export → import)', () => {
    const doc = parseImportedGrille(JSON.stringify({
      type: 'chordJAVA-grille', version: 3, input: '1:C', tempo: 120, sig: '4/4',
      audioTracks: [{
        id: 'a1', name: 'Audio 1', volume: 80, mute: false, pan: -0.4,
        clips: [{ id: 'c1', file: 'audio_1.wav', startBeat: 4, srcStartSec: 0, srcEndSec: 5 }],
      }],
    }));
    expect(doc?.audioTracks).toHaveLength(1);
    expect(doc?.audioTracks?.[0]).toMatchObject({ id: 'a1', pan: -0.4 });
    expect(doc?.audioTracks?.[0].clips[0].file).toBe('audio_1.wav');
  });

  it('accepte un projet 100 % AUDIO (grille vide, aucune note, pistes audio)', () => {
    const doc = parseImportedGrille(JSON.stringify({
      type: 'chordJAVA-grille', version: 3, input: '', tempo: 100, sig: '4/4',
      audioTracks: [{ id: 'a1', name: 'Audio', volume: 100, mute: false, clips: [{ id: 'c1', file: 'audio_2.wav', startBeat: 0, srcStartSec: 0, srcEndSec: 3 }] }],
    }));
    expect(doc?.audioTracks).toHaveLength(1);
    // Sans clips ni notes ni input → toujours rejeté
    expect(parseImportedGrille(JSON.stringify({
      type: 'chordJAVA-grille', version: 3, input: '', pianoNotes: {}, audioTracks: [],
    }))).toBeNull();
  });

  it('rejette : JSON invalide, mauvais type, ni grille ni notes', () => {
    expect(parseImportedGrille('{pas du json')).toBeNull();
    expect(parseImportedGrille(JSON.stringify({ type: 'autre', input: '1:C' }))).toBeNull();
    expect(parseImportedGrille(JSON.stringify({ type: 'chordJAVA-grille', input: '', pianoNotes: {} }))).toBeNull();
  });
});


  const remote = new Set(['Autumn_Leaves.json', 'Demo.json']);

describe('planMigration', () => {

  it('collision sur nom SANITISÉ → grille conservée en local (pas migrée)', () => {
    const local = [
      { name: 'Autumn Leaves', input: '1:Cm7' }, // → Autumn_Leaves.json : collision
      { name: 'Nouvelle', input: '1:F' },        // → Nouvelle.json : à migrer
    ];
    const { toMigrate, collisions } = planMigration(local, remote);
    expect(collisions).toHaveLength(1);
    expect(collisions[0].name).toBe('Autumn Leaves');
    expect(toMigrate).toHaveLength(1);
    expect(toMigrate[0].name).toBe('Nouvelle');
  });

  it('entrées sans nom ignorées', () => {
    const { toMigrate, collisions } = planMigration([{ input: 'x' } as never], remote);
    expect(toMigrate).toHaveLength(0);
    expect(collisions).toHaveLength(0);
  });

  it('purge possible uniquement si TOUT a été migré (aucune collision)', () => {
    const { collisions } = planMigration([{ name: 'Fresh' }], remote);
    expect(collisions).toHaveLength(0);
  });
});

describe('legacyToV3', () => {
  it('convertit drums/bass/arpeggios/nappes/instrument en pistes v3', () => {
    const doc = legacyToV3({
      type: 'chordJAVA-grille', version: 3,
      input: '1:C', tempo: 120, sig: '4/4',
      drums: false, bass: true, arpeggios: true, nappes: false, instrument: 25,
    } as never);
    const byChannel = new Map(doc.tracks?.map(t => [t.channel, t]));
    expect(byChannel.get(9)).toMatchObject({ program: 1, mute: true });  // drums off → muted
    expect(byChannel.get(2)).toMatchObject({ program: 33, mute: false }); // bass on
    expect(byChannel.get(0)).toMatchObject({ program: 25, mute: false }); // instrument écrase le lead
    expect(byChannel.get(3)).toMatchObject({ program: 48, mute: true });  // nappes off
  });

  it('garde les tracks existants (déjà v3)', () => {
    const doc = legacyToV3({
      type: 'chordJAVA-grille', version: 3,
      input: '1:C', tempo: 120, sig: '4/4',
      tracks: [{ channel: 7, program: 80 }],
      drums: false,
    } as never);
    expect(doc.tracks).toHaveLength(1);
    expect(doc.tracks![0].channel).toBe(7);
  });
});

describe('fileNameOf', () => {
  it('retire l’extension .json', () => {
    expect(fileNameOf({ file: 'Demo.json', name: 'Demo' })).toBe('Demo');
    expect(fileNameOf({ name: 'x' })).toBe('');
  });
});

describe('isLightEntry — entrée de la liste LÉGÈRE du serveur', () => {
  it('vrai pour une entrée de la liste (métadonnées + inputPreview seulement)', () => {
    expect(isLightEntry({ name: 'Demo', file: 'Demo.json', inputPreview: 'Cm7 F…' })).toBe(true);
  });

  it('faux pour une entrée COMPLÈTE (pianoNotes ou tracks présents)', () => {
    expect(isLightEntry({ name: 'Demo', file: 'Demo.json', tracks: [{ channel: 0 }] })).toBe(false);
    expect(isLightEntry({ name: 'Demo', file: 'Demo.json', pianoNotes: { 0: [] } })).toBe(false);
  });

  it('⚠️ l’inputPreview n’est PAS un input complet — un champ input seul reste léger', () => {
    // Régression « Load charge … dans le champ texte » : même si une entrée
    // légère exposait un champ input (ancien serveur), elle doit être
    // détectée comme légère → le document complet est chargé.
    expect(isLightEntry({ name: 'Demo', file: 'Demo.json', input: 'Cm7 F G…' })).toBe(true);
  });
});

describe('audioTracks — champ v3 (pistes audio)', () => {
  it('n’inclut audioTracks que s’il y a des pistes', () => {
    expect(buildGrilleDoc(baseState).audioTracks).toBeUndefined();
    const withAudio = buildGrilleDoc({
      ...baseState,
      audioTracks: [{ id: 'a1', name: 'Prise 1', volume: 80, mute: false, clips: [{ id: 'c1', file: 'audio_1.wav', startBeat: 4, srcStartSec: 0, srcEndSec: 5 }] }],
    });
    expect(withAudio.audioTracks).toHaveLength(1);
    expect(withAudio.audioTracks?.[0].clips[0].file).toBe('audio_1.wav');
  });

  it('survit au round-trip JSON (autosave/load)', () => {
    const state: GrilleState = {
      ...baseState,
      audioTracks: [{ id: 'a1', name: 'Prise 1', volume: 66, mute: true, clips: [{ id: 'c1', file: 'audio_1.wav', startBeat: 8, srcStartSec: 0, srcEndSec: 12.5 }] }],
    };
    const doc = parseAutosave(JSON.stringify(buildGrilleDoc(state)));
    expect(doc?.audioTracks).toEqual(state.audioTracks);
  });
});


describe('tempo décimal — document v3', () => {
  it('tempo 172.65 conservé au round-trip JSON', () => {
    const json = JSON.stringify(buildGrilleDoc({ ...baseState, tempo: 172.65 }, { savedAt: '2026-12-20T00:00:00Z' }));
    const doc = parseAutosave(json);
    expect(doc).not.toBeNull();
    expect(doc!.tempo).toBe(172.65);
  });
});


describe('répertoires (folders) — persistance v3', () => {
  it('buildGrilleDoc conserve folders et folderId des pistes MIDI', () => {
    const doc = buildGrilleDoc({
      ...baseState,
      folders: [{ id: 'f1', name: 'Répertoire_MIDI' }, { id: 'f2', name: 'Replié', collapsed: true }],
      tracks: [
        { ...baseState.tracks[0], folderId: 'f1' },
        { ...baseState.tracks[1], folderId: null },
      ],
    });
    expect(doc.folders).toEqual([
      { id: 'f1', name: 'Répertoire_MIDI' },
      { id: 'f2', name: 'Replié', collapsed: true },
    ]);
    expect(doc.tracks?.[0].folderId).toBe('f1');
    expect(doc.tracks?.[1].folderId).toBeUndefined();
  });
});

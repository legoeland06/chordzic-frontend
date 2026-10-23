/**
 * Tests du moteur audio — pré-écoute GraphChord (playChordLoop).
 *
 * Le mode serveur (défaut) envoie POST /play : on vérifie le payload sans
 * toucher au réseau (fetch mocké).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioEngine } from './audioEngine';
import { parseChord } from '../types/chord';
import { EMPTY_REGGAE_VARS } from './reggaeVars';

describe('AudioEngine.playChordLoop — pré-écoute GraphChord', () => {
  const fetchMock = vi.fn();

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('envoie 4 MESURES du même accord (4 × 4 temps) en boucle (loop_enabled)', async () => {
    fetchMock.mockResolvedValue({ ok: true } as Response);
    vi.stubGlobal('fetch', fetchMock);

    const engine = new AudioEngine();
    await engine.playChordLoop(parseChord('Cm7'));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/play');
    const body = JSON.parse(String(init.body));
    expect(body.loop_enabled).toBe(true);
    // 4 mesures identiques de 4 temps — le générateur-hôte varie sur 4 mesures
    expect(body.seq).toHaveLength(4);
    for (const ev of body.seq) {
      expect(ev.beats).toBe(4.0);
      expect(Array.isArray(ev.notes)).toBe(true);
      expect(ev.notes.length).toBeGreaterThan(0);
    }
    expect(new Set(body.seq.map((ev: { notes: string[] }) => JSON.stringify(ev.notes))).size).toBe(1);
    // Contexte de style complet envoyé (pistes, groove, walking, sig)
    expect(body.tempo).toBe(120);
    expect(body.groove).toBe('ternaire');
    expect(body.tracks.length).toBeGreaterThan(0);
  });

  it('measures=2 (Tonnetz) : SEULEMENT 2 mesures en boucle', async () => {
    fetchMock.mockResolvedValue({ ok: true } as Response);
    vi.stubGlobal('fetch', fetchMock);

    const engine = new AudioEngine();
    await engine.playChordLoop(parseChord('D#m'), 2);

    const body = JSON.parse(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body));
    expect(body.loop_enabled).toBe(true);
    expect(body.seq).toHaveLength(2);
    expect(body.seq.every((ev: { beats: number }) => ev.beats === 4.0)).toBe(true);
  });
});

describe('AudioEngine.playGrille — RÈGLE LOCATORS (repeat = [L, R[ uniquement)', () => {
  it('envoie loop_start/loop_end au /play quand un intervalle de boucle est fourni', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true } as Response);
    vi.stubGlobal('fetch', fetchMock);
    const engine = new AudioEngine();
    const grille = { titre: 'T', tempo: 120, chords: [parseChord('4:Cm7'), parseChord('4:F')] };

    const p = engine.playGrille(grille, true, undefined, undefined, { start: 4, end: 8 });
    // Laisse le fetch (mock) se résoudre, puis stoppe pour sortir de la boucle
    await new Promise(r => setTimeout(r, 10));
    const playCall = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/play'));
    expect(playCall).toBeDefined();
    const body = JSON.parse(String((playCall as [string, RequestInit])[1].body));
    expect(body.loop_enabled).toBe(true);
    expect(body.loop_start).toBe(4);
    expect(body.loop_end).toBe(8);

    await engine.stop();
    await p.catch(() => {});
    vi.unstubAllGlobals();
  });

  it('sans intervalle de boucle : pas de loop_start/loop_end (serveur = morceau complet)', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true } as Response);
    vi.stubGlobal('fetch', fetchMock);
    const engine = new AudioEngine();
    const grille = { titre: 'T', tempo: 120, chords: [parseChord('4:Cm7')] };

    const p = engine.playGrille(grille, true);
    await new Promise(r => setTimeout(r, 10));
    const playCall = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/play'));
    const body = JSON.parse(String((playCall as [string, RequestInit])[1].body));
    expect(body.loop_start).toBeUndefined();
    expect(body.loop_end).toBeUndefined();

    await engine.stop();
    await p.catch(() => {});
    vi.unstubAllGlobals();
  });

  it('transmet la structure (balises + annotations) → transitions du générateur', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true } as Response);
    vi.stubGlobal('fetch', fetchMock);
    const engine = new AudioEngine();
    const structure = [{ beat: 8, mark: 'SHOT' }, { beat: 16, tag: 'Couplet' }];
    const grille = { titre: 'T', tempo: 120, chords: [parseChord('4:Cm7')], structure };

    const p = engine.playGrille(grille, false);
    await new Promise(r => setTimeout(r, 10));
    const playCall = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/play'));
    expect(playCall).toBeDefined();
    const body = JSON.parse(String((playCall as [string, RequestInit])[1].body));
    expect(body.structure).toEqual(structure);

    await engine.stop();
    await p.catch(() => {});
    vi.unstubAllGlobals();
  });

  it('grille sans structure → pas de champ structure envoyé', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true } as Response);
    vi.stubGlobal('fetch', fetchMock);
    const engine = new AudioEngine();
    const grille = { titre: 'T', tempo: 120, chords: [parseChord('4:Cm7')] };

    const p = engine.playGrille(grille, false);
    await new Promise(r => setTimeout(r, 10));
    const playCall = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/play'));
    const body = JSON.parse(String((playCall as [string, RequestInit])[1].body));
    expect(body.structure).toBeUndefined();

    await engine.stop();
    await p.catch(() => {});
    vi.unstubAllGlobals();
  });

  it('transmet les paramètres de variabilité reggae (panneau UI)', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true } as Response);
    vi.stubGlobal('fetch', fetchMock);
    const engine = new AudioEngine();
    const rv = { ...EMPTY_REGGAE_VARS, ghost_rate_b: 80, bass_variety: 150 };
    engine.setReggaeVars(rv);

    const p = engine.playGrille({ titre: 'T', tempo: 120, chords: [parseChord('4:Cm7')] }, false);
    await new Promise(r => setTimeout(r, 10));
    const playCall = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/play'));
    const body = JSON.parse(String((playCall as [string, RequestInit])[1].body));
    expect(body.reggae).toEqual(rv);

    await engine.stop();
    await p.catch(() => {});
    vi.unstubAllGlobals();
  });

  it('transmet le KIT DE BATTERIE perso (🥁) aux rendus', async () => {    const fetchMock = vi.fn().mockResolvedValue({ ok: true } as Response);
    vi.stubGlobal('fetch', fetchMock);
    const engine = new AudioEngine();
    expect(engine.getDrumKit()).toBeNull();
    engine.setDrumKit('Mon Kit');
    expect(engine.getDrumKit()).toBe('Mon Kit');

    const p = engine.playGrille({ titre: 'T', tempo: 120, chords: [parseChord('4:Cm7')] }, false);
    await new Promise(r => setTimeout(r, 10));
    const playCall = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/play'));
    const body = JSON.parse(String((playCall as [string, RequestInit])[1].body));
    expect(body.kit).toBe('Mon Kit');

    // `null` → le champ disparaît du body (aucun kit perso).
    engine.setDrumKit(null);
    const p2 = engine.playGrille({ titre: 'T', tempo: 120, chords: [parseChord('4:Cm7')] }, false);
    await new Promise(r => setTimeout(r, 10));
    const calls = fetchMock.mock.calls.filter(([u]) => String(u).endsWith('/play'));
    const body2 = JSON.parse(String((calls[calls.length - 1] as [string, RequestInit])[1].body));
    expect('kit' in body2).toBe(false);

    await engine.stop();
    await p.catch(() => {});
    await p2.catch(() => {});
    vi.unstubAllGlobals();
  });

  it('kit assigné : les pistes de PERCUSSION sont MUTÉES dans le rendu (jouées par le navigateur)', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(8) } as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);
    const engine = new AudioEngine();
    engine.browserAudio = true; // chemin navigateur (playGrille → /render-wav)
    engine.setTrack(9, { volume: 90, mute: false });
    engine.setTrack(0, { volume: 60, mute: false });

    const grille = { titre: 'T', tempo: 120, chords: [parseChord('4:Cm7')] };
    const renderCall = () =>
      fetchMock.mock.calls.filter(([u]) => String(u).includes('/render-wav')).pop();

    // Sans kit : la batterie n'est PAS mutée.
    await engine.playGrille(grille, false).catch(() => {});
    const sans = JSON.parse(String((renderCall() as [string, RequestInit])[1].body));
    expect(sans.tracks.find((t: { channel: number }) => t.channel === 9).mute).toBe(false);

    // Avec kit (PAR PISTE) MAIS sampler navigateur inactif : les pistes NE
    // sont PAS mutées (le serveur joue le kit → jamais de silence).
    engine.setTrack(9, { kit: 'Mon Kit' });
    await engine.playGrille(grille, false).catch(() => {});
    const serveur = JSON.parse(String((renderCall() as [string, RequestInit])[1].body));
    expect(serveur.kits['9']).toBe('Mon Kit');
    expect(serveur.tracks.find((t: { channel: number }) => t.channel === 9).mute).toBe(false);

    // MULTI-KIT : une 2ᵉ piste de percussion peut porter un kit DIFFÉRENT.
    engine.setTrack(1, { drums: true, kit: 'Autre Kit' });
    await engine.playGrille(grille, false).catch(() => {});
    const multi = JSON.parse(String((renderCall() as [string, RequestInit])[1].body));
    expect(multi.kits['9']).toBe('Mon Kit');
    expect(multi.kits['1']).toBe('Autre Kit');

    // Sampler navigateur ACTIF sur la piste 9 : elle est muette côté serveur
    // (c'est le navigateur qui la joue).
    engine.setKitBrowserActive(true);
    engine.setKitBrowserChannels([9]);
    await engine.playGrille(grille, false).catch(() => {});
    const avec = JSON.parse(String((renderCall() as [string, RequestInit])[1].body));
    expect(avec.kits['9']).toBe('Mon Kit');
    expect(avec.tracks.find((t: { channel: number }) => t.channel === 9).mute).toBe(true);
    expect(avec.tracks.find((t: { channel: number }) => t.channel === 0).mute).toBe(false);

    await engine.stop().catch(() => {});
    vi.unstubAllGlobals();
  });
});

describe('AudioEngine — config & pistes (sendConfig → POST /config)', () => {
  const fetchMock = vi.fn();

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  const lastConfigBody = () => {
    const calls = fetchMock.mock.calls.filter(([u]) => String(u).endsWith('/config'));
    expect(calls.length).toBeGreaterThan(0);
    const call = calls[calls.length - 1];
    return JSON.parse(String((call as [string, RequestInit])[1].body));
  };

  it('setTempo envoie le tempo au backend (le rendu suit)', () => {
    fetchMock.mockResolvedValue({ ok: true } as Response);
    vi.stubGlobal('fetch', fetchMock);
    const engine = new AudioEngine();
    engine.setTempo(133);
    expect(lastConfigBody().tempo).toBe(133);
  });

  it('setGroove/setPattern/setSig propagent la config musicale', () => {
    fetchMock.mockResolvedValue({ ok: true } as Response);
    vi.stubGlobal('fetch', fetchMock);
    const engine = new AudioEngine();
    engine.setGroove('binaire');
    engine.setPattern('reggae');
    engine.setSig('7/8');
    const b = lastConfigBody();
    expect(b.groove).toBe('binaire');
    expect(b.pattern).toBe('reggae');
    expect(b.sig).toBe('7/8');
  });

  it('setTrack mute envoie la piste mutée (le backend coupe le son)', () => {
    fetchMock.mockResolvedValue({ ok: true } as Response);
    vi.stubGlobal('fetch', fetchMock);
    const engine = new AudioEngine();
    engine.setTrack(1, { channel: 1, label: 'Percus', program: 0, volume: 80, mute: true, drums: true });
    const b = lastConfigBody();
    const percus = b.tracks.find((t: { channel: number }) => t.channel === 1);
    expect(percus).toBeDefined();
    expect(percus.mute).toBe(true);
    expect(percus.drums).toBe(true);
  });

  it('addTrack/removeTrack : la liste envoyée suit le DAW', () => {
    fetchMock.mockResolvedValue({ ok: true } as Response);
    vi.stubGlobal('fetch', fetchMock);
    const engine = new AudioEngine();
    engine.addTrack({ channel: 5, label: 'Piste 5', program: 80, volume: 60, mute: false });
    const added = lastConfigBody();
    expect(added.tracks.some((t: { channel: number }) => t.channel === 5)).toBe(true);
    engine.removeTrack(5);
    const removed = lastConfigBody();
    expect(removed.tracks.some((t: { channel: number }) => t.channel === 5)).toBe(false);
    // Les canaux par défaut sont toujours là (jamais de piste perdue).
    expect(removed.tracks.map((t: { channel: number }) => t.channel).sort((a: number, b: number) => a - b))
      .toEqual([0, 2, 3, 4, 9]);
  });
});

describe('AudioEngine.playGrille — TOUTES LES PISTES JOUENT (règle Eric 01/09)', () => {
  it('envoie la liste EXACTE des pistes du DAW (dont la PERCUS canal 1 drums) au /play', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true } as Response);
    vi.stubGlobal('fetch', fetchMock);
    const engine = new AudioEngine();
    // Même liste que DEFAULT_TRACKS (ChordApp) : 6 pistes dont la PERCUS.
    engine.tracks = [
      { channel: 0, label: 'Lead',    program: 51, volume: 60, mute: false },
      { channel: 1, label: 'Percus',  program: 0,  volume: 80, mute: false, drums: true },
      { channel: 2, label: 'Bass',    program: 33, volume: 70, mute: false },
      { channel: 3, label: 'Nappes',  program: 48, volume: 60, mute: false },
      { channel: 4, label: 'Accent',  program: 2,  volume: 50, mute: false },
      { channel: 9, label: 'Drums',   program: 1,  volume: 90, mute: false, drums: true },
    ];
    const grille = { titre: 'T', tempo: 120, chords: [parseChord('4:Cm7'), parseChord('4:F')] };

    const p = engine.playGrille(grille);
    await new Promise(r => setTimeout(r, 10));
    const playCall = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/play'));
    expect(playCall).toBeDefined();
    const body = JSON.parse(String((playCall as [string, RequestInit])[1].body));

    // Les 6 canaux partent en lecture, aucun n'est filtré.
    expect(body.tracks).toHaveLength(6);
    expect(body.tracks.map((t: { channel: number }) => t.channel).sort((a: number, b: number) => a - b))
      .toEqual([0, 1, 2, 3, 4, 9]);
    // PERCUS : présente, drums, NON mutée → elle sera jouée.
    const percus = body.tracks.find((t: { channel: number }) => t.channel === 1);
    expect(percus).toBeDefined();
    expect(percus.drums).toBe(true);
    expect(percus.mute).toBe(false);
    expect(percus.volume).toBe(80);
    // Aucune piste mutée par défaut : tout le DAW joue.
    expect(body.tracks.every((t: { mute: boolean }) => t.mute === false)).toBe(true);

    await engine.stop();
    await p.catch(() => {});
    vi.unstubAllGlobals();
  });
});

describe('AudioEngine — SOLO (mute effectif des payloads de son)', () => {
  const fetchMock = vi.fn();

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('playChordLoop : une piste en solo coupe TOUTES les autres', async () => {
    fetchMock.mockResolvedValue({ ok: true } as Response);
    vi.stubGlobal('fetch', fetchMock);

    const engine = new AudioEngine();
    engine.setTrack(2, { solo: true });
    fetchMock.mockClear();
    await engine.playChordLoop(parseChord('Cm7'));

    const playCall = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/play'));
    expect(playCall).toBeDefined();
    const body = JSON.parse(String((playCall as [string, RequestInit])[1].body));
    for (const t of body.tracks as Array<{ channel: number; mute: boolean }>) {
      expect(t.mute).toBe(t.channel !== 2);
    }
  });

  it('setSoloActive(true) (solo AUDIO) coupe toutes les pistes MIDI', async () => {
    fetchMock.mockResolvedValue({ ok: true } as Response);
    vi.stubGlobal('fetch', fetchMock);

    const engine = new AudioEngine();
    engine.setSoloActive(true);
    await engine.playChordLoop(parseChord('Cm7'));

    const playCall = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/play'));
    const body = JSON.parse(String((playCall as [string, RequestInit])[1].body));
    expect((body.tracks as Array<{ mute: boolean }>).every(t => t.mute === true)).toBe(true);
  });

  it('sans solo : les mutes explicites sont envoyés tels quels', async () => {
    fetchMock.mockResolvedValue({ ok: true } as Response);
    vi.stubGlobal('fetch', fetchMock);

    const engine = new AudioEngine();
    engine.setTrack(3, { mute: true });
    fetchMock.mockClear();
    await engine.playChordLoop(parseChord('Cm7'));

    const playCall = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/play'));
    const body = JSON.parse(String((playCall as [string, RequestInit])[1].body));
    for (const t of body.tracks as Array<{ channel: number; mute: boolean }>) {
      expect(t.mute).toBe(t.channel === 3);
    }
  });

  it('setSoloActive déclenche POST /config (le serveur reçoit les mutes effectifs)', () => {    fetchMock.mockResolvedValue({ ok: true } as Response);
    vi.stubGlobal('fetch', fetchMock);

    const engine = new AudioEngine();
    fetchMock.mockClear();
    engine.setSoloActive(true);
    const cfg = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/config'));
    expect(cfg).toBeDefined();
    const body = JSON.parse(String((cfg as [string, RequestInit])[1].body));
    expect((body.tracks as Array<{ mute: boolean }>).every(t => t.mute === true)).toBe(true);
    // Deuxième appel identique : aucun /config superflu.
    fetchMock.mockClear();
    engine.setSoloActive(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('diatonic_ext : l’option « extensions 9e/6e » part dans TOUS les payloads de rendu', async () => {
    fetchMock.mockResolvedValue({ ok: true } as Response);
    vi.stubGlobal('fetch', fetchMock);

    const engine = new AudioEngine();
    // Par défaut : approche standard (option décochée).
    await engine.playChordLoop(parseChord('Cm7'));
    let body = JSON.parse(String((fetchMock.mock.calls.find(([u]) => String(u).endsWith('/play')) as [string, RequestInit])[1].body));
    expect(body.diatonic_ext).toBe(false);

    engine.setDiatonicExt(true);
    // Le POST /config (lecture live) reçoit aussi l'option.
    const cfg = JSON.parse(String((fetchMock.mock.calls.find(([u]) => String(u).endsWith('/config')) as [string, RequestInit])[1].body));
    expect(cfg.diatonic_ext).toBe(true);

    fetchMock.mockClear();
    await engine.playChordLoop(parseChord('Cm7'));
    body = JSON.parse(String((fetchMock.mock.calls.find(([u]) => String(u).endsWith('/play')) as [string, RequestInit])[1].body));
    expect(body.diatonic_ext).toBe(true);
  });

  it('432 Hz : l’option d’accordage part dans TOUS les payloads de rendu', async () => {
    fetchMock.mockResolvedValue({ ok: true } as Response);
    vi.stubGlobal('fetch', fetchMock);

    const engine = new AudioEngine();
    // Par défaut : accordage 440 Hz (option décochée).
    await engine.playChordLoop(parseChord('Cm7'));
    let body = JSON.parse(String((fetchMock.mock.calls.find(([u]) => String(u).endsWith('/play')) as [string, RequestInit])[1].body));
    expect(body.use432).toBe(false);

    engine.set432Hz(true);
    // Le POST /config (lecture live) reçoit aussi l’option.
    const cfg = JSON.parse(String((fetchMock.mock.calls.find(([u]) => String(u).endsWith('/config')) as [string, RequestInit])[1].body));
    expect(cfg.use432).toBe(true);

    fetchMock.mockClear();
    await engine.playChordLoop(parseChord('Cm7'));
    body = JSON.parse(String((fetchMock.mock.calls.find(([u]) => String(u).endsWith('/play')) as [string, RequestInit])[1].body));
    expect(body.use432).toBe(true);
  });
});

describe('AudioEngine — carte des tempi (multi-tempo)', () => {
  const fetchMock = vi.fn();
  afterEach(() => { vi.unstubAllGlobals(); fetchMock.mockReset(); });

  it('tempo_map : la carte est transmise dans le payload /play', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) } as Response);
    vi.stubGlobal('fetch', fetchMock);

    const engine = new AudioEngine();
    engine.setTempoMap([{ beat: 0, bpm: 120 }, { beat: 4, bpm: 60 }]);
    await engine.playChordLoop(parseChord('Cm7'), 1);

    const call = fetchMock.mock.calls.find(c => String(c[0]).includes('/play'));
    expect(call, 'un appel /play est attendu').toBeTruthy();
    const body = JSON.parse(String((call as [string, RequestInit])[1].body));
    expect(body.tempo_map).toEqual([{ beat: 0, bpm: 120 }, { beat: 4, bpm: 60 }]);
  });
});

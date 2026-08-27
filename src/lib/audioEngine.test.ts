/**
 * Tests du moteur audio — pré-écoute GraphChord (playChordLoop).
 *
 * Le mode serveur (défaut) envoie POST /play : on vérifie le payload sans
 * toucher au réseau (fetch mocké).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioEngine } from './audioEngine';
import { parseChord } from '../types/chord';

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
});

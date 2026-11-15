/**
 * Tests du déclenchement du kit par le navigateur (kitPlayback.ts) — logique pure.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  KitTrackPlayer,
  drumChannelsOf,
  dueTriggers,
  kitNotesFromPianoRolls,
  type KitTrigger,
} from './kitPlayback';
import type { PianoNote } from './pianoRollTypes';

const note = (startTime: number, pitch: number, velocity = 100, duration = 0.25): PianoNote => ({
  id: `${pitch}-${startTime}`,
  startTime,
  pitch,
  duration,
  velocity,
});

const trig = (atBeat: number, pitch = 36, velocity = 100): KitTrigger => ({ channel: 9, atBeat, pitch, velocity });

describe('kitPlayback — extraction des notes', () => {
  it('prend les notes des pistes de percussion, triées', () => {
    const rolls = {
      9: [note(2, 42), note(0, 36)],
      1: [note(1, 60)],
      0: [note(0, 64)], // piste mélodique → ignorée
    };
    const out = kitNotesFromPianoRolls(rolls, [9, 1]);
    expect(out.map(t => [t.atBeat, t.pitch])).toEqual([[0, 36], [1, 60], [2, 42]]);
  });

  it('drumChannelsOf : canal 9 ET pistes `drums`', () => {
    const tracks = [
      { channel: 0 },
      { channel: 9 },
      { channel: 1, drums: true },
      { channel: 2, drums: false },
    ];
    expect(drumChannelsOf(tracks)).toEqual([9, 1]);
  });

  it('accepte un piano roll absent', () => {
    expect(kitNotesFromPianoRolls({}, [9])).toEqual([]);
    expect(kitNotesFromPianoRolls(undefined, [9])).toEqual([]);
  });

  it('pondère les vélocités par le VOLUME DE PISTE (le fader agit)', () => {
    const rolls = { 9: [note(0, 36, 100), note(1, 42, 64)] };
    // Volume 127 → inchangé ; volume 64 → environ la moitié.
    const plein = kitNotesFromPianoRolls(rolls, [9], { 9: { volume: 127 } });
    expect(plein.map(t => t.velocity)).toEqual([100, 64]);
    const moitie = kitNotesFromPianoRolls(rolls, [9], { 9: { volume: 64 } });
    expect(moitie.map(t => t.velocity)).toEqual([50, 32]);
    // Sans carte de volumes : 127 par défaut (comportement historique).
    expect(kitNotesFromPianoRolls(rolls, [9]).map(t => t.velocity)).toEqual([100, 64]);
  });

  it('piste MUTÉE = aucune note jouée par le sampler (comme le rendu serveur)', () => {
    const rolls = { 9: [note(0, 36, 100)], 1: [note(1, 60, 100)] };
    const out = kitNotesFromPianoRolls(rolls, [9, 1], {
      9: { volume: 90, mute: true },
      1: { volume: 80, mute: false },
    });
    expect(out.map(t => t.pitch)).toEqual([60]); // seul le canal 1 (non muet) joue
    // Tout muet → rien du tout.
    expect(kitNotesFromPianoRolls(rolls, [9, 1], {
      9: { volume: 90, mute: true },
      1: { volume: 80, mute: true },
    })).toEqual([]);
  });
});

describe('kitPlayback — dueTriggers', () => {
  it('sans boucle : notes de ]from, to]', () => {
    const notes = [trig(0), trig(1), trig(2), trig(3)];
    expect(dueTriggers(notes, -1, 1).map(t => t.atBeat)).toEqual([0, 1]);
    expect(dueTriggers(notes, 1, 2).map(t => t.atBeat)).toEqual([2]);
    expect(dueTriggers(notes, 2, 2)).toEqual([]);
    expect(dueTriggers(notes, 3, 2)).toEqual([]);
  });

  it('en boucle : la plage se réfère à [start, end[ et se répète', () => {
    // Boucle [4, 8[ contenant des notes aux temps 4, 5.5, 7.
    const notes = [trig(4), trig(5.5), trig(7)];
    // 1er tour : de 3,5 à 7,5 → 4 et 5.5 et 7
    expect(dueTriggers(notes, 3.5, 7.5, { start: 4, end: 8 }).map(t => t.atBeat)).toEqual([4, 5.5, 7]);
    // 2e tour : de 7,5 à 10,5 → 8 (=4+4), 9.5 (=5.5+4)
    expect(dueTriggers(notes, 7.5, 10.5, { start: 4, end: 8 }).map(t => t.atBeat)).toEqual([8, 9.5]);
  });

  it('boucle vide (end <= start) → rien', () => {
    expect(dueTriggers([trig(4)], 0, 16, { start: 8, end: 8 })).toEqual([]);
  });
});

describe('kitPlayback — KitTrackPlayer', () => {
  it('programme chaque note à son instant audio exact (celle du départ incluse)', () => {
    const fired: Array<{ atBeat: number; when: number }> = [];
    const p = new KitTrackPlayer((n, when) => fired.push({ atBeat: n.atBeat, when }), 0);
    p.setNotes([trig(0), trig(1), trig(2)]);
    p.start(0);
    // 1er tick : la note du temps 0 part à audioNow (10 s).
    expect(p.tick(0.5, 0.5, 10)).toBe(1);
    p.tick(1.0, 0.5, 10.25); // temps 1 → 10,5 s
    p.tick(1.5, 0.5, 10.5);
    expect(p.tick(2.0, 0.5, 10.75)).toBe(1); // temps 2
    expect(fired.map(f => f.when)).toEqual([10, 10.25, 10.75]);
  });

  it('ne rejoue pas deux fois la même note', () => {
    const fired: number[] = [];
    const p = new KitTrackPlayer(n => fired.push(n.atBeat), 0);
    p.setNotes([trig(0.4)]);
    p.start(0);
    p.tick(0.5, 0.5, 0); // la note 0.4 est échue → 1 fois
    p.tick(0.6, 0.5, 0.1);
    p.tick(1.0, 0.5, 0.3);
    expect(fired).toEqual([0.4]);
  });

  it('BOUCLE : la position wrappe, les notes ne sont PAS re-mappées (bug « il manque 1 temps »)', () => {
    // Boucle [4, 8[ : la tête wrappe (comme dans l'app). Les notes sont en
    // temps absolus ; une note AVANT L (beat 3) ne doit JAMAIS être jouée
    // dans la boucle, et chaque note doit sortir UNE fois par tour.
    const fired: number[] = [];
    const p = new KitTrackPlayer(n => fired.push(n.atBeat), 0.25);
    p.setNotes([trig(3), trig(4), trig(5), trig(6), trig(7)]);
    p.start(4);
    const wrap = (s: number) => 4 + ((s - 4) % 4); // wrapLoopPositionSec [4,8[
    for (let tour = 0; tour < 2; tour++) {
      for (let k = 0; k <= 4.0001; k += 0.05) {
        const pos = wrap(4 + k);
        p.tick(pos, 0.5, (tour * 4 + k) * 0.5, null);
      }
    }
    expect(fired).toEqual([4, 5, 6, 7, 4, 5, 6, 7]);
    expect(fired).not.toContain(3);
  });

  it('AVEC avance (lookahead) : chaque note n’est jouée qu’UNE fois', () => {
    // 🔴 Régression « deux charleys décalés de quelques ms » : la fenêtre
    // recouvrait la précédente → re-déclenchement du même coup.
    const fired: number[] = [];
    const p = new KitTrackPlayer(n => fired.push(n.atBeat), 0.25);
    p.setNotes([trig(0), trig(0.3), trig(0.6), trig(0.9)]);
    p.start(0);
    // Ticks rapprochés (25 ms ≈ 0,05 temps à 120 BPM).
    for (let b = 0; b <= 1.5; b += 0.05) p.tick(b, 0.5, b * 0.5);
    expect(fired).toEqual([0, 0.3, 0.6, 0.9]);
    expect(new Set(fired).size).toBe(fired.length); // aucun doublon
  });

  it('détecte le retour de boucle et rejoue les notes après le wrap', () => {
    const fired: number[] = [];
    const p = new KitTrackPlayer(n => fired.push(n.atBeat), 0);
    p.setNotes([trig(1)]);
    p.start(0);
    p.tick(2, 0.5, 0);   // passe le temps 1 → joue
    expect(fired).toEqual([1]);
    p.tick(1, 0.5, 1);   // retour de boucle (position arrière → reset)
    p.tick(1.2, 0.5, 1.1);
    expect(fired).toEqual([1, 1]); // la note du temps 1 repart au nouveau tour
  });

  it('stop : plus rien ne part', () => {
    const trigger = vi.fn();
    const p = new KitTrackPlayer(trigger, 0);
    p.setNotes([trig(1)]);
    p.start(0);
    p.stop();
    expect(p.tick(2, 0.5, 0)).toBe(0);
    expect(trigger).not.toHaveBeenCalled();
  });

  it('sans notes : ne programme rien', () => {
    const p = new KitTrackPlayer(vi.fn(), 0);
    p.start(0);
    expect(p.tick(10, 0.5, 0)).toBe(0);
    expect(p.noteCount).toBe(0);
  });
});

describe('KitTrackPlayer — déplacement de la tête (mur de son)', () => {
  const notes = [1, 2, 3, 4, 5, 11].map(b => trig(b));

  it('sans seek, un saut en avant rejoue toute la plage sautée (bug d’origine)', () => {
    const fired: number[] = [];
    const p = new KitTrackPlayer(n => fired.push(n.atBeat));
    p.setNotes(notes);
    p.start(0);
    p.tick(10, 0.5, 0, null);       // saut 0 → 10 temps d'un coup
    expect(fired.length).toBe(5);   // les 5 coups de la plage sautée partent ensemble
  });

  it('seek() recale sans rejouer les coups sautés', () => {
    const fired: number[] = [];
    const p = new KitTrackPlayer(n => fired.push(n.atBeat));
    p.setNotes(notes);
    p.start(0);
    p.seek(10);                     // la tête est déplacée en 10
    p.tick(10.1, 0.5, 0, null);     // aucun coup entre 10 et 10,1
    expect(fired).toEqual([]);
    p.tick(11, 0.5, 0, null);       // le coup à 11 doit partir, lui
    expect(fired).toEqual([11]);
  });
});

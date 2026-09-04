/**
 * Tests audioClip — planification des lectures de clip + sérialisation v3.
 */
import { describe, expect, it } from 'vitest';
import {
  audioTracksFromDoc,
  clipsForEngine,
  makeAudioTrackId,
  planClipPlay,
  planClips,
  startSecFromBeats,
  type AudioTrackState,
} from './audioClip';

describe('startSecFromBeats — beats → secondes au tempo', () => {
  it('120 BPM : 1 beat = 0,5 s ; 4 temps = 2 s', () => {
    expect(startSecFromBeats(4, 120)).toBe(2);
    expect(startSecFromBeats(8, 120)).toBe(4);
  });
  it('tempo 90 et garde-fous', () => {
    expect(startSecFromBeats(3, 90)).toBe(2);
    expect(startSecFromBeats(-5, 120)).toBe(0); // clampé
    expect(startSecFromBeats(4, 0)).toBe(240);  // tempo 0 → 1 BPM (pas ÷0)
  });
});

describe('planClipPlay — lecture d un clip dans une passe', () => {
  const clip = { id: 'a', startSec: 10, durationSec: 4 }; // [10, 14[

  it('clip entier dans la passe → lecture complète', () => {
    const p = planClipPlay(clip.id, clip.startSec, clip.durationSec, 0, 30);
    expect(p).toEqual({ id: 'a', offsetSec: 0, delaySec: 10, durationSec: 4 });
  });

  it('position déjà dans le clip → on joue la partie restante (offset)', () => {
    const p = planClipPlay(clip.id, clip.startSec, clip.durationSec, 12, 30);
    expect(p).toEqual({ id: 'a', offsetSec: 2, delaySec: 0, durationSec: 2 });
  });

  it('clip déjà entièrement passé → null', () => {
    expect(planClipPlay(clip.id, clip.startSec, clip.durationSec, 14, 30)).toBeNull();
    expect(planClipPlay(clip.id, clip.startSec, clip.durationSec, 20, 30)).toBeNull();
  });

  it('clip entièrement APRÈS la fin de passe → null (sonnera au tour suivant)', () => {
    expect(planClipPlay(clip.id, clip.startSec, clip.durationSec, 0, 8)).toBeNull();
  });

  it('clip tronqué par la fin de passe (locator R) — règle locators stricte', () => {
    const p = planClipPlay(clip.id, clip.startSec, clip.durationSec, 0, 12);
    expect(p).toEqual({ id: 'a', offsetSec: 0, delaySec: 10, durationSec: 2 }); // [10, 12[
  });

  it('position APRÈS la fin de passe → null', () => {
    expect(planClipPlay(clip.id, clip.startSec, clip.durationSec, 12, 11)).toBeNull();
  });

  it('durée nulle → null ; clip sans chevauchement aux bornes exactes', () => {
    expect(planClipPlay('b', 5, 0, 0, 30)).toBeNull();
    expect(planClipPlay('b', 5, 3, 8, 30)).toBeNull(); // pos = fin exacte
  });
});

describe('planClips — plusieurs clips par passe', () => {
  it('trie par délai et planifie chaque clip', () => {
    const plays = planClips(
      [
        { id: 'loin', startSec: 20, durationSec: 2 },
        { id: 'proche', startSec: 5, durationSec: 3 },
        { id: 'passe', startSec: 0, durationSec: 2 }, // déjà joué (pos 4)
      ],
      4,
      30,
    );
    expect(plays.map(p => p.id)).toEqual(['proche', 'loin']);
    expect(plays[0].delaySec).toBe(1);
    expect(plays[1].delaySec).toBe(16);
  });
});

describe('clipsForEngine — état projet → clips du moteur', () => {
  const track = (over: Partial<AudioTrackState>): AudioTrackState => ({
    id: 'a1', name: 'Audio 1', file: 'audio_x.wav', startBeat: 8,
    volume: 80, mute: false, durationSec: 3,
    buffer: { length: 1, duration: 3, numberOfChannels: 2, sampleRate: 48000 } as unknown as AudioBuffer,
    peaks: null,
    ...over,
  });

  it('convertit startBeat en secondes au tempo courant', () => {
    const clips = clipsForEngine([track({ startBeat: 4 })], 120);
    expect(clips).toHaveLength(1);
    expect(clips[0].startSec).toBe(2);
    expect(clips[0].id).toBe('a1');
  });

  it('ignore les pistes sans buffer (pas encore chargées) et les mutes', () => {
    const clips = clipsForEngine(
      [track({ id: 'sans-buffer', buffer: null }), track({ id: 'mutee', mute: true }), track({})],
      120,
    );
    expect(clips.map(c => c.id)).toEqual(['a1']);
  });
});

describe('audioTracksFromDoc / makeAudioTrackId', () => {
  it('extrait les pistes du doc v3 avec défauts sûrs', () => {
    const tracks = audioTracksFromDoc({
      type: 'chordJAVA-grille', version: 3, input: '', tempo: 120, sig: '4/4',
      audioTracks: [
        { id: 'x', name: 'Prise 1', file: 'audio_1.wav', startBeat: 4, volume: 66, mute: false, durationSec: 5.2 },
      ],
    } as never);
    expect(tracks).toHaveLength(1);
    expect(tracks[0].name).toBe('Prise 1');
  });

  it('doc sans audioTracks ou malformé → [] (rétro-compatible)', () => {
    expect(audioTracksFromDoc({ type: 'chordJAVA-grille', version: 3, input: '', tempo: 120, sig: '4/4' } as never)).toEqual([]);
    expect(audioTracksFromDoc({ audioTracks: 'nope' } as never)).toEqual([]);
    expect(audioTracksFromDoc({ audioTracks: [{ file: 42 }] } as never)).toEqual([]);
  });

  it('génère des ids uniques', () => {
    expect(makeAudioTrackId()).not.toBe(makeAudioTrackId());
  });
});

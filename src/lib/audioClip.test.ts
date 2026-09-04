/**
 * Tests audioClip — clips éditable : fenêtres, déplacement, trim, coupe,
 * planification des lectures, sérialisation v3 + migration v1.
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_CLIP_MIN_SEC,
  audioTracksFromDoc,
  beatsFromSec,
  clipDurationBeats,
  clipDurationSec,
  clipsForEngine,
  cutClipAt,
  makeAudioTrackId,
  moveClip,
  planClipPlay,
  removeClip,
  planClips,
  startSecFromBeats,
  takeClip,
  trimClipLeft,
  trimClipRight,
  type AudioClipDoc,
  type AudioTrackDoc,
  type AudioTrackState,
} from './audioClip';

const T = 120; // tempo de test → 1 beat = 0,5 s ; 1 s = 2 beats

describe('conversions beats ↔ secondes', () => {
  it('120 BPM : 4 beats = 2 s, aller-retour', () => {
    expect(startSecFromBeats(4, T)).toBe(2);
    expect(beatsFromSec(2, T)).toBe(4);
    expect(startSecFromBeats(0, T)).toBe(0);
  });
  it('garde-fous (clamp ≥ 0, tempo ≥ 1)', () => {
    expect(startSecFromBeats(-3, T)).toBe(0);
    expect(beatsFromSec(-1, T)).toBe(0);
    expect(startSecFromBeats(4, 0)).toBe(240);
  });
});

describe('fenêtres de clip', () => {
  it('takeClip couvre toute la prise et dure au moins le minimum', () => {
    const c = takeClip(8, 5);
    expect(c.startBeat).toBe(8);
    expect(c.srcStartSec).toBe(0);
    expect(c.srcEndSec).toBe(5);
    expect(clipDurationSec(c)).toBe(5);
    expect(clipDurationBeats(c, T)).toBe(10);
    const tiny = takeClip(0, 0.001);
    expect(clipDurationSec(tiny)).toBe(AUDIO_CLIP_MIN_SEC);
  });
});

describe('moveClip — déplacer un bloc', () => {
  const clips: AudioClipDoc[] = [takeClip(4, 2)];
  it('change startBeat, fenêtre inchangée', () => {
    const out = moveClip(clips, clips[0].id, 16);
    expect(out[0].startBeat).toBe(16);
    expect(out[0].srcStartSec).toBe(0);
    expect(out[0].srcEndSec).toBe(2);
  });
  it('clamp ≥ 0 (pas de bloc avant le début)', () => {
    const out = moveClip(clips, clips[0].id, -5);
    expect(out[0].startBeat).toBe(0);
  });
  it('ignore les autres clips', () => {
    const a = takeClip(0, 1);
    const b = takeClip(10, 1);
    const out = moveClip([a, b], b.id, 20);
    expect(out[0].startBeat).toBe(0);
    expect(out[1].startBeat).toBe(20);
  });
});

describe('trimClipRight — réduire/élargir la fin', () => {
  const make = () => takeClip(4, 5); // [0, 5[
  it('élargit jusqu à la fin du buffer', () => {
    const c = make();
    const out = trimClipRight([c], c.id, 2, 10);
    expect(out[0].srcEndSec).toBe(7);
  });
  it('réduit (mais pas sous le minimum)', () => {
    const c = make();
    const out = trimClipRight([c], c.id, -3, 10);
    expect(out[0].srcEndSec).toBe(2);
    const c2 = make();
    const out2 = trimClipRight([c2], c2.id, -100, 10);
    expect(clipDurationSec(out2[0])).toBe(AUDIO_CLIP_MIN_SEC);
  });
  it('borné par la durée du buffer (élargir ne crée pas de vide)', () => {
    const c = make();
    const out = trimClipRight([c], c.id, 50, 6);
    expect(out[0].srcEndSec).toBe(6);
  });
});

describe('trimClipLeft — réduire/élargir le début (contenu calé)', () => {
  it('coupe le début : srcStart ET startBeat avancent ensemble', () => {
    const c = takeClip(4, 5); // startBeat 4 ; 1 s = 2 beats
    const out = trimClipLeft([c], c.id, 1, 10, T);
    expect(out[0].srcStartSec).toBe(1);
    expect(out[0].startBeat).toBe(6); // +2 beats (1 s)
    expect(clipDurationSec(out[0])).toBe(4);
  });
  it('restaure le début (élargir) quand la fenêtre le permet', () => {
    const c = { ...takeClip(8, 5), srcStartSec: 2 };
    const out = trimClipLeft([c], c.id, -1, 10, T);
    expect(out[0].srcStartSec).toBe(1);
    expect(out[0].startBeat).toBe(6); // 8 − 2 beats
  });
  it('clamps : jamais avant 0, durée minimum, buffer borné', () => {
    const c = takeClip(4, 5);
    const out = trimClipLeft([c], c.id, -50, 10, T);
    expect(out[0].srcStartSec).toBe(0);
    expect(out[0].startBeat).toBe(4); // déjà au début du buffer : rien à restaurer
    expect(clipDurationSec(out[0])).toBeGreaterThanOrEqual(AUDIO_CLIP_MIN_SEC);
    const out2 = trimClipLeft([takeClip(0, 5)], takeClip(0, 5).id, 50, 10, T);
    expect(out2[0].srcStartSec).toBeLessThanOrEqual(10 - AUDIO_CLIP_MIN_SEC);
  });
});

describe('cutClipAt — couper un bloc en deux', () => {
  const clip = () => takeClip(0, 5); // durées : 5 s = 10 beats
  it('coupe au beat demandé : 2 blocs contigus, même fenêtre totale', () => {
    const c = clip();
    const out = cutClipAt([c], c.id, 4, T); // 4 beats = 2 s
    expect(out).toHaveLength(2);
    const [l, r] = out;
    expect(l.startBeat).toBe(0);
    expect(l.srcStartSec).toBe(0);
    expect(l.srcEndSec).toBeCloseTo(2, 5);
    expect(r.startBeat).toBe(4);
    expect(r.srcStartSec).toBeCloseTo(2, 5);
    expect(r.srcEndSec).toBe(5);
    // durées : 4 + 6 beats
    expect(clipDurationBeats(l, T)).toBeCloseTo(4, 5);
    expect(clipDurationBeats(r, T)).toBeCloseTo(6, 5);
  });
  it('refuse une coupe trop près d un bord (ou hors bloc)', () => {
    const c = clip();
    expect(cutClipAt([c], c.id, 0.01, T)).toHaveLength(1);
    expect(cutClipAt([c], c.id, 9.99, T)).toHaveLength(1);
    expect(cutClipAt([c], c.id, 50, T)).toHaveLength(1);
    expect(cutClipAt([c], c.id, -1, T)).toHaveLength(1);
  });
});

describe('planClipPlay / planClips — lecture dans une passe', () => {
  it('planifie, rejoint en cours, tronque au locator R', () => {
    expect(planClipPlay('a', 10, 4, 0, 30)).toEqual({ id: 'a', offsetSec: 0, delaySec: 10, durationSec: 4 });
    expect(planClipPlay('a', 10, 4, 12, 30)).toEqual({ id: 'a', offsetSec: 2, delaySec: 0, durationSec: 2 });
    expect(planClipPlay('a', 10, 4, 0, 12)).toEqual({ id: 'a', offsetSec: 0, delaySec: 10, durationSec: 2 });
    expect(planClipPlay('a', 10, 4, 14, 30)).toBeNull();
    expect(planClipPlay('a', 10, 4, 0, 8)).toBeNull();
  });
  it('trie par délai', () => {
    const plays = planClips(
      [{ id: 'loin', startSec: 20, durationSec: 2 }, { id: 'proche', startSec: 5, durationSec: 3 }],
      4, 30,
    );
    expect(plays.map(p => p.id)).toEqual(['proche', 'loin']);
  });
});

describe('clipsForEngine — état projet → clips du moteur (fenêtres)', () => {
  const track = (over: Partial<AudioTrackState> = {}): AudioTrackState => ({
    id: 'a1', name: 'Audio 1', file: 'audio_x.wav', volume: 80, mute: false,
    clips: [{ id: 'c1', startBeat: 8, srcStartSec: 1, srcEndSec: 4 }],
    buffer: { length: 1, duration: 6, numberOfChannels: 2, sampleRate: 48000 } as unknown as AudioBuffer,
    ...over,
  });
  it('convertit en secondes et garde la fenêtre', () => {
    const clips = clipsForEngine([track()], T);
    expect(clips).toHaveLength(1);
    expect(clips[0].startSec).toBe(4); // 8 beats @120
    expect(clips[0].srcStartSec).toBe(1);
    expect(clips[0].durationSec).toBe(3);
  });
  it('ignore pistes sans buffer, mutes et clips vides', () => {
    const noBuf = track({ id: 'nb', buffer: null });
    const muet = track({ id: 'mu', mute: true });
    const vide = track({ id: 'vi', clips: [] });
    const zero = track({ id: 'z', clips: [{ id: 'z1', startBeat: 0, srcStartSec: 0, srcEndSec: 0 }] });
    const ok = track({});
    const clips = clipsForEngine([noBuf, muet, vide, zero, ok], T);
    expect(clips.map(c => c.id)).toEqual(['c1']);
  });
  it('aplatit plusieurs clips d une piste', () => {
    const multi = track({
      clips: [
        { id: 'c1', startBeat: 0, srcStartSec: 0, srcEndSec: 2 },
        { id: 'c2', startBeat: 4, srcStartSec: 2, srcEndSec: 4 },
      ],
    });
    const clips = clipsForEngine([multi], T);
    expect(clips.map(c => [c.id, c.startSec])).toEqual([['c1', 0], ['c2', 2]]);
  });
});

describe('sérialisation / migration doc v3', () => {
  it('extrait les pistes avec clips', () => {
    const doc = {
      type: 'chordJAVA-grille', version: 3, input: '', tempo: 120, sig: '4/4',
      audioTracks: [{
        id: 'x', name: 'Prise 1', file: 'audio_1.wav', volume: 66, mute: false,
        clips: [{ id: 'c1', startBeat: 4, srcStartSec: 0, srcEndSec: 5.2 }],
      }],
    } as never;
    const tracks = audioTracksFromDoc(doc);
    expect(tracks).toHaveLength(1);
    expect(tracks[0].clips[0].srcEndSec).toBe(5.2);
  });
  it('MIGRE les grilles v1 (piste = clip plein sur la prise)', () => {
    const doc = {
      type: 'chordJAVA-grille', version: 3, input: '', tempo: 120, sig: '4/4',
      audioTracks: [{ id: 'x', name: 'Ancien', file: 'audio_9.wav', startBeat: 8, volume: 80, mute: false, durationSec: 4 }],
    } as never;
    const tracks = audioTracksFromDoc(doc);
    expect(tracks).toHaveLength(1);
    expect(tracks[0].clips).toHaveLength(1);
    expect(tracks[0].clips[0].startBeat).toBe(8);
    expect(tracks[0].clips[0].srcStartSec).toBe(0);
    expect(tracks[0].clips[0].srcEndSec).toBe(4);
  });
  it('doc sans audioTracks ou malformé → []', () => {
    expect(audioTracksFromDoc({ type: 'chordJAVA-grille', version: 3, input: '', tempo: 120, sig: '4/4' } as never)).toEqual([]);
    expect(audioTracksFromDoc({ audioTracks: 'nope' } as never)).toEqual([]);
  });
  it('génère des ids uniques', () => {
    expect(makeAudioTrackId()).not.toBe(makeAudioTrackId());
  });
});

// garde le type doc utilisé (pistes sérialisables) visible des tests
void (0 as unknown as AudioTrackDoc);

describe('removeClip — supprimer un bloc', () => {
  it('retire le clip ciblé et garde les autres', () => {
    const a = takeClip(0, 1);
    const b = takeClip(4, 2);
    const out = removeClip([a, b], a.id);
    expect(out.map(c => c.id)).toEqual([b.id]);
  });
  it('id inconnu → liste inchangée ; dernier clip retiré → []', () => {
    const a = takeClip(0, 1);
    expect(removeClip([a], 'inconnu')).toHaveLength(1);
    expect(removeClip([a], a.id)).toEqual([]);
  });
});

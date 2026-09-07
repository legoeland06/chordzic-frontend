/**
 * Tests du presse-papiers de projet (copier/coller entre pistes).
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  getProjectClipboard,
  setProjectClipboard,
  subscribeProjectClipboard,
  makeAudioClipboard,
} from './projectClipboard';
import type { PianoNote } from './pianoRollTypes';
import { withClipBuffer, takeClip } from './audioClip';

const clip = (notes: PianoNote[], extra?: Partial<Parameters<typeof setProjectClipboard>[0] & {}>) => ({
  notes,
  minStart: 0,
  sourceChannel: 0,
  sourceLabel: 'Lead',
  wholeTrack: false,
  copiedAt: Date.now(),
  ...extra,
});

beforeEach(() => setProjectClipboard(null));

describe('projectClipboard (singleton partagé entre pistes)', () => {
  it('vide par défaut', () => {
    expect(getProjectClipboard()).toBeNull();
  });

  it('set puis get retourne le contenu', () => {
    const c = clip([{ id: 'n1', startTime: 0, pitch: 60, duration: 1, velocity: 100 }]);
    setProjectClipboard(c);
    expect(getProjectClipboard()).toBe(c);
  });

  it('set(null) vide le presse-papiers', () => {
    setProjectClipboard(clip([]));
    setProjectClipboard(null);
    expect(getProjectClipboard()).toBeNull();
  });

  it('notifie les souscripteurs à chaque changement', () => {
    let calls = 0;
    const unsub = subscribeProjectClipboard(() => { calls += 1; });
    setProjectClipboard(clip([]));
    setProjectClipboard(clip([], { wholeTrack: true }));
    setProjectClipboard(null);
    expect(calls).toBe(3);
    unsub();
    setProjectClipboard(clip([]));
    expect(calls).toBe(3); // plus notifié après désabonnement
  });

  it('copie AUDIO : les buffers décodés voyagent par fichier (fix 07/09)', () => {
    const BUF = { length: 1, duration: 2, numberOfChannels: 2, sampleRate: 48000 } as unknown as AudioBuffer;
    const clipA = withClipBuffer(takeClip('prise_1.wav', 0, 2), BUF);
    const c = makeAudioClipboard([clipA], 'aud-1', 'Audio 1', true);
    // Les docs sérialisés ne portent PAS de buffer…
    expect(c.audioClips).toHaveLength(1);
    expect(c.audioClips![0]).not.toHaveProperty('buffer');
    // …mais les buffers sont transportés à part, par fichier.
    expect(c.audioBuffers).toEqual({ 'prise_1.wav': BUF });
    // Fichier jamais chargé dans la source → transporté à null.
    const clipEmpty = { ...clipA, file: 'autre.wav', buffer: null };
    const c2 = makeAudioClipboard([clipEmpty], 'aud-1', 'Audio 1', true);
    expect(c2.audioBuffers).toEqual({ 'autre.wav': null });
  });
});

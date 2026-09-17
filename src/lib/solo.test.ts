/**
 * Tests du module solo (mute/solo MIDI + audio indissociés).
 * Couvre la feature « Solo » (demande Eric 18/09/2026).
 */
import { describe, expect, it } from 'vitest';
import {
  audibleOnly,
  anySolo,
  countSolo,
  effectiveMute,
  hasSolo,
  isAudible,
  isSolo,
  toggleSolo,
  withEffectiveMutes,
} from './solo';

const T = (solo?: boolean, mute?: boolean) => ({ solo, mute });

describe('détection du solo', () => {
  it('isSolo / hasSolo', () => {
    expect(isSolo(T())).toBe(false);
    expect(isSolo(T(true))).toBe(true);
    expect(isSolo(null)).toBe(false);
    expect(hasSolo([T(), T(true)])).toBe(true);
    expect(hasSolo([T(), T()])).toBe(false);
    expect(countSolo([T(true), T(true), T()])).toBe(2);
  });

  it('anySolo croise MIDI et AUDIO (indissociables)', () => {
    expect(anySolo([T(), T()], [T(), T()])).toBe(false);
    // Solo côté MIDI → coupe aussi l'audio
    expect(anySolo([T(true)], [T()])).toBe(true);
    // Solo côté AUDIO → coupe aussi le MIDI
    expect(anySolo([T()], [T(false, false), T(true)])).toBe(true);
  });
});

describe('mute effectif', () => {
  it('sans solo : le mute explicite décide', () => {
    expect(effectiveMute(T(false, false), false)).toBe(false);
    expect(effectiveMute(T(false, true), false)).toBe(true);
  });

  it('avec solo : toute piste non solo est muette', () => {
    expect(effectiveMute(T(false, false), true)).toBe(true);
    expect(effectiveMute(T(true, false), true)).toBe(false);
  });

  it('avec solo : la piste solo s’entend même si son mute explicite est actif', () => {
    expect(effectiveMute(T(true, true), true)).toBe(false);
  });

  it('la piste solo reste muette sans solo actif (mute explicite)', () => {
    expect(effectiveMute(T(true, true), false)).toBe(true);
  });

  it('isAudible = inverse', () => {
    expect(isAudible(T(true, false), true)).toBe(true);
    expect(isAudible(T(false, false), true)).toBe(false);
  });
});

describe('application aux listes', () => {
  const midi = [T(false, false), T(true, false), T(false, true)];

  it('withEffectiveMutes ne mute que les non-solos quand un solo est actif', () => {
    const out = withEffectiveMutes(midi, true);
    expect(out.map(t => t.mute)).toEqual([true, false, true]);
    // liste d'origine intacte
    expect(midi.map(t => t.mute)).toEqual([false, false, true]);
  });

  it('withEffectiveMutes renvoie la MÊME liste quand aucun solo n’est actif', () => {
    expect(withEffectiveMutes(midi, false)).toBe(midi);
  });

  it('audibleOnly filtre les pistes coupées par le solo', () => {
    expect(audibleOnly(midi, true)).toEqual([midi[1]]);
    expect(audibleOnly(midi, false)).toEqual([midi[0], midi[1]]);
  });

  it('toggleSolo bascule un drapeau sans toucher aux autres', () => {
    expect(toggleSolo(T())).toBe(true);
    expect(toggleSolo(T(true))).toBe(false);
  });
});

describe('cas d’usage du mixeur', () => {
  it('solo sur une piste audio → les pistes MIDI sont mutées effectivement', () => {
    const midiTracks = [T(false, false), T(false, false)];
    const audioTracks = [T(false, false), T(true, false)];
    const on = anySolo(midiTracks, audioTracks);
    expect(on).toBe(true);
    expect(withEffectiveMutes(midiTracks, on).map(t => t.mute)).toEqual([true, true]);
    expect(audibleOnly(audioTracks, on).map(t => t.solo)).toEqual([true]);
  });

  it('aucun solo → mixage inchangé (mutes explicites seuls)', () => {
    const midiTracks = [T(false, true), T(false, false)];
    const audioTracks = [T(false, false)];
    const on = anySolo(midiTracks, audioTracks);
    expect(on).toBe(false);
    expect(withEffectiveMutes(midiTracks, on).map(t => t.mute)).toEqual([true, false]);
  });
});

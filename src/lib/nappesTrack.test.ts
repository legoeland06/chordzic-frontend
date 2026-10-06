import { describe, it, expect } from 'vitest';
import {
  nappesProgramFromMark,
  nappesProgramFromStructure,
  nappesSoundLabel,
  NAPPES_PROG_VIOLONS,
  NAPPES_PROG_PAD,
} from './nappesTrack';

describe('nappesTrack — balise <NAPPES> → piste Nappes (06/10/2026)', () => {
  it('reconnaît <NAPPES> (violons 48) et <NAPPES PAD> (warm 89)', () => {
    expect(nappesProgramFromMark('NAPPES')).toBe(NAPPES_PROG_VIOLONS);
    expect(nappesProgramFromMark('nappes')).toBe(NAPPES_PROG_VIOLONS);
    expect(nappesProgramFromMark('NAPPES PAD')).toBe(NAPPES_PROG_PAD);
    expect(nappesProgramFromMark('nappes warm pad')).toBe(NAPPES_PROG_PAD);
  });

  it('ignore les autres annotations / sections', () => {
    expect(nappesProgramFromMark('')).toBeNull();
    expect(nappesProgramFromMark('RIFF')).toBeNull();
    expect(nappesProgramFromMark('NO BASS')).toBeNull();
    expect(nappesProgramFromMark('Intro')).toBeNull();
    // « NAPPES » doit être un mot ENTIER (pas un préfixe).
    expect(nappesProgramFromMark('NAPPESX')).toBeNull();
  });

  it('structure : le dernier <NAPPES…> gagne, null si aucun', () => {
    expect(nappesProgramFromStructure([])).toBeNull();
    expect(nappesProgramFromStructure([{ mark: 'RIFF' }])).toBeNull();
    expect(nappesProgramFromStructure([{ mark: 'NAPPES' }])).toBe(NAPPES_PROG_VIOLONS);
    expect(
      nappesProgramFromStructure([{ mark: 'NAPPES' }, { tag: 'Couplet' }, { mark: 'NAPPES PAD' }]),
    ).toBe(NAPPES_PROG_PAD);
  });

  it('libellé du son tenu', () => {
    expect(nappesSoundLabel(NAPPES_PROG_VIOLONS)).toBe('violons');
    expect(nappesSoundLabel(NAPPES_PROG_PAD)).toBe('Pad 2 (warm)');
  });
});

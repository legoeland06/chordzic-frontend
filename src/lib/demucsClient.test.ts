import { describe, it, expect } from 'vitest';
import { parseDemucsProgress, stemLabel, stemKey, sortStems, ISOLATION_MODES, type IsolationModeId } from './demucsClient';

describe('demucsClient', () => {
  it('parseDemucsProgress lit le dernier pourcentage du journal', () => {
    expect(parseDemucsProgress([
      'Separating track',
      '\r  0%|   | 0.0/245.7 [00:00<?, ?seconds/s]',
      '\r 24%|██ | 58.5/245.7 [00:27<01:26, 2.17seconds/s]',
      '\r 52%|███| 128.7/245.7 [00:59<00:52, 2.23seconds/s]',
    ])).toBe(52);
    expect(parseDemucsProgress([])).toBeNull();
    expect(parseDemucsProgress(null)).toBeNull();
    expect(parseDemucsProgress(['100%|██| 245.7/245.7'])).toBe(100);
  });

  it('stemLabel traduit les stems Demucs', () => {
    expect(stemKey('/tmp/x/vocals.wav')).toBe('vocals');
    expect(stemLabel('vocals.wav')).toBe('Voix');
    expect(stemLabel('no_vocals.wav')).toBe('Accompagnement');
    expect(stemLabel('/home/legoeland/demucs_out/htdemucs/t/drums.wav')).toBe('Batterie');
    expect(stemLabel('no_drums.wav')).toBe('Sans batterie');
    expect(stemLabel('guitar.wav')).toBe('Guitare');
    expect(stemLabel('inconnu.wav')).toBe('inconnu');
  });

  it('sortStems ordonne voix → batterie → basse → autres → no_*', () => {
    const out = sortStems([
      { name: 'no_vocals.wav' },
      { name: 'other.wav' },
      { name: 'vocals.wav' },
      { name: 'drums.wav' },
      { name: 'bass.wav' },
      { name: 'piano.wav' },
      { name: 'guitar.wav' },
    ]).map(s => stemKey(s.name));
    expect(out).toEqual(['vocals', 'drums', 'bass', 'other', 'guitar', 'piano', 'no_vocals']);
  });

  it('les 6 modes d’isolation sont définis avec un modèle et un nombre de pistes', () => {
    const ids: IsolationModeId[] = ISOLATION_MODES.map(m => m.id);
    expect(ids).toEqual(['vocals', 'drums', 'bass', 'other', 'four', 'six']);
    for (const m of ISOLATION_MODES) {
      expect(m.model.length).toBeGreaterThan(0);
      expect(m.outCount).toBe(m.id === 'four' ? 4 : m.id === 'six' ? 6 : 2);
    }
    expect(ISOLATION_MODES.find(m => m.id === 'vocals')?.twoStems).toBe('vocals');
    expect(ISOLATION_MODES.find(m => m.id === 'six')?.model).toBe('htdemucs_6s');
    expect(ISOLATION_MODES.find(m => m.id === 'four')?.twoStems).toBeUndefined();
  });
});

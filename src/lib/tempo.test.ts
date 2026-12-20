import { describe, expect, it } from 'vitest';
import { clampTempo, formatTempo, normalizeTempo, parseTempoDraft, tempoKey } from './tempo';

describe('tempo décimal — helpers', () => {
  it('normalise à 2 décimales', () => {
    expect(normalizeTempo(172.65)).toBe(172.65);
    expect(normalizeTempo(172.654)).toBe(172.65);
    expect(normalizeTempo(172.656)).toBe(172.66);
    expect(normalizeTempo(Number.NaN)).toBe(120);
  });
  it('formate sans zéros inutiles', () => {
    expect(formatTempo(120)).toBe('120');
    expect(formatTempo(172.65)).toBe('172.65');
    expect(formatTempo(172.6)).toBe('172.6');
  });
  it('clé de bucket = même forme que le serveur', () => {
    expect(tempoKey(160)).toBe('160');
    expect(tempoKey(172.65)).toBe('172.65');
  });
  it('borne dans la fourchette UI', () => {
    expect(clampTempo(10)).toBe(40);
    expect(clampTempo(999)).toBe(260);
    expect(clampTempo(172.659)).toBe(172.66);
  });
  it('parse point, virgule et brouillon', () => {
    expect(parseTempoDraft('172.65')).toBe(172.65);
    expect(parseTempoDraft('172,65')).toBe(172.65);
    expect(parseTempoDraft('172.')).toBe(172);
    expect(parseTempoDraft('abc')).toBeNull();
    expect(parseTempoDraft('')).toBeNull();
  });
});

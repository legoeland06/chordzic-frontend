/**
 * Tests de la coloration du champ Accords & structure (30/10/2026).
 */
import { describe, expect, it } from 'vitest';
import { classifyTag, highlightLine } from './grilleHighlight';

const kinds = (line: string) => highlightLine(line).map(s => `${s.kind}:${s.text}`);

describe('classifyTag — familles de balises', () => {
  it('structure', () => {
    expect(classifyTag('Intro')).toBe('tag-struct');
    expect(classifyTag('Couplet')).toBe('tag-struct');
    expect(classifyTag('Refrain', true)).toBe('tag-struct');
  });

  it('style', () => {
    expect(classifyTag('REGGAE')).toBe('tag-style');
    expect(classifyTag('JAZZ')).toBe('tag-style');
    expect(classifyTag('SALSA')).toBe('tag-style');
    expect(classifyTag('NO BASS')).toBe('tag-style');
    expect(classifyTag('NAPPES PAD')).toBe('tag-style');
  });

  it('balises à valeur / auto-fermantes', () => {
    expect(classifyTag('TEMPO 142')).toBe('tag-self');
    expect(classifyTag('TRANSPO +4')).toBe('tag-self');
    expect(classifyTag('tempo')).toBe('tag-self');
  });

  it('balise inconnue -> structure (annotation)', () => {
    expect(classifyTag('MON BLOC')).toBe('tag-struct');
  });
});

describe('highlightLine — découpage typé', () => {
  it('balise de structure ouvrante + fermante', () => {
    expect(kinds('<Intro>')).toEqual(['tag-struct:<Intro>']);
    expect(kinds('</Intro>')).toEqual(['tag-struct:</Intro>']);
  });

  it('balise de style', () => {
    expect(kinds('<REGGAE>')).toEqual(['tag-style:<REGGAE>']);
  });

  it('balise à valeur (auto-fermante)', () => {
    expect(kinds('<TEMPO 142>')).toEqual(['tag-self:<TEMPO 142>']);
  });

  it('commentaire ** = toute la ligne, même avec un <', () => {
    expect(kinds('** RIFF <Intro>')).toEqual(['comment:** RIFF <Intro>']);
  });

  it('ligne d accords reste du texte brut', () => {
    expect(kinds('1:Fm9 2:Cm9 4:Dm7')).toEqual(['text:1:Fm9 2:Cm9 4:Dm7']);
  });

  it('texte AVANT et APRÈS une balise sur la même ligne', () => {
    expect(kinds('x <Intro> y')).toEqual(['text:x ', 'tag-struct:<Intro>', 'text: y']);
  });

  it('ligne vide -> un segment vide', () => {
    expect(kinds('')).toEqual(['text:']);
  });
});

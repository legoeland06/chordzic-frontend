/**
 * Tests de la RUBRIQUE courante (balise) affichée sous le repère du modal
 * circulaire (29/10/2026).
 */
import { describe, expect, it } from 'vitest';
import type { ChordData } from '../types/chord';
import { displayedSections, sectionAtChord } from './nowSection';

/** Accords factices : seul le couple (durée, chiffrage) compte pour les
 *  sections ; la longueur doit correspondre aux indices de la grille. */
const mk = (...chiffrages: string[]): ChordData[] =>
  chiffrages.map(c => ({ time: 4, chiffrage: c }) as ChordData);

const INPUT = [
  '<Intro>',
  '1:C 1:G',
  '<Couplet>',
  '1:Am 1:F',
  '<Couplet>',
  '2:Dm 2:G',
].join('\n');

// Intro (2) + Couplet 1 (2) + Couplet 2 (2) = 6 accords
const CHORDS = mk('C', 'G', 'Am', 'F', 'Dm', 'G');

describe('sectionAtChord (rubrique qui contient l accord en cours)', () => {
  it('trouve la rubrique du premier couplet, avec son numéro d occurrence', () => {
    expect(sectionAtChord(INPUT, CHORDS, 0)).toMatchObject({ tag: 'Intro', occurrence: 1, label: 'Intro' });
    expect(sectionAtChord(INPUT, CHORDS, 2)).toMatchObject({ tag: 'Couplet', occurrence: 1, label: 'Couplet' });
  });

  it('distingue la 2e occurrence du même tag (Couplet 2)', () => {
    expect(sectionAtChord(INPUT, CHORDS, 4)).toMatchObject({ tag: 'Couplet', occurrence: 2, label: 'Couplet 2' });
    expect(sectionAtChord(INPUT, CHORDS, 5)?.label).toBe('Couplet 2');
  });

  it('index invalide ou hors grille -> null', () => {
    expect(sectionAtChord(INPUT, CHORDS, -1)).toBeNull();
    expect(sectionAtChord(INPUT, CHORDS, 6)).toBeNull();
    expect(sectionAtChord(INPUT, [], 0)).toBeNull();
  });

  it('plage HORS balise -> null (aucune rubrique à afficher)', () => {
    const input = '1:C 1:G\n<Refrain>\n1:Am 1:F';
    const chords = mk('C', 'G', 'Am', 'F');
    expect(sectionAtChord(input, chords, 0)).toBeNull();
    expect(sectionAtChord(input, chords, 2)?.label).toBe('Refrain');
  });

  it('passages consécutifs IDENTIQUES regroupés (×N) : la rubrique reste trouvée', () => {
    const input = '<Couplet>\n1:Am 1:F\n<Couplet>\n1:Am 1:F';
    const chords = mk('Am', 'F', 'Am', 'F');
    const secs = displayedSections(input, chords);
    expect(secs).toHaveLength(1);          // une seule section affichée
    expect(secs[0].count).toBe(2);         // « ×2 »
    // L'index du SECOND passage tombe dans le même bloc affiché
    expect(sectionAtChord(input, chords, 2)).toMatchObject({ label: 'Couplet', count: 2 });
  });

  it('input désynchronisé (décompte différent) -> repli sans rubrique', () => {
    // 4 accords dans chords, 2 déclarés par l'input (debounce de l'éditeur)
    expect(sectionAtChord('<Intro>\n1:C 1:G', mk('C', 'G', 'Am', 'F'), 0)).toBeNull();
  });
});

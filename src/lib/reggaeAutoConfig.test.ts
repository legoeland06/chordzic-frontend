/**
 * Tests de la décision « faut-il créer la piste Percus ? » (auto-config reggae).
 * Demande d'Eric (20/09/2026) : « il faut ajouter la piste percus ».
 * Enjeu : ne JAMAIS convertir une piste mélodique existante en percussion.
 */
import { describe, expect, it } from 'vitest';
import {
  DRUMS_CHANNEL,
  PERCUS_CHANNEL,
  REGGAE_PERCUS_PATCH,
  shouldAddReggaePercus,
} from './reggaeAutoConfig';

const T = (channel: number, drums = false) => ({ channel, drums });

describe('shouldAddReggaePercus', () => {
  it('projet sans percussion ⇒ on AJOUTE la Percus', () => {
    expect(shouldAddReggaePercus([T(0), T(2), T(3), T(9), T(4)])).toBe(true);
    expect(shouldAddReggaePercus([])).toBe(true);
  });

  it('Percus déjà présente (canal 1, drums) ⇒ on n’ajoute rien', () => {
    expect(shouldAddReggaePercus([T(0), T(1, true), T(9, true)])).toBe(false);
  });

  it('percussion sur un AUTRE canal ⇒ pas de doublon', () => {
    expect(shouldAddReggaePercus([T(0), T(5, true), T(9, true)])).toBe(false);
  });

  it('canal 1 occupé par une piste MÉLODIQUE ⇒ JAMAIS de conversion destructive', () => {
    expect(shouldAddReggaePercus([T(0), T(1), T(9, true)])).toBe(false);
  });

  it('le kit du canal 9 ne compte pas comme « déjà une percus »', () => {
    expect(shouldAddReggaePercus([T(9, true)])).toBe(true);
    expect(DRUMS_CHANNEL).toBe(9);
  });

  it('la piste créée est bien une percussion au bon canal', () => {
    expect(PERCUS_CHANNEL).toBe(1);
    expect(REGGAE_PERCUS_PATCH.drums).toBe(true);
    expect(REGGAE_PERCUS_PATCH.label).toBe('Percus');
    expect(REGGAE_PERCUS_PATCH.mute).toBe(false);
  });
});

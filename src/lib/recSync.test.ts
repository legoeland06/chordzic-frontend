/**
 * Garde-fous de la synchro du départ (REC audio) : le morceau doit tomber sur
 * le clic du métronome, pas « quelques ms après ».
 */
import { describe, expect, it } from 'vitest';
import { REC_METRO_COMP_MS, cibleWallMs, delaiDepartMs } from './recSync';

describe('recSync — départ planifié du morceau sur le clic', () => {
  it('rend le temps restant jusqu’à l’échéance (pas de timer JS)', () => {
    // Échéance dans 900 ms → le moteur doit planifier un départ dans 900 ms.
    expect(delaiDepartMs(10_900, 10_000)).toBe(900);
  });

  it('ne rend jamais un délai négatif (échéance passée → départ immédiat)', () => {
    expect(delaiDepartMs(9_000, 10_000)).toBe(0);
    expect(delaiDepartMs(10_000, 10_000)).toBe(0);
  });

  it('la compensation AVANCE le morceau (valeur positive = plus tôt)', () => {
    // Si l'écoute dit « la musique est 6 ms en retard », on met 6 ms → le
    // départ est planifié 6 ms plus tôt.
    expect(delaiDepartMs(10_900, 10_000, 6)).toBe(894);
    // Une compensation supérieure au temps restant ne rend pas de délai négatif.
    expect(delaiDepartMs(10_005, 10_000, 50)).toBe(0);
  });

  it('la cible (ancre du clip) est l’instant ABSOLU visé, pas « maintenant »', () => {
    // performance.now() ≠ Date.now() : on ne mélange pas les deux horloges.
    expect(cibleWallMs(10_900, 5_000, 10_000)).toBe(5_900);
    expect(cibleWallMs(10_900, 5_000, 10_000, 6)).toBe(5_894);
  });

  it('la compensation par défaut est 0 (comportement inchangé sans calibration)', () => {
    expect(REC_METRO_COMP_MS).toBe(0);
  });
});

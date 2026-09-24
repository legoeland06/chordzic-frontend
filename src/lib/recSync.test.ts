/**
 * Garde-fous de la synchro du départ (REC audio) : le morceau doit tomber sur
 * le clic du métronome, pas « quelques ms après » (ou avant).
 */
import { describe, expect, it } from 'vitest';
import { REC_METRO_COMP_MS, cibleWallMs, delaiDepartMs } from './recSync';

describe('recSync — départ planifié du morceau sur le clic', () => {
  it('rend le temps restant jusqu’à l’échéance (aucune compensation demandée)', () => {
    expect(delaiDepartMs(10_900, 10_000, 0)).toBe(900);
  });

  it('applique PAR DÉFAUT la compensation calibrée (clic en avance → on avance le morceau)', () => {
    // Eric (24/09/2026) : « le clic est en avance d'environ 20 ms ».
    expect(REC_METRO_COMP_MS).toBe(20);
    expect(delaiDepartMs(10_900, 10_000)).toBe(900 - REC_METRO_COMP_MS);
  });

  it('ne rend jamais un délai négatif (échéance passée → départ immédiat)', () => {
    expect(delaiDepartMs(9_000, 10_000, 0)).toBe(0);
    expect(delaiDepartMs(10_000, 10_000, 0)).toBe(0);
    // Une compensation supérieure au temps restant ne rend pas de délai négatif.
    expect(delaiDepartMs(10_005, 10_000, 50)).toBe(0);
  });

  it('une compensation plus grande AVANCE davantage le morceau', () => {
    expect(delaiDepartMs(10_900, 10_000, 6)).toBe(894);
    expect(delaiDepartMs(10_900, 10_000, 30)).toBe(870);
  });

  it('la cible (ancre du clip) est l’instant ABSOLU visé, pas « maintenant »', () => {
    // performance.now() ≠ Date.now() : on ne mélange pas les deux horloges.
    expect(cibleWallMs(10_900, 5_000, 10_000, 0)).toBe(5_900);
    expect(cibleWallMs(10_900, 5_000, 10_000, 20)).toBe(5_880);
  });
});

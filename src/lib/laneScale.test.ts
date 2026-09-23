/**
 * Tests de l'échelle des LANES + fit-to-width (phase 1c).
 */
import { describe, expect, it } from 'vitest';
import { LANE_MIN_PPB, clampLanePpb, minLanePpb } from './laneScale';

describe('minLanePpb — fit-to-width', () => {
  it('viewport 1200 px / 100 temps → 12 px/temps (tout tient dans la largeur)', () => {
    expect(minLanePpb(1200, 100)).toBe(12);
  });

  it('zone ÉLARGIE → minimum PLUS GRAND (le morceau s’étale pour remplir)', () => {
    // Le cœur du besoin 1c : après un redimensionnement, le min doit suivre.
    expect(minLanePpb(1400, 100)).toBe(14);
    expect(minLanePpb(1400, 100)).toBeGreaterThan(minLanePpb(1200, 100));
  });

  it('morceau vide ou viewport nul → plancher absolu, jamais 0/NaN', () => {
    expect(minLanePpb(1200, 0)).toBe(LANE_MIN_PPB);
    expect(minLanePpb(0, 100)).toBe(LANE_MIN_PPB);
    expect(minLanePpb(-5, -5)).toBe(LANE_MIN_PPB);
  });
});

describe('clampLanePpb — zoom borné par le fit-to-width', () => {
  it('dézoomer sous le fit → remonte au fit (recalage après élargissement)', () => {
    // L’utilisateur était à 10 px/temps ; le panneau passe à 1400 px/100 temps
    // → le minimum devient 14 : l’échelle DOIT être relevée à 14.
    expect(clampLanePpb(10, 1400, 100, 192)).toBe(14);
  });

  it('zoom au-dessus du max → plafonné', () => {
    expect(clampLanePpb(1000, 1200, 100, 192)).toBe(192);
  });

  it('échelle dans les bornes → inchangée ; NaN → fit', () => {
    expect(clampLanePpb(50, 1200, 100, 192)).toBe(50);
    expect(clampLanePpb(Number.NaN, 1200, 100, 192)).toBe(12);
  });

  it('max incohérent (< fit) → le fit l’emporte', () => {
    expect(clampLanePpb(1, 1200, 100, 4)).toBe(12);
  });
});

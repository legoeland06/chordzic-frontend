/**
 * Garde-fous de la synchro du départ (REC audio) : le morceau doit tomber sur
 * le clic du métronome, pas « quelques ms après » (ou avant).
 */
// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  LECTURE_COMP_KEY, REC_COMP_KEY, REC_METRO_COMP_MS, cibleWallMs, delaiDepartMs,
  ecrireCompLectureMs, ecrireCompMs, lireCompLectureMs, lireCompMs,
} from './recSync';

describe('recSync — départ planifié du morceau sur le clic', () => {
  it('rend le temps restant jusqu’à l’échéance (aucune compensation demandée)', () => {
    expect(delaiDepartMs(10_900, 10_000, 0)).toBe(900);
  });

  it('PAR DÉFAUT : aucune compensation (le paramètre existe mais vaut 0)', () => {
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

  it('le décalage RÉGLÉ par l’utilisateur est lu, borné, et sert de défaut', () => {
    try { localStorage.removeItem(REC_COMP_KEY); } catch { /* ignore */ }
    expect(lireCompMs()).toBe(0);
    ecrireCompMs(35);
    expect(lireCompMs()).toBe(35);
    // Il pilote le calcul : +35 ms ⇒ le morceau part 35 ms plus tôt.
    expect(delaiDepartMs(10_900, 10_000)).toBe(900 - 35);
    expect(cibleWallMs(10_900, 5_000, 10_000)).toBe(5_000 + 865);
    // Bornes (±200 ms) : au-delà, c'est un autre problème.
    ecrireCompMs(9999);
    expect(lireCompMs()).toBe(200);
    ecrireCompMs(-9999);
    expect(lireCompMs()).toBe(-200);
    try { localStorage.removeItem(REC_COMP_KEY); } catch { /* ignore */ }
  });

  it('les décalages REC et LECTURE sont INDÉPENDANTS (chemins différents)', () => {
    try { localStorage.clear(); } catch { /* ignore */ }
    // Le REC est parfait à +65 ms (Eric, 25/09/2026) et ne doit PAS fuir dans la lecture.
    ecrireCompMs(65);
    expect(lireCompMs()).toBe(65);
    // ⚠️ La lecture NE reprend PAS le réglage du REC : à l'oreille (25/09/2026)
    // 0 ms est bien meilleur — les deux alignements n'ont pas le même biais.
    expect(lireCompLectureMs()).toBe(0);
    // La lecture a son propre réglage (clic ~200 ms en retard à l'écoute → +200).
    ecrireCompLectureMs(200);
    expect(lireCompLectureMs()).toBe(200);
    expect(lireCompMs()).toBe(65);
    // Bornes identiques.
    ecrireCompLectureMs(9999);
    expect(lireCompLectureMs()).toBe(200);
    expect(LECTURE_COMP_KEY).not.toBe(REC_COMP_KEY);
    try { localStorage.clear(); } catch { /* ignore */ }
  });
});

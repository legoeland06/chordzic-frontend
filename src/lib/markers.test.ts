/**
 * Tests du module markers — PISTE REPÈRES (demande Eric 18/09/2026).
 * Couvre : génération depuis la structure, anti-chevauchement, snap,
 * déplacements (bords + bande), sérialisation.
 */
import { describe, expect, it } from 'vitest';
import {
  MIN_MARKER_BEATS,
  addMarkerAt,
  autoMarkersFromStructure,
  colorForTag,
  freeSlotAt,
  hexToRgb,
  makeMarker,
  markerAtBeat,
  markersFromDoc,
  markersToDoc,
  markerTotalBeats,
  moveMarkerEdge,
  moveMarkerWhole,
  nextMarkerColor,
  normalizeMarkers,
  removeMarker,
  rgbToHex,
  setMarkerRange,
  shadeHex,
  syncMarkers,
  updateMarker,
  type MarkerDoc,
} from './markers';

const M = (id: string, startBeat: number, endBeat: number, extra: Partial<MarkerDoc> = {}): MarkerDoc => ({
  id, label: id, startBeat, endBeat, color: '#2f5bd8', ...extra,
});

describe('couleurs', () => {
  it('hex ↔ rgb', () => {
    expect(hexToRgb('#2f5bd8')).toEqual([47, 91, 216]);
    expect(rgbToHex(47, 91, 216)).toBe('#2f5bd8');
    expect(hexToRgb('nope')).toEqual([0, 0, 0]);
  });

  it('shadeHex éclaircit / assombrit, borné', () => {
    expect(shadeHex('#000000', 1)).toBe('#ffffff');
    expect(shadeHex('#ffffff', -1)).toBe('#000000');
    expect(shadeHex('#808080', 0)).toBe('#808080');
  });

  it('colorForTag : familles connues + nuances par occurrence', () => {
    expect(colorForTag('Couplet', 1)).toBe(colorForTag('Couplet', 1));
    expect(colorForTag('Couplet', 2)).not.toBe(colorForTag('Couplet', 1));
    // tag inconnu : une couleur de la palette (jamais vide)
    expect(colorForTag('Zorglub', 1)).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('nextMarkerColor évite les couleurs déjà prises', () => {
    const used = [{ color: '#2f5bd8' }, { color: '#2f9e5f' }];
    const c = nextMarkerColor(used);
    expect(c).not.toBe('#2f5bd8');
    expect(c).not.toBe('#2f9e5f');
  });
});

describe('autoMarkersFromStructure — repères créés AVANT toute action utilisateur', () => {
  it('exemple d’Eric : <Intro>1:Cm 1:Dm</Intro> → Intro de 1.1 à 3.1 (2 mesures)', () => {
    const structure = [{ beat: 0, tag: 'Intro' }, { beat: 8, tag: 'Couplet' }];
    const out = autoMarkersFromStructure(structure, 16);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ label: 'Intro', startBeat: 0, endBeat: 8, auto: true });
    expect(out[1]).toMatchObject({ label: 'Couplet', startBeat: 8, endBeat: 16, auto: true });
    // Couleurs DIFFÉRENTES par type de section
    expect(out[0].color).not.toBe(out[1].color);
  });

  it('dernière section : court jusqu’à la fin du morceau', () => {
    const out = autoMarkersFromStructure([{ beat: 4, tag: 'Pont' }], 20);
    expect(out[0]).toMatchObject({ startBeat: 4, endBeat: 20 });
  });

  it('aucune balise → aucun repère ; balises superposées ignorées', () => {
    expect(autoMarkersFromStructure([], 16)).toEqual([]);
    expect(autoMarkersFromStructure(undefined, 16)).toEqual([]);
    const dup = autoMarkersFromStructure([{ beat: 4, tag: 'A' }, { beat: 4, tag: 'B' }], 16);
    expect(dup).toHaveLength(1);
  });

  it('les annotations (mark) ne créent PAS de repères', () => {
    const out = autoMarkersFromStructure([{ beat: 0, mark: 'FILL', end_beat: 4, depth: 0 }, { beat: 4, tag: 'Couplet' }], 16);
    expect(out.map(m => m.label)).toEqual(['Couplet']);
  });
});

describe('normalizeMarkers — tri, bornes, ANTI-CHEVAUCHEMENT', () => {
  it('trie par début et borne la fin sur le suivant', () => {
    const out = normalizeMarkers([M('b', 8, 20), M('a', 0, 30)], 16);
    expect(out.map(m => [m.id, m.startBeat, m.endBeat])).toEqual([['a', 0, 8], ['b', 8, 16]]);
  });

  it('jamais d’intervalle vide (longueur minimale)', () => {
    const out = normalizeMarkers([M('a', 4, 4)], 16);
    expect(out[0].endBeat - out[0].startBeat).toBeGreaterThanOrEqual(MIN_MARKER_BEATS);
  });

  it('borne la fin sur la durée du morceau', () => {
    const out = normalizeMarkers([M('a', 8, 99)], 16);
    expect(out[0].endBeat).toBe(16);
  });

  it('à début égal, un repère MANUEL passe devant l’automatique', () => {
    const out = normalizeMarkers([M('auto', 0, 8, { auto: true }), M('main', 0, 8)], 16);
    expect(out[0].id).toBe('main');
  });
});

describe('syncMarkers — régénération depuis la structure, éditions conservées', () => {
  it('crée les repères automatiques et CONSERVE les manuels (sans chevauchement)', () => {
    const manuel = M('m1', 12, 16, { label: 'Mon repère' });
    const out = syncMarkers([manuel], [{ beat: 0, tag: 'Intro' }, { beat: 8, tag: 'Couplet' }], 20);
    // Les 2 sections auto + le repère manuel, dans l'ordre de la timeline.
    expect(out.map(m => m.label)).toEqual(['Intro', 'Couplet', 'Mon repère']);
    // Le repère automatique « Couplet » a été RÉDUIT pour laisser la place
    // au manuel : aucun chevauchement.
    for (let i = 1; i < out.length; i++) expect(out[i].startBeat).toBeGreaterThanOrEqual(out[i - 1].endBeat);
    expect(out[1].endBeat).toBe(12);
  });

  it('un repère édité (auto → false) survit à un changement de structure', () => {
    const auto = autoMarkersFromStructure([{ beat: 0, tag: 'Intro' }], 16);
    const edited = updateMarker(auto, auto[0].id, { label: 'Mon Intro', color: '#123456' }, 16);
    expect(edited[0].auto).toBeFalsy();
    const resynced = syncMarkers(edited, [{ beat: 0, tag: 'Intro' }, { beat: 8, tag: 'Refrain' }], 16);
    const monIntro = resynced.find(m => m.label === 'Mon Intro');
    expect(monIntro).toBeDefined();
    expect(monIntro?.color).toBe('#123456');
  });

  it('régénération : les repères auto suivent la nouvelle structure', () => {
    const first = syncMarkers([], [{ beat: 0, tag: 'Intro' }], 16);
    const second = syncMarkers(first, [{ beat: 0, tag: 'Intro' }, { beat: 8, tag: 'Refrain' }], 16);
    expect(second.map(m => m.label)).toEqual(['Intro', 'Refrain']);
  });
});

describe('déplacements — snap-to-grid et non-chevauchement', () => {
  it('bord gauche : snap + borné par le repère précédent', () => {
    const ms = [M('a', 0, 8), M('b', 8, 16)];
    const moved = moveMarkerEdge(ms, 'b', 'start', 5.3, { snapUnit: 1, snapEnabled: true });
    expect(moved[1].startBeat).toBe(8); // borné par la fin de a
    const moved2 = moveMarkerEdge(ms, 'b', 'start', 12.4, { snapUnit: 1, snapEnabled: true });
    expect(moved2[1].startBeat).toBe(12);
  });

  it('bord droit : jamais au-delà du suivant ni sous le minimum', () => {
    const ms = [M('a', 0, 8), M('b', 8, 16), M('c', 16, 20)];
    const moved = moveMarkerEdge(ms, 'b', 'end', 25, {});
    expect(moved[1].endBeat).toBe(16); // borné par le début de c
    const shrink = moveMarkerEdge(ms, 'b', 'end', 8, {});
    expect(shrink[1].endBeat).toBe(8 + MIN_MARKER_BEATS);
  });

  it('sans snap : position libre', () => {
    const ms = [M('a', 0, 8)];
    const moved = moveMarkerEdge(ms, 'a', 'end', 5.37, { snapEnabled: false });
    expect(moved[0].endBeat).toBeCloseTo(5.37, 6);
  });

  it('bande entière : largeur conservée, bornée par les voisins', () => {
    const ms = [M('a', 0, 4), M('b', 8, 12), M('c', 20, 24)];
    const moved = moveMarkerWhole(ms, 'b', 4, { snapUnit: 1 });
    expect(moved[1]).toMatchObject({ startBeat: 12, endBeat: 16 });
    const blocked = moveMarkerWhole(ms, 'b', -100, { snapUnit: 1 });
    expect(blocked[1].startBeat).toBe(4); // bute sur la fin de a
    const blocked2 = moveMarkerWhole(ms, 'b', 100, { snapUnit: 1 });
    expect(blocked2[1].endBeat).toBe(20); // bute sur le début de c
  });

  it('un repère déplacé devient MANUEL (auto → false)', () => {
    const ms = [M('a', 0, 4, { auto: true }), M('b', 8, 12)];
    const moved = moveMarkerEdge(ms, 'a', 'end', 6, {});
    expect(moved[0].auto).toBeFalsy();
  });

  it('setMarkerRange : drag absolu borné (bords + bande)', () => {
    const ms = [M('a', 0, 4), M('b', 8, 12), M('c', 20, 24)];
    // Bande entière déplacée à 12 (largeur conservée)
    expect(setMarkerRange(ms, 'b', 12, 16, { snapUnit: 1, totalBeats: 30 })[1])
      .toMatchObject({ startBeat: 12, endBeat: 16 });
    // Bute sur le voisin de gauche (fin de a = 4)
    expect(setMarkerRange(ms, 'b', 0, 4, { snapUnit: 1, totalBeats: 30 })[1]).toMatchObject({ startBeat: 4 });
    // Bute sur le voisin de droite (début de c = 20)
    expect(setMarkerRange(ms, 'b', 40, 44, { snapUnit: 1, totalBeats: 30 })[1].endBeat).toBe(20);
    // Jamais d'intervalle vide
    const tiny = setMarkerRange(ms, 'b', 10, 10, { snapUnit: 1, totalBeats: 30 })[1];
    expect(tiny.endBeat - tiny.startBeat).toBeGreaterThanOrEqual(MIN_MARKER_BEATS);
  });

  it('déplacement sans changement → même référence (pas de re-render)', () => {
    const ms = [M('a', 0, 8)];
    expect(moveMarkerEdge(ms, 'a', 'start', 0, {})).toBe(ms);
    expect(moveMarkerWhole(ms, 'a', 0, {})).toBe(ms);
    expect(moveMarkerEdge(ms, 'inconnu', 'start', 3, {})).toBe(ms);
  });
});

describe('ajout / suppression / recherche', () => {
  it('addMarkerAt crée dans l’espace libre', () => {
    const ms = [M('a', 0, 4), M('b', 8, 12)];
    const { markers, marker } = addMarkerAt(ms, 4, { snapUnit: 1, widthBeats: 4, totalBeats: 16 });
    expect(marker).not.toBeNull();
    expect(markers.map(m => [m.startBeat, m.endBeat])).toEqual([[0, 4], [4, 8], [8, 12]]);
  });

  it('addMarkerAt réduit la largeur si l’espace est petit', () => {
    const ms = [M('a', 0, 4), M('b', 6, 8)];
    const { marker } = addMarkerAt(ms, 4, { snapUnit: 1, widthBeats: 8, totalBeats: 16 });
    expect(marker).toMatchObject({ startBeat: 4, endBeat: 6 });
  });

  it('addMarkerAt refuse un emplacement saturé', () => {
    const ms = [M('a', 0, 8), M('b', 8, 16)];
    const { markers, marker } = addMarkerAt(ms, 0, { snapUnit: 1, totalBeats: 16, widthBeats: 4 });
    expect(marker).toBeNull();
    expect(markers).toBe(ms);
  });

  it('addMarkerAt refuse un beat situé DANS un repère existant', () => {
    const ms = [M('a', 0, 8)];
    const { markers, marker } = addMarkerAt(ms, 4, { snapUnit: 1, totalBeats: 16, widthBeats: 4 });
    expect(marker).toBeNull();
    expect(markers).toBe(ms);
  });

  it('freeSlotAt : beat dans un repère → créneau vide (création impossible)', () => {
    expect(freeSlotAt([M('a', 0, 8)], 4)).toEqual({ prevEnd: 8, nextStart: 8 });
  });

  it('freeSlotAt donne les bornes libres', () => {
    const ms = [M('a', 0, 4), M('b', 8, 12)];
    expect(freeSlotAt(ms, 6)).toEqual({ prevEnd: 4, nextStart: 8 });
  });

  it('markerAtBeat trouve l’intervalle couvrant (fin exclusive)', () => {
    const ms = [M('a', 0, 4), M('b', 4, 8)];
    expect(markerAtBeat(ms, 0)?.id).toBe('a');
    expect(markerAtBeat(ms, 3.9)?.id).toBe('a');
    expect(markerAtBeat(ms, 4)?.id).toBe('b');
    expect(markerAtBeat(ms, 9)).toBeNull();
  });

  it('removeMarker / updateMarker', () => {
    const ms = [M('a', 0, 4), M('b', 4, 8)];
    expect(removeMarker(ms, 'a').map(m => m.id)).toEqual(['b']);
    const up = updateMarker(ms, 'b', { label: 'Refrain', color: '#abcdef' }, 16);
    expect(up[1]).toMatchObject({ label: 'Refrain', color: '#abcdef' });
  });

  it('updateMarker borne dans la durée du morceau', () => {
    const ms = [M('a', 0, 4)];
    const up = updateMarker(ms, 'a', { endBeat: 999 }, 10);
    expect(up[0].endBeat).toBe(10);
  });

  it('makeMarker garantit un intervalle non vide + couleur', () => {
    const m = makeMarker('X', 4, 2);
    expect(m.endBeat).toBeGreaterThan(m.startBeat);
    expect(m.color).toMatch(/^#[0-9a-f]{6}$/);
    expect(m.id).toBeTruthy();
  });
});

describe('sérialisation du document', () => {
  it('aller-retour fidèle', () => {
    const ms = [M('a', 0, 8, { label: 'Intro', auto: true }), M('b', 8, 16, { label: 'Couplet', color: '#2f9e5f' })];
    const doc = markersToDoc(ms);
    expect(doc[0].auto).toBe(true);
    const back = markersFromDoc(doc);
    expect(back).toEqual(ms);
  });

  it('document invalide → repères nettoyés (jamais de crash)', () => {
    expect(markersFromDoc(null)).toEqual([]);
    expect(markersFromDoc('nope')).toEqual([]);
    expect(markersFromDoc([{ startBeat: 4 }])).toEqual([]);
    const mixed = markersFromDoc([
      { id: 'x', label: 'Bon', startBeat: 0, endBeat: 4, color: 'bleu' },
      { startBeat: 8, endBeat: 8 },
    ]);
    expect(mixed).toHaveLength(1);
    expect(mixed[0].color).toMatch(/^#[0-9a-f]{6}$/); // couleur invalide → palette
  });
});

describe('markerTotalBeats — la fin du morceau ne doit pas « dépasser » (bug du 20/09/2026)', () => {
  it('REGRESSION : un dépassement d’HUMANISATION (< 1/16) est absorbé', () => {
    // Mesuré en réel sur une grille de 8 mesures : les drums humanisées
    // finissent à 32,0146 (au lieu de 32) → les repères s'étiraient à 33
    // (Math.ceil) et « dépassaient d'un temps » après un Play + actualisation.
    expect(markerTotalBeats(32, 32.0146)).toBe(32);
    expect(markerTotalBeats(32, 32.0624)).toBe(32);
    // Le cas exact du moteur : micro-timing max de la drums (1/48 de temps).
    expect(markerTotalBeats(32, 32 + 1 / 48)).toBe(32);
  });

  it('un VRAI dépassement de contenu est conservé (arrondi au temps supérieur)', () => {
    expect(markerTotalBeats(32, 32.5)).toBe(33);   // note posée après la mesure
    expect(markerTotalBeats(32, 33)).toBe(33);
    expect(markerTotalBeats(32.5, 32.5)).toBe(33); // grille avec des croches
  });

  it('minimum d’affichage et accords seuls', () => {
    expect(markerTotalBeats(0, 0)).toBe(16);      // 4 mesures par défaut
    expect(markerTotalBeats(32, 0)).toBe(32);     // 8 mesures sans aucune note
    expect(markerTotalBeats(31.995, 0)).toBe(32); // accord très légèrement court
  });

  it('les repères de structure ne dépassent JAMAIS la fin du contenu', () => {
    const structure = [
      { beat: 0, tag: 'Intro' }, { beat: 16, tag: 'Couplet' },
    ] as never;
    const total = markerTotalBeats(32, 32.0146);
    const markers = syncMarkers([], structure, total);
    expect(markers.map(m => m.endBeat)).toEqual([16, 32]);
    expect(Math.max(...markers.map(m => m.endBeat))).toBeLessThanOrEqual(32);
  });
});

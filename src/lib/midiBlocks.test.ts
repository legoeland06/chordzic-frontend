/**
 * Tests des BLOCS MIDI (Option A, 30/10/2026) : dérivation, découpe,
 * édition des notes (scinder / couper / coller / répéter / déplacer) et
 * (dé)sérialisation du document.
 */
import { describe, expect, it } from 'vitest';
import type { PianoNote } from './pianoRollTypes';
import {
  MIDI_BLOCK_MIN_BEATS, blockAtBeat, clampNotesToBlocks, deriveBlocks, growBlocksToInclude, insertBlock, midiBlocksFromDoc,
  midiBlocksToDoc, moveBlock, moveNotesInRange, normalizeBlocks, notesInRange,
  pasteNotes, removeBlockAt, removeNotesInRange, repeatNotesInRange, resizeBlockEdge,
  splitBlockAt, splitNotesAt, dropNotesInMutedBlocks, cutBeatForBlock,
} from './midiBlocks';

const n = (id: string, startTime: number, duration: number, pitch = 60, velocity = 80): PianoNote =>
  ({ id, startTime, duration, pitch, velocity });

describe('deriveBlocks — blocs dérivés du contenu', () => {
  it('une région par groupe de mesures contiguës contenant des notes', () => {
    // mesure 0 (0-4), mesure 1 vide, mesures 2-3 (8-16)
    // a = mesure 0 · b (9 → 11) = mesure 2 seulement (8-12)
    const blocks = deriveBlocks([n('a', 1, 1), n('b', 9, 2)], 16, 4);
    expect(blocks.map(b => [b.startBeat, b.endBeat])).toEqual([[0, 4], [8, 12]]);
  });

  it('aucune note -> aucun bloc · total nul -> aucun bloc', () => {
    expect(deriveBlocks([], 16, 4)).toEqual([]);
    expect(deriveBlocks([n('a', 0, 1)], 0, 4)).toEqual([]);
  });

  it('note à cheval sur deux mesures -> bloc jusqu\'à la fin de la seconde', () => {
    const blocks = deriveBlocks([n('a', 3, 3)], 16, 4); // 3 → 6
    expect(blocks.map(b => [b.startBeat, b.endBeat])).toEqual([[0, 8]]);
  });
});

describe('normalizeBlocks — tri, bornes, chevauchements', () => {
  it('trie, borne à [0, total] et fusionne les chevauchements', () => {
    const out = normalizeBlocks([
      { id: 'b', startBeat: 8, endBeat: 30 },
      { id: 'a', startBeat: -4, endBeat: 2 },
      { id: 'c', startBeat: 6, endBeat: 10 },
    ], 24);
    expect(out.map(b => [b.startBeat, b.endBeat])).toEqual([[0, 2], [6, 24]]);
  });

  it('rejette un bloc trop court', () => {
    expect(normalizeBlocks([{ id: 'x', startBeat: 4, endBeat: 4 + MIDI_BLOCK_MIN_BEATS / 2 }], 16)).toEqual([]);
  });
});

describe('blocs — sélection et découpe', () => {
  const blocks = [
    { id: 'b1', startBeat: 0, endBeat: 8 },
    { id: 'b2', startBeat: 12, endBeat: 20 },
  ];

  it('blockAtBeat respecte la borne de fin (exclue)', () => {
    expect(blockAtBeat(blocks, 0)?.id).toBe('b1');
    expect(blockAtBeat(blocks, 7.99)?.id).toBe('b1');
    expect(blockAtBeat(blocks, 8)).toBeNull();     // trou
    expect(blockAtBeat(blocks, 20)).toBeNull();    // fin exclue
  });

  it('splitBlockAt crée deux blocs à la coupure', () => {
    const out = splitBlockAt(blocks, 4);
    expect(out.map(b => [b.startBeat, b.endBeat])).toEqual([[0, 4], [4, 8], [12, 20]]);
    expect(new Set(out.map(b => b.id)).size).toBe(3); // ids distincts
  });

  it('splitBlockAt refuse une coupure sur un bord (bloc trop court)', () => {
    expect(splitBlockAt(blocks, 0)).toBe(blocks);
    expect(splitBlockAt(blocks, 20)).toBe(blocks);
  });

  it('removeBlockAt + insertBlock + moveBlock', () => {
    expect(removeBlockAt(blocks, 4).map(b => b.id)).toEqual(['b2']);
    const withNew = insertBlock(blocks, 24, 28);
    expect(withNew).toHaveLength(3);
    const moved = moveBlock(withNew, 'b2', -4, 32);
    expect(moved.find(b => b.id === 'b2')).toMatchObject({ startBeat: 8, endBeat: 16 });
    // borné : ne sort pas de [0, total]
    expect(moveBlock(withNew, 'b1', -99, 32).find(b => b.id === 'b1')?.startBeat).toBe(0);
  });

  it('moveBlock bute contre les voisins — jamais de fusion ni de disparition', () => {
    const list = [
      { id: 'a', startBeat: 0, endBeat: 4 },
      { id: 'b', startBeat: 4, endBeat: 8 },
    ];
    // Glisser b sur a : bloqué (même tableau = aucun re-render)
    expect(moveBlock(list, 'b', -2, 16)).toBe(list);
    // Vers la droite : autorisé, taille conservée
    expect(moveBlock(list, 'b', 2, 16).find(x => x.id === 'b')).toMatchObject({ startBeat: 6, endBeat: 10 });
    // Après normalisation, les DEUX blocs existent toujours
    const moved = moveBlock(list, 'b', 2, 16);
    expect(normalizeBlocks(moved, 16).map(x => x.id)).toEqual(['a', 'b']);
  });
});

describe('édition des NOTES d\'un bloc', () => {
  const notes = [n('a', 0, 4), n('b', 4, 4), n('c', 10, 2, 64)];

  it('notesInRange recadre sur le début du bloc (presse-papier)', () => {
    const clip = notesInRange(notes, 4, 12);
    expect(clip.map(x => [x.startTime, x.duration])).toEqual([[0, 4], [6, 2]]);
  });

  it('notesInRange TRONQUE une note à cheval (pas de duplication)', () => {
    const clip = notesInRange([n('x', 0, 8)], 2, 6);
    expect(clip).toHaveLength(1);
    expect(clip[0]).toMatchObject({ startTime: 0, duration: 4 });
  });

  it('splitNotesAt coupe une note qui traverse la coupure', () => {
    const out = splitNotesAt([n('x', 0, 8)], 3);
    expect(out.map(x => [x.startTime, x.duration])).toEqual([[0, 3], [3, 5]]);
    expect(out[1].id).not.toBe(out[0].id);
  });

  it('splitNotesAt ne touche pas une note qui commence ou finit pile dessus', () => {
    expect(splitNotesAt([n('x', 4, 4)], 4)).toHaveLength(1);
  });

  it('removeNotesInRange supprime les notes du bloc, TRONQUE celles qui dépassent', () => {
    // a (0-6) déborde à gauche · d (2-14) traverse tout le bloc
    const out = removeNotesInRange([n('a', 0, 6), n('d', 2, 12)], 4, 12);
    expect(out.map(x => [x.startTime, x.duration])).toEqual([[0, 4], [2, 2], [12, 2]]);
    expect(out.every(x => x.duration > 0)).toBe(true);
  });

  it('pasteNotes colle à la position demandée avec de NOUVEAUX ids', () => {
    const clip = notesInRange(notes, 0, 8);
    const out = pasteNotes(notes, clip, 16);
    const pasted = out.slice(notes.length);
    expect(pasted.map(x => x.startTime)).toEqual([16, 20]);
    expect(pasted.every(x => !notes.some(o => o.id === x.id))).toBe(true);
  });

  it('repeatNotesInRange duplique N fois à la suite', () => {
    const { notes: out, endBeat } = repeatNotesInRange(notes, 0, 8, 3);
    expect(endBeat).toBe(24);
    // passage 2 : a relatif 0 -> 8 ; b relatif 4 -> 12
    expect(out.filter(x => x.startTime === 8)).toHaveLength(1);
    expect(out.filter(x => x.startTime === 12)).toHaveLength(1);
    // passage 3 : 16 et 20
    expect(out.filter(x => x.startTime === 16)).toHaveLength(1);
    expect(out.filter(x => x.startTime === 20)).toHaveLength(1);
  });

  it('repeatNotesInRange(1) ne change rien', () => {
    const r = repeatNotesInRange(notes, 0, 8, 1);
    expect(r.notes).toBe(notes);
    expect(r.endBeat).toBe(8);
  });

  it('moveNotesInRange décale seulement les notes du bloc', () => {
    const out = moveNotesInRange(notes, 0, 8, 4);
    expect(out.find(x => x.id === 'a')?.startTime).toBe(4);
    expect(out.find(x => x.id === 'b')?.startTime).toBe(8);
    expect(out.find(x => x.id === 'c')?.startTime).toBe(10); // hors bloc : inchangée
  });
});

describe('(dé)sérialisation du document', () => {
  it('aller-retour stable', () => {
    const map = {
      '0': [{ id: 'b1', startBeat: 0, endBeat: 8 }],
      '2': [{ id: 'b2', startBeat: 4, endBeat: 12 }],
    };
    expect(midiBlocksFromDoc(midiBlocksToDoc(map), 16)).toEqual(map);
  });

  it('ignore les entrées invalides et normalise', () => {
    const out = midiBlocksFromDoc({
      '0': [{ startBeat: 0, endBeat: 8 }, { startBeat: 'x', endBeat: 4 }, null],
      '3': 'pas un tableau',
    }, 16);
    expect(out['0']).toHaveLength(1);
    expect(out['0'][0].id).toBeTruthy();
    expect(out['3']).toBeUndefined();
    expect(midiBlocksFromDoc(null, 16)).toEqual({});
  });

  it('conserve un canal VIDÉ (dernier bloc supprimé ne réapparaît pas)', () => {
    expect(midiBlocksToDoc({ '0': [] })).toEqual({ '0': [] });
    expect(midiBlocksFromDoc({ '0': [] }, 16)).toEqual({ '0': [] });
    // Un canal absent reste absent → dérivation autorisée pour les anciens projets
    expect(midiBlocksFromDoc({}, 16)).toEqual({});
  });
});

describe('clampNotesToBlocks — fenêtre de LECTURE (trim non destructif)', () => {
  const blocks = [{ id: 'b', startBeat: 0, endBeat: 8 }];

  it('aucun bloc -> toutes les notes jouent (comportement historique)', () => {
    const notes = [n('a', 0, 2), n('b', 20, 2)];
    expect(clampNotesToBlocks(notes, [])).toBe(notes);
  });

  it('note qui COMMENCE hors du bloc -> ne joue pas', () => {
    const out = clampNotesToBlocks([n('a', 0, 2), n('b', 9, 2)], blocks);
    expect(out.map(x => x.id)).toEqual(['a']);
  });

  it('note qui DÉPASSE la borne -> coupée à la borne (document intact)', () => {
    const notes = [n('a', 6, 6)]; // 6 -> 12, bloc finit à 8
    const out = clampNotesToBlocks(notes, blocks);
    expect(out[0].duration).toBe(2);
    expect(notes[0].duration).toBe(6); // la source n'est PAS modifiée
  });

  it('note entièrement dedans -> renvoyée telle quelle (même référence)', () => {
    const note = n('a', 1, 2);
    expect(clampNotesToBlocks([note], blocks)[0]).toBe(note);
  });
});

describe('resizeBlockEdge — déplacement de borne (non destructif)', () => {
  const blocks = [
    { id: 'b1', startBeat: 0, endBeat: 8 },
    { id: 'b2', startBeat: 12, endBeat: 20 },
  ];

  it('borne droite : rien à droite -> on peut étendre', () => {
    const out = resizeBlockEdge(blocks, 'b2', 'right', 26);
    expect(out[1]).toMatchObject({ startBeat: 12, endBeat: 26 });
  });

  it('borne droite : bloquée par le bloc suivant', () => {
    const out = resizeBlockEdge(blocks, 'b1', 'right', 16);
    expect(out[0].endBeat).toBe(12); // pas au-delà du suivant
  });

  it('borne gauche : bloquée par le bloc précédent et longueur minimale', () => {
    expect(resizeBlockEdge(blocks, 'b2', 'left', 2)[1].startBeat).toBe(8);   // butée = fin b1
    expect(resizeBlockEdge(blocks, 'b2', 'left', 19.99)[1].startBeat).toBe(20 - MIDI_BLOCK_MIN_BEATS);
  });

  it('déplacement sans effet -> même tableau (pas de re-render inutile)', () => {
    expect(resizeBlockEdge(blocks, 'b1', 'left', 0)).toBe(blocks);
    expect(resizeBlockEdge(blocks, 'inconnu', 'right', 9)).toBe(blocks);
  });
});

describe('growBlocksToInclude — ré-agrandir le bloc autour d une note éditée', () => {
  const blocks = [{ id: 'b', startBeat: 0, endBeat: 8 }];

  it('note déjà couverte -> blocs inchangés (même référence)', () => {
    expect(growBlocksToInclude(blocks, { startTime: 2, duration: 1 }, 64)).toBe(blocks);
  });

  it('note à droite du bloc -> la borne droite s étend', () => {
    const out = growBlocksToInclude(blocks, { startTime: 10, duration: 2 }, 64);
    expect(out[0]).toMatchObject({ startBeat: 0, endBeat: 12 });
  });

  it('note à gauche du bloc -> la borne gauche s étend', () => {
    const out = growBlocksToInclude([{ id: 'b', startBeat: 8, endBeat: 16 }], { startTime: 5, duration: 1 }, 64);
    expect(out[0]).toMatchObject({ startBeat: 5, endBeat: 16 });
  });

  it('aucun bloc -> un bloc d une mesure est créé autour de la note', () => {
    const out = growBlocksToInclude([], { startTime: 9, duration: 1 }, 64);
    expect(out).toHaveLength(1);
    expect(out[0].startBeat).toBe(8);
    expect(out[0].endBeat).toBe(12);
  });

  it('choisit le bloc le plus PROCHE', () => {
    const two = [{ id: 'a', startBeat: 0, endBeat: 4 }, { id: 'b', startBeat: 20, endBeat: 24 }];
    const out = growBlocksToInclude(two, { startTime: 5, duration: 1 }, 64);
    expect(out[0].endBeat).toBe(6);   // étendu côté bloc A
    expect(out[1]).toEqual(two[1]);   // bloc B intact
  });
});

describe('dropNotesInMutedBlocks', () => {
  const note = (startTime: number, id = String(startTime)) => ({ id, startTime, duration: 1, pitch: 60, velocity: 90 }) as never;
  it('sans bloc muet, renvoie les notes telles quelles', () => {
    const notes = [note(0), note(4)];
    expect(dropNotesInMutedBlocks(notes, [{ id: 'a', startBeat: 0, endBeat: 8 }])).toHaveLength(2);
  });
  it('retire les notes qui commencent dans un bloc muet', () => {
    const notes = [note(0), note(4), note(8)];
    const blocks = [{ id: 'a', startBeat: 0, endBeat: 4 }, { id: 'b', startBeat: 4, endBeat: 8, muted: true }];
    expect(dropNotesInMutedBlocks(notes, blocks).map(n => n.startTime)).toEqual([0, 8]);
  });
});

describe('muted — préservation du drapeau', () => {
  it('normalizeBlocks conserve muted', () => {
    const out = normalizeBlocks([{ id: 'a', startBeat: 0, endBeat: 4, muted: true }], 100);
    expect(out[0].muted).toBe(true);
  });
  it('aller-retour document conserve muted', () => {
    const map = { '1': [{ id: 'a', startBeat: 0, endBeat: 4, muted: true }] };
    const doc = midiBlocksToDoc(map as never);
    expect((doc['1'][0] as { muted?: boolean }).muted).toBe(true);
    const back = midiBlocksFromDoc(doc, 100);
    expect(back['1'][0].muted).toBe(true);
  });
});

describe('cutBeatForBlock — point de coupe du menu « Scinder ici »', () => {
  const bloc = { id: 'a', startBeat: 0, endBeat: 4 };

  it('utilise la grille quand elle tombe DANS le bloc', () => {
    const grand = { id: 'g', startBeat: 0, endBeat: 16 };
    expect(cutBeatForBlock(grand, 8.3, 4)).toBe(8);
  });

  it('retombe sur le clic brut quand l’aimant tombe sur la borne', () => {
    // Régression 22/11/2026 : bloc dérivé [0,4] + aimant 1 mesure → 0 → la
    // découpe était refusée et « Scinder ici » ne faisait RIEN.
    const cut = cutBeatForBlock(bloc, 1.2, 4);
    expect(cut).toBeCloseTo(1.2, 6);
    expect(splitBlockAt([bloc], cut)).toHaveLength(2);
  });

  it('borne le clic au minimum requis par rapport aux bords', () => {
    expect(cutBeatForBlock(bloc, 0.01, 0)).toBeCloseTo(MIDI_BLOCK_MIN_BEATS, 6);
    expect(cutBeatForBlock(bloc, 3.99, 0)).toBeCloseTo(4 - MIDI_BLOCK_MIN_BEATS, 6);
  });

  it('un bloc plus court que 2× le minimum rend un point dans le bloc', () => {
    const court = { id: 'c', startBeat: 2, endBeat: 2.3 };
    const cut = cutBeatForBlock(court, 2.1, 0);
    expect(cut).toBeCloseTo(2.1, 6);
  });
});

describe('groupId — persistance du groupe de blocs', () => {
  it('normalizeBlocks conserve groupId', () => {
    const out = normalizeBlocks([{ id: 'a', startBeat: 0, endBeat: 4, groupId: 'g1' }], 16);
    expect(out[0].groupId).toBe('g1');
  });

  it('aller-retour document conserve groupId', () => {
    const map = { '0': [{ id: 'a', startBeat: 0, endBeat: 4, groupId: 'g1' }] };
    expect(midiBlocksFromDoc(midiBlocksToDoc(map as never), 16)).toEqual(map);
  });

  it('splitBlockAt conserve le groupe sur les deux moitiés', () => {
    const out = splitBlockAt([{ id: 'a', startBeat: 0, endBeat: 8, groupId: 'g1' }], 4);
    expect(out).toHaveLength(2);
    expect(out.every(b => b.groupId === 'g1')).toBe(true);
  });
});

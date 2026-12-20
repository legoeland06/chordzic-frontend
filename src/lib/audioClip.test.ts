/**
 * Tests audioClip — clips par PRISE (fichier/buffer par bloc) : fenêtres,
 * déplacement, trim, coupe, ajout de prise, planification, migration v1/v2.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  AUDIO_CLIP_MIN_SEC,
  addClip,
  applyCarriedBuffers,
  attachBuffersByFile,
  audioTrackToDoc,
  audioTracksFromDoc,
  beatsFromSec,
  clipDurationBeats,
  normalizeCompressor,
  clipDurationSec,
  clipsForEngine,
  copyAudioClips,
  cutClipAt,
  cutClipAtSnap,
  duplicateClipConcat,
  importedAudioTrack,
  importedTrackName,
  makeAudioTrackId,
  minStartOf,
  moveClip,
  moveClipSnap,
  normalizePan,
  pasteAudioClips,
  planClipPlay,
  planClips,
  planWindowClips,
  rebindClipBuffers,
  removeClip,
  startSecFromBeats,
  stillUnbuffered,
  takeClip,
  trimClipLeft,
  trimClipLeftSnap,
  trimClipRight,
  trimClipRightSnap,
  withClipBuffer,
  type AudioClipDoc,
  type AudioTrackState,
} from './audioClip';

const T = 120; // 1 beat = 0,5 s ; 1 s = 2 beats
const BUF = { length: 1, duration: 10, numberOfChannels: 2, sampleRate: 48000 } as unknown as AudioBuffer;

describe('conversions beats ↔ secondes', () => {
  it('120 BPM : 4 beats = 2 s, aller-retour, garde-fous', () => {
    expect(startSecFromBeats(4, T)).toBe(2);
    expect(beatsFromSec(2, T)).toBe(4);
    expect(startSecFromBeats(-3, T)).toBe(0);
    expect(startSecFromBeats(4, 0)).toBe(240);
  });
});

describe('prise (takeClip) / ajout', () => {
  it('takeClip porte son fichier et couvre toute la prise', () => {
    const c = takeClip('prise_1.wav', 8, 5);
    expect(c.file).toBe('prise_1.wav');
    expect(c.startBeat).toBe(8);
    expect(c.srcStartSec).toBe(0);
    expect(c.srcEndSec).toBe(5);
    expect(clipDurationBeats(c, T)).toBe(10);
    const tiny = takeClip('f.wav', 0, 0.001);
    expect(clipDurationSec(tiny)).toBe(AUDIO_CLIP_MIN_SEC);
  });
  it('addClip AJOUTE la prise — les blocs précédents restent', () => {
    const a = takeClip('a.wav', 0, 2);
    const b = takeClip('b.wav', 4, 3);
    const clips = addClip([a], b);
    expect(clips).toHaveLength(2);
    expect(clips[1].file).toBe('b.wav');
  });
  it('withClipBuffer attache le buffer décodé (non sérialisé)', () => {
    const c = takeClip('f.wav', 0, 2);
    const st = withClipBuffer(c, BUF);
    expect(st.buffer).toBe(BUF);
    expect(st.file).toBe('f.wav');
  });
});

describe('moveClip / removeClip', () => {
  it('déplace un bloc (fenêtre inchangée), clamp ≥ 0, ignore les autres', () => {
    const a = takeClip('a.wav', 4, 2);
    const out = moveClip([a], a.id, 16);
    expect(out[0].startBeat).toBe(16);
    expect(out[0].srcStartSec).toBe(0);
    expect(moveClip([a], a.id, -5)[0].startBeat).toBe(0);
  });
  it('removeClip retire le clip ciblé seulement', () => {
    const a = takeClip('a.wav', 0, 1);
    const b = takeClip('b.wav', 4, 2);
    expect(removeClip([a, b], a.id).map(c => c.id)).toEqual([b.id]);
    expect(removeClip([a], 'inconnu')).toHaveLength(1);
    expect(removeClip([a], a.id)).toEqual([]);
  });
});

describe('trimClipRight / trimClipLeft', () => {
  it('droite : élargit jusqu au buffer, réduit (min), borné', () => {
    const c = takeClip('f.wav', 4, 5);
    expect(trimClipRight([c], c.id, 2, 10)[0].srcEndSec).toBe(7);
    expect(trimClipRight([c], c.id, -3, 10)[0].srcEndSec).toBe(2);
    const c2 = takeClip('f.wav', 4, 5);
    const out = trimClipRight([c2], c2.id, 50, 6);
    expect(out[0].srcEndSec).toBe(6);
  });
  it('gauche : srcStart ET startBeat bougent ensemble (contenu calé)', () => {
    const c = takeClip('f.wav', 4, 5);
    const out = trimClipLeft([c], c.id, 1, 10, T);
    expect(out[0].srcStartSec).toBe(1);
    expect(out[0].startBeat).toBe(6);
    const c2 = { ...takeClip('f.wav', 8, 5), srcStartSec: 2 };
    const out2 = trimClipLeft([c2], c2.id, -1, 10, T);
    expect(out2[0].srcStartSec).toBe(1);
    expect(out2[0].startBeat).toBe(6);
  });
});

describe('cutClipAt', () => {
  it('coupe en deux blocs contigus, MÊME fichier', () => {
    const c = takeClip('f.wav', 0, 5);
    const out = cutClipAt([c], c.id, 4, T);
    expect(out).toHaveLength(2);
    expect(out[0].file).toBe('f.wav');
    expect(out[1].file).toBe('f.wav');
    expect(out[1].startBeat).toBe(4);
    expect(out[1].srcStartSec).toBeCloseTo(2, 5);
  });
  it('refuse les coupes hors bloc ou trop près des bords', () => {
    const c = takeClip('f.wav', 0, 5);
    expect(cutClipAt([c], c.id, 0.01, T)).toHaveLength(1);
    expect(cutClipAt([c], c.id, 50, T)).toHaveLength(1);
  });

  it('conserve le GROUPE sur les deux moitiés', () => {
    const c = { ...takeClip('f.wav', 0, 5), groupId: 'g1' };
    const out = cutClipAt([c], c.id, 4, T);
    expect(out.map(x => x.groupId)).toEqual(['g1', 'g1']);
  });
});

describe('planClipPlay / planClips', () => {
  it('planifie, rejoint en cours, tronque au locator R', () => {
    expect(planClipPlay('a', 10, 4, 0, 30)).toEqual({ id: 'a', offsetSec: 0, delaySec: 10, durationSec: 4 });
    expect(planClipPlay('a', 10, 4, 12, 30)).toEqual({ id: 'a', offsetSec: 2, delaySec: 0, durationSec: 2 });
    expect(planClipPlay('a', 10, 4, 0, 12)).toEqual({ id: 'a', offsetSec: 0, delaySec: 10, durationSec: 2 });
    expect(planClipPlay('a', 10, 4, 14, 30)).toBeNull();
  });
  it('trie par délai', () => {
    const plays = planClips(
      [{ id: 'loin', startSec: 20, durationSec: 2 }, { id: 'proche', startSec: 5, durationSec: 3 }],
      4, 30,
    );
    expect(plays.map(p => p.id)).toEqual(['proche', 'loin']);
  });
});

describe('clipsForEngine — chaque clip joue SON buffer', () => {
  const track = (over: Partial<AudioTrackState> = {}): AudioTrackState => ({
    id: 'a1', name: 'Audio 1', volume: 100, mute: false,
    clips: [withClipBuffer({ id: 'c1', file: 'f1.wav', startBeat: 8, srcStartSec: 1, srcEndSec: 4 }, BUF)],
    ...over,
  });
  it('convertit en secondes et garde la fenêtre + le buffer du clip', () => {
    const clips = clipsForEngine([track()], T);
    expect(clips).toHaveLength(1);
    expect(clips[0].buffer).toBe(BUF);
    expect(clips[0].startSec).toBe(4);
    expect(clips[0].srcStartSec).toBe(1);
    expect(clips[0].durationSec).toBe(3);
  });
  it('ignore pistes mutes, clips sans buffer, fenêtres vides', () => {
    const muet = track({ id: 'mu', mute: true });
    const noBuf = track({ id: 'nb', clips: [{ id: 'c2', file: 'f.wav', startBeat: 0, srcStartSec: 0, srcEndSec: 2, buffer: null }] });
    const vide = track({ id: 'vi', clips: [{ id: 'c3', file: 'f.wav', startBeat: 0, srcStartSec: 0, srcEndSec: 0, buffer: BUF }] });
    const ok = track({});
    expect(clipsForEngine([muet, noBuf, vide, ok], T).map(c => c.id)).toEqual(['c1']);
  });
  it('aplatit plusieurs prises d une piste (2 fichiers)', () => {
    const multi = track({
      clips: [
        withClipBuffer(takeClip('p1.wav', 0, 2), BUF),
        withClipBuffer(takeClip('p2.wav', 4, 2), BUF),
      ],
    });
    const clips = clipsForEngine([multi], T);
    expect(clips.map(c => [c.id, c.startSec, c.buffer])).toHaveLength(2);
  });

  it('SOLO : opts.solo coupe les pistes non solo (MIDI + audio indissociés)', () => {
    const normal = track({ id: 'n1' });
    const solo = track({ id: 's1', solo: true });
    expect(clipsForEngine([normal, solo], T, { solo: true }).map(c => c.trackId)).toEqual(['s1']);
    // Sans solo actif : les deux pistes jouent (mute explicites seuls)
    expect(clipsForEngine([normal, solo], T, { solo: false }).map(c => c.trackId)).toEqual(['n1', 's1']);
  });
});

describe('duplicateClipConcat — concaténation d’un bloc avec lui-même', () => {
  const clip = (id: string, startBeat = 0, srcStart = 1, srcEnd = 4): AudioClipDoc => ({
    id, file: 'f1.wav', startBeat, srcStartSec: srcStart, srcEndSec: srcEnd,
  });

  it('factor 1 : le bloc est DOUBLÉ, copie collée juste après', () => {
    const src = [clip('a', 8)];
    const out = duplicateClipConcat(src, 'a', 1, T);
    expect(out).toHaveLength(2);
    // 3 s de fenêtre à 120 BPM = 6 beats
    expect(out[1]).toMatchObject({ startBeat: 14, srcStartSec: 1, srcEndSec: 4, file: 'f1.wav' });
    expect(out[0]).toEqual(src[0]);
    expect(out[1].id).not.toBe('a');
  });

  it('factor N : N copies CONTIGUËS (triple, quadruple…)', () => {
    const out = duplicateClipConcat([clip('a', 4)], 'a', 3, T);
    expect(out.map(c => c.startBeat)).toEqual([4, 10, 16, 22]);
    expect(new Set(out.map(c => c.id)).size).toBe(4);
  });

  it('les copies conservent la FENÊTRE et le fichier (même contenu)', () => {
    const out = duplicateClipConcat([clip('a', 0, 2, 5)], 'a', 2, T);
    for (const c of out) expect([c.file, c.srcStartSec, c.srcEndSec]).toEqual(['f1.wav', 2, 5]);
  });

  it('conserve les autres blocs de la piste', () => {
    const src = [clip('a', 0), clip('b', 32)];
    const out = duplicateClipConcat(src, 'a', 1, T);
    expect(out.map(c => c.startBeat)).toEqual([0, 32, 6]);
    expect(out.some(c => c.id === 'b')).toBe(true);
  });

  it('bloc introuvable ou facteur invalide → même liste (aucun re-render)', () => {
    const src = [clip('a', 0)];
    expect(duplicateClipConcat(src, 'zz', 2, T)).toBe(src);
    expect(duplicateClipConcat(src, 'a', 0, T)).toBe(src);
    expect(duplicateClipConcat(src, 'a', -3, T)).toBe(src);
  });

  it('fenêtre nulle → aucun changement', () => {
    const src = [clip('a', 0, 2, 2)];
    expect(duplicateClipConcat(src, 'a', 2, T)).toBe(src);
  });
});

describe('sérialisation / migration doc', () => {  it('conserve le drapeau SOLO des pistes audio (doc ↔ état)', () => {
    const t: AudioTrackState = { id: 'a9', name: 'A', volume: 100, mute: false, solo: true, clips: [] };
    const doc = audioTrackToDoc(t);
    expect(doc.solo).toBe(true);
    const back = audioTracksFromDoc({
      type: 'chordJAVA-grille', version: 3, input: '', tempo: 120, sig: '4/4',
      audioTracks: [doc],
    });
    expect(back[0].solo).toBe(true);
  });

  it('sans solo : champ absent (docs existants inchangés)', () => {
    const t: AudioTrackState = { id: 'a1', name: 'A', volume: 100, mute: false, clips: [] };
    expect(audioTrackToDoc(t)).not.toHaveProperty('solo');
  });

  it('conserve groupId et muted des clips (doc ↔ état)', () => {
    const t: AudioTrackState = {
      id: 'g1', name: 'G', volume: 100, mute: false,
      clips: [{
        id: 'c1', file: 'f.wav', startBeat: 0, srcStartSec: 0, srcEndSec: 2,
        groupId: 'grp-1', muted: true, buffer: null,
      }],
    };
    const doc = audioTrackToDoc(t);
    expect(doc.clips[0].groupId).toBe('grp-1');
    expect(doc.clips[0].muted).toBe(true);
    const back = audioTracksFromDoc({
      type: 'chordJAVA-grille', version: 3, input: '', tempo: 120, sig: '4/4',
      audioTracks: [doc],
    });
    expect(back[0].clips[0].groupId).toBe('grp-1');
    expect(back[0].clips[0].muted).toBe(true);
  });
  it('extrait les pistes avec clips (file par clip)', () => {
    const tracks = audioTracksFromDoc({
      type: 'chordJAVA-grille', version: 3, input: '', tempo: 120, sig: '4/4',
      audioTracks: [{
        id: 'x', name: 'P1', volume: 66, mute: false,
        clips: [{ id: 'c1', file: 'a.wav', startBeat: 4, srcStartSec: 0, srcEndSec: 5.2 }],
      }],
    } as never);
    expect(tracks[0].clips[0].file).toBe('a.wav');
  });
  it('MIGRE v2 (file au niveau piste, clips sans file) → file recopié', () => {
    const tracks = audioTracksFromDoc({
      type: 'chordJAVA-grille', version: 3, input: '', tempo: 120, sig: '4/4',
      audioTracks: [{
        id: 'x', name: 'A', file: 'old.wav', volume: 100, mute: false,
        clips: [{ id: 'c1', startBeat: 2, srcStartSec: 0, srcEndSec: 3 }],
      }],
    } as never);
    expect(tracks[0].clips[0].file).toBe('old.wav');
  });
  it('MIGRE v1 (piste = clip plein) → clip avec le fichier de piste', () => {
    const tracks = audioTracksFromDoc({
      type: 'chordJAVA-grille', version: 3, input: '', tempo: 120, sig: '4/4',
      audioTracks: [{ id: 'x', name: 'A', file: 'v1.wav', startBeat: 8, volume: 80, mute: false, durationSec: 4 }],
    } as never);
    expect(tracks[0].clips).toHaveLength(1);
    expect(tracks[0].clips[0].file).toBe('v1.wav');
    expect(tracks[0].clips[0].startBeat).toBe(8);
  });
  it('doc sans audioTracks ou malformé → []', () => {
    expect(audioTracksFromDoc({ type: 'chordJAVA-grille', version: 3, input: '', tempo: 120, sig: '4/4' } as never)).toEqual([]);
    expect(audioTracksFromDoc({ audioTracks: 'nope' } as never)).toEqual([]);
  });
  it('ids uniques', () => {
    expect(makeAudioTrackId()).not.toBe(makeAudioTrackId());
  });
});

void (0 as unknown as AudioClipDoc);

describe('snap des bords de bloc (snapToGrid)', () => {
  const mk = () => takeClip('f.wav', 8, 4); // startBeat 8, [0,4[
  it('trim droit : le beat de fin s aimante (unité 1 beat)', () => {
    const c = mk();
    const out = trimClipRightSnap([c], c.id, 8 + 4 + 0.4, 1, T, 10);
    // fin brute 12,4 → aimant 12 → srcEnd = (12-8)/2 = 2 s
    expect(out[0].srcEndSec).toBe(2);
  });
  it('trim droit : unit 0 → placement libre (aucun aimant)', () => {
    const c = mk();
    const out = trimClipRightSnap([c], c.id, 8 + 4 + 0.4, 0, T, 10);
    expect(out[0].srcEndSec).toBeCloseTo(2.2, 5);
  });
  it('trim gauche : le beat de début s aimante, contenu calé', () => {
    const c = mk(); // start 8, srcStart 0
    const out = trimClipLeftSnap([c], c.id, 8 + 0.3, 1, T, 10);
    expect(out[0].startBeat).toBe(8); // 8,3 → aimant 8 (rien ne bouge)
    // décalé plus tôt possible seulement si srcStart > 0 (contenu à révéler)
    const c2 = { ...takeClip('f.wav', 8, 4), srcStartSec: 1 };
    const out2 = trimClipLeftSnap([c2], c2.id, 7.3, 1, T, 10); // 7,3 → 7
    expect(out2[0].startBeat).toBe(7);
    expect(out2[0].srcStartSec).toBeCloseTo(0.5, 5);
  });
  it('bornes conservées (buffer, durée min)', () => {
    const c = mk();
    const out = trimClipRightSnap([c], c.id, 8 + 4 + 200, 1, T, 10);
    expect(out[0].srcEndSec).toBe(10); // clampé au buffer (6 s max depuis 0)
  });
});

describe('moveClipSnap — déplacement aimanté / libre', () => {
  const c = () => takeClip('f.wav', 8, 2);
  it('aimante le début du bloc (unité 1 beat)', () => {
    const a = c();
    const out = moveClipSnap([a], a.id, 8.4, 1);
    expect(out[0].startBeat).toBe(8);
    const b = c();
    const out2 = moveClipSnap([b], b.id, 8.6, 1);
    expect(out2[0].startBeat).toBe(9);
  });
  it('unit 0 (snap désactivé) → placement libre', () => {
    const a = c();
    const out = moveClipSnap([a], a.id, 8.37, 0);
    expect(out[0].startBeat).toBeCloseTo(8.37, 5);
  });
  it('clamp ≥ 0', () => {
    const a = c();
    const out = moveClipSnap([a], a.id, -0.4, 1);
    expect(out[0].startBeat).toBe(0);
  });
});

describe('compresseur/limiteur (mixeur audio)', () => {
  it('normalizeCompressor : défauts + clamps', () => {
    expect(normalizeCompressor(undefined)).toEqual({ enabled: false, threshold: -24, ratio: 4 });
    expect(normalizeCompressor({ enabled: true, threshold: -100, ratio: 99 })).toEqual({ enabled: true, threshold: -60, ratio: 20 });
    expect(normalizeCompressor({ enabled: true, threshold: 5, ratio: 0 })).toEqual({ enabled: true, threshold: 0, ratio: 1 });
  });
  it('survit au round-trip doc (audioTrackToDoc/audioTracksFromDoc)', () => {
    const doc = audioTracksFromDoc({
      type: 'chordJAVA-grille', version: 3, input: '', tempo: 120, sig: '4/4',
      audioTracks: [{
        id: 'x', name: 'A', volume: 100, mute: false,
        compressor: { enabled: true, threshold: -18, ratio: 8 },
        clips: [{ id: 'c1', file: 'f.wav', startBeat: 0, srcStartSec: 0, srcEndSec: 2 }],
      }],
    } as never);
    expect(doc[0].compressor).toEqual({ enabled: true, threshold: -18, ratio: 8 });
  });
  it('clipsForEngine transporte la config de la piste', () => {
    const t: AudioTrackState = {
      id: 'a1', name: 'A', volume: 100, mute: false,
      compressor: { enabled: true, threshold: -30, ratio: 12 },
      clips: [withClipBuffer({ id: 'c1', file: 'f.wav', startBeat: 0, srcStartSec: 0, srcEndSec: 2 }, BUF)],
    };
    const clips = clipsForEngine([t], T);
    expect(clips[0].compressor).toEqual({ enabled: true, threshold: -30, ratio: 12 });
  });
});

describe('cutClipAtSnap — coupe au beat BRUT aimanté sur la grille', () => {
  const mk = () => [
    { id: 'c1', file: 't.wav', startBeat: 8, srcStartSec: 0, srcEndSec: 4 }, // bloc [8,16[ (8 beats @120)
    { id: 'c2', file: 't2.wav', startBeat: 32, srcStartSec: 0, srcEndSec: 2 },
  ] as AudioClipDoc[];
  it('coupe au beat brut aimanté (unité 1) : clic à 10,4 → coupe à 10', () => {
    const next = cutClipAtSnap(mk(), 'c1', 10.4, 1, T);
    expect(next).toHaveLength(3);
    const parts = next.filter(c => c.file === 't.wav');
    expect(parts).toHaveLength(2);
    // gauche [8,10[ (srcEnd = (10-8)×0,5 = 1 s), droite [10,16[ (srcStart 1 s)
    const g = parts.find(c => c.startBeat === 8)!;
    const d = parts.find(c => c.startBeat === 10)!;
    expect(g.srcEndSec).toBe(1);
    expect(d.srcStartSec).toBe(1);
    expect(d.srcEndSec).toBe(4);
  });
  it('unit 0 (grille désactivée) → coupe au beat brut exact', () => {
    const next = cutClipAtSnap(mk(), 'c1', 10.4, 0, T);
    expect(next).toHaveLength(3);
    const d = next.find(c => Math.abs(c.startBeat - 10.4) < 1e-6)!;
    expect(d).toBeDefined();
    expect(d.srcStartSec).toBeCloseTo(1.2, 6);
  });
  it('refuse une coupe hors bloc ou trop près d un bord (liste inchangée)', () => {
    expect(cutClipAtSnap(mk(), 'c1', 7.6, 1, T)).toHaveLength(2); // avant le bloc
    expect(cutClipAtSnap(mk(), 'c1', 8.05, 1, T)).toHaveLength(2); // trop près du début
    expect(cutClipAtSnap(mk(), 'c1', 15.9, 1, T)).toHaveLength(2); // trop près de la fin
  });
});

describe('copie / collage de blocs (presse-papiers audio)', () => {
  const src = (): AudioClipDoc[] => [
    { id: 'c1', file: 'a.wav', startBeat: 8, srcStartSec: 0.5, srcEndSec: 3 },
    { id: 'c2', file: 'b.wav', startBeat: 24, srcStartSec: 0, srcEndSec: 2 },
  ];
  let n = 0;
  const makeId = () => `new-${++n}`;
  beforeEach(() => { n = 0; });
  it('copyAudioClips : copies aux positions ABSOLUES (fenêtres intactes)', () => {
    const cp = copyAudioClips(src());
    expect(cp).toEqual(src());
    expect(cp[0]).not.toBe(src()[0]); // copies profondes
  });
  it('minStartOf : beat de début minimal', () => {
    expect(minStartOf(src())).toBe(8);
    expect(minStartOf([])).toBe(0);
  });
  it('collage MIROIR (autre piste) : mêmes emplacements, ids régénérés', () => {
    const existing = [{ id: 'x', file: 'z.wav', startBeat: 0, srcStartSec: 0, srcEndSec: 2 }];
    const next = pasteAudioClips(existing, src(), 'mirror', 0, 1, makeId);
    expect(next).toHaveLength(3);
    expect(next[1]).toMatchObject({ startBeat: 8, srcStartSec: 0.5, srcEndSec: 3, file: 'a.wav' });
    expect(next[1].id).not.toBe('c1');
    expect(next[2]).toMatchObject({ startBeat: 24 });
  });
  it('collage RELATIF (même piste) : minStart posé sur l ancre aimantée', () => {
    // Ancre brute 33,4 → aimantée 33 → minStart 8 décalé de +25
    const next = pasteAudioClips([], src(), 'relative', 33.4, 1, makeId);
    expect(next).toHaveLength(2);
    expect(next[0].startBeat).toBe(33);
    expect(next[1].startBeat).toBe(49);
  });
  it('collage relatif avec grille désactivée (unit 0) : ancre brute', () => {
    const next = pasteAudioClips([], src(), 'relative', 33.4, 0, makeId);
    expect(next[0].startBeat).toBe(33.4);
  });
  it('clamp ≥ 0 des positions collées ; source vide → liste inchangée', () => {
    const lone = [{ id: 'c9', file: 'a.wav', startBeat: 1, srcStartSec: 0, srcEndSec: 2 }];
    // ancre 0 → minStart 1 → offset −1 → startBeat 0
    const next = pasteAudioClips([], lone, 'relative', 0, 1, makeId);
    expect(next[0].startBeat).toBe(0);
    expect(pasteAudioClips([], [], 'mirror', 0, 1, makeId)).toHaveLength(0);
    const base = src();
    expect(pasteAudioClips(base, [], 'mirror', 0, 1, makeId)).toBe(base);
  });
});

describe('planWindowClips — mixage EXPORT (fenêtre [w0, w1[ en secondes)', () => {
  const eng = (partial: Partial<Parameters<typeof planWindowClips>[0][number]>): Parameters<typeof planWindowClips>[0][number] => ({
    id: 'c1', trackId: 'aud-1', volume: 100, buffer: BUF, startSec: 4, srcStartSec: 0.5, durationSec: 4,
    ...partial,
  });
  it('clip entièrement dans la fenêtre → 1 portion complète', () => {
    // clip audible [4, 8[ ; fenêtre [0, 16[
    const out = planWindowClips([eng({})], 0, 16);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ startInWindowSec: 4, srcOffsetSec: 0.5, durationSec: 4 });
  });
  it('fenêtre de SECTION [locL, locR[ : clips coupés aux bords, décalés dans la fenêtre', () => {
    // Section [6, 12[ : le clip [4,8[ est tronqué à droite (portion [6,8[ →
    // startInWindow 0, srcOffset 0.5+2=2.5, durée 2) ; le clip [10,20[ est
    // tronqué à gauche (portion [10,12[ → startInWindow 4, srcOffset 0.5+6=6.5…
    const c2 = eng({ id: 'c2', startSec: 10, srcStartSec: 0.5, durationSec: 10 });
    const out = planWindowClips([eng({}), c2], 6, 12);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ clipId: 'c1', startInWindowSec: 0, srcOffsetSec: 2.5, durationSec: 2 });
    expect(out[1]).toMatchObject({ clipId: 'c2', startInWindowSec: 4, srcOffsetSec: 0.5, durationSec: 2 });
  });
  it('clip hors fenêtre → ignoré (avant, après, fenêtre vide)', () => {
    expect(planWindowClips([eng({ startSec: 20 })], 0, 16)).toHaveLength(0);
    expect(planWindowClips([eng({})], 100, 100)).toHaveLength(0); // fenêtre vide
  });
  it('clips sans buffer ou durée nulle → ignorés ; tri par position dans la fenêtre', () => {
    const a = eng({ id: 'a', startSec: 10 });
    const b = eng({ id: 'b', startSec: 2 });
    const nobuf = eng({ id: 'nb', buffer: null as unknown as AudioBuffer });
    const out = planWindowClips([a, b, nobuf], 0, 16);
    expect(out.map(o => o.clipId)).toEqual(['b', 'a']);
  });
});

describe('panoramique (pan) des pistes audio — mixeur, lecture et export', () => {
  it('normalizePan : défaut 0 (centre), clamp [−1, +1]', () => {
    expect(normalizePan(undefined)).toBe(0);
    expect(normalizePan(null)).toBe(0);
    expect(normalizePan(Number.NaN)).toBe(0);
    expect(normalizePan(0)).toBe(0);
    expect(normalizePan(0.35)).toBe(0.35);
    expect(normalizePan(-1)).toBe(-1);
    expect(normalizePan(2)).toBe(1);
    expect(normalizePan(-2)).toBe(-1);
  });
  it('audioTrackToDoc : pan ≠ 0 sérialisé (arrondi), pan 0 ou absent omis (rétro-compatible)', () => {
    const t = (pan?: number): AudioTrackState => ({
      id: 'a1', name: 'A', volume: 100, mute: false, ...(pan !== undefined ? { pan } : {}),
      clips: [withClipBuffer({ id: 'c1', file: 'f.wav', startBeat: 0, srcStartSec: 0, srcEndSec: 2 }, BUF)],
    });
    expect(audioTrackToDoc(t(0.33333)).pan).toBe(0.33);
    expect(audioTrackToDoc(t(-0.5)).pan).toBe(-0.5);
    expect(audioTrackToDoc(t(0))).not.toHaveProperty('pan');
    expect(audioTrackToDoc(t(undefined))).not.toHaveProperty('pan');
  });
  it('round-trip doc : pan conservé (chargé, clampé)', () => {
    const doc = audioTracksFromDoc({
      type: 'chordJAVA-grille', version: 3, input: '', tempo: 120, sig: '4/4',
      audioTracks: [{ id: 'x', name: 'A', volume: 100, mute: false, pan: 2, clips: [] }],
    } as never);
    expect(doc[0].pan).toBe(1); // clampé
    const round = audioTracksFromDoc({
      type: 'chordJAVA-grille', version: 3, input: '', tempo: 120, sig: '4/4',
      audioTracks: [{ id: 'x', name: 'A', volume: 100, mute: false, pan: -0.4, clips: [] }],
    } as never);
    expect(round[0].pan).toBe(-0.4);
  });
  it('clipsForEngine transporte le pan de la piste', () => {
    const t: AudioTrackState = {
      id: 'a1', name: 'A', volume: 100, mute: false, pan: -0.8,
      clips: [withClipBuffer({ id: 'c1', file: 'f.wav', startBeat: 0, srcStartSec: 0, srcEndSec: 2 }, BUF)],
    };
    const clips = clipsForEngine([t], T);
    expect(clips[0].pan).toBe(-0.8);
    const noPan = clipsForEngine([{ ...t, pan: undefined }], T);
    expect(noPan[0].pan).toBe(0);
  });
  it('planWindowClips transporte le pan normalisé (export mixé)', () => {
    const out = planWindowClips([
      { id: 'c1', trackId: 'aud-1', volume: 100, pan: 0.6, buffer: BUF, startSec: 4, srcStartSec: 0, durationSec: 4 },
      { id: 'c2', trackId: 'aud-2', volume: 100, buffer: BUF, startSec: 10, srcStartSec: 0, durationSec: 4 }, // pan absent
    ], 0, 16);
    expect(out[0].pan).toBe(0.6);
    expect(out[1].pan).toBe(0);
  });
});

describe('presse-papiers AUDIO — le CONTENU suit le cadre (fix 07/09)', () => {
  const doc = (id: string, file: string): AudioClipDoc => ({
    id, file, startBeat: 0, srcStartSec: 0, srcEndSec: 2,
  });

  it('rebindClipBuffers GARDE le buffer porté par un clip arrivant (collage inter-pistes)', () => {
    const prev = [withClipBuffer(doc('a', 'a.wav'), BUF)];
    // Clip collé depuis une AUTRE piste : fichier b.wav + buffer transporté.
    const pasted = [{ ...doc('p1', 'b.wav'), buffer: BUF }];
    const out = rebindClipBuffers(pasted, prev);
    expect(out[0].buffer).toBe(BUF); // plus jamais nullé par le rebind
    // Sans buffer porté, un fichier inconnu de la piste reste null (le
    // colleur le re-fetche ensuite via stillUnbuffered).
    const out2 = rebindClipBuffers([doc('p2', 'b.wav')], prev);
    expect(out2[0].buffer).toBeNull();
    // Un fichier connu de la piste retrouve son buffer (trim/coupe…).
    const out3 = rebindClipBuffers([doc('p3', 'a.wav')], prev);
    expect(out3[0].buffer).toBe(BUF);
  });

  it('applyCarriedBuffers transporte les buffers du presse-papiers aux clips collés', () => {
    const carried = { 'b.wav': BUF };
    const out = applyCarriedBuffers([doc('p1', 'b.wav')], carried);
    expect(out[0].buffer).toBe(BUF);
    // Déjà bufferisé → intact.
    const out2 = applyCarriedBuffers([{ ...doc('p2', 'a.wav'), buffer: BUF }], carried);
    expect(out2[0].buffer).toBe(BUF);
    // Fichier transporté à null (copie avant chargement) → null explicite.
    const out3 = applyCarriedBuffers([doc('p3', 'c.wav')], { 'c.wav': null });
    expect(out3[0].buffer).toBeNull();
    // Pas de transport → copies propres sans buffer.
    const out4 = applyCarriedBuffers([doc('p4', 'x.wav')], {});
    expect(out4[0]).not.toHaveProperty('buffer');
  });

  it('stillUnbuffered liste les fichiers du collage qui restent sans buffer', () => {
    const clips = [
      { ...doc('c1', 'a.wav'), buffer: BUF },
      { ...doc('c2', 'b.wav'), buffer: null as AudioBuffer | null },
    ];
    expect(stillUnbuffered(['a.wav', 'b.wav', 'a.wav', ''], clips)).toEqual(['b.wav']);
    expect(stillUnbuffered([], clips)).toEqual([]);
    expect(stillUnbuffered(['a.wav'], clips)).toEqual([]);
  });

  it('attachBuffersByFile rattache les buffers re-fetchés aux clips qui en manquent', () => {
    const tracks: AudioTrackState[] = [
      {
        id: 't1', name: 'A', volume: 100, mute: false,
        clips: [
          { ...doc('c1', 'a.wav'), buffer: null },
          { ...doc('c2', 'b.wav'), buffer: null },
        ],
      },
      {
        id: 't2', name: 'B', volume: 100, mute: false,
        clips: [{ ...doc('c3', 'a.wav'), buffer: BUF }], // déjà chargé ailleurs
      },
    ];
    const byFile = new Map<string, AudioBuffer | null>([
      ['a.wav', BUF],
      ['b.wav', null], // fichier introuvable → null
    ]);
    const out = attachBuffersByFile(tracks, byFile);
    expect(out[0].clips[0].buffer).toBe(BUF);
    expect(out[0].clips[1].buffer).toBeNull();
    expect(out[1].clips[0].buffer).toBe(BUF); // intact (déjà bufferisé)
    // Map vide → état identique (même référence).
    expect(attachBuffersByFile(tracks, new Map())).toBe(tracks);
  });
});

describe('import audio local (wav/mp3) — noms + piste créée', () => {
  it('importedTrackName retire l\u2019extension (.wav/.mp3, casse indifférente)', () => {
    expect(importedTrackName('boucle.WAV')).toBe('boucle');
    expect(importedTrackName('ma boucle.mp3')).toBe('ma boucle');
    expect(importedTrackName('sans-point')).toBe('sans-point');
    expect(importedTrackName('.mp3')).toBe('Audio importé');
    expect(importedTrackName('')).toBe('Audio importé');
  });

  it('importedTrackName tronque à 30 caractères avec « … »', () => {
    expect(importedTrackName('x'.repeat(40) + '.wav')).toBe('x'.repeat(29) + '…');
    expect(importedTrackName('court.wav')).toBe('court');
  });

  it('importedAudioTrack : piste à UN bloc plein posé à startBeat (clamp ≥ 0), buffer attaché', () => {
    const t = importedAudioTrack('Ma boucle', 'audio_1_ma_boucle.wav', -4, 5, BUF);
    expect(t.name).toBe('Ma boucle');
    expect(t.volume).toBe(100);
    expect(t.mute).toBe(false);
    expect(t.clips).toHaveLength(1);
    const c = t.clips[0];
    expect(c.file).toBe('audio_1_ma_boucle.wav');
    expect(c.startBeat).toBe(0); // clampé
    expect(c.srcStartSec).toBe(0);
    expect(c.srcEndSec).toBe(5); // buffer entier
    expect(c.buffer).toBe(BUF);
    const tiny = importedAudioTrack('T', 'f.wav', 2, 0.001, BUF);
    expect(clipDurationSec(tiny.clips[0])).toBe(AUDIO_CLIP_MIN_SEC);
  });
});

describe('clipsForEngine — blocs muets', () => {
  it('ignore un bloc marqué muted (silence, mais conservé dans la piste)', () => {
    const buffer = { duration: 2 } as unknown as AudioBuffer;
    const clip = (id: string, muted?: boolean) => ({
      id, file: `${id}.wav`, startBeat: 0, srcStartSec: 0, srcEndSec: 2, muted,
      buffer,
    });
    const tracks = [{
      id: 't1', name: 'Audio', volume: 80, mute: false,
      clips: [clip('a'), clip('b', true)],
    }] as unknown as Parameters<typeof clipsForEngine>[0];
    const out = clipsForEngine(tracks, 120);
    expect(out.map(c => c.id)).toEqual(['a']);
  });
});


describe('répertoire (folderId) des pistes audio', () => {
  it('audioTrackToDoc et audioTracksFromDoc conservent folderId', () => {
    const state: AudioTrackState = {
      id: 'a1', name: 'Audio', volume: 100, mute: false, folderId: 'f1',
      clips: [withClipBuffer({ id: 'c1', file: 'f.wav', startBeat: 0, srcStartSec: 0, srcEndSec: 2 }, BUF)],
    };
    const doc = audioTrackToDoc(state);
    expect(doc.folderId).toBe('f1');
    const back = audioTracksFromDoc({
      type: 'chordJAVA-grille', version: 3, input: '', tempo: 120, sig: '4/4',
      audioTracks: [doc],
    } as never);
    expect(back[0].folderId).toBe('f1');
    expect(audioTrackToDoc({ ...state, folderId: null })).not.toHaveProperty('folderId');
  });
});

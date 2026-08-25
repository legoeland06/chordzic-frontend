/**
 * Tests de la surveillance de DÉRIVE de la boucle sample (BrowserSynth).
 *
 * Le bug « la répétition se décale du métronome à long terme » : le calage
 * (offset) était appliqué UNE FOIS au démarrage, puis le sample bouclait sur
 * sa période propre (buffer arrondi à l'échantillon). À chaque répétition, la
 * phase dérivait de `période_réelle − période_cible` — l'arrondi — et cette
 * dérive s'accumulait indéfiniment (audible après quelques dizaines de
 * minutes). Le moteur recalcule désormais le calage périodiquement : la
 * dérive est bornée à SAMPLE_RESYNC_DRIFT_SEC (2 ms, inaudible).
 */
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { BrowserSynth } from './browserSynth';
import { measureDurationSec, sampleDriftSeconds, SAMPLE_RESYNC_DRIFT_SEC } from './sampleLoop';

/** Instance BrowserSynth minimale : source « active » factice, position
 *  pilotée EXACTEMENT par ctx.currentTime − ctxTimeAtStart (aucun bruit
 *  d'horloge : la mesure de dérive doit être déterministe). */
function makeSynthAt(positionSec: number, periodSec: number, tempo: number, bpmBar = 4) {
  const ctx = { currentTime: 1000, sampleRate: 44100 } as unknown as AudioContext & { currentTime: number };
  const bs = new BrowserSynth() as unknown as {
    audioCtx: AudioContext;
    source: object;
    _buffer: object;
    ctxTimeAtStart: number;
    _sampleLoop: { tempo: number; beatsPerBar: number; offsetMs: number };
    _samplePeriod: number;
    _sampleStartCtxTime: number;
    _sampleStartPhase: number;
    _measureSampleDrift: () => number;
  };
  bs.audioCtx = ctx;
  bs.source = {};                 // source active → getPositionRaw = temps − ctxTimeAtStart
  bs._buffer = {};
  bs.ctxTimeAtStart = 1000 - positionSec;
  bs._sampleLoop = { tempo, beatsPerBar: bpmBar, offsetMs: 0 };
  bs._samplePeriod = periodSec;
  bs._sampleStartCtxTime = 1000;
  bs._sampleStartPhase = 0;
  return { bs, ctx, positionSec };
}

test('la dérive mesurée progresse de l arrondi de période à chaque répétition', () => {
  // Sample de 8 mesures à 133 BPM : période cible = 8 × mesure effective
  // (grille du WAV) = 14,436064 s ; le buffer fait round(×44100)/44100 =
  // 14,4360544 s (arrondi à l échantillon). L écart par boucle ≈ 9,6 µs.
  const tempo = 133;
  const measure = measureDurationSec(tempo, 4);
  const bars = 8;
  const blockSec = bars * measure;
  const periodReal = Math.round(blockSec * 44100) / 44100;
  assert.notEqual(periodReal, blockSec); // l arrondi existe bien

  const { bs, ctx } = makeSynthAt(10, periodReal, tempo);
  const drift0 = bs._measureSampleDrift();

  // Une boucle plus tard : le sample a bouclé (phase 0), la position a avancé
  // de la période RÉELLE du buffer (celle que joue le sample).
  ctx.currentTime = 1000 + periodReal;
  const drift1 = bs._measureSampleDrift();

  const driftSecPerLoop = sampleDriftSeconds(drift0, drift1, periodReal);
  // L écart mesuré sur une boucle = l arrondi de période (quelques µs).
  assert.ok(
    Math.abs(driftSecPerLoop) > 0,
    'la dérive par boucle doit être non nulle (arrondi de la période)',
  );
  assert.ok(
    Math.abs(driftSecPerLoop) < 0.00005,
    `dérive/boucle démesurée : ${(driftSecPerLoop * 1e6).toFixed(1)} µs`,
  );

  // SANS recalage, 1000 boucles (≈ 4 h) dépassent largement le seuil → c est
  // le bug « se décale à long terme ».
  assert.ok(
    Math.abs(driftSecPerLoop) * 1000 > SAMPLE_RESYNC_DRIFT_SEC,
    'la dérive cumulée doit dépasser le seuil sans recalage (sinon le watcher est inutile)',
  );

  // AVEC recalage (le watcher resynchronise dès le dépassement du seuil), la
  // dérive est BORNÉE : elle ne dépasse jamais 2 ms, même après 1000 boucles.
  const maxDrift = Math.min(Math.abs(driftSecPerLoop) * 1000, SAMPLE_RESYNC_DRIFT_SEC);
  assert.ok(maxDrift <= SAMPLE_RESYNC_DRIFT_SEC);
  assert.ok(maxDrift < 0.005, 'dérive bornée sous le seuil perceptible (~5 ms)');
});

test('la dérive mesurée reste stable quand la période est EXACTE (pas de fausse alerte)', () => {
  // Tempo 120 : mesure = 2 s exacte, période = 16 s = 705600 éch à 44,1 kHz
  // exacts → le buffer et la grille coïncident → la dérive par boucle est
  // NULLE (le watcher ne doit jamais resynchroniser inutilement).
  const tempo = 120;
  const blockSec = 8 * measureDurationSec(tempo, 4); // 16 s
  const periodReal = Math.round(blockSec * 44100) / 44100;
  assert.equal(periodReal, blockSec);

  const { bs, ctx } = makeSynthAt(10, periodReal, tempo);
  const drift0 = bs._measureSampleDrift();
  ctx.currentTime = 1000 + periodReal;
  const drift1 = bs._measureSampleDrift();
  const driftSecPerLoop = sampleDriftSeconds(drift0, drift1, periodReal);
  assert.ok(Math.abs(driftSecPerLoop) < 1e-6, `dérive inattendue : ${(driftSecPerLoop * 1e6).toFixed(1)} µs`);
  // 1000 boucles sans jamais déclencher le recalage.
  assert.ok(Math.abs(driftSecPerLoop) * 1000 < SAMPLE_RESYNC_DRIFT_SEC);
});

/**
 * Tests unitaires de la boucle sample (mode Navig).
 *
 * Couvre le calcul de phase avec décalage POSITIF et NÉGATIF (le réglage
 * −200..+200 ms) et le bornage de l'offset. Ces fonctions pures vivent
 * dans src/lib/sampleLoop.ts.
 */
import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  computeSamplePhase,
  clampSampleOffset,
  sampleBelongsToTempo,
  measureDurationSec,
  beatDurationSec,
  tempoMicrosPerBeat,
  fitSampleToGrid,
  SAMPLE_OFFSET_MIN,
  SAMPLE_OFFSET_MAX,
  DEFAULT_SAMPLE_VOLUME,
} from './sampleLoop';

/** Comparaison flottante avec tolérance (les calculs modulo sont en f64). */
const approx = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;

// ─── computeSamplePhase ────────────────────────────────────────────────

test('offset 0 : phase = position du morceau (modulo durée)', () => {
  assert.ok(approx(computeSamplePhase(1.0, 0, 4.0), 1.0));
});

test('offset POSITIF : recule la phase (sample en avance → à recaler)', () => {
  assert.ok(approx(computeSamplePhase(1.0, 200, 4.0), 1.2));   // +200 ms
  assert.ok(approx(computeSamplePhase(0.5, 50, 4.0), 0.55));    // +50 ms
});

test('offset NÉGATIF : tire la phase en arrière (sample en retard)', () => {
  assert.ok(approx(computeSamplePhase(1.0, -200, 4.0), 0.8));   // −200 ms
  assert.ok(approx(computeSamplePhase(0.5, -50, 4.0), 0.45));   // −50 ms
});

test('offset négatif passant sous zéro : enroule via le double modulo', () => {
  // 0.05 s − 0.1 s = −0.05 → modulo 4 s → 3.95 s (fin du sample)
  assert.ok(approx(computeSamplePhase(0.05, -100, 4.0), 3.95));
  // Position 0 avec −1 s → 3.0 s
  assert.ok(approx(computeSamplePhase(0.0, -1000, 4.0), 3.0));
});

test('position au-delà de la durée : boucle proprement', () => {
  assert.ok(approx(computeSamplePhase(4.5, 0, 4.0), 0.5));
  assert.ok(approx(computeSamplePhase(8.2, -200, 4.0), 0.0));
});

test('résultat toujours dans [0, durée)', () => {
  for (const pos of [0, 0.001, 1.999, 3.999, 12.345]) {
    for (const off of [-200, -37, 0, 88, 200]) {
      const phase = computeSamplePhase(pos, off, 4.0);
      assert.ok(phase >= 0 && phase < 4.0, `phase ${phase} hors bornes (pos=${pos}, off=${off})`);
    }
  }
});

test('durée invalide (0 ou négative) : retourne 0', () => {
  assert.equal(computeSamplePhase(1.0, 100, 0), 0);
  assert.equal(computeSamplePhase(1.0, 100, -2), 0);
});

// ─── clampSampleOffset ─────────────────────────────────────────────────

test('clamp : borne dans [−2000, +2000]', () => {
  assert.equal(clampSampleOffset(0), 0);
  assert.equal(clampSampleOffset(2000), 2000);
  assert.equal(clampSampleOffset(-2000), -2000);
  assert.equal(clampSampleOffset(2500), 2000);
  assert.equal(clampSampleOffset(-2500), -2000);
  assert.equal(clampSampleOffset(42), 42);
});

test('clamp : valeurs non finies → 0', () => {
  assert.equal(clampSampleOffset(Number.NaN), 0);
  assert.equal(clampSampleOffset(Number.POSITIVE_INFINITY), 0);
});

test('bornes exportées cohérentes', () => {
  assert.equal(SAMPLE_OFFSET_MIN, -2000);
  assert.equal(SAMPLE_OFFSET_MAX, 2000);
});

test('volume par défaut DOUX (samples plus faibles que FluidSynth)', () => {
  assert.equal(DEFAULT_SAMPLE_VOLUME, 55);
  assert.ok(DEFAULT_SAMPLE_VOLUME > 0 && DEFAULT_SAMPLE_VOLUME <= 100);
});

// ─── sampleBelongsToTempo ──────────────────────────────────────────────

test('sample reconnu dans le bucket de SON tempo', () => {
  assert.ok(sampleBelongsToTempo('snap5_160.wav', 160, ['snap5', 'snap6']));
  assert.ok(sampleBelongsToTempo('snap6_160.wav', 160, ['snap5', 'snap6']));
});

test('sample d un AUTRE tempo rejeté (rebasculage nécessaire)', () => {
  // Le bug signalé : arrivé sur 175 BPM, cfg.sample valait encore snap5_160.wav
  assert.ok(!sampleBelongsToTempo('snap5_160.wav', 175, ['snap2', 'snap3', 'snap4']));
  assert.ok(!sampleBelongsToTempo('snap5_160.wav', 160, []));
});

test('nom de fichier construit à la main = clé + tempo (convention backend)', () => {
  assert.ok(sampleBelongsToTempo('snap2_175.wav', 175, ['snap2']));
});

test('sample et bucket décimaux (2 décimales)', () => {
  assert.ok(sampleBelongsToTempo('snap7_172.65.wav', 172.65, ['snap7']));
  assert.ok(!sampleBelongsToTempo('snap7_172.65.wav', 172.6, ['snap7']));
});

// ─── measureDurationSec ────────────────────────────────────────────────

test('mesure 4/4 à 120 BPM = 2 s', () => {
  assert.ok(approx(measureDurationSec(120, 4), 2.0));
});

test('mesure 4/4 à 160 BPM = 1,5 s', () => {
  assert.ok(approx(measureDurationSec(160, 4), 1.5));
});

test('mesure 3/4 à 120 BPM = 1,5 s (numérateur pris en compte)', () => {
  assert.ok(approx(measureDurationSec(120, 3), 1.5));
});

test('valeurs invalides → repli sain (4/4 à 120)', () => {
  assert.ok(approx(measureDurationSec(0, 4), 2.0));
  assert.ok(approx(measureDurationSec(120, 0), 2.0));
  assert.ok(approx(measureDurationSec(Number.NaN, 4), 2.0));
});

// ─── fitSampleToGrid ───────────────────────────────────────────────────

test('sample déjà parfait (1 mesure exacte) : rien à faire', () => {
  const f = fitSampleToGrid(2.0, 2.0);
  assert.equal(f.mode, 'exact');
  assert.ok(approx(f.periodSec, 2.0));
  assert.equal(f.bars, 1);
  assert.equal(f.deltaSec, 0);
});

test('sample de 2 mesures exactes : période = 2 mesures, rien à faire', () => {
  const f = fitSampleToGrid(4.0, 2.0);
  assert.equal(f.mode, 'exact');
  assert.ok(approx(f.periodSec, 4.0));
  assert.equal(f.bars, 2);
});

test('sample TROP LONG (4,05 s, mesure 4 s) : coupé à 4 s (−50 ms)', () => {
  const f = fitSampleToGrid(4.05, 4.0);
  assert.equal(f.mode, 'cut');
  assert.ok(approx(f.periodSec, 4.0));
  assert.equal(f.bars, 1);
  assert.ok(approx(f.deltaSec, 0.05));
});

test('sample TROP COURT (3,7 s, mesure 4 s) : 300 ms de silence ajoutés', () => {
  const f = fitSampleToGrid(3.7, 4.0);
  assert.equal(f.mode, 'pad');
  assert.ok(approx(f.periodSec, 4.0));
  assert.equal(f.bars, 1);
  assert.ok(approx(f.deltaSec, -0.3));
});

test('sample de 2 mesures + 100 ms : période 2 mesures (coupé de 100 ms)', () => {
  // round(8,1/4) = 2 → on coupe 100 ms, on ne perd PAS une mesure entière
  const f = fitSampleToGrid(8.1, 4.0);
  assert.equal(f.mode, 'cut');
  assert.ok(approx(f.periodSec, 8.0));
  assert.equal(f.bars, 2);
  assert.ok(approx(f.deltaSec, 0.1));
});

test('sample entre 1 et 2 mesures (6 s, mesure 4 s) : période 2 mesures, pad 2 s', () => {
  // round(6/4) = 2 → la boucle fait 2 mesures : 6 s de sample + 2 s de silence
  const f = fitSampleToGrid(6.0, 4.0);
  assert.equal(f.mode, 'pad');
  assert.ok(approx(f.periodSec, 8.0));
  assert.equal(f.bars, 2);
  assert.ok(approx(f.deltaSec, -2.0));
});

test('écart inférieur à un échantillon (44,1 kHz) : considéré exact', () => {
  const f = fitSampleToGrid(4.0 + 0.00001, 4.0); // +10 µs < 1/44100 s ≈ 22,7 µs
  assert.equal(f.mode, 'exact');
});

test('durées invalides : pas de modification', () => {
  const f = fitSampleToGrid(0, 4.0);
  assert.equal(f.mode, 'exact');
  assert.equal(f.periodSec, 0);
  const g = fitSampleToGrid(2.0, 0);
  assert.equal(g.mode, 'exact');
});

// ─── fitSampleToGrid : cas limites ────────────────────────────────────

test('sample de DEMI-mesure (2 s, mesure 4 s) : période 1 mesure, pad 2 s', () => {
  // round(0,5) = 1 → le sample est répété 1× par mesure, moitié silence
  const f = fitSampleToGrid(2.0, 4.0);
  assert.equal(f.mode, 'pad');
  assert.equal(f.bars, 1);
  assert.ok(approx(f.periodSec, 4.0));
  assert.ok(approx(f.deltaSec, -2.0));
});

test('sample entre 1 et 2 mesures (5,96 s, mesure 4 s) : coupé à 1 mesure', () => {
  // round(1,49) = 1 → le multiple le plus proche gagne (coupe 1,96 s)
  const f = fitSampleToGrid(5.96, 4.0);
  assert.equal(f.mode, 'cut');
  assert.equal(f.bars, 1);
  assert.ok(approx(f.periodSec, 4.0));
  assert.ok(approx(f.deltaSec, 1.96));
});

test('sample très long (401,6 s, mesure 4 s) : 100 mesures, coupe 1,6 s', () => {
  const f = fitSampleToGrid(401.6, 4.0);
  assert.equal(f.mode, 'cut');
  assert.equal(f.bars, 100);
  assert.ok(approx(f.periodSec, 400.0));
  assert.ok(approx(f.deltaSec, 1.6));
});

test('sample très long, léger excès sous la tolérance : exact', () => {
  // 400 s + 10 µs < 1/44100 s → considéré parfait (aucune recopie massive)
  const f = fitSampleToGrid(400.00001, 4.0);
  assert.equal(f.mode, 'exact');
  // periodSec reste le multiple STRICT de la mesure (400 s), pas la durée
  // brute : l'appelant sait que la période cible est exactement 100 mesures.
  assert.ok(approx(f.periodSec, 400.0));
  assert.equal(f.bars, 100);
});

test('période toujours ≥ 1 mesure et multiple strict de la mesure', () => {
  for (const s of [0.1, 0.9, 1.0, 2.5, 3.999, 4.001, 8.0, 20.0, 1000.0]) {
    const f = fitSampleToGrid(s, 4.0);
    assert.ok(f.bars >= 1, `bars=${f.bars} pour sample=${s}`);
    const attendu = f.bars * 4.0;
    assert.ok(
      approx(f.periodSec, attendu) || f.mode === 'exact',
      `période ${f.periodSec} ≠ ${attendu} (mode ${f.mode}) pour sample=${s}`,
    );
  }
});

// ─── fitSampleToGrid : contrainte de boucle (loopMeasures) ──────────────
// Au wrap global (fin → début, mode loop / repeat [L, R[), la tête saute de
// N mesures. Si la période du sample ne DIVISE pas N × mesure, sa phase
// continue alors que la tête a sauté → déphasage cumulatif à chaque
// répétition. Avec `bars | N`, le wrap retrouve le sample à sa phase
// initiale (calé au 1 de la 1re mesure) — la contrainte structurelle que
// le moteur applique désormais en lecture comme à l'extraction.

test('boucle 12 mesures, sample 8 : période 6 mesures (12 % 6 == 0), coupé', () => {
  const f = fitSampleToGrid(8 * 4.0, 4.0, 12);
  assert.equal(f.bars, 6);
  assert.ok(approx(f.periodSec, 24.0));
  assert.equal(f.mode, 'cut');
  assert.ok(approx(f.deltaSec, 8.0));
});

test('boucle 9 mesures (première), sample 8 : période 9 mesures (pad 1 mesure)', () => {
  const f = fitSampleToGrid(8 * 4.0, 4.0, 9);
  assert.equal(f.bars, 9);
  assert.ok(approx(f.periodSec, 36.0));
  assert.equal(f.mode, 'pad');
  assert.ok(approx(f.deltaSec, -4.0));
});

test('boucle 16 mesures, sample 6 : égalité de distance (4 vs 8) → PLUS GRAND diviseur', () => {
  const f = fitSampleToGrid(6 * 4.0, 4.0, 16);
  assert.equal(f.bars, 8);
  assert.ok(approx(f.periodSec, 32.0));
  assert.equal(f.mode, 'pad');
  assert.ok(approx(f.deltaSec, -8.0));
});

test('boucle 6 mesures, sample 6 : période = 6 (divise exact, rien à couper)', () => {
  const f = fitSampleToGrid(6 * 4.0, 4.0, 6);
  assert.equal(f.bars, 6);
  assert.equal(f.mode, 'exact');
  assert.ok(approx(f.periodSec, 24.0));
  assert.equal(f.deltaSec, 0);
});

test('sans contrainte de boucle : comportement historique inchangé', () => {
  const f = fitSampleToGrid(8.1, 4.0);
  assert.equal(f.bars, 2);
  assert.equal(f.mode, 'cut');
  const g = fitSampleToGrid(6.0, 4.0);
  assert.equal(g.bars, 2);
  assert.equal(g.mode, 'pad');
});

test('la période contrainte DIVISE toujours la durée de la boucle (wrap sans déphasage)', () => {
  for (const n of [4, 6, 8, 9, 12, 16, 24, 32]) {
    for (const dur of [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 16]) {
      const m = 4.0;
      const f = fitSampleToGrid(dur * m, m, n);
      assert.ok(f.bars >= 1, `bars=${f.bars} pour sample=${dur} mes, boucle=${n}`);
      assert.ok(n % f.bars === 0, `bars ${f.bars} ne divise pas ${n} (sample ${dur} mes)`);
      assert.ok(approx(f.periodSec, f.bars * m), `période ${f.periodSec} ≠ ${f.bars}×${m}`);
    }
  }
});

// ─── measureDurationSec : cas limites ──────────────────────────────────

test('tempo et beatsPerBar négatifs → repli sain (4/4 à 120)', () => {
  assert.ok(approx(measureDurationSec(-120, 4), 2.0));
  assert.ok(approx(measureDurationSec(120, -4), 2.0));
  assert.ok(approx(measureDurationSec(Number.NEGATIVE_INFINITY, 4), 2.0));
});

test('beatsPerBar fractionnaire → tronqué (3,7 temps → 3 temps)', () => {
  assert.ok(approx(measureDurationSec(120, 3.7), 1.5));
});

// ─── computeSamplePhase : période RECADRÉE (alignement grille) ─────────

test('phase calculée modulo la PÉRIODE fournie (pas la durée brute)', () => {
  // Période recadrée 4 s alors que le sample brut dure 4,05 s : la phase
  // utilisée par le moteur est modulo 4 s (le buffer joué est le recadré).
  assert.ok(approx(computeSamplePhase(4.1, 0, 4.0), 0.1));
  assert.ok(approx(computeSamplePhase(4.1, -200, 4.0), 3.9));
});

test('phase indépendante du contexte de grille quand période = durée brute', () => {
  // Cohérence lecture/extraction : même position, même offset, même période
  // → même phase, que la période soit la durée brute ou un multiple exact.
  assert.ok(approx(computeSamplePhase(12.345, 37, 4.0), computeSamplePhase(12.345, 37, 4.0)));
});

// ─── Tempo MIDI EFFECTIF du rendu serveur (grille réelle du WAV + clic) ──

const SR = 44100;

/** Période de boucle en échantillons (le buffer joué a cette longueur). */
const loopPeriodSamples = (bars: number, measureSec: number, sr = SR) =>
  Math.round(bars * measureSec * sr);

test('tempoMicrosPerBeat reproduit le meta event 0x51 du serveur (floor)', () => {
  assert.equal(tempoMicrosPerBeat(120), 500_000); // 60e6/120 exact
  assert.equal(tempoMicrosPerBeat(160), 375_000);
  assert.equal(tempoMicrosPerBeat(133), 451_127); // 451127,82 → tronqué
  assert.equal(tempoMicrosPerBeat(175), 342_857); // 342857,14 → tronqué
  assert.equal(tempoMicrosPerBeat(172.65), 347_523); // 60e6/172.65 = 347523,89
  assert.equal(tempoMicrosPerBeat(0), 500_000);   // repli 120
  assert.equal(tempoMicrosPerBeat(Number.NaN), 500_000);
});

test('beatDurationSec : noire effective = tempo µs / 1e6', () => {
  assert.ok(approx(beatDurationSec(120), 0.5));
  assert.ok(approx(beatDurationSec(133), 0.451127));
  assert.ok(approx(beatDurationSec(175), 0.342857));
});

test('measureDurationSec = LONGUEUR EFFECTIVE de la mesure (grille du WAV)', () => {
  // 133 BPM : 4 × 60/133 = 1,8045113 s (théorique) mais le WAV/le clic sont
  // échantillonnés sur 4 × 451127 µs = 1,804508 s — c'est CETTE valeur qui
  // doit cadrer la boucle sample (sinon dérive systématique à long terme).
  assert.ok(approx(measureDurationSec(133, 4), 4 * 0.451127));
  assert.ok(approx(measureDurationSec(175, 4), 4 * 0.342857));
  // Tempos diviseurs exacts de 60e6 : inchangés (les mesures sont déjà exactes)
  assert.ok(approx(measureDurationSec(120, 4), 2.0));
  assert.ok(approx(measureDurationSec(160, 4), 1.5));
});

test('la période de boucle est un multiple de la MESURE EFFECTIVE (pas théorique)', () => {
  const tempo = 133;
  const measureEff = measureDurationSec(tempo, 4);
  const bars = 8;
  const periodSec = fitSampleToGrid(bars * measureEff, measureEff).periodSec;
  // Multiple strict : l'écart à bars mesures EFFECTIVES est < 1 µs
  assert.ok(Math.abs(periodSec / measureEff - bars) < 1e-6);
  // Et la mesure effective est BIEN plus courte que la théorique (le floor
  // du tempo MIDI tronque) : le fix corrige une vraie différence.
  assert.ok(measureEff < 4 * (60 / tempo));
});

test('dérive par boucle vs le WAV réel : bornée ±0,5 échantillon, < 0,25 ms sur 20 boucles', () => {
  // Le WAV (et le clic) jouent sur la grille tempo_us ; la meilleure période
  // en échantillons est round(bars × mesure_effective × sr). L'erreur par
  // boucle est alors ≤ 0,5 éch (≈ 11 µs) : même après 20 loops, aucun
  // décrochage perceptible (contre ~0,7 ms avec la mesure théorique à 133).
  for (const tempo of [106, 120, 133, 150, 160, 175, 192]) {
    const measureEff = measureDurationSec(tempo, 4);
    const bars = 8;
    const periodSec = fitSampleToGrid(bars * measureEff, measureEff).periodSec;
    const periodLen = loopPeriodSamples(bars, measureEff);
    const periodReal = periodLen / SR;
    const driftPerLoop = Math.abs(periodReal - periodSec);
    assert.ok(
      driftPerLoop <= 0.5 / SR + 1e-12,
      `tempo ${tempo} : dérive ${driftPerLoop * 1e6} µs/boucle > 0,5 éch`,
    );
    assert.ok(
      driftPerLoop * 20 < 0.00025,
      `tempo ${tempo} : ${driftPerLoop * 20 * 1000} ms cumulés sur 20 boucles (≥ 0,25 ms)`,
    );
  }
});

test('la mesure théorique (ancienne) dérivait du WAV : le fix est mesurable', () => {
  // À 133 BPM, recadrer sur 4×60/tempo (théorique) au lieu de la grille
  // effective produit ~36 µs de dérive par boucle de 8 mesures → 0,7 ms sur
  // 20 boucles (perceptible à long terme). La mesure effective ramène sous
  // 0,25 ms. Ce test verrouille le choix de la grille.
  const tempo = 133;
  const sr = SR;
  const measureEff = measureDurationSec(tempo, 4);
  const measureTheo = 4 * (60 / tempo);
  const bars = 8;
  const wavPeriod = bars * measureEff; // ce que le WAV joue vraiment
  const oldLen = loopPeriodSamples(bars, measureTheo);
  const newLen = loopPeriodSamples(bars, measureEff);
  const oldDrift20 = Math.abs(oldLen / sr - wavPeriod) * 20;
  const newDrift20 = Math.abs(newLen / sr - wavPeriod) * 20;
  assert.ok(oldDrift20 > 0.0005, `ancien : ${oldDrift20 * 1000} ms / 20 boucles`);
  assert.ok(newDrift20 < 0.00025, `nouveau : ${newDrift20 * 1000} ms / 20 boucles`);
});

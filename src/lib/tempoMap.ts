/**
 * tempoMap — conversions beats ⇄ secondes avec PLUSIEURS tempi.
 *
 * Le tempo en vigueur à une position est le **dernier événement de beat ≤
 * position** (pratique des musiciens : la dernière balise donne le tempo
 * actuel). Une carte vide ⇒ conversion linéaire au tempo unique : les
 * appelants historiques gardent EXACTEMENT le même comportement.
 */

export interface TempoEv { beat: number; bpm: number }

/** Tempo (BPM) en vigueur au beat donné. */
export function bpmAt(beat: number, tempo: number, map: TempoEv[]): number {
  let bpm = tempo;
  for (const e of map) if (e.beat <= beat + 1e-9 && e.bpm > 0) bpm = e.bpm;
  return Math.max(1, bpm);
}

/** Secondes écoulées entre deux beats (intégration par morceaux). */
export function secSpan(from: number, to: number, tempo: number, map: TempoEv[]): number {
  if (to <= from) return 0;
  const pts = map.filter(e => e.beat > from + 1e-9 && e.beat < to - 1e-9)
    .sort((a, b) => a.beat - b.beat);
  let sec = 0;
  let cur = from;
  let bpm = bpmAt(from, tempo, map);
  for (const e of pts) {
    sec += ((e.beat - cur) * 60) / bpm;
    cur = e.beat;
    if (e.bpm > 0) bpm = e.bpm;
  }
  sec += ((to - cur) * 60) / Math.max(1, bpm);
  return sec;
}

/** Beat atteint après `elapsedSec` écoulées depuis `fromBeat`. */
export function beatAt(elapsedSec: number, fromBeat: number, tempo: number, map: TempoEv[]): number {
  let remaining = Math.max(0, elapsedSec);
  if (!map.length) return fromBeat + (remaining * tempo) / 60;
  let beat = fromBeat;
  let bpm = bpmAt(beat, tempo, map);
  const pts = map.filter(e => e.beat > fromBeat + 1e-9).sort((a, b) => a.beat - b.beat);
  for (const e of pts) {
    const spanSec = ((e.beat - beat) * 60) / bpm;
    if (remaining < spanSec) return beat + (remaining * bpm) / 60;
    remaining -= spanSec;
    beat = e.beat;
    if (e.bpm > 0) bpm = e.bpm;
  }
  return beat + (remaining * bpm) / 60;
}

/** Secondes écoulées depuis le beat 0 jusqu'à `beat`. */
export function secAt(beat: number, tempo: number, map: TempoEv[]): number {
  return secSpan(0, beat, tempo, map);
}

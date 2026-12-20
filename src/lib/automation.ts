/**
 * automation — courbes de contrôle continues par piste MIDI.
 *
 * Deux contrôles par piste :
 *  - `pitch`  : glissando continu en demi-tons (−12…+12), appliqué à TOUT le
 *               canal (pitch-bend MIDI) — les notes polyphoniques glissent
 *               ensemble, comme convenu.
 *  - `volume` : courbe continue 0…127 (CC11 expression).
 *
 * Une courbe est une suite de POINTS `{ beat, value }` ; entre deux points la
 * valeur est interpolée linéairement. `enabled` = le contrôle PRIME sur le
 * réglage statique de la piste (volume d'instrument, transposition).
 *
 * Persisté dans le document de grille (`automation`), optionnel : absent =
 * aucune automatisation (comportement historique).
 */

export type AutomationInterp = 'linear' | 's' | 'concave' | 'convex' | 'step';

export const AUTOMATION_INTERPS: AutomationInterp[] = ['linear', 's', 'concave', 'convex', 'step'];

export interface AutomationPoint {
  beat: number;
  /** Demi-tons pour pitch, 0…127 pour volume. */
  value: number;
  /** Forme d'interpolation VERS le point suivant (absent = linéaire). */
  interp?: AutomationInterp;
}

/** Progression normalisée (0→1) selon la forme d'interpolation du segment.
 *  - s       : smoothstep (départ lent, milieu rapide, fin lente) ;
 *  - concave : montée rapide puis ralentissement (1 − (1−t)²) ;
 *  - convex  : montée lente puis accélération (t²) ;
 *  - step    : palier (valeur de départ jusqu'à la fin, puis saut). */
export function interpProgress(t: number, interp?: AutomationInterp): number {
  const u = Math.max(0, Math.min(1, t));
  switch (interp) {
    case 's': return u * u * (3 - 2 * u);
    case 'concave': return 1 - (1 - u) * (1 - u);
    case 'convex': return u * u;
    case 'step': return u >= 1 ? 1 : 0;
    default: return u;
  }
}

export interface AutomationCurve {
  enabled: boolean;
  points: AutomationPoint[];
}

export interface TrackAutomation {
  pitch?: AutomationCurve;
  volume?: AutomationCurve;
}

/** Clés = canaux MIDI (chaînes, comme le document). */
export type AutomationByChannel = Record<string, TrackAutomation>;

export const PITCH_MIN = -12;
export const PITCH_MAX = 12;
export const VOLUME_MIN = 0;
export const VOLUME_MAX = 127;

/** Pas d'échantillonnage pour la génération MIDI (beats à 120 BPM ≈ 25 ms). */
export const AUTOMATION_STEP_BEATS = 0.05;

export const clampPitch = (v: number): number => Math.max(PITCH_MIN, Math.min(PITCH_MAX, v));
export const clampVolume = (v: number): number => Math.max(VOLUME_MIN, Math.min(VOLUME_MAX, v));

export const emptyCurve = (): AutomationCurve => ({ enabled: false, points: [] });

/** Tri, bornage, dédoublonnage des points (même beat = dernier gagne). */
export function normalizeCurve(curve: AutomationCurve, totalBeats: number, kind: 'pitch' | 'volume'): AutomationCurve {
  const byBeat = new Map<number, AutomationPoint>();
  for (const p of curve.points) {
    if (!Number.isFinite(p.beat) || !Number.isFinite(p.value)) continue;
    const beat = Math.max(0, Math.min(totalBeats, p.beat));
    const value = kind === 'pitch' ? clampPitch(p.value) : clampVolume(p.value);
    const interp = p.interp && AUTOMATION_INTERPS.includes(p.interp) ? p.interp : undefined;
    byBeat.set(beat, {
      beat,
      value,
      ...(interp && interp !== 'linear' ? { interp } : {}),
    });
  }
  const points = [...byBeat.values()].sort((a, b) => a.beat - b.beat);
  return { enabled: !!curve.enabled, points };
}

/** Valeur interpolée au beat donné, ou `null` si le contrôle ne s'applique pas. */
export function valueAt(curve: AutomationCurve | undefined, beat: number): number | null {
  if (!curve || !curve.enabled || curve.points.length === 0) return null;
  return interpolate(curve.points, beat);
}

/** Interpolation linéaire pure (hors bornes : valeur du point extrême). */
export function interpolate(points: AutomationPoint[], beat: number): number | null {
  if (points.length === 0) return null;
  if (points.length === 1) return points[0].value;
  if (beat <= points[0].beat) return points[0].value;
  const last = points[points.length - 1];
  if (beat >= last.beat) return last.value;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (beat <= b.beat) {
      const span = b.beat - a.beat;
      if (span <= 0) return b.value;
      const t = (beat - a.beat) / span;
      return a.value + (b.value - a.value) * interpProgress(t, a.interp);
    }
  }
  return last.value;
}

/** Valeur de gain (0…1) à un beat donné pour une courbe de VOLUME. */
export function volumeGainAt(points: AutomationPoint[], beat: number): number {
  const v = interpolate(points, beat);
  return v === null ? 1 : Math.max(0, Math.min(1, v / 127));
}

/** Événements de gain (0…1) pour une courbe de volume dans un contexte
 * HORS-LIGNE (mixage des exports WAV/MP3) : origine temporelle =
 * `windowStartSec` (secondes dans le morceau). Le 1er événement est la valeur
 * au début de la fenêtre (t=0), les suivants sont des rampes linéaires aux
 * points de la courbe (bornées à la durée de la fenêtre). */
export function volumeGainEvents(
  points: AutomationPoint[],
  beatToSec: (beat: number) => number,
  secToBeat: (sec: number) => number,
  windowStartSec: number,
  durationSec: number,
): Array<{ sec: number; gain: number }> {
  if (!points || points.length === 0 || !(durationSec > 0)) return [];
  const pts = [...points].sort((a, b) => a.beat - b.beat);
  const out: Array<{ sec: number; gain: number }> = [
    { sec: 0, gain: volumeGainAt(pts, secToBeat(windowStartSec)) },
  ];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const sec = beatToSec(p.beat) - windowStartSec;
    if (sec > 1e-3 && sec <= durationSec + 1e-3) {
      out.push({ sec, gain: Math.max(0, Math.min(1, p.value / 127)) });
    }
    // Formes non linéaires : interpoler en points intermédiaires (les rampes
    // Web Audio restent linéaires entre deux événements).
    const q = pts[i + 1];
    const shape = p.interp ?? 'linear';
    if (!q || shape === 'linear' || !(q.beat > p.beat)) continue;
    const sub = 24;
    for (let k = 1; k < sub; k++) {
      const u = k / sub;
      const beat = p.beat + (q.beat - p.beat) * u;
      const st = beatToSec(beat) - windowStartSec;
      if (st > 1e-3 && st <= durationSec + 1e-3) {
        const v = p.value + (q.value - p.value) * interpProgress(u, shape);
        out.push({ sec: st, gain: Math.max(0, Math.min(1, v / 127)) });
      }
    }
  }
  out.sort((a, b) => a.sec - b.sec);
  return out.filter((e, i) => i === 0 || Math.abs(e.sec - out[i - 1].sec) > 1e-6);
}

/** Échantillonne la courbe entre deux beats (pour la génération MIDI). */
export function sampleCurve(
  curve: AutomationCurve | undefined,
  fromBeat: number,
  toBeat: number,
  step: number = AUTOMATION_STEP_BEATS,
  kind: 'pitch' | 'volume' = 'pitch',
): Array<{ beat: number; value: number }> {
  if (!curve || !curve.enabled || curve.points.length === 0) return [];
  const out: Array<{ beat: number; value: number }> = [];
  const safeStep = Math.max(0.005, step);
  for (let b = fromBeat; b <= toBeat + 1e-9; b += safeStep) {
    const v = interpolate(curve.points, b);
    if (v === null) continue;
    out.push({ beat: +b.toFixed(4), value: kind === 'pitch' ? +v.toFixed(3) : Math.round(v) });
  }
  return out;
}

/** Normalise toutes les courbes d'une carte (bornes du morceau). */
export function normalizeAutomation(map: AutomationByChannel, totalBeats: number): AutomationByChannel {
  const out: AutomationByChannel = {};
  for (const [ch, a] of Object.entries(map)) {
    const next: TrackAutomation = {};
    if (a.pitch) next.pitch = normalizeCurve(a.pitch, totalBeats, 'pitch');
    if (a.volume) next.volume = normalizeCurve(a.volume, totalBeats, 'volume');
    if ((next.pitch?.points.length ?? 0) > 0 || (next.volume?.points.length ?? 0) > 0) out[ch] = next;
  }
  return out;
}

/** Lecture tolérante d'un document (champ optionnel). */
export function automationFromDoc(raw: unknown, totalBeats: number): AutomationByChannel {
  if (!raw || typeof raw !== 'object') return {};
  const map: AutomationByChannel = {};
  for (const [ch, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') continue;
    const v = value as { pitch?: unknown; volume?: unknown };
    const a: TrackAutomation = {};
    for (const kind of ['pitch', 'volume'] as const) {
      const c = v[kind];
      if (!c || typeof c !== 'object') continue;
      const cc = c as { enabled?: unknown; points?: unknown };
      if (!Array.isArray(cc.points)) continue;
      a[kind] = normalizeCurve(
        { enabled: cc.enabled === true, points: cc.points as AutomationPoint[] },
        totalBeats,
        kind,
      );
    }
    if ((a.pitch?.points.length ?? 0) > 0 || (a.volume?.points.length ?? 0) > 0) map[ch] = a;
  }
  return map;
}

/** Écriture document : ne garde que les courbes non vides. */
export function automationToDoc(map: AutomationByChannel): AutomationByChannel {
  const out: AutomationByChannel = {};
  for (const [ch, a] of Object.entries(map)) {
    const next: TrackAutomation = {};
    if (a.pitch && a.pitch.points.length > 0) next.pitch = { enabled: a.pitch.enabled, points: a.pitch.points };
    if (a.volume && a.volume.points.length > 0) next.volume = { enabled: a.volume.enabled, points: a.volume.points };
    if (next.pitch || next.volume) out[ch] = next;
  }
  return out;
}

/**
 * tempo.ts — helpers PURS du tempo décimal (BPM réel, 2 décimales).
 *
 * Le tempo est stocké en nombre flottant (BPM) dans l'API et le document v3.
 * La précision d'AFFICHAGE/STOCKAGE est normalisée à 2 décimales (ex. 172.65).
 * Les conversions en secondes restent dans tempoMap.ts / sampleLoop.ts.
 */

/** Bornes des champs DAW / Live (inchangées). */
export const TEMPO_UI_MIN = 40;
export const TEMPO_UI_MAX = 260;

/** Arrondit un BPM à 2 décimales ; NaN/Infini → repli 120. */
export function normalizeTempo(value: number, fallback = 120): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.round(value * 100) / 100;
}

/** Affichage compact sans zéros inutiles : 120 → « 120 », 172.65 → « 172.65 ». */
export function formatTempo(tempo: number): string {
  return String(normalizeTempo(tempo));
}

/** Clé de bucket (samples, etc.) : même normalisation que le serveur. */
export function tempoKey(tempo: number): string {
  return formatTempo(tempo);
}

/** Borne un tempo dans [min, max] après normalisation à 2 décimales. */
export function clampTempo(value: number, min = TEMPO_UI_MIN, max = TEMPO_UI_MAX): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, normalizeTempo(value)));
}

/**
 * Parse une saisie utilisateur (point ou virgule). null si ce n'est pas
 * encore un nombre valide (ex. « 172. » est accepté comme 172, « abc » non).
 */
export function parseTempoDraft(raw: string): number | null {
  const s = raw.trim().replace(',', '.');
  if (!/^\d+(?:\.\d*)?$/.test(s)) return null;
  const v = Number(s);
  return Number.isFinite(v) ? normalizeTempo(v) : null;
}

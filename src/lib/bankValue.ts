/**
 * bankValue — normalisation des numéros de banque MIDI.
 *
 * Le sélecteur de kit chordZIC code les banques en **1-based** : 1 = banque
 * MIDI 0, 128 = banque MIDI 127. Toutes les valeurs doivent donc être
 * DÉCRÉMENTÉES à l'envoi (pas seulement 128, et pas un masquage `& 0x7F`
 * qui transformerait 128 en 0). 0 / absent = aucune banque.
 */
export function normalizeBankValue(value: number | null | undefined): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : 0;
  if (n <= 0) return 0;
  // 1-based → 0-based, borné à 127 (MIDI CC accepte 0..127).
  return Math.min(127, n - 1);
}

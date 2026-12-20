/**
 * TempoNumberInput — champ numérique BPM avec saisie décimale (2 décimales).
 *
 * Garde un brouillon local pendant la frappe pour ne pas avaler le point
 * décimal (ex. « 172.65 ») sous l'effet d'un re-render contrôlé. Accepte le
 * point ou la virgule. N'appelle onChange que lorsque la valeur est dans les
 * bornes ; au blur/Entrée, borne la saisie (ex. 999 → max).
 */
import { useEffect, useRef, useState } from 'react';
import { clampTempo, formatTempo, parseTempoDraft, TEMPO_UI_MAX, TEMPO_UI_MIN } from '../lib/tempo';

interface Props {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  className?: string;
  title?: string;
}

export default function TempoNumberInput({
  value,
  onChange,
  min = TEMPO_UI_MIN,
  max = TEMPO_UI_MAX,
  className,
  title,
}: Props) {
  const [raw, setRaw] = useState(() => formatTempo(value));
  const focusedRef = useRef(false);

  // Synchronise le champ quand le tempo change ailleurs (grille, métronome…)
  // sans écraser la saisie en cours de frappe.
  useEffect(() => {
    if (!focusedRef.current) setRaw(formatTempo(value));
  }, [value]);

  return (
    <input
      type="number"
      step={0.01}
      min={min}
      max={max}
      value={raw}
      onFocus={() => { focusedRef.current = true; }}
      onChange={(e) => {
        const text = e.target.value;
        setRaw(text);
        const n = parseTempoDraft(text);
        if (n !== null && n >= min && n <= max) onChange(n);
      }}
      onBlur={(e) => {
        focusedRef.current = false;
        const n = parseTempoDraft(e.target.value);
        if (n === null) {
          setRaw(formatTempo(value));
          return;
        }
        const c = clampTempo(n, min, max);
        if (c !== value) onChange(c);
        setRaw(formatTempo(c));
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') setRaw(formatTempo(value));
      }}
      className={className}
      title={title}
    />
  );
}

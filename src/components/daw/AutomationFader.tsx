/**
 * AutomationFader — FaderVU dont la position SUIT la courbe de volume
 * automatisée à la tête de lecture quand "Visualiser les automations" est actif.
 *
 * L'abonnement à la tête de lecture (store hors React) n'est créé que pour
 * les pistes qui ont réellement une courbe volume active : le mixeur n'est
 * pas re-rendu globalement à chaque frame.
 */
import { useEffect, useState } from 'react';
import { FaderVU } from './FaderVU';
import { valueAt, type AutomationCurve } from '../../lib/automation';
import { getPlayheadPosition, subscribePlayhead } from '../../lib/playhead';

export function AutomationFader({
  volume, level, onVolume, curve, visualize,
}: {
  volume: number;
  level: number;
  onVolume: (v: number) => void;
  curve?: AutomationCurve;
  visualize: boolean;
}) {
  const active = !!(visualize && curve?.enabled && curve.points.length > 0);
  const [beat, setBeat] = useState(() => getPlayheadPosition());

  useEffect(() => {
    if (!active) return;
    setBeat(getPlayheadPosition());
    return subscribePlayhead(setBeat);
  }, [active]);

  const autoValue = active && curve ? valueAt(curve, beat) : null;
  return <FaderVU volume={volume} level={level} onVolume={onVolume} autoValue={autoValue} />;
}

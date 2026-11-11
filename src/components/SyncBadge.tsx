import { useEffect, useState } from 'react';
import { onSync } from '../lib/stateSync';

/**
 * SyncBadge — nombre de postes connectés au même serveur.
 *
 * Discret : n'apparaît qu'à partir de 2 postes. En poste unique, il ne rend
 * rien du tout (aucun changement visuel par rapport à avant).
 */
export default function SyncBadge() {
  const [count, setCount] = useState(1);

  useEffect(() => onSync((m) => {
    if (m.type === 'presence' && typeof m.count === 'number') {
      setCount(m.count);
    }
  }), []);

  if (count < 2) return null;

  return (
    <span
      title={`${count} postes connectés à ce serveur`}
      className="h-7 px-1.5 flex items-center gap-1 rounded-md border border-emerald-800/60 bg-emerald-950/40 text-[9px] font-bold text-emerald-300 shrink-0"
    >
      🟢 {count}
    </span>
  );
}

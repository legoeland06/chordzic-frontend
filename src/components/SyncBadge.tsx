import { useEffect, useState } from 'react';
import { onSync } from '../lib/stateSync';
import ClientsModal from './ClientsModal';

/**
 * SyncBadge — nombre de postes connectés au même serveur.
 *
 * Discret : n'apparaît qu'à partir de 2 postes. En poste unique, il ne rend
 * rien du tout (aucun changement visuel par rapport à avant).
 */
export default function SyncBadge() {
  const [count, setCount] = useState(1);
  const [open, setOpen] = useState(false);

  useEffect(() => onSync((m) => {
    if (m.type === 'presence' && typeof m.count === 'number') {
      setCount(m.count);
    }
  }), []);

  if (count < 2) return null;

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        title={`${count} postes connectés — cliquer pour les détails`}
        className="h-7 px-1.5 flex items-center gap-1 rounded-md border border-emerald-800/60 bg-emerald-950/40 text-[9px] font-bold text-emerald-300 shrink-0 hover:bg-emerald-900/50"
      >
        🟢 {count}
      </button>
      <ClientsModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

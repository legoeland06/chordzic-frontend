import React, { useCallback, useEffect, useState } from 'react';
import { Plug, Unplug } from 'lucide-react';
import { backendUrl } from '../lib/chordUtils';

/** Bouton « disconnect/reconnect » du clavier (mode Navig ET Live) :
 * coupe ou rebranche la communication MIDI avec le Roland — comme un
 * débranchement physique du câble. Quand le lien est coupé, le pianiste
 * s'entraîne sur ses propres sons (local control on) sans envoyer de
 * données au PC (reconnaissance, écho, insertion stoppés).
 *
 * Autonome : lit l'état initial sur GET /live-input au montage et bascule
 * via POST /live-input-link (toggle optimiste, la réponse serveur fait
 * foi). `withLabel` ajoute un libellé texte (mode Live) ; sans libellé,
 * seule l'icône est affichée (barre de transport Navig). */
export default function MidiLinkButton({ withLabel = false }: { withLabel?: boolean }) {
  const [midiLink, setMidiLink] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch(`${backendUrl()}/live-input`)
      .then(r => r.json())
      .then((j: { connected?: boolean }) => {
        if (!cancelled && typeof j.connected === 'boolean') setMidiLink(j.connected);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const toggle = useCallback(async () => {
    const next = !midiLink;
    setMidiLink(next); // optimiste — la réponse serveur fait foi ensuite
    try {
      const r = await fetch(`${backendUrl()}/live-input-link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ connected: next }),
      });
      const j = await r.json();
      if (typeof j.connected === 'boolean') setMidiLink(j.connected);
    } catch { /* serveur injoignable → l'état optimiste reste */ }
  }, [midiLink]);

  const base = 'shrink-0 flex items-center gap-1 px-2 py-1 text-[10px] font-bold rounded-md border transition-colors';
  const cls = midiLink
    ? `${base} bg-emerald-900/30 border-emerald-700/50 text-emerald-400 hover:bg-emerald-800/40`
    : `${base} bg-red-900/40 border-red-700/50 text-red-400 hover:bg-red-900/60`;
  const title = midiLink
    ? '🔌 Clavier connecté — couper le lien MIDI (entraînement local control on : le PC ne reçoit plus rien du Roland)'
    : "⛔ Clavier déconnecté — rebrancher le lien MIDI (reconnaissance d'accords et écho réactivés)";

  return (
    <button onClick={toggle} className={cls} title={title} aria-pressed={!midiLink}>
      {midiLink ? <Plug className="w-3.5 h-3.5" /> : <Unplug className="w-3.5 h-3.5" />}
      {withLabel && (midiLink ? 'Clavier' : 'Coupé')}
    </button>
  );
}

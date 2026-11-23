/**
 * Onglet 🎛 Variabilités du panneau supérieur (DawView) — salsa, reggae, jazz.
 * Extrait le 15/11/2026, sans changement de comportement.
 */
import React from 'react';
import CollapsiblePanel from '../../CollapsiblePanel';
import ReggaeVarsPanel from '../../ReggaeVarsPanel';
import type { ReggaeVarsVals, ReggaeVarsCatalog } from '../../../lib/reggaeVars';

export type VarsTabName = 'salsa' | 'reggae' | 'jazz';

export interface VarsTabProps {
  varsTab: VarsTabName;
  setVarsTab: (t: VarsTabName) => void;
  salsaVars: ReggaeVarsVals;
  salsaCatalog?: ReggaeVarsCatalog | null;
  onSalsaVarsChange: (v: ReggaeVarsVals) => void;
  setSalsaVarsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  reggaeVars: ReggaeVarsVals;
  reggaeCatalog?: ReggaeVarsCatalog | null;
  onReggaeVarsChange: (v: ReggaeVarsVals) => void;
  setReggaeVarsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  jazzVars: ReggaeVarsVals;
  jazzCatalog?: ReggaeVarsCatalog | null;
  onJazzVarsChange: (v: ReggaeVarsVals) => void;
  setJazzVarsOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

export default function VarsTab({
  varsTab, setVarsTab, salsaVars, salsaCatalog, onSalsaVarsChange, setSalsaVarsOpen,
  reggaeVars, reggaeCatalog, onReggaeVarsChange, setReggaeVarsOpen,
  jazzVars, jazzCatalog, onJazzVarsChange, setJazzVarsOpen,
}: VarsTabProps) {
  return (
        <div className="flex flex-col gap-1.5 p-1">
          <div className="flex gap-1">
            {(['salsa','reggae','jazz'] as const).map(t => (
              <button key={t} onClick={() => setVarsTab(t)}
                className={`text-[10px] px-2 py-1 rounded font-bold uppercase tracking-wider transition-colors ${varsTab === t ? 'bg-violet-900/50 text-violet-200 border border-violet-700/50' : 'text-gray-500 hover:text-gray-300 border border-transparent'}`}
                title={`Variabilité ${t}`}
              >{t === 'salsa' ? '🎺 Salsa' : t === 'reggae' ? '🥁 Reggae' : '🎷 Jazz'}</button>
            ))}
          </div>
          {varsTab === 'salsa' && (<>
{/* Variabilité SALSA (18/10/2026) — même panneau générique, catalogue
            servi par GET /salsa-vars. */}
        <CollapsiblePanel
          title="🎺 Variabilité salsa"
          open={true}
          onToggle={() => setSalsaVarsOpen(v => !v)}
        >
          {salsaCatalog
            ? <ReggaeVarsPanel
                vars={salsaVars} onChange={onSalsaVarsChange} catalog={salsaCatalog}
                title="Variabilité salsa" icon="🎺" zone="salsa"
                footer={<>La clave, le tumbao et le montuno restent les repères : ces réglages changent la <b className="text-gray-400">densité</b> et la <b className="text-gray-400">couleur</b> du jeu. Modifier relance la génération.</>}
              />
            : <p className="text-[11px] text-gray-500 px-2 py-1">Catalogue indisponible (serveur ?)…</p>}
        </CollapsiblePanel>
        </>)}
          {varsTab === 'reggae' && (<>
{/* Variabilité du style reggae — catalogue servi par le moteur. */}
        <CollapsiblePanel
          title="🥁 Variabilité reggae"
          open={true}
          onToggle={() => setReggaeVarsOpen(v => !v)}
        >
          {reggaeCatalog
            ? <ReggaeVarsPanel vars={reggaeVars} onChange={onReggaeVarsChange} catalog={reggaeCatalog} />
            : <p className="text-[11px] text-gray-500 px-2 py-1">Catalogue indisponible (serveur ?)…</p>}
        </CollapsiblePanel>
        </>)}
          {varsTab === 'jazz' && (<>
{/* Variabilité JAZZ (18/10/2026) — catalogue GET /jazz-vars. */}
        <CollapsiblePanel
          title="🎷 Variabilité jazz"
          open={true}
          onToggle={() => setJazzVarsOpen(v => !v)}
        >
          {jazzCatalog
            ? <ReggaeVarsPanel
                vars={jazzVars} onChange={onJazzVarsChange} catalog={jazzCatalog}
                title="Variabilité jazz" icon="🎷" zone="jazz"
                footer={<>Le socle ride + charley pédale et les repères de phrase restent invariants : ces réglages changent la <b className="text-gray-400">densité du comping</b>, les <b className="text-gray-400">ornements</b> et les <b className="text-gray-400">fills</b>. Modifier relance la génération.</>}
              />
            : <p className="text-[11px] text-gray-500 px-2 py-1">Catalogue indisponible (serveur ?)…</p>}
        </CollapsiblePanel>
        </>)}
        </div>
  );
}

/**
 * AnnotationsPanel — panneau « Annotations » du champ d'édition des accords
 * (demande Eric 18/09/2026).
 *
 * S'affiche en HAUT du panneau « 📝 Accords & structure » (dès que
 * l'utilisateur clique dans le champ). Il rappelle TOUTES les annotations
 * reconnues par le générateur avec leur EFFET, et chaque entrée est
 * CLIQUABLE : elle s'insère à l'emplacement du CURSEUR sous forme de paire
 * de balises (`<FILL>\n    \n</FILL>`).
 *
 * ⚠️ La liste vient du SERVEUR (`GET /annotations`, catalogue défini dans le
 * code du générateur) : aucune duplication ici → le panneau est
 * systématiquement à jour des futures implémentations d'annotations.
 */
import { useCallback, useEffect, useState } from 'react';
import { fetchAnnotations, groupByCategory, type AnnotInfo } from '../lib/annotations';

export default function AnnotationsPanel({ open, onToggle, onInsert }: {
  open: boolean;
  onToggle: () => void;
  onInsert: (label: string) => void;
}) {
  const [list, setList] = useState<AnnotInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (force = false) => {
    setBusy(true);
    setError(null);
    try {
      setList(await fetchAnnotations(force));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, []);

  // Chargement paresseux : à la première ouverture (le catalogue est mis en
  // cache ensuite — un seul appel réseau par session).
  useEffect(() => {
    if (open && list === null && !busy) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const groups = groupByCategory(list ?? []);

  return (
    <div className="h-full flex flex-col min-h-0 rounded-lg border border-amber-900/50 bg-amber-950/15 overflow-hidden">
      <button
        onClick={onToggle}
        className="w-full flex items-center gap-2 px-2 py-1 text-left text-[11px] font-bold text-amber-200/90 hover:bg-amber-900/20"
        title={open
          ? 'Masquer les annotations du générateur'
          : 'Afficher les annotations reconnues par le générateur (cliquer pour insérer au curseur)'}
      >
        <span className="shrink-0">{open ? '▾' : '▸'}</span>
        🏷️ Annotations du générateur
        <span className="text-[9px] font-normal text-amber-200/50">
          {list ? `${list.length} reconnues · clic = insérer au curseur (paire de balises)` : 'clic = insérer au curseur'}
        </span>
      </button>

      {open && (
        <div className="flex-1 min-h-0 px-2 pb-2 pt-1 border-t border-amber-900/30 overflow-y-auto">
          {busy && list === null && (
            <div className="text-[10px] text-amber-200/60 py-1">⏳ Chargement du catalogue…</div>
          )}
          {error && (
            <div className="flex items-center gap-2 text-[10px] text-red-300 py-1">
              ❌ Catalogue indisponible ({error})
              <button
                onClick={() => void load(true)}
                className="px-1.5 py-0.5 rounded bg-[var(--c-raise)] text-gray-300 hover:text-white font-bold"
              >
                Réessayer
              </button>
            </div>
          )}
          {groups.map(g => (
            <div key={g.category} className="mb-1.5 last:mb-0">
              <div className="text-[9px] uppercase tracking-wider text-amber-200/45 mb-0.5">{g.category}</div>
              <div className="flex flex-col gap-0.5">
                {g.items.map(a => (
                  <button
                    key={a.kind}
                    onClick={() => onInsert(a.label)}
                    className="group text-left rounded px-1.5 py-1 border border-transparent hover:border-amber-700/60 hover:bg-amber-900/15"
                    title={`${a.effect}${a.example ? `\n\nex. : ${a.example}` : ''}\n\nCliquer : insérer <${a.label}> … </${a.label}> au curseur`}
                  >
                    <span className="font-mono text-[10px] font-bold text-amber-200">&lt;{a.label}&gt;</span>
                    {a.words.length > 0 && (
                      <span className="ml-1.5 font-mono text-[9px] text-amber-200/50">
                        {a.words.join(' · ')}
                      </span>
                    )}
                    <span className="block text-[10px] text-gray-400 leading-tight">{a.effect}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
          {list !== null && list.length === 0 && !error && (
            <div className="text-[10px] text-gray-500 py-1">Aucune annotation reconnue par le serveur.</div>
          )}
        </div>
      )}
    </div>
  );
}

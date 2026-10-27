/**
 * ThemeToggle — commutateur clair / sombre (en-tête, entre « Nouveau » et « Aide »).
 *
 * Le rendu se fait par attribut CSS (`data-theme`) : aucun composant n'est
 * re-rendu, seule la palette change.
 */
import { useEffect, useState } from 'react';
import { definirTheme, themeInitial, type Theme } from '../lib/theme';

export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(() => themeInitial());
  // ⚠️ Effet de bord DANS un effet, pas dans la mise à jour d'état : en
  // StrictMode (dev) React appelle deux fois les updaters — appliquer le
  // thème là faisait basculer puis revenir (le thème ne changeait jamais).
  useEffect(() => { definirTheme(theme); }, [theme]);
  const clair = theme === 'light';
  return (
    <button
      onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
      data-tel="header:theme"
      aria-pressed={clair}
      className="h-8 px-2.5 rounded-lg bg-gray-800 text-gray-300 border border-gray-700 hover:text-white hover:border-gray-500 transition-colors text-[11px] font-semibold shrink-0 flex items-center gap-1.5"
      title={clair
        ? 'Passer en thème SOMBRE (mode nuit)'
        : 'Passer en thème CLAIR (mode jour)'}
    >
      <span aria-hidden>{clair ? '☀️' : '🌙'}</span>
      {clair ? 'Clair' : 'Sombre'}
    </button>
  );
}

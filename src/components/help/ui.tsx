/**
 * Briques partagées de l'aide intégrée (HelpModal).
 */
import React from 'react';

export interface HelpProps {
  onSpeak: (id: string) => void;
  speakingId: string | null;
}

/** Illustration SVG (schéma d'un module MPE) — silencieuse pour la lecture vocale. */
export function Figure({ svg, caption }: { svg: string; caption: string }) {
  return (
    <figure data-nospeak className="my-2 rounded-xl border border-gray-700/60 bg-[var(--c-grad)]/60 p-2">
      <div className="[&_svg]:w-full [&_svg]:h-auto" dangerouslySetInnerHTML={{ __html: svg }} />
      <figcaption className="mt-1 text-[10px] text-gray-500">{caption}</figcaption>
    </figure>
  );
}

/** Petite section avec titre + contenu. */
export function Section({ id, icon, title, children, onSpeak, speaking }: {
  id: string; icon: string; title: string; children: React.ReactNode;
  onSpeak?: (id: string) => void; speaking?: boolean;
}) {
  return (
    <section id={id} className="mb-8 scroll-mt-20">
      <h3 className="text-lg font-bold text-white mb-3 flex items-center gap-2">
        <span>{icon}</span> {title}
        {onSpeak && (
          <button
            onClick={() => onSpeak(id)}
            className={`ml-auto text-[10px] px-2 py-1 rounded-md border transition-colors shrink-0 ${
              speaking
                ? 'bg-sky-900/40 border-sky-700/50 text-sky-300'
                : 'bg-gray-800 border-gray-600 text-sky-300 hover:text-white hover:border-sky-400 hover:bg-gray-700'
            }`}
            title={speaking ? 'Arrêter la lecture' : 'Lire la rubrique à voix haute (Piper)'}
          >
            {speaking ? '⏹ Stop' : '🔊 Lire'}
          </button>
        )}
      </h3>
      <div className="text-gray-300 text-sm leading-relaxed space-y-2">{children}</div>
    </section>
  );
}

/** Ligne d'un tableau de raccourcis / boutons. */
export function Row({ k, v }: { k: React.ReactNode; v: React.ReactNode }) {
  return (
    <div className="flex items-baseline gap-3 py-1.5 border-b border-gray-800 last:border-0">
      <div className="w-36 sm:w-44 shrink-0 font-mono text-yellow-300 text-xs">{k}</div>
      <div className="text-xs text-gray-400">{v}</div>
    </div>
  );
}

/** Pastille de raccourci clavier. */
export function Key({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-block px-1.5 py-0.5 rounded bg-gray-800 border border-gray-700 text-gray-300 font-mono text-[10px]">
      {children}
    </span>
  );
}

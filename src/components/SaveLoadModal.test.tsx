/**
 * Tests des modals de sauvegarde/chargement (environnement jsdom).
 * Couvre : nom pré-rempli (projet courant / « sansTitre »), reset à chaque
 * ouverture, confirmation d'ÉCRASEMENT (jamais d'écrasement silencieux),
 * confirmation de SUPPRESSION (jamais de suppression directe), affichage
 * des projets Navig (grille vide).
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { SaveModal, LoadModal } from './SaveLoadModal';
import type { GrilleEntry } from '../lib/grilleDoc';

function render(ui: React.ReactElement): Root {
  const root = createRoot(document.body);
  act(() => { root.render(ui); });
  return root;
}

function input(): HTMLInputElement {
  return document.querySelector('input') as HTMLInputElement;
}

/** Modifie un input comme le ferait l'utilisateur (setter natif + event).
 * ⚠️ `el.value = x` direct ne déclenche PAS le state React. */
function setInputValue(el: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

function buttons(): HTMLButtonElement[] {
  return Array.from(document.querySelectorAll('button'));
}

function buttonWithText(t: string): HTMLButtonElement | undefined {
  return buttons().find(b => b.textContent?.includes(t));
}

/** Clique sur n'importe quel élément au texte exact (les lignes de grille
 * du LoadModal sont des <div onClick>, pas des <button>). */
function elementWithText(t: string): HTMLElement | undefined {
  return Array.from(document.querySelectorAll<HTMLElement>('*'))
    .find(el => (el.textContent ?? '').trim() === t && el.children.length === 0);
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('<SaveModal />', () => {
  it('pré-remplit le champ avec le nom du projet courant', () => {
    const root = render(<SaveModal show onClose={() => {}} onSave={() => {}} initialName="Autumn Leaves" />);
    expect(input().value).toBe('Autumn Leaves');
    act(() => root.unmount());
  });

  it('« sansTitre » pour un projet jamais enregistré', () => {
    const root = render(<SaveModal show onClose={() => {}} onSave={() => {}} initialName="sansTitre" />);
    expect(input().value).toBe('sansTitre');
    act(() => root.unmount());
  });

  it('le nom est modifiable et validé par Entrée', () => {
    const onSave = vi.fn();
    const root = render(<SaveModal show onClose={() => {}} onSave={onSave} initialName="sansTitre" />);
    act(() => {
      setInputValue(input(), 'Ma grille');
    });
    act(() => {
      input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(onSave).toHaveBeenCalledWith('Ma grille');
    act(() => root.unmount());
  });

  it('reset du champ à CHAQUE ouverture (pas l’ancienne valeur)', () => {
    const root = createRoot(document.body);
    // 1re ouverture : projet « Demo »
    act(() => {
      root.render(<SaveModal show onClose={() => {}} onSave={() => {}} initialName="Demo" />);
    });
    expect(input().value).toBe('Demo');
    // Fermée puis rouverte avec un autre projet → champ remis à jour
    act(() => {
      root.render(<SaveModal show={false} onClose={() => {}} onSave={() => {}} initialName="Demo" />);
    });
    act(() => {
      root.render(<SaveModal show onClose={() => {}} onSave={() => {}} initialName="Autre" />);
    });
    expect(input().value).toBe('Autre');
    act(() => root.unmount());
  });

  it('nom déjà présent (autre grille) → confirmation « Écraser ? » avant onSave', () => {
    const onSave = vi.fn();
    const root = render(
      <SaveModal show onClose={() => {}} onSave={onSave} initialName="sansTitre"
        existingFiles={['Demo']} currentFile={undefined} />,
    );
    act(() => {
      setInputValue(input(), 'Demo');
    });
    act(() => {
      buttonWithText('Sauvegarder')?.click();
    });
    // Pas de sauvegarde directe : confirmation affichée
    expect(onSave).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('existe déjà');
    act(() => {
      buttonWithText('Écraser')?.click();
    });
    expect(onSave).toHaveBeenCalledWith('Demo');
    act(() => root.unmount());
  });

  it('ré-enregistrer la MÊME grille (currentFile) → pas de confirmation', () => {
    const onSave = vi.fn();
    const root = render(
      <SaveModal show onClose={() => {}} onSave={onSave} initialName="Demo"
        existingFiles={['Demo']} currentFile="Demo" />,
    );
    act(() => { buttonWithText('Sauvegarder')?.click(); });
    expect(onSave).toHaveBeenCalledWith('Demo');
    expect(document.body.textContent).not.toContain('existe déjà');
    act(() => root.unmount());
  });

  it('collision détectée sur le nom SANITISÉ (équivalence serveur)', () => {
    const onSave = vi.fn();
    const root = render(
      <SaveModal show onClose={() => {}} onSave={onSave} initialName="sansTitre"
        existingFiles={['Démo_1']} currentFile={undefined} />,
    );
    act(() => {
      setInputValue(input(), 'Démo 1'); // → sanitisé « Démo_1 » : collision avec le fichier existant
    });
    act(() => { buttonWithText('Sauvegarder')?.click(); });
    expect(onSave).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('existe déjà');
    act(() => root.unmount());
  });
});

describe('<LoadModal />', () => {
  const grilles: GrilleEntry[] = [
    { file: 'Demo.json', name: 'Demo', input: '1:Fm9 1:Cm9', tempo: 120, sig: '4/4', date: 1700000000 },
    { file: 'Navig.json', name: 'Navig', input: '', tempo: 90, sig: '4/4' },
  ];

  it('liste les grilles et charge au clic', () => {
    const onLoad = vi.fn();
    const root = render(<LoadModal show onClose={() => {}} grilles={grilles} onLoad={onLoad} onDelete={() => {}} />);
    act(() => { elementWithText('Demo')?.click(); });
    expect(onLoad).toHaveBeenCalledWith(grilles[0]);
    act(() => root.unmount());
  });

  it('affiche « projet Navig » pour une grille sans input', () => {
    const root = render(<LoadModal show onClose={() => {}} grilles={grilles} onLoad={() => {}} onDelete={() => {}} />);
    expect(document.body.textContent).toContain('projet Navig');
    act(() => root.unmount());
  });

  it('recherche : filtre par nom, sans casse ni accents, et affiche « aucun résultat »', () => {
    const grilles2: GrilleEntry[] = [
      ...grilles,
      { file: 'Demo2.json', name: 'Démo spéciale', input: '1:C', tempo: 100, sig: '4/4' },
    ];
    const root = render(<LoadModal show onClose={() => {}} grilles={grilles2} onLoad={() => {}} onDelete={() => {}} />);
    const search = document.querySelector('input[aria-label="Rechercher un projet"]') as HTMLInputElement;
    expect(search).toBeTruthy();
    // « demo » doit trouver « Demo » ET « Démo spéciale » (accents ignorés)
    act(() => { setInputValue(search, 'demo'); });
    expect(elementWithText('Demo')).toBeTruthy();
    expect(elementWithText('Démo spéciale')).toBeTruthy();
    expect(elementWithText('Navig')).toBeFalsy();
    // Aucun résultat
    act(() => { setInputValue(search, 'zzz'); });
    expect(document.body.textContent).toContain('Aucun projet ne correspond');
    // Effacer restaure la liste complète
    act(() => {
      (document.querySelector('button[aria-label="Effacer la recherche"]') as HTMLButtonElement)?.click();
    });
    expect(elementWithText('Navig')).toBeTruthy();
    act(() => root.unmount());
  });

  it('suppression : JAMAIS directe — confirmation avant onDelete', () => {
    const onDelete = vi.fn();
    const root = render(<LoadModal show onClose={() => {}} grilles={grilles} onLoad={() => {}} onDelete={onDelete} />);
    // Premier clic sur ✕ : demande confirmation, PAS de suppression
    act(() => { buttons().find(b => b.title === 'Supprimer cette grille')?.click(); });
    expect(onDelete).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Supprimer définitivement');
    // Clic sur « Supprimer » : suppression effective
    act(() => { buttonWithText('Supprimer')?.click(); });
    expect(onDelete).toHaveBeenCalledWith('Demo.json');
    act(() => root.unmount());
  });

  it('« Annuler » dans la confirmation : rien n’est supprimé', () => {
    const onDelete = vi.fn();
    const root = render(<LoadModal show onClose={() => {}} grilles={grilles} onLoad={() => {}} onDelete={onDelete} />);
    act(() => { buttons().find(b => b.title === 'Supprimer cette grille')?.click(); });
    act(() => { buttonWithText('Annuler')?.click(); });
    expect(onDelete).not.toHaveBeenCalled();
    // Retour à la liste
    expect(document.body.textContent).toContain('Grilles sauvegardées');
    act(() => root.unmount());
  });
});

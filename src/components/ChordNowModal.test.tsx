/**
 * Tests de rendu du ChordNowModal (cercle translucide — accord en lecture).
 */
import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import ChordNowModal from './ChordNowModal';

const chords = [
  { time: 4, chiffrage: 'C' },
  { time: 4, chiffrage: 'Am7' },
  { time: 4, chiffrage: '_' },
  { time: 4, chiffrage: 'C/G' },
];

describe('<ChordNowModal />', () => {
  it('est FERMÉ par défaut (pas de modal fantôme)', () => {
    expect(renderToString(<ChordNowModal chords={chords} highlighted={0} playing={false} />)).toBe('');
    expect(renderToString(<ChordNowModal chords={chords} highlighted={-1} playing={true} />)).toBe('');
    expect(renderToString(<ChordNowModal chords={[]} highlighted={0} playing={true} closed={false} />)).toBe('');
  });

  it('affiche l accord courant en très gros (cercle translucide)', () => {
    const html = renderToString(<ChordNowModal chords={chords} highlighted={0} playing={true} closed={false} />);
    expect(html).toContain('rounded-full'); // la modal circulaire
    expect(html).toContain('En lecture');
    expect(html).toContain('>C</div>'); // l'accord courant
    // L'accord suivant est affiché en petit
    expect(html).toContain('Am7');
  });

  it('affiche un tiret pour un silence (_)', () => {
    const html = renderToString(<ChordNowModal chords={chords} highlighted={2} playing={true} closed={false} />);
    expect(html).toContain('\u2014');
  });

  it('affiche la basse (C/G) telle quelle', () => {
    const html = renderToString(<ChordNowModal chords={chords} highlighted={3} playing={true} closed={false} />);
    expect(html).toContain('C/G');
  });

  it('pas d accord suivant au dernier index', () => {
    const html = renderToString(<ChordNowModal chords={chords} highlighted={3} playing={true} closed={false} />);
    expect(html).not.toContain('>Am7<');
  });

  it('masqué quand `closed` (✕) — la lecture peut continuer', () => {
    const html = renderToString(
      <ChordNowModal chords={chords} highlighted={0} playing={true} closed onClose={() => {}} />,
    );
    expect(html).toBe('');
  });

  it('expose un bouton fermer cliquable (pointer-events réactivés)', () => {
    const html = renderToString(
      <ChordNowModal chords={chords} highlighted={0} playing={true} closed={false} onClose={() => {}} />,
    );
    expect(html).toContain('pointer-events-auto');
    expect(html).toContain('✕'); // le bouton fermer
  });

  it('sans onClose, aucun bouton fermer', () => {
    const html = renderToString(<ChordNowModal chords={chords} highlighted={0} playing={true} closed={false} />);
    expect(html).not.toContain('✕');
    // Le cercle reste DÉPLAÇABLE (glisser à la souris).
    expect(html).toContain('cursor-move');
    expect(html).toContain('chord-now-circle');
  });
});

describe('<ChordNowModal /> — titre = REPÈRE courant (29/10/2026)', () => {
  const couplet = { label: 'Couplet 1', color: '#34d399' };

  it('pendant la lecture, le titre est le NOM DU REPÈRE (plus « En lecture »)', () => {
    const html = renderToString(
      <ChordNowModal chords={chords} highlighted={0} playing marker={couplet} closed={false} />,
    );
    expect(html).toContain('Couplet 1');
    expect(html).not.toContain('En lecture');
    // La couleur du repère sert de titre (reconnaissance immédiate de la section)
    expect(html).toContain('#34d399');
    expect(html).toContain('chord-now-section');
  });

  it('le repère s affiche aussi à l arrêt (la tête reste dans la section)', () => {
    const html = renderToString(
      <ChordNowModal chords={chords} highlighted={0} playing={false} marker={couplet} closed={false} />,
    );
    expect(html).toContain('Couplet 1');
    expect(html).not.toContain('>Accord<');
  });

  it('tête HORS de tout repère : repli sur « En lecture » / « Accord »', () => {
    const enLecture = renderToString(
      <ChordNowModal chords={chords} highlighted={0} playing marker={null} closed={false} />,
    );
    expect(enLecture).toContain('En lecture');
    const arrete = renderToString(
      <ChordNowModal chords={chords} highlighted={0} playing={false} marker={null} closed={false} />,
    );
    expect(arrete).toContain('Accord');
  });
});

describe('<ChordNowModal /> — police du repère + rubrique (29/10/2026)', () => {
  const couplet = { label: 'Couplet 1', color: '#34d399' };

  it('le nom du repère est en police PLUS GRANDE (text-base / sm:text-lg)', () => {
    const html = renderToString(
      <ChordNowModal chords={chords} highlighted={0} playing marker={couplet} closed={false} />,
    );
    expect(html).toContain('text-base');
    expect(html).toContain('sm:text-lg');
    expect(html).toContain('font-bold');
    expect(html).not.toContain('text-[10px] uppercase tracking-[0.25em] text-gray-500');
  });

  it('affiche la RUBRIQUE (balise) juste sous le repère', () => {
    const html = renderToString(
      <ChordNowModal chords={chords} highlighted={0} playing marker={couplet} section="Couplet 2" closed={false} />,
    );
    expect(html).toContain('chord-now-rubrique');
    expect(html).toContain('Couplet 2');
    // Le titre du bloc porte le détail de la rubrique
    expect(html).toContain('Rubrique : Couplet 2');
  });

  it('pastille ×N quand plusieurs passages identiques sont regroupés', () => {
    const html = renderToString(
      <ChordNowModal chords={chords} highlighted={0} playing marker={couplet} section="Couplet" sectionCount={3} closed={false} />,
    );
    expect(html).toContain('×3');
  });

  it('sans rubrique (plage hors balise), aucune ligne de rubrique', () => {
    const html = renderToString(
      <ChordNowModal chords={chords} highlighted={0} playing marker={couplet} section={null} closed={false} />,
    );
    expect(html).not.toContain('chord-now-rubrique');
  });
});

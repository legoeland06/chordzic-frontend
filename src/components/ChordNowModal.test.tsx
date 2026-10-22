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

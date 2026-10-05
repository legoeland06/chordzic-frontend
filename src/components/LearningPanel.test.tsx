/**
 * Tests du panneau « 🎓 Apprentissage » (LearningPanel).
 * jsdom : rendu + interaction, API serveur simulée (module learningApi mocké).
 */
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import LearningPanel from './LearningPanel';
import * as api from '../lib/learningApi';

vi.mock('../lib/learningApi', () => ({
  listCorpus: vi.fn(),
  getRulesState: vi.fn(),
  getRulesReport: vi.fn(),
  runLearn: vi.fn(),
  addCorpus: vi.fn(),
  deleteCorpus: vi.fn(),
  setRulesEnabled: vi.fn(),
  setRulesInfluence: vi.fn(),
  clearRules: vi.fn(),
}));

const mocked = vi.mocked(api);

const EMPTY_REPORT: api.RulesReport = {
  ok: true, version: 1, corpusHash: 'abc12345', generatedAt: '2026-09-27T19:00:00Z',
  filesAnalyzed: 0, filesSkipped: [], styles: [], text: 'Rapport d’apprentissage — 0 fichier',
};

describe('LearningPanel', () => {
  let root: Root;
  let container: HTMLElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    mocked.listCorpus.mockResolvedValue([]);
    mocked.getRulesState.mockResolvedValue({ enabled: false, manualWeight: 100, filesAnalyzed: 0, styles: [], influence: null, fullMeasures: 6000 });
    mocked.getRulesReport.mockResolvedValue(EMPTY_REPORT);
    mocked.runLearn.mockResolvedValue(undefined);
    mocked.setRulesEnabled.mockResolvedValue(undefined);
    mocked.clearRules.mockResolvedValue(undefined);
    mocked.deleteCorpus.mockResolvedValue(undefined);
    mocked.addCorpus.mockResolvedValue(undefined);
  });

  afterEach(() => {
    act(() => { root?.unmount(); });
    container.remove();
    vi.clearAllMocks();
  });

  async function mount() {
    root = createRoot(container);
    await act(async () => {
      root.render(<LearningPanel />);
      await Promise.resolve();
    });
  }

  it('affiche l’état inactif et invite à déposer un exemple', async () => {
    await mount();
    expect(container.textContent).toContain('Apprentissage');
    expect(container.textContent).toContain('inactif');
    expect(container.textContent).toContain('Aucun exemple');
    expect(mocked.listCorpus).toHaveBeenCalled();
  });

  it('liste les fichiers du corpus avec leur style', async () => {
    mocked.listCorpus.mockResolvedValue([
      { file: 'Chega.json', size: 10, date: 1_700_000_000, valid: true, pattern: 'reggae', groove: 'binaire', tempo: 126, sig: '4/4', measures: 49, percussiveChannels: [9] },
    ]);
    mocked.getRulesState.mockResolvedValue({ enabled: false, manualWeight: 100, filesAnalyzed: 1, styles: ['reggae|binaire'], influence: null, fullMeasures: 6000 });
    await mount();
    expect(container.textContent).toContain('Chega');
    expect(container.textContent).toContain('reggae · binaire');
  });

  it('active le profil via POST /rules-enabled', async () => {
    await mount();
    const btn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes('Activer'));
    expect(btn).toBeTruthy();
    await act(async () => {
      btn!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
    });
    expect(mocked.setRulesEnabled).toHaveBeenCalledWith(true, 100);
  });

  it('applique la pondération des notes manuelles (POST /rules-enabled)', async () => {
    mocked.getRulesState.mockResolvedValue({ enabled: true, manualWeight: 100, filesAnalyzed: 1, styles: ['reggae|binaire'], influence: null, fullMeasures: 6000 });
    await mount();
    const slider = container.querySelector(
      'input[type="range"][aria-label="Poids des notes manuelles"]',
    ) as HTMLInputElement;
    expect(slider).toBeTruthy();
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(slider, '300');
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      await Promise.resolve();
    });
    expect(mocked.setRulesEnabled).toHaveBeenCalledWith(true, 300);
    expect(container.textContent).toContain('×3.00');
  });

  it('relance l’apprentissage (POST /learn)', async () => {
    await mount();
    const btn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes('Réapprendre'));
    await act(async () => {
      btn!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
    });
    expect(mocked.runLearn).toHaveBeenCalled();
  });

  it('propose le rapport différentiel dès qu’il y a un profil', async () => {
    mocked.getRulesReport.mockResolvedValue({ ...EMPTY_REPORT, filesAnalyzed: 3, text: 'Bonjour rapport' });
    await mount();
    const btn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes('Rapport différentiel'));
    expect(btn).toBeTruthy();
    await act(async () => {
      btn!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
    });
    expect(container.textContent).toContain('Bonjour rapport');
  });
});

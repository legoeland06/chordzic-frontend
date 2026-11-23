import { describe, expect, it } from 'vitest';
import { audioTracksOnLoadAction } from './audioDocLoad';

describe('audioTracksOnLoadAction', () => {
  it('applique les pistes du document quand il en décrit', () => {
    expect(audioTracksOnLoadAction(true, 'load')).toBe('replace');
    expect(audioTracksOnLoadAction(true, 'session')).toBe('replace');
  });

  it("efface les pistes locales quand on CHARGE un projet sans champ audio", () => {
    // Régression 22/11/2026 : la piste audio en mémoire s'injectait dans le
    // projet nouvellement chargé.
    expect(audioTracksOnLoadAction(false, 'load')).toBe('replace');
  });

  it('conserve les prises locales lors d’une mise à jour de session', () => {
    expect(audioTracksOnLoadAction(false, 'session')).toBe('keep');
  });
});

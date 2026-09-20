/**
 * Le garde-fou de démontage doit être INERTE hors DOM (tests « node ») : il
 * est enregistré globalement, donc il tourne pour les ~600 tests qui n'ont
 * pas d'environnement jsdom.
 */
// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { flushPendingReactWork } from './reactFlush';

describe('flushPendingReactWork — hors DOM (node)', () => {
  it('rend la main immédiatement, sans exception', async () => {
    expect(typeof document).toBe('undefined');
    await expect(flushPendingReactWork()).resolves.toBeUndefined();
  });
});

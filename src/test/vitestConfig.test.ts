/**
 * Garde-fou de configuration : les `setupFiles` de vitest doivent être en chemin
 * ABSOLU (résolu depuis vite.config.ts), sinon lancer `npx vitest run` depuis un
 * sous-dossier fait échouer la COLLECTE de tous les fichiers (« Tests no tests »)
 * avec un `Cannot find module '<racine>/src/src/test/setup.ts'`.
 *
 * Vécu 4× le 24/09/2026 : le symptôme ressemblait à un flake de charge et a coûté
 * un diagnostic complet avant d'être identifié. Ce test le rend impossible.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

describe('config vitest', () => {
  it('setupFiles est un chemin ABSOLU (jamais relatif au cwd)', () => {
    const src = readFileSync(new URL('../../vite.config.ts', import.meta.url), 'utf8');
    const m = src.match(/setupFiles:\s*\[([^\]]*)\]/);
    expect(m, 'setupFiles introuvable dans vite.config.ts').not.toBeNull();
    const contenu = (m as RegExpMatchArray)[1];
    // Un élément qui COMMENCE par une chaîne = chemin relatif nu (résolu depuis le
    // cwd) → interdit. Le chemin doit être construit (fileURLToPath / new URL).
    const elements = contenu.split(',').map(e => e.trim()).filter(Boolean);
    expect(elements.length).toBeGreaterThan(0);
    for (const e of elements) {
      expect(e.startsWith("'") || e.startsWith('"'), `chemin de setup nu (relatif au cwd) : ${e}`).toBe(false);
    }
    expect(contenu).toMatch(/fileURLToPath|new URL\(/);
  });
});

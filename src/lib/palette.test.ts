import { describe, it, expect } from 'vitest';
import { paletteCanvas, couleurPiste, couleursPisteAudio } from './palette';

describe('palette clair / sombre', () => {
  it('le fond du canvas est clair en mode jour, sombre en mode nuit', () => {
    expect(paletteCanvas('dark').fond).toBe('#1a1b26');
    expect(paletteCanvas('light').fond).toBe('#f8fafc');
    expect(paletteCanvas('light').grille).not.toBe(paletteCanvas('dark').grille);
  });

  it('couleurPiste assombrit la couleur en mode clair, sans la changer en nuit', () => {
    expect(couleurPiste('#26d3ff', 'dark')).toBe('#26d3ff');
    // 0x26=38 → 18, 0xd3=211 → 101, 0xff=255 → 122 (facteur 0,48)
    expect(couleurPiste('#26d3ff', 'light')).toBe('rgb(18, 101, 122)');
    // Couleur invalide : rendue telle quelle (pas de casse).
    expect(couleurPiste('rouge', 'light')).toBe('rouge');
  });

  it('forme d’onde des pistes AUDIO : tracé foncé et fond clair en mode jour', () => {
    const jour = couleursPisteAudio('light', false);
    const nuit = couleursPisteAudio('dark', false);
    expect(jour.trace).toBe('#0e7490');       // cyan lisible sur blanc
    expect(nuit.trace).toBe('#26d3ff');       // cyan d'origine
    expect(jour.fond).toBe('#f8fafc');
    expect(nuit.fond).toBe('#0d1117');
    // Piste coupée : gris neutre attenué, des deux côtes.
    expect(couleursPisteAudio('light', true).trace).toBe('#94a3b8');
    expect(couleursPisteAudio('dark', true).trace).toBe('#2b4a55');
  });
});

/**
 * Point d'entrée React — monte le composant principal ChordApp
 * dans l'élément #root du DOM, avec StrictMode activé.
 */
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './components/ChordApp';
import { initTelemetry } from './lib/telemetry';
import { appliquerTheme, themeInitial } from './lib/theme';
import './index.css';

// THÈME (sombre par défaut, clair si mémorisé / préférence système) — posé
// AVANT le premier rendu pour éviter un flash de la mauvaise palette.
appliquerTheme(themeInitial());

// Télémétrie d'usage LOCALE (compte l'utilisation des contrôles — aucune donnée
// ne quitte la machine). Désactivable : localStorage['chordzic_telemetry']='off'.
initTelemetry();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

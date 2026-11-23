/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5176, open: true },
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      output: {
        // Sépare les grosses dépendances des vues métier : le chunk d'entrée
        // reste petit, les exports PDF/canvas ne sont chargés qu'à l'usage.
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('react')) return 'vendor-react';
          if (id.includes('jspdf') || id.includes('html2canvas') || id.includes('dompurify')) return 'vendor-export';
          if (id.includes('lucide')) return 'vendor-icons';
          return 'vendor';
        },
      },
    },
  },
  test: {
    // ⚠️ Chemin ABSOLU (résolu depuis CE fichier, pas depuis le cwd) : avec un
    // chemin relatif (« ./src/test/setup.ts »), lancer `npx vitest run` depuis
    // `src/` cherchait `src/src/test/setup.ts` → TOUS les fichiers échouaient à
    // la collecte (« Test Files N failed » + « Tests no tests », 0 transform).
    // Vécu 4× le 24/09/2026 avant d'être identifié.
    setupFiles: [fileURLToPath(new URL('./src/test/setup.ts', import.meta.url))],
  },
});

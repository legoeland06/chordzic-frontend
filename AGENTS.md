# AGENTS.md — chord-frontend (frontend de chordZIC V2)

Interface web **React 19 + TypeScript + Vite** de chordZIC : séquenceur de grilles
d'accords avec reconnaissance MIDI temps réel, piano 88 touches, piano rolls,
pistes drums/audio, table de mixage, exports (WAV/MP3/MIDI/PDF) et PostProd.

- Dev server : **http://localhost:5176** · Appli complète (frontend embarqué) : **http://localhost:4000**
- Backend : `~/Dev/zic_dev/dev/play_chords/server-rs` → https://github.com/legoeland06/chordzic-server
- Ce repo est le repo `chordzic-frontend` (branche `main`).

## Commandes

```bash
npm install
npm run dev      # vite → http://localhost:5176
npm run build    # tsc && vite build → dist/   (doit sortir 0 erreur)
npm run test     # vitest run — 102 fichiers / 1236 tests (~10 s)
npx vitest run src/lib/chordCapsule.test.ts     # un seul fichier
npx vitest run -t "nom du test"                 # un seul test
npx tsc --noEmit                                # typage seul (0 erreur exigé)
```

⚠️ Lancer les commandes depuis la racine du repo. Ne jamais lancer `npm run build`
pendant qu'un déploiement est en cours sur `frontend_dist/` (voir Règles dures).

## Structure

```
src/
├── components/   # ChordApp, ChordGrid, ChordInput, DawView, PianoLivePanel,
│                 # LivePiano, LiveSettingsBar, ControlBar, PianoRoll,
│                 # GraphChord, HelpModal, MarkerTrack, AudioClipEditor,
│                 # DrumKitEditor, HarmonyAssistant, MpeMenu + components/mpe/
├── lib/          # logique PURE et testée : audioEngine, browserSynth,
│                 # chordRecognition, pianoRollEngine, grilleDoc (sérialisation
│                 # v3), grilleInput (préserve les balises), chordCapsule,
│                 # chordParse, grillePdf, harmony, markers, solo, drums*, mpe/,
│                 # newProject (SOURCE UNIQUE du projet vierge)
├── types/        # types partagés (chord.ts, grille, …)
└── test/setup.ts # setup jsdom global
```

`src/lib/gmPrograms.ts` : les 128 instruments GM — **source unique** (les
composants et `AudioEngine.INSTRUMENTS` la réexportent ; jamais de copie).

Tout module de `lib/` a son `.test.ts` co-localisé ; les composants critiques ont
leur `.test.tsx` (jsdom).

## Conventions de code

- **La logique vit dans `src/lib/`, pure et testée** ; les composants restent fins
  (UI + orchestration). Une règle métier qui n'est pas testable sans DOM doit aller
  dans `lib/`.
- TypeScript strict (`tsconfig.json`), pas de `any` gratuit, pas de `@ts-ignore`
  sans commentaire justificatif.
- **Zéro warning de typage** : `npx tsc --noEmit` doit être propre avant de rendre la main.
- Tailwind CSS 4 (classes utilitaires) + `lucide-react` pour les icônes. Pas de
  CSS modules, pas de fichiers de style par composant.
- **Aucun hook React (`useMemo`/`useState`/…) après un `return` conditionnel** :
  hooks instables ⇒ écran noir (bug vécu). Les hooks d'abord, le `return` ensuite.
- **Pas de state React pendant un geste continu** (drag MPE, keywaves, pads, piano
  roll) : gestes échantillonnés en `requestAnimationFrame` + store hors React,
  `React.memo` sur les composants lourds.
- UI, libellés et commentaires **en français**.
- Tests : ne jamais viser une position monde APRÈS dérive d'une simulation
  (utiliser `mouseleave`/`wheel`) ; jsdom n'a pas de canvas 2D → stub
  `getContext` + `createLinearGradient`/`createRadialGradient`.

## Règles dures (à ne jamais enfreindre)

1. **Jamais de backticks dans `git commit -m "..."`** — le shell les interprète et
   mange le message. Utiliser `git commit -F -` (stdin) ou un heredoc.
2. **Ne jamais tuer vite avec `kill "$(lsof -ti:5176)"`** : si `lsof` renvoie 2 PID,
   un seul argument multi-lignes est passé et le 2e vite démarre sur :5177.
   Tuer par **PID explicites** (`ps aux | grep bin/vite`), puis relancer.
3. **Page blanche (`#root` vide, console : `does not provide an export named 'default'`)**
   = transform vite tronqué en cache (souvent après une réécriture de fichier pendant
   que le watcher lisait). **Redémarrer le serveur vite** — ne pas chercher côté React ;
   `tsc`, `vitest` et `vite build` passeront quand même.
4. **Déploiement `frontend_dist`** : jamais supprimer les fichiers « anciens »
   individuellement — le hash CSS peut être IDENTIQUE entre deux builds alors que le
   JS change ⇒ 404 sur le CSS et page sans style. Toujours
   `rm -rf frontend_dist && cp -r dist frontend_dist`, puis **recompiler le binaire
   standalone** (rust-embed embarque le contenu : copier ne suffit pas).
5. **Aucun push sans GO explicite d'Eric.** Les commits locaux peuvent s'accumuler
   (« push en attente GO ») ; le push se fait sur son feu vert.
6. **Toute correction de bug vient avec son test de régression.** Toute modification
   du comportement de la grille (parse, capsules, structure) doit prouver que
   **les balises et commentaires sont préservés**.
7. **Ne jamais modifier un invariant musical sans validation d'Eric** (voir ci-dessous).
8. **Aucun secret en clair dans le dépôt** (clé d'API, token, mot de passe) — même
   dans un dépôt privé : un secret poussé est un secret publié. Le contrôle
   `scripts/check-secrets.py` (branché sur le `pre-push`) scanne les fichiers **et
   l'historique**. Leçon du 20/09/2026 : un audit « à l'œil » avait manqué une clé
   d'API dans un script. Pour une fausse alerte, ajouter l'empreinte à
   `.secrets-allowlist` **avec une raison écrite** (jamais en masse).
9. **Ne jamais lire `pianoNotes` sans avoir attendu le pré-remplissage** : le contrat
   de fraîcheur vit dans `src/lib/prefill.ts` (`prefillFreshnessKey` +
   `ensurePrefillFresh`). Toute nouvelle voie qui envoie des notes au moteur doit
   passer par lui — sinon on rejoue le BUG2 du 26/08 (« il faut actualiser la page »).
   **Ajouter un réglage de génération ⇒ l'ajouter à `prefillFreshnessKey`.**

## Invariants musicaux (règles d'Eric — non négociables)

- **Repeat / modes de boucle** : se réfèrent **uniquement** à la position exacte des
  locators `[L, R[` — jamais au morceau complet quand un intervalle est défini.
- **Groove libre** : pas d'auto-bascule ternaire → binaire (l'ancienne bascule à
  180 BPM a été supprimée à la demande d'Eric) ; le groove choisi est toujours respecté.
- **Reggae** : le skank garde son **registre grave (−12)** ; la **fondamentale est
  exclue de la pompe**.
- **Jazz** : les pistes **LEAD et ACCENT restent vierges**.
- **Accent / Lead** : jamais simultanés, **≥ 2 mesures** entre deux appuis, figure
  « sur le temps » **max 1× / 8 mesures**.
- **Tonalité** : source unique côté moteur (le frontend ne la réimplémente pas) et
  **détectée par section**.
- **Déterminisme** : un même `seed` de session ⇒ même rendu — le **Live doit rejouer
  exactement** le rendu du Navig (parité Live ≡ Navig).
- Les catalogues (annotations, effets, presets…) sont servis par le moteur Rust :
  **le frontend ne les duplique jamais** (source unique de vérité côté serveur).
  C'est aussi le cas des **variables reggae** (`GET /reggae-vars` : champs, groupes,
  bornes, pas, unités, défauts, presets) : le panneau « Variabilité reggae » génère ses
  curseurs depuis ce catalogue (`loadReggaeCatalog`) — ne jamais recopier un libellé,
  une borne ou un défaut dans le front.

## Workflow de livraison

1. **`bash scripts/verify.sh`** → typage + tests + build. `--deploy-check` ajoute le
   contrôle « le hash servi sur :4000 est bien le build local ». **Rien ne se livre si
   ce script échoue.**
2. ⚙️ **Hook installé** : `.git/hooks/pre-push` (via `scripts/install-hooks.sh`) :
   ① refuse un push contenant un SECRET (`scripts/check-secrets.py`, fichiers + historique) ;
   ② refuse un push dont `scripts/verify.sh` échoue — **renforcé automatiquement** de
   `--deploy-check` quand le serveur répond sur :4000 (sinon contrôles locaux seulement).
   ⚠️ Conséquence : pousser une modification du frontend suppose de l'avoir **déployée**.
   Retrait : `rm .git/hooks/pre-push` ; contournement assumé : `git push --no-verify`.
2bis. ☁️ **CI GitHub Actions** : `.github/workflows/ci.yml` rejoue **le même
   `scripts/verify.sh`** (tsc + vitest + build) sur chaque push `main` / PR / manuel,
   sous **Node 22** (vite 6 + Tailwind 4 cassent en Node 18). Complément DISTANT du
   hook local, que `--no-verify` contourne. Le contrôle de déploiement :4000 est sauté
   automatiquement en CI (aucun serveur qui écoute).
3. Déploiement vers :4000 :
   `npm run build` → `rm -rf <server-rs>/frontend_dist && cp -r dist <server-rs>/frontend_dist`
   → **recompiler** le binaire standalone (`cargo build --release --features standalone`
   avec `PATH="$HOME/.cargo/bin:$PATH"`) → redémarrer via `chordj stop` puis `chordj`.
4. **Vérifier le hash réellement servi** :
   `curl -s localhost:4000/ | grep -oE 'assets/index-.*\.js'` doit correspondre au
   dernier build (si le hash est l'ancien : le binaire n'a pas été recompilé) — c'est
   exactement ce que fait `scripts/verify.sh --deploy-check`.
5. Mettre à jour la doc **dans le même commit** : `README.md` (notes de version),
   `HelpModal` (doc intégrée), et `docs/features-map.*` si la carte des features change.
6. Commit : `vX.Y.Z : <description courte en français>` — puis push sur `main`
   uniquement après GO d'Eric.

L'éval musicale (rubrique qualité) vit côté serveur :
`<server-rs>/scripts/eval_musical.py` — la lancer quand la modification touche ce que
l'utilisateur ENTEND (groove, voicings, pompe, appuis).

## 🧵 Travail en voies parallèles (règle d'Eric, 15/10/2026)

Sur ce projet, travailler **avec du parallélisme**, notamment pour les **tests unitaires** :
des sous-agents sur des voies **INDÉPENDANTES**, la coordination restant chez le parent.

- **Voies types** : ① `npx vitest run` (frontend) pendant que l'implémentation avance ;
  ② **revue / QA** du diff produit ; ③ **analyse de logs / CI** (gros volumes, à isoler de
  la session principale). Le frontend et le backend se valident **en parallèle** (deux dépôts).
- **Garde-fous** : **un seul rédacteur par fichier** — jamais deux sous-agents sur le même
  fichier ; le **parent seul** merge et commit ; brief précis (objectif, livrable, périmètre
  d'écriture, vérification) ; `lightContext`/`isolated` quand le bootstrap du workspace n'est
  pas utile (≈ 28 k tokens par enfant sinon).
- ⚠️ **Ne jamais citer un compte de tests de mémoire** : le lire dans la sortie réelle du run.
- **Règle ④ (AGENTS.md du workspace)** : annoncer tout lancement de sous-agent — qui,
  pourquoi, caché ou visible.
- La porte de sortie reste **`scripts/verify.sh`** + le hook **pre-push** : le parallélisme
  accélère, il ne remplace pas la vérification.

## 🚨 « Tests  no tests » = MAUVAIS RÉPERTOIRE D'EXÉCUTION (24/09/2026)

**Symptôme** : `Test Files  N failed (N)` **+** `Tests  no tests` **+** `transform 0ms`,
alors que `environment` compte 60 s. Sous la ligne rouge :
`Error: Cannot find module '<racine>/src/src/test/setup.ts'`.

**Cause** : les `setupFiles` de vitest sont résolus depuis le **répertoire courant**.
Lancé depuis `src/` (`cd src && npx vitest run`), le chemin relatif
`./src/test/setup.ts` donnait `src/src/test/setup.ts` → **aucun** fichier ne pouvait
être collecté. **Ce n'était pas une régression ni un manque de ressources** : j'ai
perdu du temps à chercher une cause matérielle (charge CPU, descripteurs, /tmp,
processus fantôme…) alors que c'était **déterministe et reproductible**.

**Corrigé (définitif)** : `vite.config.ts` utilise un chemin **ABSOLU**
(`fileURLToPath(new URL('./src/test/setup.ts', import.meta.url))`) → vitest fonctionne
depuis n'importe quel répertoire. Garde-fou : `src/test/vitestConfig.test.ts` vérifie que
la config n'a PAS de chemin de setup relatif (test rouge si on la remet).

**Réflexes** :
- lancer `npx vitest run` **depuis la racine** du dépôt ;
- devant un rouge bizarre, **lire le journal** (il contient la ligne `Error: …`) avant de
  suspecter la machine : `npx vitest run 2>&1 | tee /tmp/vitest-last.log`.

## Où est le savoir

- `README.md` — description fonctionnelle détaillée (vue par vue, notes de version).
- `GUIDE.md` — guide d'utilisation (destiné à l'utilisateur, pas au dev).
- `docs/features-map.html` — carte des fonctionnalités.
- `scripts/check-secrets.py` — **garde-fou secrets** (fichiers suivis + historique `git`),
  `--selftest` pour vérifier qu'il a des dents. Exceptions : `.secrets-allowlist`.
- `src/lib/prefill.ts` — **contrat de fraîcheur du pré-remplissage** (clé + attente) :
  c'est lui qui empêche de jouer des notes périmées. Tests : `src/lib/prefill.test.ts`.
- `src/lib/newProject.ts` — **source unique du projet VIERGE** (« Nouveau projet ») :
  `NEW_PROJECT_SETTINGS` (valeurs : tempo 120, volume 127, signature 4/4, groove
  ternaire, pattern rock, locators 1.1 → 2.1, 432 Hz/loopOn/walkingBass/diatonicExt
  off, sampleLoop vierge, nom null) + `CLASSIFICATION_ETAT` (chaque champ de
  `GrilleState` classé `neuf` / `conserve` / `contenu`). **Un champ ajouté à
  `GrilleState` casse `tsc`** tant qu'il n'est pas classé → impossible d'oublier de
  décider si un nouveau réglage doit repartir à zéro. La **variabilité reggae**
  n'est pas recopiée : `newProjectReggaeVars()` applique le preset **« sobre » du
  catalogue du moteur** (`GET /reggae-vars`) ; le **kit de batterie** repart standard
  avec les pistes (`DEFAULT_TRACKS`). Le test vérifie que les champs « neufs » ==
  `NEW_PROJECT_SETTINGS`.
- README du backend — routes API et contrat des payloads (`/play`, `/render-notes`,
  `/render-wav`, `/export-midi`, `/grilles`, `/presets`, `/annotations`…).
- Grilles de référence : `~/ChordZIC/grilles/` (`Reggae.json`, `Reggae_Cool.json`,
  `coolre.json`, `WalkingBassline.json`, `sansTitreTest.json`).

## Mise à jour de ce fichier

**Ajouter une ligne à chaque fois que l'agent fait une erreur qu'il ne doit plus
refaire** (« never again »). Ce fichier est du code : versionné, relu avant merge,
propriétaire : Eric. Retirer les règles devenues obsolètes lors d'une relecture.

# chordZIC V2 — frontend

Séquenceur de **grilles d'accords** qui génère un arrangement complet —
lead, basse, nappes, batterie, accents, percussions — dans le style choisi
(reggae, jazz, salsa, pop/rock). Vous écrivez une grille, chordZIC l'interprète.

**Version 2.27.0** · 1514 tests Vitest · tsc strict 0 erreur · CI GitHub Actions

![Vue d'ensemble de chordZIC — vue DAW](screenshots/hero-daw.png)
*La vue DAW : panneau supérieur à onglets, grille en capsules, pistes, transport.*

---

## Sommaire

1. [Démarrage en 60 secondes](#1-démarrage-en-60-secondes)
2. [Le parcours essentiel](#2-le-parcours-essentiel) — écrire · écouter · enregistrer · sauvegarder · exporter
3. [L'interface](#3-linterface) — vue DAW, onglets, disposition, raccourcis
4. [Le piano et les accords](#4-le-piano-et-les-accords)
5. [Édition avancée](#5-édition-avancée) — Piano Roll, blocs MIDI
6. [Styles et génération](#6-styles-et-génération)
7. [Son et matériel](#7-son-et-matériel)
8. [Apprentissage](#8-apprentissage)
9. [Aide et dépannage](#9-aide-et-dépannage)
10. [Technique](#10-technique)
11. [Historique des versions](#11-historique-des-versions)

---

## 1. Démarrage en 60 secondes

Prérequis : **Node 22**, le serveur chordZIC (dépôt `chordzic-server`) et un
navigateur récent.

```bash
# terminal 1 — le moteur + l'API
chordj                 # FluidSynth + serveur :4000 + frontend dev :5176

# terminal 2 — le frontend (si vous développez)
cd ~/Dev/chord-frontend
npm install
npm run dev            # http://localhost:5176
```

Ouvrez **http://localhost:4000** (version complète, frontend embarqué) ou
**http://localhost:5176** (dev, rechargement à chaud).

**Premier morceau** — dans l'onglet **📝 Structure**, tapez :

```
4:C 4:Am 4:F 4:G
```

puis **▶ Play**. C'est tout : l'arrangement est généré et joué.

---

## 2. Le parcours essentiel

### 2.1 Écrire une grille

![Champ d'édition des accords et assistant d'harmonie](screenshots/structure-editeur.png)
*Onglet Structure : édition de la grille, balises, annotations, tonalité.*

Format : `durée:Accord`, séparés par des espaces.

```
4:Cm7 2:FM7 4:G7 4:C
```

- **durée** = diviseur de la mesure : `4` noire, `2` blanche, `1` ronde,
  `8` croche, `16` double croche, `3`/`6`/`12` = triolets.
- **répétition** : `2:Cm7x3` (trois blanches de Cm7).
- **silence** : `4:_` — rien ne joue, le tempo continue.
- **qualités** : 70+ types (triades, 7tes, 9/11/13, `ø`, `°`…), vide = majeur.
- **basse alternative** : `Cm7/Bb`.
- **autocomplétion** : `4:Cm` + `Tab` → menu des qualités.
- **commentaires** : toute ligne commençant par `**` est ignorée.

**Balises de structure** — `<Titre>`, `<Lyrics>`, `<Intro>`, `<Couplet>`,
`<Refrain>`, `<Pont>`, `<Final>`, `<Changement>`, `<Interlude>` (+ fermetures).
Elles structurent l'affichage, le PDF, la lecture et l'enregistrement ;
les sections influencent **transitions** et **densité**.

```text
<Titre>Ma chanson</Titre>
<Intro>
1:Fm9 1:Cm9
</Intro>
<Couplet>
4:C 4:G 4:Am 4:F
</Couplet>
```

> **`<Lyrics>` = texte libre multi-lignes** (depuis le 30/10) : tout ce qui est
> écrit entre les balises est conservé tel quel, un vers par ligne, sans être
> parsé comme des accords.

**Citations** : une balise seule (`<Couplet/>`) reprend la définition de la
section — on l'écrit une fois, on la cite autant que voulu.

**Annotations** (plages `<TAG>…</TAG>` ou instructions `** TAG`) : `FILL`,
`ROLL`, `BREAK`, `DRUMS ONLY`, `NO DRUMS`, `BUILD`, `DROP`, `SHOT`, `SOLO`,
`VAMP`, `STAB`, `RIFF`, `GIMIC`, `WB`/`WALKING`, mutes (`CUT LEAD`…),
réactivations (`LEAD ON`…), isolations (`BASS ONLY`…), styles locaux
(`<REGGAE>`, `<JAZZ>`, `<SALSA>`, variantes `DRUMS`/`BASSE`, suffixe `T`/`B`),
transposition locale (`** Transpo +4`) et dynamique (`DOUX`, `FORT`, `CRESC`,
`DIM`…). L'éditeur les propose en autocomplétion et **valide** les balises.

**Assistant d'harmonie** — sous le champ : tonalité probable + **3 accords
suivants** avec leur degré. Un clic insère la proposition au curseur ; la
tonalité est transmise au moteur (RIFF diatonique, approche de BREAK).

### 2.2 Écouter

![Barre de transport](screenshots/transport.png)
*Transport sticky : Play, MIDI, tempo, signature, métronome.*

- **▶ Play** : rendu WAV interne (FluidSynth) lu par le navigateur.
- **▶ MIDI** : toutes les pistes sur le port MIDI choisi (Roland, etc.).
- **Espace** : lecture / stop.
- **Tempo, signature, boucle** : locators `[L, R[` sur la règle des mesures.
- **Tempo décimal** : BPM réel à 2 décimales (ex. 172.65 ou 172,65) dans le champ numérique, ou balise <TEMPO 172.65> dans la grille — appliqué au rendu, aux exports MIDI/WAV et au métronome externe.
- **Métronome** : clic paramétrable, sortie dédiée, décompte avant REC.

### 2.3 Enregistrer

Deux enregistrements distincts, tous deux **non destructifs**.

**REC MIDI** (Piano Roll) — décompte de 4 temps, les notes jouées s'affichent
en direct en cyan, insertion à la tête de lecture à l'arrêt. **Play-along** :
les autres pistes jouent en accompagnement, sur la même horloge serveur.

**Pistes audio** — le Roland (USB) sert d'interface audio ; prises WAV 24 bits
ajoutées à la suite des pistes MIDI.

![Pistes audio et blocs éditables](screenshots/pistes-audio.png)
*Piste audio : bloc, poignées de bord, barre d'entrée et vu-mètre.*

- **REC** (● ↔ ■) : à la volée en lecture ; à l'arrêt, 4 clics puis play-along.
- **Blocs éditables** : glisser, ✂️ couper, supprimer, time-stretching WSOLA par le bas des bords ; réordonner les
  pistes audio comme les pistes MIDI (Ctrl+Z).
- **Barre « 🎙️ Entrée »** : source persistée, vu-mètre (−18/−6 dBFS), latence
  ±5 ms, gain + normalisation −1 dBFS.

### 2.4 Sauvegarder

- **Save / Load** : grilles stockées côté serveur dans `~/ChordZIC/grilles/`
  (nom, tempo, signature, pistes, notes, blocs audio, réglages).
- **Export / Import JSON** : partage entre machines.
- **Auto-sauvegarde locale** : restauration automatique au rechargement.
- **🎛 Presets de session** : kit par piste, instruments, pattern, groove,
  walking, signature, variabilité, FX, volumes — stockés dans
  `~/ChordZIC/presets/`, appliqués par fusion (la grille et les notes du
  projet sont conservées).

### 2.5 Exporter

| Format | Bouton | Contenu |
|---|---|---|
| **PDF** | 📄 | Document A4 vectoriel : titre, métadonnées, structure rubrique par rubrique, paroles, pagination |
| **MIDI** | 🎼 | SMF format 1, une piste par piste du projet, tempo + signature ; export par piste en format 0 |
| **Export4Musicians** | 🎧 | Paquet de fichiers pour les musiciens (grille, audio, MIDI) |
| **WAV / PostProd** | 🎚 | Bounce du morceau ou rendu par piste |


---

## 3. L'interface

### Vue DAW unique

chordZIC n'a **qu'un seul mode** : l'application est la vue DAW. Le panneau
supérieur, rétractable (chevron ▲/▼), regroupe **six onglets** dont l'actif
est mémorisé :

![Les six onglets du panneau supérieur](screenshots/onglets-panneau.png)
*Barre d'onglets : Piano · Structure · Capsules · Variabilités · Apprentissage · Mixer.*

| Onglet | Rôle |
|---|---|
| 🎹 **Piano** (défaut) | LivePiano : reconnaissance d'accords → insertion dans la piste ; **+ Grille** pour écrire dans la grille |
| 📝 **Structure** | Champ d'édition, réorganisation, annotations, tonalité |
| 🧱 **Capsules** | Grille d'accords en capsules groupées |
| 🎛 **Variabilités** | Réglages Salsa / Reggae / Jazz |
| 🎓 **Apprentissage** | Corpus, réapprentissage, influence |
| 🎚 **Mixer** | Faders, instruments, MUTE, effets, colonnes audio |

### Disposition

- **Zones redimensionnables** : Transport / Panneau de contrôle / Panneau
  supérieur / Pistes — poignées glissables, tailles mémorisées (F5 compris).
- **Ordre personnalisable** : poignée ⠿ sur le bord gauche d'une zone, ou
  focus + ↑/↓. Le réordonnancement ne démonte rien (zooms, scrolls, onglets
  conservés).
- **Hauteur extensible** : la page grandit avec le projet au lieu d'écraser
  les zones.
- **↺ Réinitialiser** : remet la disposition par défaut.

### Raccourcis clavier

| Raccourci | Action |
|---|---|
| `Ctrl+Z` / `Ctrl+Maj+Z` / `Ctrl+Y` | Annuler / rétablir |
| `Ctrl+C` / `V` / `X` | Copier / coller / couper (notes, blocs, pistes) |
| `Espace` | Play / stop |
| `Esc` | Fermer les modales |
| `E` / `V` | Outil Édition / Sélection (Piano Roll) |
| `Ctrl+G` / `Ctrl+U` | Grouper / dégrouper |
| `Q` | Quantiser |
| `*` | REC MIDI |
| `0` / `1` / `2` | Tête au début / locator L / locator R |
| `O` | Zoom sur la sélection |
| `G` / `H` | Zoom horizontal |

---

## 4. Le piano et les accords

### LivePiano

Piano **88 touches (A0 → C8)** aligné sur l'étendue du clavier MIDI, cliquable
(souris/doigt, multi-touches) et jouable au clavier. Les touches s'illuminent
en direct.

![LivePiano — accord illuminé](screenshots/livepiano.png)
*LivePiano : accord reconnu affiché en très gros, touches illuminées.*

- **Illumination multi-pistes** (depuis le 29/10) : le bouton ✨ allume les
  notes de **toutes les pistes MIDI**, chacune de sa couleur ; une note jouée
  par plusieurs pistes est mélangée. Les pistes muettes n'allument rien.
- **Insertion** : clic / **+ Grille** / timer d'auto-insertion (1–5 s).
- **Vue Piano** : l'accord reconnu est inséré en **notes** dans la piste cible.

### GraphChord

![GraphChord — graphe des triades et variantes](screenshots/graphchord.png)
*GraphChord : 24 triades cliquables, variantes au premier plan.*

Bouton 🕸️ : graphe des **24 triades**. Molette ↑ sur une triade → ses
**variantes** ; clic = insertion ; **survol** (1,5 s, réglable) = pré-écoute
en boucle avec l'arrangement complet.

### Tonnetz

![Tonnetz — rosace harmonique](screenshots/tonnetz.png)
*Tonnetz : rosace des relations entre accords, jouable au clic.*

Bouton **Tonnetz** : la même matière que GraphChord, présentée en **rosace
harmonique**. **Clic** pour jouer et insérer un accord ; **survol** pour la
pré-écoute avec l'arrangement complet.

---

## 5. Édition avancée

### Piano Roll


- **Ouverture** : icône 🎹 du mixeur, clic sur le nom de la piste ou chevron ▶.
- **Mode Édition** : clic sur le vide = créer, drag = déplacer, bord droit =
  redimensionner, double-clic = supprimer.
- **Mode Sélection** : clic, ⇧+clic, rectangle de sélection, déplacement groupé.
- **Outils** : snap 🧲 / libre, subdivision 1/32 → 1/1 (+ triolets, sextolets),
  quantiser, vélocité, durée, copier/couper/coller **projet**, grouper,
  undo/redo (100 gestes), zoom, fit vertical, registre, clavier en marge.
- **Drums** : la marge affiche les **noms des percussions** du kit assigné.
- **Rec MIDI** : décompte 4 temps, notes en direct, play-along.

### Blocs MIDI

Les pistes MIDI ont les **mêmes blocs que l'audio** (clic droit) :

![Blocs MIDI — menu contextuel](screenshots/blocs-midi.png)
*Bloc MIDI : scinder, dupliquer, supprimer, régler la fenêtre de lecture.*

- **Scinder ici** (✂️) — la note à cheval est partagée en deux.
- **Copier / Couper / Coller ici**.
- **Dupliquer ×2 / ×4** — les copies vont dans un **nouveau bloc**.
- **Supprimer** — efface définitivement les notes du bloc (Ctrl+Z).
- **Glisser** la bande supérieure (aimanté au Snap).
- **Poignées de bord** — resserrent la **fenêtre de lecture** sans toucher aux
  notes : une note hors fenêtre ne joue pas, une note qui dépasse est coupée à
  la borne ; rallonger la fait réentendre.

### Copier / coller entre pistes

Collage **miroir** aux mêmes emplacements et valeurs ; fusion annulable.
### Pistes répertoire

- Bouton **📁 ➕ Répertoire** au-dessus des pistes : crée un dossier de pistes repliable (autant que voulu).
- **Glisser une piste MIDI ou audio sur la ligne du répertoire** la range dedans ; glisser sur l'en-tête « 🎹 Pistes » ou cliquer ⤴ l'en sort.
- Double-clic sur le nom (ou ✏) pour renommer, ✕ pour supprimer (les pistes sont conservées hors répertoire).
- Le repli masque les enfants dans les colonnes noms ET lanes ; l'état et l'appartenance sont sauvegardés avec le projet.

### Automations (pitch / volume)

- Lanes éditables sous les pistes MIDI, les pistes audio (volume) et le bus Master : clic dans le vide = point, glisser = déplacer, clic droit = supprimer. L'axe suit exactement le zoom et le défilement horizontal.
- **Double-clic sur une transition entre deux points** ouvre la modale de forme d'interpolation : **Linéaire**, **S**, **Concave** (départ rapide), **Convexe** (accélération) ou **Palier** (maintien puis saut).
- Bouton **🎬 Visualiser les automations** (barre de contrôle) : les faders des pistes concernées et du Master suivent la courbe de volume à la tête de lecture pendant la lecture.


---

## 6. Styles et génération

![Variabilités : salsa, reggae, jazz](screenshots/variabilites.png)
*Onglet Variabilités : sous-onglets Salsa / Reggae / Jazz.*

- **Salsa** : clave, tumbao, montuno — la densité et la couleur varient sans
  casser les repères.
- **Reggae** : charley, ornements, motifs, basse (walking rythmé, drop tenu).
- **Jazz** : walking automatique, comping piano, ghost notes, fills.
- **Presets par style** — chaque jauge affiche un repère gris de la valeur
  historique ; **↺** remet un réglage seul.
- **Seed** : chaque rendu varie (walking, ghost notes, comping) ; un `seed`
  explicite rend le rendu déterministe.

---

## 7. Son et matériel

### Instruments

- **Moteur live** (ce que vous entendez en jouant) : 🔌 **Roland GM** (thru),
  🎸 **Surge XT** (VST3 → audio USB), 🎹 **FluidSynth** (SoundFont GM).
- **Rendu par piste** : SFZ / VST3 / SoundFont, assignable dans le Mixer.
- **Mixer** : faders, MUTE/SOLO, reverb/chorus/delay/drive, colonnes audio. Bouton 🎬 Visualiser les automations : les faders suivent les courbes de volume (pistes + Master).

![Table de mixage](screenshots/mixer.png)
*Mixer : faders, instruments, effets, colonnes audio.*

### Kits, samples

- **🥁 Kit de batterie perso** : import wav/mp3/ogg/flac/m4a/aiff, mapping sur
  les pads MIDI, gain/pan/accordage/boucle/choke/vélocité/départ/reverse.
  Un kit **par piste**, choisi dans le Mixer ; mixé aux exports.
- **Boucles sample** : recadrage exact sur la mesure, offset mémorisé.

### Matériel optionnel

- **MPE** : ROLI Seaboard RISE 2 (bend, pression CC74, LFO vibrato, gestes
  enregistrés).
- **Push 3** : 8×8 pads échantillonnés, tempo détecté, retrigger, boucle.

---

## 8. Apprentissage

Le moteur apprend de **vos** exemples : corpus JSON, profil de règles par
style, par canal (percussion et mélodique) et par section (`<Intro>`,
`<Couplet>`…). Les notes manuelles sont la vérité terrain ; l'**influence** du
profil se règle dans l'onglet 🎓 et un rapport différentiel mesure l'effet.

---

## 9. Aide et dépannage


Le bouton **❓** ouvre une documentation **recherchable** avec **lecture
vocale** des rubriques (Piper local). Elle est mise à jour à chaque release.

**Pas de son ?**
1. FluidSynth tourne-t-il ? (`chordj`, ou relancer l'instrument live)
2. Bonne sortie MIDI ? (⚙ de la barre de transport, `chordj midi-port`)
3. Volume master, MUTE/SOLO des pistes.
4. Après un redémarrage PipeWire, relancer FluidSynth (voir le README serveur).

---

## 10. Technique

**Stack** : React + TypeScript + Vite + Tailwind. Tests **Vitest** (1514),
`tsc --noEmit` strict, build Vite.

**Structure**

```
src/
  components/     # écrans et panneaux (DawView, LivePiano, HelpModal…)
  components/daw/ # hooks de la vue DAW (panneaux, zoom, enregistrement…)
  lib/            # logique pure (grille, accords, rendu, préférences…)
  types/          # types partagés
  test/           # configuration de test
```

**Intégration** : le frontend parle au serveur `chordzic-server` (HTTP,
`localhost:4000`). Toutes les routes sont documentées dans le README du
serveur.

**Standalone** : `dist/` est copié dans `server-rs/frontend_dist`, puis le
binaire est recompilé avec `--features standalone` (rust-embed).

**Vérification**

```bash
npm test          # 1514 tests
npx tsc --noEmit  # 0 erreur
npm run build     # tsc + vite build
```

**CI** : GitHub Actions rejoue `scripts/verify.sh` sur chaque push `main` et
chaque PR. Le hook pre-push refuse un push si `:4000` ne sert pas le build
local.

---

## 11. Historique des versions

L'historique complet (550 lignes, du plus récent au plus ancien) est dans
**[CHANGELOG.md](CHANGELOG.md)**.

---

*chordZIC V2 — Moteur Harmonique · par Legoeland (Eric Bruneau)*

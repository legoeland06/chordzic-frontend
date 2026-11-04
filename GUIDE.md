# 📖 Guide d'utilisation — chordZIC V2

Séquenceur de grilles d'accords : vous écrivez (ou jouez) une grille, chordZIC
l'interprète avec un **arrangement automatique complet** (lead, basse, nappes,
batterie, accent, percus) dans le style choisi — reggae, jazz, pop, rock…

- Appli complète (frontend embarqué) : **http://localhost:4000**
- Aide intégrée dans l'app : bouton **❓** (recherchable, avec lecture vocale)

---

## 1. Démarrage rapide

```bash
chordj            # lance tout : FluidSynth + backend :4000 + frontend dev :5176
```

1. Ouvrez **http://localhost:4000**.
2. Choisissez la **sortie MIDI** (bouton **⚙** de la barre de transport, ou via `chordj midi-port`) :
   - **FluidSynth** (défaut) : le PC joue lui-même — aucune autre config.
   - **Roland / clavier MIDI** : branché en USB, il reçoit les notes et sonne.
3. Écrivez ou jouez des accords → **▶ Play** (ou **▶ MIDI**) pour entendre
   l'arrangement.

> 💡 Le piano (LivePiano) fonctionne à la souris **et au clavier MIDI** :
> touchez-le, l'accord est reconnu et affiché en très gros.

---

## 2. Vue unique — six onglets de panneau

chordZIC n'a plus qu'**un seul mode** : l'application **est** la vue **DAW**.
Le « Live » n'est plus un mode : la reconnaissance d'accords vit dans l'onglet
**Piano**. Le panneau supérieur (rétractable via le chevron ▲/▼ — la
reconnaissance continue même replié) regroupe **six onglets**, et l'onglet
actif est **mémorisé** :

| Onglet | Rôle |
|---|---|
| 🎹 **Piano** (défaut) | reconnaissance d'accords → **insertion dans la PISTE** cible ; bouton **+ Grille** pour écrire dans la grille |
| 📝 **Structure** | champ d'édition des accords, réorganisation, annotations, tonalité |
| 🧱 **Capsules** | grille d'accords en capsules groupées |
| 🎛 **Variabilités** | réglages des styles — sous-onglets 🎺 **Salsa** / 🥁 **Reggae** / 🎷 **Jazz** |
| 🎓 **Apprentissage** | corpus d'exemples, réapprentissage, influence du profil |
| 🎚 **Mixer** | faders, instruments, MUTE, effets, colonnes audio |

> ℹ️ L'ancienne vue 🎼 Live a été supprimée le 24/09 : le bouton **« + Grille »**
de la vue Piano assure l'insertion dans la grille (le reste — piano illuminé,
reconnaissance, GraphChord, timer d'auto-insertion — était déjà identique).

En dessous : la **grille d'accords** (capsules), les **pistes horizontales**,
les **locators [L, R[**, la barre de **transport sticky**, l'**export/PDF**,
le **bounce PostProd**.

Lecture : **▶ Play** (rendu WAV lu par le navigateur) et **▶ MIDI** (toutes les
pistes sur le port MIDI choisi, ex. Roland).

---

## 3. Saisie des accords

Format : `durée:Accord` séparés par des espaces.

```
4:Cm7 2:FM7 4:G7 4:C
```

- **durée** = diviseur de la mesure : `4` noire (1 temps) · `2` blanche ·
  `1` ronde (mesure entière) · `8` croche · `16` double croche ·
  `3` 3 accords égaux par mesure · `6` triolet · `12` triolet de croche…
- **répétition** : `xN` après l'accord (`2:Cm7x3` = 3 blanches de Cm7).
- **silence** : `_` (`4:_`) — rien ne joue, le tempo continue.
- **qualités** : 70+ types — triades (`m`, `dim`, `sus4`…), 7tes (`7`, `m7`,
  `M7`, `7#9`…), 9/11/13 (`9`, `m9`, `13b9`…), `ø`, `°`… (vide = majeur).
- **basse alternative** : `Cm7/Bb` (la basse joue la note indiquée).
- **autocomplétion** : tapez `4:Cm` + `Tab` → menu des qualités.
- **commentaires / paroles** : toute ligne commençant par `**` est ignorée
  par le parseur (aucune erreur).
- **🪄 Réorganiser la structure** (bouton au-dessus du champ) : reformate pour
  la lisibilité — indente selon les balises, ferme explicitement les plages
  ouvertes et **recoupe les lignes trop longues à 8 accords maximum par ligne**
  (règle du 14/09/2026 ; les paroles et le texte ne sont jamais touchés).

![ChordPanel — grille en capsules + clavier (vue 🎼 Live)](screenshots/pianoKeyboard_chordPanel.png)

### 🎼 Assistant d'harmonie

Sous le champ d'édition, le panneau **🎼 Harmonie** analyse les accords déjà
écrits (et leurs **durées**) pour donner la **tonalité** probable — puis il
propose les **3 accords suivants les plus probables**, chacun avec son **degré**
(« vi », « IV », « V »…) et sa raison (relatif mineur, cadence, ii–V…).

- Exemple : tu poses un **C** → il propose **F**, **G7** et **Am**.
- **Cliquer** sur une proposition l'**insère au curseur** dans le champ
  (comme GraphChord et le LivePiano).
- Après un accord **hors tonalité**, la tonalité du contexte est conservée ;
  en majeur, deux **emprunts** fréquents sont aussi proposés (**bVII**, et la
  sous-dominante **mineure**) — affichés en ambre.
- Tonalité peu marquée → le badge est suivi d'un « ? » (propositions
  indicatives).

**La tonalité sert aussi au générateur** : elle est transmise au serveur
(champ `tonality`). Le motif du **RIFF** puise alors dans les **degrés de la
gamme** (il chante, au lieu de rester sur les seules notes de l'accord), et une
mesure de **BREAK** reçoit une **approche diatonique** sur la fin de la mesure
qui relance vers l'accord suivant. Sans tonalité identifiable, rien ne change :
les figures gardent leur comportement habituel.

Tout est calculé localement, aucun aller-retour serveur pour l'analyse.

### Balises de structure

```
<Titre>Ma chanson</Titre>

<Intro>
1:Fm9 1:Cm9
</Intro>

<Couplet>
4:C 4:G 4:Am 4:F
</Couplet>

<Refrain>
1:F 1:G 1:C
</Refrain>
```

Balises reconnues : `<Titre>`, `<Lyrics>`, `<Intro>`, `<Couplet>`,
`<Refrain>`, `<Pont>`, `<Final>`, `<Changement>`, `<Interlude>` + fermetures
`</…>`. Les sections influencent aussi les **transitions** (fill de fin,
crash d'attaque) et la **densité** (profils Intro/Couplet/Refrain… dérivés
du corpus). Tapez `<` pour les proposer en
complétion (la fermeture s'insère automatiquement). Elles ne sont **jamais**
parsées comme des accords, peuvent se répéter, et structurent l'affichage
(§4), le PDF (§10) et l'enregistrement.

> 🔗 **Citations.** Une balise écrite **seule** (`<Couplet/>`, ou
> `<Couplet></Couplet>` sur une ligne) **reprend** le contenu de sa
> *définition* (la 1re occurrence de ce tag avec des accords). Écrivez donc
> la section **une seule fois**, puis citez-la autant que voulu : modifier la
> définition met à jour **toutes** les citations (capsules, lecture, export,
> PDF).

### Annotations, styles locaux, transposition et dynamique

Une annotation est une **plage** (`<TAG>…</TAG>`) ou une **instruction
ponctuelle** (`** TAG`). Le parseur est **combinatoire** : ordre des mots
libre, casse et accents ignorés, synonymes acceptés.

- **Jeu / coupes** : `FILL`, `ROLL`, `BREAK`, `BREAK CYMBAL`, `DRUMS ONLY`
  (batterie **strictement**, percussions muettes), `NO DRUMS`, `BUILD`,
  `DROP`, `SHOT`, `SOLO`, `VAMP`, `STAB`, `RIFF`, `GIMIC`, `WB`/`WALKING`.
- **Mutes par instrument** : `CUT LEAD`, `CUT PERCUS`, `CUT NAPPES`,
  `CUT ACCENT`, `CUT BASS`, `CUT DRUMS`, `CUT SKANK` (ou `NO`/`SANS`/`MUTE`/
  `COUPE`/`OFF` + instrument).
- **Réactivations** : `LEAD ON`, `BASS ON`, `DRUMS ON`, `PERCUS ON`,
  `NAPPES ON`, `ACCENT ON`, `SKANK ON` — un tag interne annule le mute
  externe.
- **Isolations** : `BASS ONLY`, `SKANK ONLY`, `LEAD ONLY`, `NAPPES ONLY`,
  `PERCUS ONLY`, `ACCENT ONLY` — la piste absente est **créée** (non muette).
- **Styles locaux** : `<REGGAE>`, `<JAZZ>`, `<SALSA>` (tous les instruments),
  `<… DRUMS>`, `<… BASSE>` ; suffixe **T** (ternaire) ou **B**/rien (binaire
  par défaut), ex. `<JAZZ T>`, `<SALSA DRUMS B>`. `<JAZZ>`/`<JAZZ BASSE>`
  incluent le **walking** automatiquement.
- **Transposition locale** : `** Transpo +4` ou `<Transpo +4>` — toutes les
  pistes MIDI **sauf batteries/percussions**.
- **Dynamique globale** : `PP`, `P`/`DOUX`/`SOFT`, `MP`/`MEZZO`/`MOYEN`,
  `MF`, `F`/`FORT`/`FORTE`, `FF`/`FORTISSIMO`, `CRESC` (montée),
  `DIM`/`DIMINUENDO`/`DECRESCENDO` (descente) — vélocités de **toutes** les
  pistes, batterie comprise.

L'éditeur propose les annotations en **autocomplétion** (tapez `<` ou `**`) et
**valide** les balises au fil de la frappe (non fermée / fermante inattendue).

---

## 4. Le ChordPanel — capsules groupées

La grille (vue 🎼 Live) s'affiche en **capsules** côte à côte, intelligentes :

- **Largeur = durée** : la capsule de base vaut 4 temps (une mesure) ;
  `2:Dm` = moitié moins large, `4:G` = quart, `1:Cm7x4` = 4× une mesure.
  Le rythme se lit à la largeur (les silences deviennent de fins séparateurs).
- **Accords identiques consécutifs fusionnés** : `1:Cm7x4` ou `1:Fm 1:Fm`
  forment UNE capsule — l'information (accord, notes, durée) n'est affichée
  qu'une fois, la largeur totalise les durées. Badge `16 t` etc.
- **Groupés par structure** : chaque balise = un bloc avec son en-tête
  coloré ; **une couleur par bloc** (deux couplets ≠ deux couleurs).
- **Sections répétées compactées** : si N blocs consécutifs d'une même balise
  sont strictement identiques (accords + durées), le contenu n'est affiché
  qu'une fois avec un badge **×N** sur l'en-tête (joué N fois — la longueur
  du morceau ne change jamais ; la section reste surlignée pendant tous ses
  passages pendant la lecture).
- **Rien ne déborde** : la police du chiffrage s'adapte à la longueur.
- **Clic** sur une capsule → modal de détail : propriétés, durée totale de la
  capsule, clavier, notes — le « ▶ Jouer » **génère la capsule entière**
  (ex. 8 mesures de l'accord) avec l'arrangement complet, puis s'arrête seul.
- **✕** supprime le run entier ; **drag & drop** déplace le run dans son bloc
  (déposer sur un autre bloc est refusé — la structure est préservée).
- **La structure est préservée** : réordonner / supprimer / modifier dans la
  grille réécrit le champ d'édition **sans jamais perdre les balises**.

![Modal de détail d'un accord](screenshots/chordDetails.png)

---

## 5. LivePiano & reconnaissance d'accords

Piano **88 touches (A0 → C8)** aligné sur l'étendue réelle de votre clavier
MIDI (Roland) ; les touches s'illuminent quand vous jouez. Cliquable
(souris/doigt, multi-touches) et MIDI.

- **Vue 🎼 Live** : l'accord plaqué est reconnu (affiché en très gros) et
  inséré dans la grille au clic / « + Grille » / **timer d'auto-insertion**
  (1-5 s).
- **Vue 🎹 Piano** : l'accord reconnu est inséré en **notes** dans la piste
  cible, le piano illumine le contenu joué, et le Roland sonne avec
  l'instrument de la piste (program change + sustain).

![LivePiano — accord illuminé](screenshots/livePiano.png)

---

## 6. GraphChord — graphe d'accords (vues 🎼 Live et 🎹 Piano)

Bouton 🕸️ : graphe des **24 triades** cliquables. **Molette ↑** sur une
triade → ses **variantes** (Cm → Cm7, Cm6, Cm9, Cm11…) arrivent au premier
plan ; **clic** = insertion (grille en vue 🎼 Live, notes de la piste en vue
🎹 Piano). **Survol > 4 s** = pré-écoute de l'accord en boucle (4 mesures,
arrangement complet) ; sortez du nœud pour arrêter.

![GraphChord — graphe des triades et variantes](screenshots/chordGrapheExtends.png)
*GraphChord : variantes d'une triade au premier plan (ambre) après un rollUp à la molette*

---

## 7. La vue DAW (mode unique)

- **Barre de transport sticky** : la rangée ▶ Play/■ Stop reste collée en
  haut de l'écran au scroll — Play toujours accessible en manipulant les
  pistes.
- **Pistes** (panneau gauche) : nom, mini-vumètre, chevron pour ouvrir le
  **Piano Roll intégré** de la piste. Glissez une piste pour la **réordonner**
  (MIDI comme audio).
- **Piano Roll** : dessinez/éditez les notes (snap, quantiser, vélocité,
  durée, undo Ctrl+Z…).
- **Blocs MIDI éditables** : clic droit sur un bloc → Scinder ici, Copier /
  Couper / Coller, **Dupliquer ×2 / ×4** (copies dans un nouveau bloc),
  **Supprimer** (Ctrl+Z pour revenir). La **bande supérieure** fait glisser le
  bloc (aimanté au Snap) ; les **poignées de bord** resserrent la **fenêtre de
  lecture** sans toucher aux notes (une note hors fenêtre ne joue pas, une note
  qui dépasse est coupée à la borne).

![Panneau des pistes (vue DAW)](screenshots/trackPanel.png)

![Piano Roll intégré (vue DAW)](screenshots/pianoRollIntegre.png)

- **Table de mixage** (vue 🎚 Mixer du panneau supérieur) : faders,
  MUTE, effets (reverb/chorus/delay/drive), colonnes audio.
- **Locators [L, R[** : la boucle de répétition se réfère **toujours** à la
  position exacte des locators (règle globale) — glissez-les sur la règle
  graduée des mesures.
- **Rendu + lecture** : ▶ Play = rendu WAV interne (FluidSynth) lu par le
  navigateur ; ▶ MIDI = toutes les pistes sur le port choisi (Roland).

![Table de mixage (vue DAW)](screenshots/controlPanel_tableMixage_vueDAW.png)

### Pistes audio (enregistrement de l'instrument)

Le Roland (FP-60X en USB) peut servir d'**interface audio** : enregistrez de
vraies pistes audio (WAV 24 bits) à la suite des pistes MIDI.

- **REC** (● ↔ ■) : en lecture = à la volée ; à l'arrêt = 4 clics puis
  play-along. La prise est **ajoutée** (les précédentes restent).
- **Blocs éditables** : glisser, étirer les bords, ✂️ couper, supprimer.
- **Réordonner les pistes audio** : drag & drop comme les pistes MIDI
  (annulable Ctrl+Z).
- Barre « 🎙️ Entrée » : source persistée, vu-mètre (−18/−6 dBFS), latence
  ±5 ms, gain + Norm. −1 dBFS.

---

## 8. Instruments — ce que vous entendez

Badge 🎛️ (panneau supérieur) → sélecteur d'instruments, **moteur live**
3 sources :

- 🔌 **Roland GM** (thru — son interne du piano, défaut)
- 🎸 **Surge XT** (presets → audio USB → haut-parleurs du Roland)
- 🎹 **FluidSynth** (SoundFont GM — 128 instruments GM)

![Sélecteur d'instruments (moteur live)](screenshots/instrumentChecker.png)

Chaque piste peut aussi avoir son **instrument de rendu**
(SFZ / Surge / SoundFont) pour l'export WAV. **Pistes drums** : kit GM
(percussion), piste **Percus** automatique générée (reggae/jazz).

---

## 9. Samples, pads & expression

- **Boucle sample** : échantillon recadré exactement sur la mesure,
  offset mémorisé, mixé au rendu.
- **Push 3 — pads** : 8×8 pads échantillonnés (import wav/mp3/ogg/flac avec
  tempo détecté, retrigger, boucle, métronome quantifié).
- **MPE** : ROLI Seaboard / Rise 2 — bend, pression (CC74), LFO vibrato ;
  enregistrement des gestes (REC).
- **🥁 Kit de batterie perso** : bouton **🥁 Kit** → importez **vos**
  échantillons (wav/mp3/ogg/flac/m4a/aiff), mappez-les sur les pads MIDI et
  réglez gain / pan / accordage / boucle / **choke** / **vélocité** / **départ**
  / **reverse**. Pendant la lecture, la batterie est jouée par le **navigateur**
  (le kit suit le morceau et respecte le mixeur) ; il est aussi mixé aux
  exports.
- **➕ Nouveau kit / 📑 Dupliquer** : créez un kit **vierge** ou **copiez** le kit
  courant (mapping + échantillons) sous un nouveau nom.
- **Un kit PAR piste** : chaque piste de percussion (Drums, Percus…) a **son
  propre kit**, choisi **dans le Mixer** (sélecteur + bouton 🥁 qui ouvre
  l'éditeur pour cette piste). Vos anciennes grilles gardent leur kit (migration).
- **🎛️ Variabilités** (onglet du panneau supérieur) : sous-onglets 🎺 **Salsa**
  / 🥁 **Reggae** / 🎷 **Jazz**. Chaque style a ses groupes (Structure /
  Charley / Ornements / Motifs / Basse) avec presets — chaque jauge indique par
  un repère gris la valeur **historique** ; le **↺** remet un réglage seul.
- **🪟 Accord en lecture** : le cercle translucide est **déplaçable** à la souris
  (glisser), **double-clic** pour le recentrer, ✕ pour le masquer.

---

## 10. PDF de présentation

Bouton 📄 → un **PDF vectoriel** du morceau : titre, métadonnées (tempo,
signature, style, binaire/ternaire), **structure rubrique par rubrique**
(couleurs par type de section), paroles sous les accords, **sections
identiques consécutives compactées** (« COUPLET ×5 » — le contenu n'est
imprimé qu'une fois), pagination automatique.

![Export PDF d'une grille (WalkingOnMyFeets)](screenshots/pdfExportGrille.png)
*PDF de présentation : rubriques colorées par section, accords et structure lisibles*

---

## 11. Sauvegarde & fichiers

- **Save** : grilles sauvegardées sur le serveur (`~/ChordZIC/grilles/`) —
  nom, tempo, signature, pistes, notes, blocs audio, réglages.
- **Load** : liste des grilles, restauration complète.
- **Export / Import** : fichier JSON (partage entre machines).
- **Auto-sauvegarde locale** 💾 : rien n'est perdu en cas d'actualisation ou
  de fermeture (restauration automatique au rechargement).

### 🎛 Presets de session

Le bouton **🎛** (à côté de Load) mémorise la **session** — tout ce qui n'est
pas le morceau lui-même : **kit de batterie de chaque piste**, **instruments**
de rendu, **pattern**, **groove**, **walking**, **signature**, **variabilité
reggae**, **FX** et **volumes**.

- **Appliquer** (presets d'usine *Reggae Cool* / *Jazz Trio* / *Rock*, ou vos
  propres presets) : la grille et les notes du projet sont **conservées**, et
  les **pistes absentes du preset aussi** (fusion par canal) — les pistes seed
  sont **régénérées** dans le nouveau style.
- **Enregistrer la session courante** sous un nom (« Reggae Cool », « Jazz
  Trio »…) : stocké côté serveur dans `~/ChordZIC/presets/*.json`, donc
  partageable et backupable. Suppression toujours confirmée.

### 🎼 Export MIDI

Le bouton **🎼** (à côté du 📄 PDF) exporte l'arrangement en fichier `.mid` :

- **Multi-pistes** (SMF **format 1**) : **une piste par piste du projet**, nommée
  d'après son libellé (Lead, Bass, Drums…), tempo et signature dans une piste
  conducteur — le fichier se rouvre tel quel dans un séquenceur/DAW.
- **Par piste** : le bouton ⬇ de chaque ligne exporte **cette piste seule**
  (format 0).

Le fichier correspond à la **lecture courante** (même seed de session) ; les
percussions sont écrites sur le **canal 9** (kit GM) et l'option « inclure les
pistes muettes » permet d'exporter tout le projet, même ce qui ne joue pas.

---

## 12. Raccourcis clavier

`Ctrl+Z` annuler · `Ctrl+Maj+Z` / `Ctrl+Y` rétablir · `Ctrl+C/V/X` copier /
coller / couper (notes, blocs audio, pistes) · `Espace` play/stop · `Esc`
fermer les modales.

---

## 13. Aide intégrée & dépannage

Le bouton **❓** ouvre la documentation complète, **recherchable**, avec
**lecture vocale** des rubriques (synthèse Piper locale).

![HelpModal — sommaire des rubriques](screenshots/helpmodal.png)

**Pas de son ?** Vérifiez FluidSynth (relancé par `chordj`), la sortie MIDI
(⚙ / `chordj midi-port`), le volume master, le mute des pistes. Le backend
se reconnecte automatiquement si FluidSynth redémarre.

**Questions ?** Le ❓ de l'app contient une rubrique par fonctionnalité —
utilisez la recherche (« capsules », « audio », « graph »…).

![HelpModal — recherche filtrée](screenshots/helpmodal-recherche.png)

---

*chordZIC V2 — Moteur Harmonique · par Legoeland (Eric Bruneau)*

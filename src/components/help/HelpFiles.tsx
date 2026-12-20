/**
 * Aide intégrée — HelpFiles.
 */
import React from 'react';
import { Section, Row, Key } from './ui';
import LivePiano from '../LivePiano';
import type { HelpProps } from './ui';

export default function HelpFiles({ onSpeak, speakingId }: HelpProps) {
  return (
    <>
          <Section id="raccourcis" icon="⌨️" title="Raccourcis clavier" onSpeak={onSpeak} speaking={speakingId === 'raccourcis'}>
            <p className="text-xs text-gray-500">(Piano Roll ouvert — les raccourcis ⌘ fonctionnent aussi sur Mac)</p>
            <Row k={<><Key>Ctrl</Key>+<Key>Z</Key></>} v="Annuler" />
            <Row k={<><Key>Ctrl</Key>+<Key>Shift</Key>+<Key>Z</Key> / <Key>Ctrl</Key>+<Key>Y</Key></>} v="Rétablir" />
            <Row k={<><Key>Ctrl</Key>+<Key>C</Key> / <Key>X</Key> / <Key>V</Key></>} v="Copier / Couper / Coller" />
            <Row k={<><Key>Ctrl</Key>+<Key>A</Key></>} v="Tout sélectionner" />
            <Row k={<><Key>Delete</Key> / <Key>Backspace</Key></>} v="Supprimer la sélection" />
            <Row k={<Key>Espace</Key>} v="Lecture / pause de la piste (hors saisie)" />
            <Row k={<Key>Esc</Key>} v="Fermer le piano roll / le menu contextuel" />
            <Row k={<><Key>Ctrl</Key>+<Key>S</Key></>} v="Sauvegarde rapide (modale Save)" />
            <Row k={<><Key>Ctrl</Key>+molette</>} v="Zoom horizontal" />
            <Row k={<Key>Molette</Key>} v="Scroll vertical du registre (piano roll)" />
            <Row k={<><Key>G</Key> / <Key>H</Key></>} v="Zoom arrière / zoom avant (piano roll)" />
            <Row k={<><Key>Shift</Key>+molette</>} v="Défilement horizontal" />
          </Section>

          <Section id="sauvegarde" icon="💾" title="Sauvegarde & fichiers" onSpeak={onSpeak} speaking={speakingId === 'sauvegarde'}>
            <p>
              <b className="text-white">Save / Load</b> utilisent le serveur : les grilles sont stockées en
              fichiers JSON dans <code className="text-gray-400">~/ChordZIC/grilles/</code> (nom, tempo, mesure,
              pistes, pattern, 432 Hz, volume, locators [L, R[, boucle sample et notes du piano roll).
            </p>
            <p>
              À l'ouverture du <b className="text-white">💾 Save</b>, le champ est <b className="text-white">pré-rempli
              avec le nom du projet courant</b> (modifiable) : <b className="text-white">« sansTitre »</b> tant que
              le projet n'a jamais été enregistré. Sauvegarder sous un nom qui <b className="text-white">existe déjà</b>
              (autre grille) demande une <b className="text-white">confirmation « Écraser ? »</b> — ré-enregistrer la
              même grille reste une simple mise à jour, sans confirmation.
            </p>
            <p>
              Le <b className="text-white">nom du projet courant</b> (grille chargée, sauvegardée ou importée,
              sans extension) s'affiche à côté du titre : <b className="text-white">chordZic — MonProjet</b>.
            </p>
            <p>
              Dans <b className="text-white">📂 Load</b>, la liste affiche nom, début de grille et date
              (la liste est légère ; le contenu complet est chargé au clic). Supprimer une grille (✕) demande
              une <b className="text-white">confirmation</b> — jamais de suppression directe.
            </p>
            <p>
              <b className="text-white">📤 Export</b> télécharge un fichier <code className="text-gray-400">.json</code>
              autonome ; <b className="text-white">📥 Import</b> le relit (les anciens formats sont convertis
              automatiquement, y compris les projets à grille vide — contenu dans les notes).
            </p>
            <p>
              <b className="text-white">✨ Nouveau projet</b> (bouton <b className="text-fuchsia-400">Nouveau</b>,
              à côté de Save/Load) efface la grille, les pistes (retour aux 5 par défaut), les notes des piano
              rolls et tous les réglages pour <b className="text-white">repartir de zéro</b>. Une
              <b className="text-white"> confirmation</b> est demandée si le projet contient des données
              (jamais de suppression silencieuse). L'auto-sauvegarde locale est purgée : un rechargement
              après « Nouveau projet » démarre bien sur un projet vierge.
            </p>
            <p>
              <b className="text-white">Extract Wav</b> : après un rendu WAV (<b className="text-purple-400">▶ Play</b>), cliquez — le WAV rendu est téléchargé (nom = début de grille + horodatage).
            </p>
            <p className="font-bold text-white mt-3">Auto-sauvegarde locale (anti-perte) 💾</p>
            <p>
              Depuis la v2.5, le projet est <b className="text-white">auto-sauvegardé automatiquement</b> dans
              le navigateur (localStorage) quelques centaines de ms après chaque modification : grille, tempo,
              mesure, pistes, notes des piano rolls, pattern, 432 Hz, <b className="text-white">volume, locators
              [L, R[ et nom du projet</b>… L'indicateur{' '}
              <b className="text-emerald-400">💾 HH:MM</b> (à côté du statut) montre l'heure du dernier
              enregistrement. En cas d'<b className="text-white">actualisation (F5)</b> ou de fermeture
              accidentelle, la session est <b className="text-white">restaurée automatiquement</b> au
              prochain chargement (« ♻️ Session restaurée ») : plus rien n'est perdu (le flush de fermeture
              écrit le dernier état, même pendant la fenêtre d'attente de 800 ms).
            </p>
            <p className="text-xs text-gray-500">
              💡 L'auto-sauvegarde est locale au navigateur : elle ne remplace pas Save/Load (qui stockent
              la grille sur le serveur, pour la retrouver sur un autre appareil). Pensez à faire un
              <b> Save</b> pour archiver une version importante.
            </p>
          </Section>

          <Section id="presets" icon="🎛" title="Presets de session" onSpeak={onSpeak} speaking={speakingId === 'presets'}>
            <p>
              Le bouton <b className="text-white">🎛</b> (barre d'outils, à côté de Load) mémorise la
              <b className="text-white"> session</b> — tout ce qui n'est PAS le morceau :
              <b className="text-white"> kit de batterie de chaque piste</b>, <b className="text-white">instruments</b> de
              rendu (SFZ / Surge / SF2), <b className="text-white">pattern</b>, <b className="text-white">groove</b>,
              <b className="text-white"> walking</b>, <b className="text-white">signature</b>,
              <b className="text-white"> variabilité reggae</b>, <b className="text-white">FX</b> et
              <b className="text-white"> volumes</b>.
            </p>
            <Row k="Appliquer" v={<>Un clic sur <b className="text-white">Appliquer</b> réapplique le preset au projet courant : les pistes seed sont <b className="text-white">régénérées dans le nouveau style</b>. La <b className="text-white">grille et les notes ne sont jamais touchées</b>, et les <b className="text-white">pistes absentes du preset sont conservées</b> (fusion par canal) — un preset ne peut donc rien effacer du morceau.</>} />
            <Row k="Presets d'usine" v={<>Trois presets livrés : <b className="text-white">Reggae Cool</b> (reggae binaire, walking, nappes coupées), <b className="text-white">Jazz Trio</b> (jazz ternaire, piano + contrebasse + batterie) et <b className="text-white">Rock</b>. Ils n'imposent aucun kit perso (kit GM par défaut).</>} />
            <Row k="Mes presets" v={<>Le champ du bas (« Enregistrer la session courante ») crée un preset au nom de votre choix (<b className="text-white">Reggae Cool</b>, <b className="text-white">Jazz Trio</b>…). Ils sont stockés côté serveur en JSON dans <code className="text-gray-400">~/ChordZIC/presets/</code>, donc <b className="text-white">partageables et backupables</b>. La suppression (✕) demande toujours une <b className="text-white">confirmation</b>.</>} />
          </Section>

          <Section id="midiexport" icon="🎼" title="Export MIDI" onSpeak={onSpeak} speaking={speakingId === 'midiexport'}>
            <p>
              Le bouton <b className="text-white">🎼</b> (barre d'outils, à côté du 📄 PDF) exporte l'arrangement
              en fichier <code className="text-gray-400">.mid</code> — de quoi rouvrir le morceau dans un
              séquenceur (Cubase, Reaper, Logic, Ableton…).
            </p>
            <Row k="Multi-pistes (format 1)" v={<>Un seul fichier contenant <b className="text-white">une piste par piste du projet</b>, chacune <b className="text-white">nommée d'après son libellé</b> (Lead, Bass, Nappes, Drums, Accent, Percus…). Le tempo et la signature sont dans une piste conducteur ; chaque piste porte son <b className="text-white">programme</b> et son <b className="text-white">volume</b>. Les percussions sont écrites sur le <b className="text-white">canal 9</b> (kit GM). Le WAV, lui, passe par un format 0 (toutes pistes mêlées) : d'où cette fonction.</>} />
            <Row k="Par piste" v={<>Le bouton <b className="text-white">⬇ .mid</b> de chaque ligne exporte <b className="text-white">cette piste seule</b> (format 0) — pour retravailler une partie sans les autres.</>} />
            <Row k="Ce qu'on exporte" v={<>Le fichier correspond à la <b className="text-white">lecture courante</b> (même seed de session, même groove, mêmes kits). La case <b className="text-white">« inclure les pistes muettes »</b> permet d'emporter aussi ce qui ne joue pas (le mute ne concerne que la lecture).</>} />
          </Section>

          <Section id="export4musicians" icon="🎧" title="Export4Musicians" onSpeak={onSpeak} speaking={speakingId === 'export4musicians'}>
            <p>
              Le bouton <b className="text-white">🎧 Export4Musicians</b> (barre d'outils) exporte le morceau en
              <b className="text-white"> MP3 SANS une ou plusieurs pistes</b> : coche dans la modale les pistes que le
              musicien doit entendre <b className="text-white">sans</b> (ex. la <b className="text-white">Bass</b> pour le
              bassiste), valide, et l'application produit <b className="text-white">un fichier par piste cochée</b> —
              le mix complet privé de cette seule piste. De quoi travailler sa partie en accompagnement.
            </p>
            <Row k="Nom des fichiers" v={<>Chaque fichier s'appelle <code className="text-gray-400">&lt;morceau&gt;_&lt;tempo&gt;_&lt;piste&gt;_LESS.mp3</code> (ex. <code className="text-gray-400">Mon_Morceau_120_Bass_LESS.mp3</code>). 3 pistes cochées ⇒ 3 MP3.</>} />
            <Row k="Décompte en tête" v={<>Chaque fichier commence par <b className="text-white">2 mesures de décompte</b> (le morceau n'entre donc pas pile sur le premier temps à l'écoute). Son choisi dans la modale : <b className="text-white">⏱ Métronome</b> (clic), <b className="text-white">🥁 Charley</b> (hi-hat) ou <b className="text-white">∅ Aucun</b>. Le décompte suit le tempo et la signature (accent sur le temps 1).</>} />
            <Row k="Contenu du mix" v={<>Le mix exporté est celui qu'on entend (tempo, groove, instruments, patterns, kits, ext. 9e/6e, 432 Hz, pistes audio et boucle sample inclus), <b className="text-white">moins la piste cochée</b>. Le clic métronome n'y figure pas (seul le décompte de tête en contient). Les pistes MIDI comme les pistes audio peuvent être cochées.</>} />
            <Row k="Arrière-plan" v={<>L'export est <b className="text-white">séquentiel et non bloquant</b> : tu peux fermer la modale, l'appli reste utilisable pendant que les fichiers se rendent et se téléchargent (progression dans le bouton et la barre d'état). Un export peut être long : compte quelques secondes par piste.</>} />
          </Section>

          <Section id="harmony" icon="🎼" title="Assistant d'harmonie" onSpeak={onSpeak} speaking={speakingId === 'harmony'}>
            <p>
              Sous le champ d'édition, le panneau <b className="text-white">🎼 Harmonie</b> analyse les accords
              déjà écrits (et leurs <b className="text-white">durées</b>) pour déduire la <b className="text-white">tonalité</b>
              probable — puis propose les <b className="text-white">3 accords suivants les plus probables</b>.
            </p>
            <Row k="Exemple" v={<>Tu poses un <b className="text-white">C</b> → il propose <b className="text-white">F</b> (IV), <b className="text-white">G7</b> (V) et <b className="text-white">Am</b> (vi). Chaque proposition affiche son <b className="text-white">degré</b> et sa <b className="text-white">raison</b> en infobulle (relatif mineur, cadence, ii–V…).</>} />
            <Row k="Cliquer = insérer" v={<>Le clic insère l'accord <b className="text-white">au curseur</b> dans le champ d'édition (même mécanique que GraphChord et le LivePiano). Les propositions en <b className="text-amber-300">ambre</b> sont des <b className="text-white">emprunts</b> (bVII, sous-dominante mineure) — fréquents mais hors gamme.</>} />
            <Row k="Tonalité" v={<>Détectée à partir des notes ET des durées (la fondamentale pèse double, le silence n'existe pas) : « <b className="text-white">C majeur</b> », « <b className="text-white">F mineur</b> »… Un badge suivi d'un <b className="text-white">?</b> signale une tonalité peu marquée (propositions indicatives). Un accord hors tonalité ne renverse pas le contexte.</>} />
            <Row k="Et pour le générateur" v={<>La tonalité est <b className="text-white">transmise au serveur</b> et sert à <b className="text-white">tous les générateurs mélodiques</b> : <b className="text-white">walking bass</b> et <b className="text-white">basse reggae</b> (approches diatoniques), motif de <b className="text-white">RIFF</b> (qui puise dans les degrés de la gamme), <b className="text-white">relance de BREAK</b> (approche diatonique en fin de mesure). Sans tonalité fournie, le générateur la <b className="text-white">détecte lui-même</b> sur les accords — rien n'est perdu.</>} />
            <Row k="Modulations" v={<><b className="text-white">Un morceau peut moduler</b> : dès que des balises de section (<code>&lt;Couplet&gt;</code>, <code>&lt;Refrain&gt;</code>…) délimitent le morceau, la tonalité est <b className="text-white">détectée SECTION PAR SECTION</b> (sur les accords réellement joués) et les générateurs suivent le changement de gamme en cours de morceau — pas seulement la tonalité globale de l'assistant.</>} />
            <Row k="🎶 Ext. 9e/6e (commutable)" v={<><b className="text-white">Option</b> de la barre de réglages : quand la tonalité est connue, les instruments d'<b className="text-white">ACCORD</b> (nappes, comping piano, appuis Lead/Accent, stab) enrichissent leur voicing de la <b className="text-white">9e</b> (puis la <b className="text-white">6e</b>) <b className="text-white">diatonique</b> de la gamme — placée au-dessus du voicing, jamais en doublon. <b className="text-white">Décoché (défaut) = approche standard</b> (notes de l'accord uniquement). La mélodie, la basse, la pompe et les percussions ne sont jamais enrichies ; le GIMIC garde sa figure de référence. L'option est sauvegardée avec le projet et s'applique à la lecture comme aux <b className="text-white">exports</b>.</>} />
          </Section>

          <Section id="kitdrum" icon="🥁" title="Kit de batterie perso" onSpeak={onSpeak} speaking={speakingId === 'kitdrum'}>
            <p>
              Le bouton <b className="text-white">🥁 Kit</b> de la barre d'outils ouvre l'
              <b className="text-white">éditeur de kit</b> : un mapping <b className="text-white">note MIDI → ton échantillon</b>,
              pour faire sonner la piste Drums avec <b className="text-white">tes propres sons</b> au lieu du kit standard.
              Formats acceptés : <b className="text-white">wav · mp3 · ogg · flac · m4a · aiff</b> (25 Mo max).
            </p>
            <Row k="Import" v={<>Glisse un fichier audio sur un pad (ou clique sur un pad vide). Les pads sont rangés par <b className="text-white">famille</b> : grosse caisse, caisse claire, charley, cymbales, toms, percussions (table GM).</>} />
            <Row k="Réglages du pad" v={<>Gain, pan, <b className="text-white">accordage</b> (tune en demi-tons), <b className="text-white">boucle</b> (one-shot par défaut), <b className="text-white">groupe de choke</b> (un pad du même groupe coupe les autres — ex. « hh »), <b className="text-white">sensibilité à la vélocité</b> (0 = toujours à plein niveau, 1 = nuancé comme tu joues), <b className="text-white">départ</b> (ms — saute l'attaque) et <b className="text-white">reverse</b>.</>} />
            <Row k="Éditeur visuel" v={<>Enveloppe + durée de l'échantillon du pad sélectionné ; les pads <b className="text-white">s'illuminent</b> à l'écoute ET pendant la lecture de la séquence (un coup joué = un flash).</>} />
            <Row k="Lecture" v={<>Pendant ▶ Play, la batterie est jouée par le <b className="text-white">navigateur</b> (Web Audio) : le sampler suit le <b className="text-white">ticker du playhead</b>, partage le <b className="text-white">contexte audio</b> de la lecture (même sortie, même horloge), respecte le <b className="text-white">mixeur</b> (mute, volume de piste ET master) et une normalisation anti-saturation. Le kit est aussi <b className="text-white">mixé aux exports</b> (✂ MP3, bounce).</>} />
            <Row k="Sauvegarde" v={<>Les kits vivent côté serveur (<code>~/samples/drums/kits/&lt;kit&gt;/</code>, routes <code>/kits</code>, <code>/kit/&lt;nom&gt;</code>, <code>/kit/&lt;nom&gt;/duplicate</code>). Sauvegarder un kit le <b className="text-white">branche sur la piste ciblée</b>.</>} />
            <Row k="➕ Nouveau / 📑 Dupliquer" v={<><b className="text-white">Nouveau</b> = kit vierge (pads vides) ; <b className="text-white">Dupliquer</b> = copie le kit courant (<b className="text-white">mapping + échantillons</b>, côté serveur) sous un nouveau nom.</>} />
            <Row k="Un kit PAR piste" v={<>Chaque piste de percussion (Drums, Percus…) a <b className="text-white">son kit</b>, choisi dans le <b className="text-white">Mixer</b> (sélecteur + bouton 🥁 qui ouvre l'éditeur <b className="text-white">pour cette piste</b>). Les grilles existantes sont <b className="text-white">migrées</b> (leur kit global s'applique à toutes les pistes de percussion).</>} />
            <Row k="🔎 Diagnostic" v={<>Affiche les notes de batterie jouées au navigateur, l'état du sampler et du contexte audio. Si les notes sont 0 ou l'audio non « running », c'est le <b className="text-white">serveur</b> qui joue la batterie (aucun silence).</>} />
          </Section>

          <Section id="boucles" icon="🎵" title="Boucle sample (vue DAW)" onSpeak={onSpeak} speaking={speakingId === 'boucles'}>
            <p>
              Depuis la v2.6.1, les boucles de samples se font <b className="text-white">uniquement dans la vue{' '}
              <b className="text-purple-400">DAW</b></b> : le contrôle <b className="text-emerald-400">🎵 Loop</b>{' '}
              (barre de transport, à côté du clic) répète un sample de quelques mesures en boucle{' '}
              <b className="text-white">pendant la lecture</b>, joué par le navigateur en Web Audio en
              parallèle du WAV principal (synchro parfaite par construction). Sélecteur limité au tempo
              courant, badge durée·mesures, volume et <b className="text-white">décalage −2000…+2000 ms</b>{' '}
              (±1/±10 ms, slider + champ) réglable à l'oreille PENDANT la lecture : positif si le sample
              tombe en AVANCE, négatif s'il tombe en RETARD — voir la section du clic pour le principe.
              Au <b className="text-white">changement de tempo</b>, le sample bascule automatiquement sur un
              sample du nouveau tempo (ou la boucle se coupe s'il n'y en a pas). Le{' '}
              <b className="text-emerald-400">verrou 🔒</b> mémorise le décalage POUR CE SAMPLE (préférence
              globale, retrouvée à chaque sélection — le spinner se grise tant qu'il est verrouillé).
              Le décalage est <b className="text-white">sauvegardé avec le projet</b> (Save/Load/auto-sauvegarde,
              si le sample est actif) et <b className="text-white">restauré automatiquement</b> au chargement :
              la position du fichier prime sur la préférence locale — elle est appliquée dès la lecture,
              sans avoir à re-cliquer Stop.
              À l'<b className="text-white">extraction</b> (Extract Wav), le sample est <b className="text-white">MIXÉ</b> au
              morceau (mêmes volume et décalage que la lecture) : le WAV extrait reflète exactement ce
              qu'on entend — mention « sample inclus » dans le statut. (Seul le clic en mode « Sortie », joué
              par le serveur, reste absent du WAV extrait.)
            </p>
            <p>
              <b className="text-white">🎯 Recadrage automatique sur la grille :</b> pour que le sample ne
              dérive JAMAIS du métronome (même après des dizaines de mesures), la période de boucle est
              forcée à un <b className="text-white">multiple entier de la mesure</b> (calculée depuis le tempo
              et la signature). Si la durée réelle du sample n'est pas déjà parfaite, elle est ajustée
              automatiquement : <b className="text-emerald-400">✂ coupée</b> si le sample est trop long,{' '}
              <b className="text-sky-400">silence ajouté</b> s'il est trop court (espace entre chaque
              répétition). Le badge durée·mesures l'indique (✂−X ms / +Y ms) ; le recadrage suit
              immédiatement tout changement de tempo ou de signature.
            </p>
            <p className="text-xs text-gray-500">
              Fichiers attendus : <code className="text-gray-400">&lt;nom&gt;_&lt;tempo&gt;.wav</code> dans{' '}
              <code className="text-gray-400">~/samples/drums/</code> (ex. snap5_160.wav pour 160 BPM).
            </p>
          </Section>

          <Section id="pistesaudio" icon="🎙️" title="Pistes audio (enregistrement)" onSpeak={onSpeak} speaking={speakingId === 'pistesaudio'}>
            <p>
              Les pistes <b className="text-cyan-300">🎙️ audio</b>{' '}
              enregistrent ce que vous jouez sur le clavier branché — ex. <b className="text-white">Roland FP-60X en USB</b>,
              qui est aussi une interface audio (le son du piano arrive au PC par le même câble, 24 bits / 44,1 kHz).
            </p>
            <Row k="Bloc audio — bords" v="Le HAUT de chaque bord (gauche/droit) règle la FENÊTRE d'audition (trim). Le BAS de chaque bord ÉTIRE ou CONTRACTE le bloc SANS changer le pitch (WSOLA) : glisser à la souris (aimanté au Snap s'il est actif), un aperçu violet ×N s'affiche pendant le geste, le nouvel audio est calculé au relâchement. Le clic droit garde aussi Étirer ×0.25–4.00, Scinder (✂️), Dupliquer (facteur ×N), Copier, Couper, Coller ici, Supprimer. Toutes ces actions passent par l'historique UNDO." />
            <Row k="Répertoires (pistes-dossiers)" v="Bouton 📁 ➕ Répertoire au-dessus des pistes : crée un répertoire de pistes repliable (autant que voulu). Glisser une piste MIDI ou audio sur la ligne du répertoire la range dedans ; glisser sur l'en-tête 🎹 Pistes (ou bouton ⤴) l'en sort. Double-clic sur le nom pour renommer, ✏ renommer, ✕ supprimer (les pistes sont conservées hors répertoire). Le repli masque les enfants dans les noms ET les lanes et affiche le nombre de pistes." />
            <Row k="Courbes d'automation" v="Lanes sous les pistes (bouton 🎚) : clic dans le vide = ajouter un point, glisser = déplacer, clic droit = supprimer. Double-clic sur une transition entre deux points ouvre la modale de forme d'interpolation : Linéaire, S, Concave (départ rapide), Convexe (accélération), Palier (marche). L'axe suit exactement le zoom et le défilement horizontal des pistes. Bouton 🎬 Visualiser les automations (barre de contrôle) : les faders des pistes MIDI/audio et du Master suivent la courbe de volume à la tête de lecture." />
            <Row k="Bloc MIDI — clic droit" v="Les pistes MIDI ont les MÊMES blocs que l'audio : Scinder ici (✂️, la note à cheval est partagée en deux), Copier, Couper, Coller ici, Dupliquer ×2 / ×4 (les copies vont dans un NOUVEAU bloc), Supprimer (EFFACE définitivement les notes du bloc, Ctrl+Z pour revenir). La bande supérieure d'un bloc le fait glisser (aimanté sur le Snap) ; les deux poignées de bord resserrent la FENÊTRE de lecture sans toucher aux notes : une note qui commence hors du bloc ne joue pas, une note qui dépasse est coupée à la borne — rallonger le bloc la fait réentendre." />
            <p className="mt-2">
              <b className="text-white">Créer une piste :</b> onglet Mixer → <b className="text-emerald-400">➕ Piste</b> →{' '}
              <b className="text-cyan-300">🎙️ Piste audio</b> (ou le bouton « ➕ Piste audio » de la barre{' '}
              <b className="text-cyan-300">🎙️ Entrée</b>). La piste apparaît <b className="text-white">vierge</b> sous les
              pistes MIDI (lane + colonne mixeur).
            </p>
            <p className="mt-2">
              <b className="text-white">Enregistrer</b> (le <b className="text-red-400">●</b> de la lane alterne avec{' '}
              <b className="text-red-400">■</b>) :
            </p>
            <ul className="list-disc list-inside space-y-1 text-gray-300">
              <li><b className="text-white">Pendant la lecture</b> : capture <b className="text-emerald-400">à la volée</b>, sans précompte, le morceau continue ;</li>
              <li><b className="text-white">À l'arrêt</b> : 4 clics de décompte puis le morceau démarre au <b className="text-white">1er temps de la mesure en cours</b> (play-along) pendant que vous jouez ;</li>
              <li>la <b className="text-amber-300">waveform se dessine en direct</b> (bloc ambre qui grandit) ;</li>
              <li>à l'arrêt, la prise est <b className="text-white">AJOUTÉE en bloc</b> (les prises précédentes restent), encodée en{' '}
                <b className="text-white">WAV 24 bits</b> et sauvegardée avec la grille (<code className="text-gray-400">~/ChordZIC/audio/</code>).</li>
            </ul>
            <p className="mt-2">
              <b className="text-white">Éditer un bloc :</b> <b className="text-emerald-400">glisser</b> = déplacer ·{' '}
              <b className="text-emerald-400">bords</b> = réduire/élargir (le contenu coupé reste disponible : élargir le
              restaure) · <b className="text-white">clic</b> = sélectionner puis <b className="text-red-400">✂️ Couper</b> au
              playhead (ou au centre) ou <b className="text-red-400">🗑 Supprimer</b> le bloc. Couper scinde le bloc en deux
              (même fichier). Le bloc supprimé, la piste reste (vierge s'il était seul).
            </p>
            <p className="mt-2">
              <b className="text-white">🧬 Dupliquer un bloc :</b> le bouton <b className="text-cyan-300">🧬</b> du bloc
              sélectionné le <b className="text-white">concatène avec lui-même</b> (une copie collée juste après, bout à bout
              — le bloc devient deux fois plus long). <b className="text-white">Clic droit</b> sur un bloc ouvre la
              <b className="text-white"> multiduplication</b> : saisissez le <b className="text-white">facteur</b> (nombre de
              copies) — le bloc est répété autant de fois à la suite. Les copies sont indépendantes (déplacer, couper,
              supprimer une copie ne touche pas les autres).
            </p>
            <p className="mt-2">
              <b className="text-white">Barre « 🎙️ Entrée » :</b> source (Roland par défaut, mémorisée) ; vu-mètre — zone
              cible des crêtes <b className="text-amber-300">−18/−6 dBFS</b>, saturation rouge ; <b className="text-white">AGC coupé</b>{' '}
              (le niveau capté = niveau réel du piano). <b className="text-white">Latence ±5 ms</b> : compensation du délai
              matériel (USB/PipeWire), régler jusqu'à ce que la waveform soit calée sur la grille (zoom).{' '}
              <b className="text-white">Gain 0-24 dB</b> + case <b className="text-white">Norm.</b> (crête −1 dBFS) : appliqués à
              l'arrêt de la prise — la capture reste brute (pas de saturation). Volume de piste par défaut : 100.
            </p>
            <p className="mt-2">
              <b className="text-white">Réordonner les pistes audio :</b> glissez le nom d'une piste audio (panneau des
              pistes) pour la déplacer <b>au-dessus / en dessous</b> d'une autre — comme les pistes MIDI. L'ordre est
              partagé (lanes, mixeur) et le geste s'annule (<Key>Ctrl</Key>+<Key>Z</Key>).
            </p>
            <p className="mt-2 text-xs text-gray-500">
              <b className="text-gray-400">Overdub propre :</b> l'audio que le PC envoie au piano (rendu WAV, clic) n'est{' '}
              <b>pas</b> ré-enregistré (pas de boucle USB) ; en revanche un playback sonorisé par le moteur interne du
              Roland (thru/écho MIDI) SERAIT capté — pour un overdub net, écouter le rendu WAV (enceintes) ou le moteur
              live audio-USB. Le mixeur affiche la colonne audio (fader + vumètre réel pendant la
              lecture) et un <b className="text-white">compresseur/limiteur 🧴</b> par piste : clic pour
              activer (seuil −24 dB, ratio 4), puis <b className="text-white">Seuil</b> (−60…0 dB) et{' '}
              <b className="text-white">Ratio</b> (1…20 — élevé = limiteur) au potard ; la config est
              sauvegardée avec la grille.
            </p>
          </Section>

          <Section id="depannage" icon="🛠️" title="Dépannage" onSpeak={onSpeak} speaking={speakingId === 'depannage'}>
            <Row k="Pas de son ?" v="Vérifiez que le synthétiseur FluidSynth tourne et que la sortie MIDI est sur FluidSynth (ou Roland). Le backend se reconnecte automatiquement si FluidSynth redémarre." />
            <Row k="Rendu WAV muet" v="Relancez la lecture : le WAV est re-synthétisé à chaque lecture. Puis « Extract Wav » pour récupérer le fichier." />
            <Row k="« ❌ Erreur: … »" v="Le serveur a refusé la demande (séquence vide, etc.) — relisez le message affiché dans la ligne de statut." />
            <Row k="Save échoue" v="« Sauvegarde impossible (serveur injoignable) » : le serveur :4000 doit être accessible." />
            <Row k="Boucles absentes" v="Ajoutez des fichiers .wav nommés par tempo (ex. snap_120.wav) dans ~/samples/drums/." />
            <Row k="Registre piano roll" v="Piloté par le contenu (fit vertical à l'ouverture) ; déplacez-le à la molette (scroll vertical) — le clavier en marge suit." />
          </Section>
    </>
  );
}

/** Instant (epoch ms) du démarrage réel de la dernière lecture MIDI serveur.
 *  Renseigné par `playMidiAll` depuis `started_at_ms` renvoyé par le backend.
 *  0 = inconnu (aucune lecture serveur démarrée). */
export const midiStart = { atMs: 0, musicAtMs: 0 };

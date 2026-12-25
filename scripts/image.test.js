// Image de la vue (viewer/image.js) : nom du fichier, finesse demandée à la carte, texte raccourci.
import assert from 'node:assert/strict';
import test from 'node:test';
import { finesse, nomImage, raccourcir } from '../viewer/image.js';

const jour = new Date(2026, 0, 5, 23, 59);

test('le fichier porte le projet et la date du poste', () => {
  assert.equal(nomImage('waferscape', jour), 'waferscape-2026-01-05.png');
  assert.equal(nomImage('Éditeur de forêt', jour), 'Éditeur-de-forêt-2026-01-05.png');
  assert.equal(nomImage('my.app_v2', jour), 'my.app_v2-2026-01-05.png');
});

test('ce qu un système de fichiers refuse disparaît du nom', () => {
  assert.equal(nomImage('@equipe/api: <v2>?', jour), 'equipe-api-v2-2026-01-05.png');
  assert.equal(nomImage('../..', jour), 'waferscape-2026-01-05.png');
  assert.equal(nomImage('', jour), 'waferscape-2026-01-05.png');
  assert.ok(nomImage('a'.repeat(300), jour).length < 100);
});

test('deux fois la finesse de l écran quand tout tient', () => {
  assert.equal(finesse(1280, 720, 1), 2);
  assert.equal(finesse(390, 844, 2), 4);
  assert.equal(finesse(1920, 1080, 1), 2);
});

test('la taille de l image reste bornée, par la mémoire et par la carte', () => {
  const f = finesse(2560, 1440, 1);
  assert.ok(f > 1 && f < 2 && Math.round(2560 * f) === 3840);
  assert.equal(finesse(1600, 400, 1, 2048), 1.28);
});

test('jamais moins fine que l écran', () => {
  assert.equal(finesse(3840, 2160, 1.5), 1.5);
  assert.equal(finesse(3000, 2000, 1, 2048), 1);
});

test('un nom trop long finit par des points de suspension', () => {
  const mesurer = (t) => [...t].length;
  assert.equal(raccourcir('court', 5, mesurer), 'court');
  assert.equal(raccourcir('un nom trop long', 8, mesurer), 'un nom…');
  assert.equal(raccourcir('abc', 0, mesurer), '…');
});

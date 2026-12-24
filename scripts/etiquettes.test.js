// Places des noms de modules (viewer/etiquettes.js) : un nom affiché se lit en entier, sinon il est retiré.
import assert from 'node:assert/strict';
import test from 'node:test';
import { INTERIEURS, PLACES, RAYONS, placerNoms, prioritesDe } from '../viewer/etiquettes.js';

const ecran = { largeur: 1000, hauteur: 600 };
// Ancre fixe à tous les rayons : seuls les décalages de côté changent la place.
const nom = (x, y, plus = {}) => ({ l: 100, h: 20, ancre: () => [x, y], ...plus });
const touche = (a, b) => a.x < b.x + b.l && b.x < a.x + a.l && a.y < b.y + b.h && b.y < a.y + a.h;

test('les places commencent au bord, et chaque rayon y figure sans décalage', () => {
  assert.deepEqual(PLACES[0], [0, 0, 0]);
  assert.equal(PLACES.filter(([, dx, dy]) => !dx && !dy).length, RAYONS + INTERIEURS);
});

test('sans conflit, le nom reste centré sur son ancrage', () => {
  assert.deepEqual(placerNoms({ ...ecran, noms: [nom(500, 300)] }), [{ place: 0, x: 450, y: 290, l: 100, h: 20 }]);
});

test('un nom gêné se décale : aucun recouvrement', () => {
  const panneau = { x: 0, y: 0, l: 300, h: 600 };
  const poses = placerNoms({ ...ecran, noms: [nom(340, 300), nom(500, 300), nom(520, 305)], obstacles: [panneau] });
  assert.ok(poses.every(Boolean));
  poses.forEach((p, i) => { assert.ok(!touche(p, panneau)); poses.slice(i + 1).forEach((q) => assert.ok(!touche(p, q))); });
});

test('sans aucune place, le nom est retiré ; derrière la caméra aussi', () => {
  assert.deepEqual(placerNoms({ ...ecran, noms: [nom(500, 300), { l: 100, h: 20, ancre: () => null }], obstacles: [{ x: 0, y: 0, l: 1000, h: 600 }] }), [null, null]);
});

test('un nom hors de la fenêtre est retiré, un nom au bord glisse vers l’intérieur', () => {
  const [bord, dehors] = placerNoms({ ...ecran, noms: [nom(20, 300), nom(-400, 300)] });
  assert.equal(bord.x, 4);
  assert.equal(dehors, null);
});

test('la priorité passe avant la taille du module', () => {
  // Un couloir où un seul nom tient.
  const obstacles = [{ x: 0, y: 0, l: 1000, h: 285 }, { x: 0, y: 315, l: 1000, h: 285 }, { x: 0, y: 0, l: 440, h: 600 }, { x: 560, y: 0, l: 440, h: 600 }];
  const choix = (a, b) => placerNoms({ ...ecran, obstacles, noms: [nom(500, 300, a), nom(500, 300, b)] }).map(Boolean);
  assert.deepEqual(choix({ poids: 1 }, { poids: 2 }), [false, true]);
  assert.deepEqual(choix({ poids: 1, priorite: 1 }, { poids: 2 }), [true, false]);
});

test('deux seuils : un nom retiré ne revient qu’avec de l’air, un nom posé reste sans', () => {
  const obstacles = [{ x: 0, y: 0, l: 1000, h: 284 }, { x: 0, y: 316, l: 1000, h: 284 }]; // 6 px de part et d'autre
  const pose = (place) => placerNoms({ ...ecran, obstacles, noms: [nom(500, 300, { place })] })[0];
  assert.equal(pose(-1), null);
  assert.equal(pose(0).place, 0);
  // Décalé, il ne reprend pas le bord tant que l'air manque.
  const voisin = [{ x: 400, y: 0, l: 200, h: 284 }];
  assert.equal(placerNoms({ ...ecran, obstacles: voisin, noms: [nom(500, 300)] })[0].place, 0);
  assert.notEqual(placerNoms({ ...ecran, obstacles: voisin, noms: [nom(500, 300, { place: PLACES.findIndex(([, x, y]) => !x && y === 1.4) })] })[0].place, 0);
});

test('priorités : module isolé, puis celui du bâtiment choisi, puis ses voisins ; jamais le cœur', () => {
  const elements = [{ id: 'a', module: 'app' }, { id: 'b', module: 'base' }, { id: 'c', module: 'app' }, { id: 'coeur', module: '*' }, { id: 'd', module: 'doc' }];
  const model = { elements, links: [{ from: 'a', to: 'b' }, { from: 'c', to: 'a' }, { from: 'coeur', to: 'a' }] };
  assert.deepEqual([...prioritesDe(model, null, null)], []);
  assert.deepEqual([...prioritesDe(model, { type: 'module', valeur: 'doc' }, elements[0])].sort(), [['app', 2], ['base', 1], ['doc', 3]]);
});

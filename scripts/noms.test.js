// Noms des bâtiments proches (viewer/noms.js) : lesquels se montrent, où, et sans clignoter.
import assert from 'node:assert/strict';
import test from 'node:test';
import { NOMS_MAX, TAILLE, assezPres, choisirNoms, nomCourt } from '../viewer/noms.js';

const ecran = { largeur: 1000, hauteur: 800 };
const c = (id, x, y, plus = {}) => ({ id, x, y, l: 100, taille: 200, ...plus });
const ids = (o) => choisirNoms({ ...ecran, ...o }).map((n) => n.id);

test('les plus proches du centre d’abord, au plus une douzaine', () => {
  assert.deepEqual(ids({ candidats: [c('loin', 100, 100), c('pres', 500, 380), c('moyen', 300, 300)] }), ['pres', 'moyen', 'loin']);
  const grille = Array.from({ length: 40 }, (_, i) => c('e' + i, 100 + (i % 8) * 110, 100 + Math.floor(i / 8) * 60));
  assert.equal(ids({ candidats: grille }).length, NOMS_MAX);
  assert.equal(ids({ candidats: grille, max: 6 }).length, 6);
});

test('un bâtiment trop petit à l’écran n’est pas nommé, avec un seuil plus bas pour rester', () => {
  const candidats = [c('a', 500, 400, { taille: (TAILLE.apparaitre + TAILLE.rester) / 2 })];
  assert.deepEqual(ids({ candidats }), []);
  assert.deepEqual(ids({ candidats, affiches: new Set(['a']) }), ['a']);
  assert.deepEqual(ids({ candidats: [c('a', 500, 400, { taille: TAILLE.rester - 1 })], affiches: new Set(['a']) }), []);
});

test('aucun nom n’en touche un autre, ni un panneau, ni le bord', () => {
  assert.deepEqual(ids({ candidats: [c('a', 500, 400), c('b', 560, 410)] }), ['a']);
  assert.deepEqual(ids({ candidats: [c('a', 500, 400)], obstacles: [{ x: 540, y: 300, l: 300, h: 300 }] }), []);
  assert.deepEqual(ids({ candidats: [c('a', 40, 400), c('b', 500, 795), c('c', 980, 400)] }), []);
});

test('un nom montré garde sa place face à un voisin à peine mieux placé, puis la cède', () => {
  const a = c('a', 560, 400), affiches = new Set(['a']);
  assert.deepEqual(ids({ candidats: [a, c('b', 450, 400)] }), ['b', 'a']);
  assert.deepEqual(ids({ candidats: [a, c('b', 465, 400)] }), ['b']);
  assert.deepEqual(ids({ candidats: [a, c('b', 465, 400)], affiches: new Set(['a', 'b']) }), ['b']);
  assert.deepEqual(ids({ candidats: [a, c('b', 550, 400)], affiches }), ['a']);
  assert.deepEqual(ids({ candidats: [a, c('b', 500, 400)], affiches }), ['b']);
});

test('un bâtiment caché par ses voisins n’est pas nommé ; à demi caché, il garde son nom', () => {
  const candidats = [c('a', 500, 400)];
  assert.deepEqual(ids({ candidats, partVisible: () => 0.6 }), []);
  assert.deepEqual(ids({ candidats, partVisible: () => 0.6, affiches: new Set(['a']) }), ['a']);
  assert.deepEqual(ids({ candidats, partVisible: () => 0.2, affiches: new Set(['a']) }), []);
});

test('la visibilité n’est demandée que pour un nom qui tient', () => {
  const demandes = [];
  ids({ candidats: [c('a', 500, 400), c('b', 510, 400), c('petit', 200, 200, { taille: 10 })], partVisible: (id) => demandes.push(id) });
  assert.deepEqual(demandes, ['a']);
});

test('rien en vue d’ensemble, et deux seuils pour en sortir ou y revenir', () => {
  assert.equal(assezPres(1, true), false);
  assert.equal(assezPres(0.76, false), false);
  assert.equal(assezPres(0.76, true), true);
  assert.equal(assezPres(0.3, false), true);
});

test('nom court : coupé au milieu, extension gardée ; un regroupement perd son compte, pas son intervalle', () => {
  assert.equal(nomCourt({ name: 'invoice.php' }), 'invoice.php');
  const long = nomCourt({ name: 'customer-subscription-renewal-handler.php' });
  assert.equal([...long].length, 26);
  assert.match(long, /^customer-.*…\S*\.php$/);
  assert.equal(nomCourt({ name: 'tests · 23 fichiers', membres: [] }), 'tests');
  assert.equal(nomCourt({ name: 'tests · 23 files (2)', membres: [] }), 'tests (2)');
  assert.equal(nomCourt({ name: 'tests · api → base', membres: [] }), 'tests · api → base');
  assert.equal(nomCourt({ id: 'e4' }), 'e4');
});

test('lot trop long : la flèche reste, chaque bout garde son début', () => {
  assert.equal(nomCourt({ name: 'server · coffre-secrets → controle-coupe', membres: [] }), 'server · coffre-s… → controle…');
  assert.equal(nomCourt({ name: 'tests · file-images-de…ment.test → files', membres: [] }), 'tests · file-ima… → files');
  assert.equal(nomCourt({ name: 'premier-dossier-long → dernier-dossier-long', membres: [] }), 'premier-doss… → dernier-doss…');
});

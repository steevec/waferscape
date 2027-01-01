// Noms des bâtiments proches (viewer/noms.js) : lesquels se montrent, où, et sans clignoter.
import assert from 'node:assert/strict';
import test from 'node:test';
import { NOMS_MAX, TAILLE, assezPres, choisirNoms, nomCourt, nommerHomonymes, nommerLots } from '../viewer/noms.js';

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

test('nom d’un fichier : coupé au milieu, extension gardée', () => {
  assert.equal(nomCourt({ name: 'invoice.php' }), 'invoice.php');
  const long = nomCourt({ name: 'customer-subscription-renewal-handler.php' });
  assert.equal([...long].length, 26);
  assert.match(long, /^customer-.*…\S*\.php$/);
  assert.equal(nomCourt({ id: 'e4' }), 'e4');
});

const lot = (dossier, bornes, plus = {}) => ({ id: 'g', kind: 'functions', module: 'racine', membres: [{}, {}], dossier, bornes, ...plus });
const court = (...a) => nommerLots([lot(...a)]).get('g');

test('lot : chaque borne finit sur un mot entier', () => {
  assert.equal(court('server', ['boucle-agent', 'cerveau-de-session']), 'server · boucle → cerveau');
  assert.equal(court('server', ['conversations', 'debat-chats-web']), 'server · conversations → debat');
  assert.equal(court('app', ['UserController', 'WidgetRepository']), 'app · User → Widget');
  assert.equal(court('server', ['a-la-sortie-du-programme', 'cerveau-de-session']), 'server · a-la-sortie → cerveau');
  assert.equal(court('', ['file', 'file-verification-interface-longue']), 'file → file-verification');
  const enorme = court('server', ['a'.repeat(40), 'b'.repeat(40)]);
  assert.ok([...enorme].length <= 34, enorme);
  assert.match(enorme, /^server · a+… → b+…$/);
});

test('lot : le début commun passe en tête, le dossier se tait quand le genre ou le secteur le dit', () => {
  assert.equal(court('tests', ['vocal-mcp-articles-cms.test', 'vocal-mcp-git-github.test'], { kind: 'test' }), 'vocal-mcp · articles → git');
  assert.equal(court('tests', ['test_boards', 'test_users'], { kind: 'test' }), 'boards → users');
  assert.equal(court('src/outils', ['kimi-video', 'telephone'], { module: 'outils' }), 'kimi-video → telephone');
  assert.equal(court('db', ['bd_entreprise_client', 'bd_entreprise_devis'], { kind: 'table' }), 'bd_entreprise · client → devis');
});

test('lot : jamais lu comme un seul fichier, jamais deux fois le même nom', () => {
  assert.match(court('refonte-ui', null), /^refonte-ui · 2 (?:files|fichiers)$/);
  assert.equal(court('db', null, { kind: 'table' }), 'db · 2 tables');
  const bornes = ['depot', 'file'];
  const noms = nommerLots([lot('file-audio', bornes, { id: 'a', module: 'file-audio' }), lot('file-ocr', bornes, { id: 'b', module: 'file-ocr' }), lot('file-ocr', bornes, { id: 'c', module: 'file-ocr' }), { id: 'seul', name: 'x.js' }]);
  assert.deepEqual([...noms], [['a', 'depot → file'], ['b', 'file-ocr · depot → file'], ['c', 'file-ocr · depot → file (2)']]);
});

const homonymes = (...chemins) => [...nommerHomonymes(chemins.map((path, id) => ({ id, name: path.split('/').pop(), path }))).values()];

test('homonymes : le plus court dossier qui les sépare, et rien pour un nom unique', () => {
  assert.deepEqual(homonymes('src/cycle/rendre.mjs', 'src/pluie/rendre.mjs', 'src/seul.mjs'), ['cycle/rendre.mjs', 'pluie/rendre.mjs']);
  assert.deepEqual(homonymes('a/vue/index.js', 'b/vue/index.js', 'b/api/index.js'), ['a/vue/index.js', 'b/vue/index.js', 'api/index.js']);
  assert.deepEqual(homonymes('index.js', 'src/index.js', 'lib/src/index.js'), ['./index.js', 'src/index.js', 'lib/src/index.js']);
});

test('homonymes : ni table, ni bâtiment regroupé, ni fichier sans chemin', () => {
  const e = (id, plus) => ({ id, name: 'users', path: `${id}/users`, ...plus });
  assert.equal(nommerHomonymes([e('a'), e('b', { kind: 'table' }), e('c', { membres: [{}, {}] }), e('d', { path: '' })]).size, 0);
});

test('homonymes : trop long, le dossier est coupé avant le nom et distingue encore', () => {
  const long = 'customer-subscription-renewal-handler.php', court = nomCourt({ name: long });
  for (const chemins of [
    [`billing-service-europe/${long}`, `catalog-service-europe/${long}`],
    [`service-europe-nord/${long}`, `service-europe-sud/${long}`],
    [`alpha/un/dossier/profond/${long}`, `beta/un/dossier/profond/${long}`],
  ]) {
    const noms = homonymes(...chemins);
    assert.equal(new Set(noms).size, 2, noms.join(' | '));
    for (const n of noms) { assert.ok([...n].length <= 34, n); assert.ok(n.endsWith('/' + court), n); }
  }
  // Même début, même fin : le numéro les sépare encore.
  assert.equal(new Set(homonymes(...['x', 'y'].map((m) => `service-${m}-europe/${long}`))).size, 2);
});

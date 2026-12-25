import assert from 'node:assert/strict';
import test from 'node:test';
import { ecrireEtat, lireEtat, repereDe, titreOnglet, trouver } from '../viewer/etat.js';
import { indexer } from '../viewer/recherche.js';

const entrees = indexer({ elements: [
  { id: 'e0', name: 'models.py', path: 'app/models.py', kind: 'model' },
  { id: 'e1', name: 'client', path: 'app/models.py', kind: 'table' },
  { id: 'e2', name: 'seul.js', path: 'src/seul.js', kind: 'script' },
  { id: 'groupe:1', name: 'lib · 2 fichiers', path: 'lib', kind: 'script', membres: [{ id: 'e3', name: 'a.js', path: 'lib/a.js' }, { id: 'e4', name: 'b.js', path: 'lib/b.js' }] },
  { id: 'e5', name: 'sans chemin', kind: 'table' },
] });
const vide = { choix: null, filtre: null, masques: [], camera: null };

test('aller-retour : accents, espaces et caractères réservés', () => {
  for (const chemin of ['src/été à la mer/#1 & co=50%+.js', 'a?b.js', '<b>x</b>.js', '日本/語.py']) {
    for (const filtre of [null, { type: 'couche', valeur: 'server' }, { type: 'genre', valeur: 'class' }, { type: 'module', valeur: chemin }, { type: 'langue', valeur: 'C#' }, { type: 'sans-lien', valeur: null }, { type: 'modifies', valeur: null }, { type: 'boucles', valeur: null }, { type: 'sans-test', valeur: null }, { type: 'liens', valeur: { chemin, nom: 'é&#', groupe: false } }]) {
      const etat = { choix: { chemin, nom: null, groupe: false }, filtre, masques: ['test', 'table'], camera: [1.25, -2, 0, 3, 4.5, -6.01] };
      const fragment = ecrireEtat(etat);
      assert.deepEqual(lireEtat('#' + fragment), etat);
      assert.equal(new URL('http://x/#' + fragment).hash, '#' + fragment);
    }
  }
});

test('titre de l’onglet : le bâtiment ouvert, le projet, puis Waferscape', () => {
  assert.equal(titreOnglet('kanboard'), 'kanboard · Waferscape');
  assert.equal(titreOnglet('kanboard', 'Task.php'), 'Task.php · kanboard · Waferscape');
});

test('rien à dire : fragment vide ; un chemin simple reste lisible', () => {
  assert.equal(ecrireEtat(vide), '');
  assert.equal(ecrireEtat({ choix: repereDe(entrees, 'e2'), camera: [1.234, 2, 3, 0, 0, 0] }), 'fichier=src/seul.js&camera=1.23,2,3,0,0,0');
});

test('genres masqués : liste lisible, sans vide ni doublon', () => {
  assert.equal(ecrireEtat({ masques: ['test', 'table'] }), 'masques=test,table');
  assert.equal(ecrireEtat({ masques: [] }), '');
  assert.deepEqual(lireEtat('#masques=test,,test,table').masques, ['test', 'table']);
  assert.deepEqual(lireEtat('#masques=').masques, []);
});

test('adresse corrompue ou étrangère : ignorée sans erreur', () => {
  for (const f of ['', '#', null, undefined, '#%', '#ancre', '#&&==', '#camera=1,2,3', '#camera=1,2,3,4,5,x', '#camera=1,,3,4,5,6', '#camera=1,2,3,4,5,Infinity']) assert.deepEqual(lireEtat(f), vide, String(f));
  assert.equal(trouver(entrees, lireEtat('#fichier=%E0%A4%A').choix), null);
  assert.equal(trouver(entrees, lireEtat('#fichier=').choix), null);
  assert.equal(trouver(entrees, null), null);
  assert.equal(repereDe(entrees, 'inconnu'), null);
});

test('chaque élément se retrouve par son repère, tables d’un même fichier comprises', () => {
  for (const id of ['e0', 'e1', 'e2', 'e3', 'e4', 'e5']) {
    const { choix } = lireEtat(ecrireEtat({ choix: repereDe(entrees, id) }));
    assert.equal(trouver(entrees, choix).id, id);
    assert.equal(choix.groupe, false);
  }
  assert.equal(trouver(entrees, { chemin: 'app/models.py', nom: null }).id, 'e0');
  assert.equal(trouver(entrees, { chemin: 'app/models.py', nom: 'disparue' }), null);
});

test('un bâtiment regroupé se distingue du fichier qu’il contient', () => {
  const { choix } = lireEtat(ecrireEtat({ choix: repereDe(entrees, 'groupe:1') }));
  assert.equal(choix.groupe, true);
  assert.equal(trouver(entrees, choix).batiment, 'groupe:1');
  // De même pour les liens isolés : ceux du bâtiment, ou ceux de son premier fichier.
  const isoles = (id) => lireEtat(ecrireEtat({ filtre: { type: 'liens', valeur: repereDe(entrees, id) } })).filtre;
  assert.deepEqual(isoles('groupe:1'), { type: 'liens', valeur: { chemin: 'lib/a.js', nom: null, groupe: true } });
  assert.deepEqual(isoles('e3'), { type: 'liens', valeur: { chemin: 'lib/a.js', nom: null, groupe: false } });
});

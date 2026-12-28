import assert from 'node:assert/strict';
import test from 'node:test';
import { dependants } from '../viewer/dependants.js';
import { appliquer, accorder } from '../viewer/filtre.js';
import { ecrireEtat, lireEtat } from '../viewer/etat.js';

const lien = (from, to, kind = 'import') => ({ from, to, kind });
const fichiers = (...ids) => ids.map((id) => ({ id, kind: 'class' }));
const filtre = { type: 'dependants', valeur: 'a' };

test('sens entrant, plus court chemin, retour différé, tests à part et source hors du compte', () => {
  const elements = [...fichiers('a', 'b', 'c', 'd', 'e', 'f'), { id: 't', kind: 'entry', role: { kind: 'test' } }, { id: 'x', kind: 'table' }];
  const links = [{ ...lien('a', 'b', 'include'), back: 'deferred', backKind: 'import' },
    lien('c', 'b', 'call'), lien('d', 'c'), lien('d', 'a', 'http'), lien('e', 'd', 'include'), lien('t', 'e', 'path'),
    lien('a', 'f'), lien('x', 'a', 'fk'), lien('f', 'a', 'sql'), lien('absent', 'a'), null];
  const model = { elements, links };
  const { distances, fichiers: n, tests, liens } = dependants(model, 'a');
  assert.deepEqual([...distances], [['a', 0], ['b', 1], ['d', 1], ['c', 2], ['e', 2], ['t', 3]]);
  assert.deepEqual([n, tests], [4, 1]);
  assert.deepEqual(liens, new Set(links.slice(0, 6)));
  assert.equal(dependants(model, 'absent').distances.size, 0);
  assert.equal(dependants(model, 't').distances.size, 1);
});

test('une longue chaîne cyclique dépasse trois étapes sans récursion', () => {
  const elements = Array.from({ length: 15000 }, (_, id) => ({ id }));
  const links = elements.map(({ id }) => lien((id + 1) % elements.length, id));
  const { distances, fichiers } = dependants({ elements, links }, 0);
  assert.equal(distances.get(14999), 14999);
  assert.equal(fichiers, 14999);
});

test('un lien interne prolonge le parcours, un voisin de bâtiment ne le prolonge pas', () => {
  const origine = {
    elements: fichiers('a', 'b', 'c', 'd', 'e'),
    links: [lien('b', 'a'), lien('c', 'b'), lien('e', 'd')],
    vers: new Map([['a', 'A'], ['b', 'A'], ['c', 'C'], ['d', 'C'], ['e', 'E']]),
  };
  const model = { origine, elements: fichiers('A', 'C', 'E'), links: [lien('C', 'A'), lien('E', 'C')] };
  const tri = appliquer(model, filtre, new Set(['test']));
  assert.equal(dependants(model, 'a').fichiers, 2);
  assert.deepEqual(model.elements.filter(tri.allume).map((e) => e.id), ['A', 'C']);
  assert.deepEqual(model.elements.filter(tri.indirect).map((e) => e.id), ['C']);
  assert.deepEqual(model.links.filter(tri.garde), [model.links[0]]);
  assert.deepEqual(accorder(model, filtre, new Set(['class', 'test'])), new Set(['test']));
});

test('le filtre partage le chemin du fichier, indépendamment de la fiche ouverte', () => {
  const f = { type: 'dependants', valeur: { chemin: 'src/écran.js', nom: null, groupe: false } };
  assert.deepEqual(lireEtat(ecrireEtat({ filtre: f })).filtre, f);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { appliquer, memeFiltre } from '../viewer/filtre.js';

const el = (id, kind, module, layer = 'server') => ({ id, kind, module, layer });
const model = {
  elements: [el('coeur', 'entry', '*', 'interface'), el('a', 'class', 'ventes'), el('b', 'routes', 'ventes'), el('c', 'class', 'stock'), el('t', 'table', 'stock', 'database')],
  links: [{ from: 'coeur', to: 'b' }, { from: 'b', to: 'a' }, { from: 'a', to: 't' }, { from: 'c', to: 't' }],
};
const vus = (filtre) => { const f = appliquer(model, filtre); return [model.elements.filter(f.allume).map((e) => e.id).join(), model.links.filter(f.garde).map((l) => l.from + l.to).join()]; };

test('sans filtre, rien à éteindre', () => assert.equal(appliquer(model, null), null));

test('genre : ses bâtiments et le cœur, tous les bus', () => {
  assert.deepEqual(vus({ type: 'genre', valeur: 'class' }), ['coeur,a,c', 'coeurb,ba,at,ct']);
});

test('module : ses bâtiments et le cœur, les bus qui le touchent', () => {
  assert.deepEqual(vus({ type: 'module', valeur: 'ventes' }), ['coeur,a,b', 'coeurb,ba,at']);
});

test('liens : voisins directs dans les deux sens, sans les voisins des voisins', () => {
  assert.deepEqual(vus({ type: 'liens', valeur: 'a' }), ['a,b,t', 'ba,at']);
  assert.deepEqual(vus({ type: 'liens', valeur: 'b' }), ['coeur,a,b', 'coeurb,ba']);
});

test('un même filtre se reconnaît, un module et un genre de même nom restent distincts', () => {
  assert.ok(memeFiltre({ type: 'module', valeur: 'x' }, { type: 'module', valeur: 'x' }));
  assert.ok(!memeFiltre({ type: 'module', valeur: 'x' }, { type: 'genre', valeur: 'x' }));
  assert.ok(!memeFiltre(null, { type: 'genre', valeur: 'x' }));
});

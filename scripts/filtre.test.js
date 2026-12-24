import assert from 'node:assert/strict';
import test from 'node:test';
import { appliquer, memeFiltre, sansLien } from '../viewer/filtre.js';
import { regrouper } from '../viewer/regroupement.js';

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

test('liens d’un fichier regroupé : son bâtiment et ses seuls bus, pas ceux de ses voisins de bâtiment', () => {
  const m = regrouper({ elements: [el('a1', 'class', 'm'), el('a2', 'class', 'm'), el('a3', 'class', 'm'), el('b', 'routes', 'm'), el('c', 'model', 'm')],
    links: [{ from: 'a1', to: 'b', kind: 'call' }, { from: 'a2', to: 'c', kind: 'call' }, { from: 'a2', to: 'b', kind: 'import' }, { from: 'a1', to: 'a3', kind: 'call' }] }, { seuil: 1, batimentsMax: 3 });
  const vusDans = (valeur) => { const f = appliquer(m, { type: 'liens', valeur }); return [m.elements.filter(f.allume).map((e) => e.id).join(), m.links.filter(f.garde).map((l) => l.to + ':' + l.kind).join()]; };
  assert.deepEqual(vusDans('groupe:1'), ['groupe:1,b,c', 'b:call,c:call,b:import']);
  assert.deepEqual(vusDans('a1'), ['groupe:1,b', 'b:call']);
  // Un lien interne n'a pas de bus : seul le bâtiment reste.
  assert.deepEqual(vusDans('a3'), ['groupe:1', '']);
  assert.deepEqual(vusDans('c'), ['groupe:1,c', 'c:call']);
});

test('sans lien : ni entrant ni sortant ; le cœur relié s’éteint, aucun bus ne reste', () => {
  const m = { elements: [...model.elements, el('seul', 'class', 'stock'), el('bouclé', 'table', 'stock'), el('pendant', 'class', 'stock')],
    links: [...model.links, { from: 'bouclé', to: 'bouclé' }, { from: 'pendant', to: 'disparu' }] };
  assert.deepEqual([...sansLien(m)], ['seul', 'bouclé', 'pendant']);
  const f = appliquer(m, { type: 'sans-lien', valeur: null });
  assert.deepEqual(m.elements.filter(f.allume).map((e) => e.id), ['seul', 'bouclé', 'pendant']);
  assert.equal(m.links.some(f.garde), false);
  assert.equal(sansLien(model).size, 0);
  assert.equal(sansLien({}).size, 0);
});

test('sans lien : un lien non dessiné, faute de place sous le plafond, reste un lien', () => {
  assert.equal(sansLien({ ...model, maxLinks: 0 }).size, 0);
});

test('sans lien, projet regroupé : fichiers comptés, bâtiment allumé dès qu’il en contient un, lien interne compris', () => {
  const m = regrouper({ elements: [el('a1', 'class', 'm'), el('a2', 'class', 'm'), el('a3', 'class', 'm'), el('b1', 'routes', 'm'), el('b2', 'routes', 'm'), el('c', 'model', 'm')],
    links: [{ from: 'a1', to: 'a2', kind: 'call' }, { from: 'b1', to: 'b2', kind: 'import' }] }, { seuil: 1, batimentsMax: 3 });
  assert.deepEqual([...sansLien(m)], ['a3', 'c']);
  const allumes = m.elements.filter(appliquer(m, { type: 'sans-lien', valeur: null }).allume);
  assert.deepEqual(allumes.map((e) => e.membres?.map((x) => x.id).join() ?? e.id), ['a1,a2,a3', 'c']);
});

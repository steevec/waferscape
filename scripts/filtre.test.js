import assert from 'node:assert/strict';
import test from 'node:test';
import { accorder, appliquer, memeFiltre, modifies, sansLien } from '../viewer/filtre.js';
import { regrouper } from '../viewer/regroupement.js';

const el = (id, kind, module, layer = 'server') => ({ id, kind, module, layer });
const model = {
  elements: [el('coeur', 'entry', '*', 'interface'), el('a', 'class', 'ventes'), el('b', 'routes', 'ventes'), el('c', 'class', 'stock'), el('t', 'table', 'stock', 'database')],
  links: [{ from: 'coeur', to: 'b' }, { from: 'b', to: 'a' }, { from: 'a', to: 't' }, { from: 'c', to: 't' }],
};
const vus = (filtre) => { const f = appliquer(model, filtre); return [model.elements.filter(f.allume).map((e) => e.id).join(), model.links.filter(f.garde).map((l) => l.from + l.to).join()]; };

test('sans filtre, rien à éteindre', () => assert.equal(appliquer(model, null), null));

test('genre : ses bâtiments et le cœur, les bus qui le touchent', () => {
  assert.deepEqual(vus({ type: 'genre', valeur: 'class' }), ['coeur,a,c', 'ba,at,ct']);
});

test('genre et module : plusieurs pages, seul le cœur reste allumé comme repère', () => {
  const m = { elements: [...model.elements, el('p', 'page', 'ventes', 'interface'), el('q', 'page', 'stock', 'interface')],
    links: [...model.links, { from: 'p', to: 'b' }, { from: 'q', to: 'c' }] };
  const vusDans = (type, valeur) => vusSans([], { type, valeur }, m);
  assert.deepEqual(vusDans('genre', 'class'), ['coeur,a,c', 'ba,at,ct,qc']);
  // Le lien de p vers b, éteints tous les deux, ne reste pas dessiné seul.
  assert.deepEqual(vusDans('genre', 'table'), ['coeur,t', 'at,ct']);
  assert.deepEqual(vusDans('genre', 'page'), ['coeur,p,q', 'pb,qc']);
  assert.deepEqual(vusDans('module', 'ventes'), ['coeur,a,b,p', 'coeurb,ba,at,pb']);
  assert.deepEqual(vusDans('module', 'stock'), ['coeur,c,t,q', 'at,ct,qc']);
});

test('couche : son anneau et le cœur, les bus qui la touchent ; les pages hors du cœur s’éteignent', () => {
  assert.deepEqual(vus({ type: 'couche', valeur: 'database' }), ['coeur,t', 'at,ct']);
  const m = { ...model, elements: [...model.elements, el('p', 'page', 'ventes', 'interface')] };
  const allumes = (valeur) => m.elements.filter(appliquer(m, { type: 'couche', valeur }).allume).map((e) => e.id).join();
  assert.equal(allumes('server'), 'coeur,a,b,c');
  assert.equal(allumes('interface'), 'coeur,p');
  // Les bâtiments portent une copie de l'élément (layout.js) : le cœur se reconnaît à son identifiant.
  assert.equal(appliquer(m, { type: 'couche', valeur: 'server' }).allume({ ...m.elements[0] }), true);
  assert.deepEqual([...accorder(m, { type: 'couche', valeur: 'database' }, new Set(['table', 'class']))], ['class']);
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

const vusSans = (masques, filtre = null, m = model) => { const f = appliquer(m, filtre, new Set(masques)); return [m.elements.filter(f.allume).map((e) => e.id).join(), m.links.filter(f.garde).map((l) => l.from + l.to).join()]; };

test('genres masqués : leurs bâtiments et tous les bus qui les touchent s’éteignent, le reste ne change pas', () => {
  assert.equal(appliquer(model, null, new Set()), null);
  assert.deepEqual(vusSans(['class']), ['coeur,b,t', 'coeurb']);
  assert.deepEqual(vusSans(['class', 'table']), ['coeur,b', 'coeurb']);
  // Le cœur reste, même si son genre est masqué ; une autre page de sa couche, non.
  assert.deepEqual(vusSans(['page'], null, { elements: [el('p', 'page', '*', 'interface'), el('q', 'page', 'x', 'interface'), el('a', 'class', 'x')], links: [{ from: 'p', to: 'a' }, { from: 'q', to: 'a' }] }), ['p,a', 'pa']);
});

test('genres masqués et filtre se combinent', () => {
  assert.deepEqual(vusSans(['table'], { type: 'module', valeur: 'stock' }), ['coeur,c', '']);
  assert.deepEqual(vusSans(['table'], { type: 'liens', valeur: 'a' }), ['a,b', 'ba']);
});

test('isoler ce qui est masqué le réaffiche, sans toucher aux autres genres masqués', () => {
  const masques = new Set(['class', 'table']), apres = (filtre) => [...accorder(model, filtre, masques)];
  assert.deepEqual(apres({ type: 'genre', valeur: 'class' }), ['table']);
  assert.deepEqual(apres({ type: 'module', valeur: 'stock' }), []);
  assert.deepEqual(apres({ type: 'liens', valeur: 'a' }), ['table']);
  // Des pages présentes dans la ville ne changent rien : elles ne sont pas du genre isolé.
  const pages = { ...model, elements: [...model.elements, el('q', 'page', 'ventes', 'interface')] };
  assert.deepEqual([...accorder(pages, { type: 'genre', valeur: 'class' }, masques)], ['table']);
  // Il reste quelque chose à voir, ou pas de filtre : rien ne change.
  for (const filtre of [null, { type: 'genre', valeur: 'routes' }, { type: 'module', valeur: 'ventes' }, { type: 'liens', valeur: 'b' }]) assert.equal(accorder(model, filtre, masques), masques);
});

test('genres masqués, projet regroupé : le bâtiment entier s’éteint, et revient quand on isole un de ses fichiers', () => {
  const m = regrouper({ elements: [el('a1', 'test', 'm'), el('a2', 'test', 'm'), el('a3', 'test', 'm'), el('b', 'routes', 'm'), el('c', 'model', 'm')],
    links: [{ from: 'a1', to: 'b', kind: 'call' }, { from: 'b', to: 'c', kind: 'call' }] }, { seuil: 1, batimentsMax: 3 });
  assert.deepEqual(vusSans(['test'], null, m), ['b,c', 'bc']);
  assert.deepEqual([...accorder(m, { type: 'liens', valeur: 'a1' }, new Set(['test']))], []);
});

test('modifiés : leurs seuls bâtiments, sans bus ni cœur ; regroupé, celui qui contient un fichier modifié', () => {
  const filtre = { type: 'modifies', valeur: null }, touche = (e) => ({ ...e, modified: true });
  assert.equal(modifies(model).size, 0);
  assert.equal(modifies({}).size, 0);
  const m = { ...model, elements: model.elements.map((e) => (e.id === 'b' ? touche(e) : e)) };
  const f = appliquer(m, filtre);
  assert.deepEqual(m.elements.filter(f.allume).map((e) => e.id), ['b']);
  assert.equal(m.links.some(f.garde), false);
  assert.deepEqual([...accorder(m, filtre, new Set(['routes', 'class']))], ['class'], 'un genre masqué qui cachait tout se réaffiche');
  const g = regrouper({ elements: [el('a1', 'class', 'm'), touche(el('a2', 'class', 'm')), el('a3', 'class', 'm'), el('b1', 'routes', 'm'), el('b2', 'routes', 'm'), el('c', 'model', 'm')], links: [] }, { seuil: 1, batimentsMax: 3 });
  assert.deepEqual([...modifies(g)], ['a2']);
  assert.deepEqual(g.elements.filter(appliquer(g, filtre).allume).map((e) => e.membres?.map((x) => x.id).join() ?? e.id), ['a1,a2,a3']);
});

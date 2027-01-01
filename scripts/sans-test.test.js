import assert from 'node:assert/strict';
import test from 'node:test';
import { generateDemo } from '../demo/generate-demo.js';
import { appliquer } from '../viewer/filtre.js';
import { regrouper } from '../viewer/regroupement.js';
import { sansTest } from '../viewer/sans-test.js';

// « ta ab » : t importe a, a importe b. L'élément « t » est un test, les autres du code.
const liens = (texte, kind = 'import') => texte.split(' ').filter(Boolean).map(([from, to]) => ({ from, to, kind }));
const element = (id) => ({ id, path: `src/${id}.js`, kind: id === 't' ? 'test' : 'class', module: 'm', layer: 'server' });
const ville = (ids, links, autres = []) => ({ elements: [...[...ids].map(element), ...autres], links });
const seuls = (m) => [...sansTest(m)].join('');

test('un fichier atteint par une chaîne d’imports partant d’un test ne compte pas', () => {
  assert.equal(seuls(ville('tabcd', liens('ta ab ca'))), 'cd', 'importer un fichier testé ne suffit pas');
  assert.equal(seuls(ville('tab', liens('ta ab ba'))), '', 'une boucle se parcourt une fois');
});

test('import, inclusion, appel et chemin comptent, différés compris ; pas les requêtes', () => {
  for (const kind of ['import', 'include', 'call', 'path']) assert.equal(seuls(ville('tab', [...liens('ta'), ...liens('ab', kind)])), '', kind);
  for (const kind of ['http', 'sql', 'fk']) assert.equal(seuls(ville('tab', [...liens('ta'), ...liens('ab', kind)])), 'b', kind);
  assert.equal(seuls(ville('ta', [{ from: 't', to: 'a', kind: 'import', deferred: true }])), '');
});

test('le retour d’un lien compte : deux fichiers qui s’importent n’en ont qu’un', () => {
  const [ba] = liens('ba');
  assert.equal(seuls(ville('tab', [...liens('ta'), ba])), 'b');
  assert.equal(seuls(ville('tab', [...liens('ta'), { ...ba, back: 'load' }])), '');
});

test('rien sans test, ni quand les tests n’atteignent aucun code', () => {
  assert.equal(seuls(ville('ab', liens('ab'))), '');
  assert.equal(seuls(ville('tab', liens('ab'))), '');
  assert.equal(seuls(ville('tab', [])), '');
  assert.equal(sansTest({}).size, 0);
  assert.equal(seuls({ elements: [null, ...ville('tab', []).elements], links: [null, ...liens('ta az')] }), 'b');
});

test('démo : chaque test appelle du code de son module et laisse les routes hors de portée', () => {
  for (const seed of [0, 1, 7, 42]) {
    const m = generateDemo({ seed });
    const nonTestes = sansTest(m);
    const tests = m.elements.filter((e) => e.kind === 'test');
    if (seed === 7) assert.equal(tests.length, 8);
    else assert.ok(tests.length > 0);
    for (const t of tests) {
      const appel = m.links.find((l) => l.from === t.id && l.kind === 'call');
      assert.ok(appel, t.name);
      const cible = m.elements.find((e) => e.id === appel.to);
      assert.equal(cible.module, t.module);
      assert.ok(['class', 'functions'].includes(cible.kind));
      assert.ok(!nonTestes.has(cible.id));
      if (seed === 7 && t.name === 'cart.test.php') assert.equal(cible.name, 'CartService1.php');
    }
    assert.ok(m.elements.some((e) => e.kind === 'routes' && nonTestes.has(e.id)));
  }
});

test('styles, interface et base de données à part ; un script d’écran du front et un serveur au cœur comptent', () => {
  const autres = [
    { id: 's', kind: 'style', layer: 'front' }, { id: 'p', kind: 'page', layer: 'front' }, { id: 'i', kind: 'component', layer: 'interface' },
    { id: 'q', kind: 'model', layer: 'database' }, { id: 'd', kind: 'table', layer: 'database' },
    { id: 'r', kind: 'entry', layer: 'interface', role: { kind: 'routes', layer: 'server' } },
  ];
  assert.equal(seuls(ville('ta', liens('ta'), autres)), 'pr');
});

test('gros projet : lu de fichier à fichier, et le filtre éclaire le bâtiment qui en contient', () => {
  const m = ville('tabc', liens('ta'));
  const g = regrouper(m, { seuil: 1, batimentsMax: 3 });
  assert.ok(g.elements.some((e) => e.membres), 'projet regroupé');
  assert.equal(seuls(g), 'bc');
  const choix = appliquer(g, { type: 'sans-test', valeur: null });
  for (const e of g.elements) assert.equal(choix.allume(e), (e.membres ?? [e]).some((x) => 'bc'.includes(x.id)), e.id);
  assert.ok(g.links.every((l) => !choix.garde(l)), 'aucun bus');
});

test('une chaîne de 50 000 fichiers', () => {
  const n = 50000, elements = Array.from({ length: n }, (_, id) => ({ id, kind: id ? 'class' : 'test', layer: 'server' }));
  const links = elements.slice(1).map(({ id }) => ({ from: id - 1, to: id, kind: 'import' }));
  assert.equal(sansTest({ elements, links }).size, 0);
  assert.equal(sansTest({ elements, links: links.slice(0, -1) }).size, 1);
});

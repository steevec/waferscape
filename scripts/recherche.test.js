import assert from 'node:assert/strict';
import test from 'node:test';
import { generateDemo } from '../demo/generate-demo.js';
import { regrouper } from '../viewer/regroupement.js';
import { chercher, indexer, normaliser } from '../viewer/recherche.js';

const el = (id, name, extra = {}) => ({ id, name, path: 'src/' + name, kind: 'class', layer: 'server', module: 'core', ...extra });
const noms = (r) => r.resultats.map((x) => x.nom);

test('normaliser : casse, accents et barres obliques inverses', () => {
  assert.equal(normaliser('Événement\\Clé.PHP'), 'evenement/cle.php');
  assert.equal(normaliser(null), '');
});

test('une requête vide ou blanche ne donne rien', () => {
  const idx = indexer({ elements: [el('a', 'a.php')] });
  assert.deepEqual(chercher(idx, ''), { resultats: [], total: 0 });
  assert.deepEqual(chercher(idx, '   '), { resultats: [], total: 0 });
});

test('insensible à la casse et aux accents, dans les deux sens', () => {
  const idx = indexer({ elements: [el('a', 'Facturé.php'), el('b', 'facture_ligne.php')] });
  assert.deepEqual(noms(chercher(idx, 'FACTURE')), ['Facturé.php', 'facture_ligne.php']);
  assert.deepEqual(noms(chercher(idx, 'facturé')), ['Facturé.php', 'facture_ligne.php']);
});

test('identique, puis préfixe, puis début de mot, puis milieu, puis chemin seul', () => {
  const idx = indexer({ elements: [
    el('m', 'Commande.php', { path: 'src/user/Commande.php' }),
    el('c', 'superuser.php'),
    el('w', 'admin_user.php'),
    el('p', 'UserService.php'),
    el('x', 'user'),
  ] });
  assert.deepEqual(noms(chercher(idx, 'user')), ['user', 'UserService.php', 'admin_user.php', 'superuser.php', 'Commande.php']);
});

test('à rang égal : le nom le plus court, puis l’ordre alphabétique, puis le chemin', () => {
  const idx = indexer({ elements: [el('1', 'index.php', { path: 'b/index.php' }), el('2', 'indexer.php'), el('3', 'index.php', { path: 'a/index.php' }), el('4', 'indexa.php')] });
  assert.deepEqual(chercher(idx, 'ind').resultats.map((x) => x.id), ['3', '1', '4', '2']);
});

test('le chemin se cherche aussi, barre oblique comprise', () => {
  const idx = indexer({ elements: [el('a', 'base.py', { path: 'django\\views\\generic\\base.py' }), el('b', 'base.py', { path: 'django/db/base.py' })] });
  assert.deepEqual(chercher(idx, 'views/generic').resultats.map((x) => x.id), ['a']);
});

test('plusieurs mots : chacun doit se trouver dans le nom ou le chemin', () => {
  const idx = indexer({ elements: [el('a', 'csrf.py', { path: 'django/views/csrf.py' }), el('b', 'csrf.py', { path: 'django/middleware/csrf.py' })] });
  assert.deepEqual(chercher(idx, 'views csrf').resultats.map((x) => x.id), ['a']);
  assert.equal(chercher(idx, 'views  absent').total, 0);
});

test('une table se trouve par son nom, avec son genre', () => {
  const m = generateDemo();
  const table = m.elements.find((e) => e.kind === 'table');
  const r = chercher(indexer(m), table.name);
  assert.equal(r.resultats[0].id, table.id);
  assert.equal(r.resultats[0].genre, 'table');
  assert.equal(r.resultats[0].batiment, table.id);
});

test('au plus 20 résultats, le total dit combien correspondent', () => {
  const elements = Array.from({ length: 57 }, (_, i) => el('e' + i, `page${i}.php`));
  const r = chercher(indexer({ elements }), 'page');
  assert.equal(r.resultats.length, 20);
  assert.equal(r.total, 57);
  assert.equal(chercher(indexer({ elements }), 'page', 5).resultats.length, 5);
});

test('un fichier d’un bâtiment regroupé se trouve et mène à son bâtiment', () => {
  const elements = [{ id: 'coeur', name: 'index.php', kind: 'entry', layer: 'interface', module: '*' }];
  for (let i = 0; i < 500; i++) elements.push(el('f' + i, `fichier${i}.php`, { path: `app/m${i % 3}/fichier${i}.php`, module: 'm' + (i % 3) }));
  elements.push(el('rare', 'Introuvable.php', { path: 'app/m1/Introuvable.php', module: 'm1' }));
  const m = regrouper({ elements, links: [] });
  assert.ok(m.regroupement, 'le modèle doit être regroupé');
  const idx = indexer(m);
  assert.equal(idx.length, elements.length, 'chaque fichier est une entrée, aucun bâtiment regroupé');
  const [r] = chercher(idx, 'introuvable').resultats;
  assert.equal(r.id, 'rare');
  const bati = m.elements.find((b) => b.id === r.batiment);
  assert.ok(bati.membres.some((x) => x.id === 'rare'));
  assert.equal(r.dans, bati.name);
  assert.equal(r.module, 'm1');
});

test('un serveur placé au cœur se trouve sous son vrai genre', () => {
  const coeur = { id: 'e0', name: 'server.js', kind: 'entry', layer: 'interface', role: { layer: 'server', kind: 'routes' }, module: 'racine' };
  assert.equal(chercher(indexer({ elements: [coeur] }), 'server').resultats[0].genre, 'routes');
});

test('une entrée qui n’est pas un élément est ignorée', () => {
  assert.equal(indexer({ elements: [null, 3, 'x', el('a', 'a.php')] }).length, 1);
  assert.deepEqual(indexer({}), []);
});

test('un fichier se trouve par une adresse qu’il sert, et le résultat la dit', () => {
  const idx = indexer({ elements: [
    el('m', 'serveur.js', { routes: ['/api/model/export', '/API/Modèle', '/api/model'] }),
    el('p', 'model.js', { path: 'src/api/model.js' }),
    el('s', 'autre.js', { routes: ['/api/model/export/csv', null, 3] }),
    el('n', 'model-routes.js', { routes: ['/api/model/x'] }),
  ] });
  const lus = (q) => chercher(idx, q).resultats.map((x) => x.id + (x.adresse ? ' ' + x.adresse : ''));
  assert.deepEqual(lus('/api/model'), ['m /api/model', 'n /api/model/x', 's /api/model/export/csv', 'p'], 'identique, début, puis le chemin');
  assert.deepEqual(lus('/model'), ['m /api/model', 'n /api/model/x', 's /api/model/export/csv', 'p']);
  assert.deepEqual(lus('api/model'), ['p', 'm /api/model', 'n /api/model/x', 's /api/model/export/csv'], 'sans barre en tête, le chemin d’abord');
  assert.deepEqual(lus('model'), ['p', 'n', 'm /api/model', 's /api/model/export/csv'], 'trouvé par son nom : pas d’adresse');
  assert.deepEqual(lus('/api/modele'), ['m /API/Modèle']);
  assert.deepEqual(lus('/absent'), []);
});

test('l’adresse d’un fichier d’un bâtiment regroupé mène à ce fichier', () => {
  const elements = Array.from({ length: 500 }, (_, i) => el('f' + i, `fichier${i}.php`, { path: `app/m${i % 3}/fichier${i}.php`, module: 'm' + (i % 3) }));
  elements[7].routes = ['/panier/{id}'];
  const m = regrouper({ elements, links: [] }), [r] = chercher(indexer(m), '/panier').resultats;
  assert.equal(r.id, 'f7');
  assert.equal(r.adresse, '/panier/{id}');
  assert.ok(m.elements.find((b) => b.id === r.batiment).membres.some((x) => x.id === 'f7'));
});

test('chaque fichier de la démonstration a un chemin unique qui se termine par son nom et mène à sa fiche', () => {
  for (const seed of [0, 1, 7, 20]) {
    const m = generateDemo({ seed });
    const fichiers = m.elements.filter((e) => e.kind !== 'table');
    assert.equal(new Set(fichiers.map((e) => e.path)).size, fichiers.length);
    const idx = indexer(m);
    for (const e of fichiers) {
      assert.equal(e.path.split('/').at(-1), e.name, e.path);
      assert.equal(chercher(idx, e.path).resultats[0]?.id, e.id, e.path);
    }
  }
});

test('les dépôts de la démonstration se distinguent par les tables interrogées', () => {
  for (const seed of [0, 1, 7, 20]) {
    const m = generateDemo({ seed });
    const depots = m.elements.filter((e) => e.kind === 'model');
    assert.deepEqual(generateDemo({ seed }).elements.filter((e) => e.kind === 'model'), depots);
    assert.equal(new Set(depots.map((e) => e.name)).size, depots.length);
    const idx = indexer(m);
    for (const d of depots) {
      const tables = m.links.filter((l) => l.from === d.id && l.kind === 'sql')
        .map((l) => m.elements.find((e) => e.id === l.to).name);
      const role = d.name.match(/^([A-Za-z]+)\d*Repository\.php$/)?.[1];
      assert.ok(role, d.name);
      if (tables.length) {
        const table = role.replace(/[A-Z]/g, '_$&').slice(1).toLowerCase();
        assert.ok(tables.includes(table), d.name);
      } else {
        assert.equal(role, d.module[0].toUpperCase() + d.module.slice(1) + 'NoTable');
      }
      assert.equal(chercher(idx, d.name).resultats[0].id, d.id);
    }
    if (seed === 7) {
      const catalogue = noms(chercher(idx, 'catalog repository'));
      assert.equal(catalogue.length, 5);
      for (const nom of catalogue) assert.match(nom, /^Catalog[A-Z][a-z]+Repository\.php$/);
    }
  }
});

test('les tables de la démonstration ont des noms uniques, stables et recherchables sans numéro', () => {
  // Ces graines couvrent le nombre maximal de tables de chaque module.
  for (const seed of [0, 1, 3, 7, 10, 15, 20]) {
    const m = generateDemo({ seed });
    const tables = m.elements.filter((e) => e.kind === 'table');
    assert.deepEqual(generateDemo({ seed }).elements.filter((e) => e.kind === 'table'), tables);
    assert.equal(new Set(tables.map((e) => e.name)).size, tables.length);
    const idx = indexer(m);
    for (const e of tables) {
      assert.match(e.name, new RegExp(`^${e.module}_[a-z]+$`));
      assert.notEqual(e.name, `${e.module}_undefined`);
      assert.equal(chercher(idx, e.name).resultats[0].id, e.id);
    }
  }
});

test('la démonstration porte autant d’adresses que ses fichiers de routes en comptent', () => {
  const m = generateDemo(), routes = m.elements.filter((e) => e.kind === 'routes');
  for (const e of routes) assert.equal(e.routes.length, e.features.routes);
  assert.equal(chercher(indexer(m), '/api/cart').resultats[0].nom, 'CartRoutes.php');
});

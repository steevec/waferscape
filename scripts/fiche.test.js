import './francais.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { generateDemo } from '../demo/generate-demo.js';
import { COUCHES, NOMS, NOMS_LIEN, lignesDe, liensDe, membresDe, traitsDe } from '../viewer/fiche.js';

const element = (m, nom) => m.elements.find((e) => e.name === nom);

test('la démo couvre les dix genres et les cinq couches', () => {
  const m = generateDemo();
  for (const e of m.elements) {
    assert.ok(NOMS[e.kind], `genre sans nom : ${e.kind}`);
    assert.ok(COUCHES[e.layer], `couche sans nom : ${e.layer}`);
  }
  for (const l of m.links) assert.equal(NOMS_LIEN[l.kind].length, 2, `lien sans nom : ${l.kind}`);
});

test('chaque lien de la démo est compté une fois à chaque bout', () => {
  const m = generateDemo();
  const attends = new Map(m.elements.map((e) => [e.id, { entrants: 0, sortants: 0 }]));
  for (const l of m.links) { attends.get(l.from).sortants++; attends.get(l.to).entrants++; }
  for (const e of m.elements) {
    const { entrants, sortants } = liensDe(m, e.id);
    assert.equal(entrants.reduce((n, g) => n + g.n, 0), attends.get(e.id).entrants, `entrants de ${e.name}`);
    assert.equal(sortants.reduce((n, g) => n + g.n, 0), attends.get(e.id).sortants, `sortants de ${e.name}`);
    for (const g of [...entrants, ...sortants]) assert.notEqual(g.autre, e.id);
  }
  // Le cœur n'est lié qu'à l'entrée : rien ne sort d'un bâtiment vers l'interface.
  assert.equal(liensDe(m, element(m, 'index.html').id).entrants.length, 0);
});

test('deux liens identiques entre deux mêmes éléments ne font qu’une ligne, comptée', () => {
  const m = { elements: [{ id: 'a', name: 'a.php' }, { id: 'b', name: 'b.php' }], links: [
    { from: 'a', to: 'b', kind: 'call' }, { from: 'a', to: 'b', kind: 'call' }, { from: 'a', to: 'b', kind: 'sql' }, { from: 'a', to: 'b', kind: 'call' },
  ] };
  assert.deepEqual(liensDe(m, 'a'), { sortants: [{ sens: 'sortant', kind: 'call', autre: 'b', n: 3 }, { sens: 'sortant', kind: 'sql', autre: 'b', n: 1 }], entrants: [] });
  assert.deepEqual(liensDe(m, 'b').entrants.map((g) => [g.autre, g.kind, g.n]), [['a', 'call', 3], ['a', 'sql', 1]]);
});

test('un lien vers un élément absent du modèle est ignoré', () => {
  const m = { elements: [{ id: 'a', name: 'a.php' }], links: [{ from: 'a', to: 'fantome', kind: 'import' }, { from: 'zombie', to: 'a', kind: 'import' }] };
  assert.deepEqual(liensDe(m, 'a'), { sortants: [], entrants: [] });
  assert.deepEqual(liensDe({ elements: [] }, 'a'), { sortants: [], entrants: [] });
});

test('les liens sont triés par nom de l’autre bout, puis par genre', () => {
  const m = { elements: ['zeta', 'beta', 'alpha'].map((id) => ({ id, name: id + '.js' })), links: [
    { from: 'x', to: 'zeta', kind: 'import' }, { from: 'x', to: 'beta', kind: 'call' }, { from: 'x', to: 'beta', kind: 'http' }, { from: 'x', to: 'alpha', kind: 'import' },
  ] };
  assert.deepEqual(liensDe(m, 'x').sortants.map((g) => `${g.autre}:${g.kind}`), ['alpha:import', 'beta:call', 'beta:http', 'zeta:import']);
});

test('les lignes de description suivent l’élément, table ou fichier', () => {
  const fichier = { id: 'e1', name: 'a.php', kind: 'routes', layer: 'server', module: 'catalog', lines: 120, complexity: 0.456 };
  assert.deepEqual(lignesDe(fichier), [['Couche', 'Serveur'], ['Genre', 'Routes / API'], ['Module', 'catalog'], ['Lignes', '120'], ['Complexité', '46 %']]);
  assert.deepEqual(lignesDe({ kind: 'table', layer: 'database', module: 'catalog', lines: 12, complexity: 0.375 }), [['Couche', 'Base de données'], ['Genre', 'Table de base'], ['Module', 'catalog'], ['Colonnes', '12'], ['Complexité', '38 %']]);
  // Le cœur n'a pas de module ; un élément incomplet ne montre pas « undefined ».
  assert.deepEqual(lignesDe({ kind: 'entry', layer: 'interface', module: '*' }), [['Couche', 'Interface'], ['Genre', 'Interface (cœur)']]);
  // Un serveur placé au cœur se lit comme un serveur, avec la mention de sa place.
  assert.deepEqual(lignesDe({ kind: 'entry', layer: 'interface', role: { layer: 'server', kind: 'routes' }, module: 'app' }), [['Couche', 'Serveur'], ['Genre', 'Routes / API (au cœur de la ville)'], ['Module', 'app']]);
  // Un genre et une couche hors du modèle (projet réglé par .waferscape.json) se lisent tels quels.
  assert.deepEqual(lignesDe({ kind: 'shader', layer: 'gpu' }), [['Couche', 'gpu'], ['Genre', 'shader']]);
});

test('les traits se lisent en français, les clés inconnues et les valeurs nulles ne s’affichent pas', () => {
  const e = { kind: 'class', features: { methods: 12000, sql: 0, externalCalls: 3, colonnesBizarres: 4, dom: undefined } };
  // Séparateur des milliers de la locale française : une espace fine insécable (U+202F).
  const attendus = ['12' + String.fromCharCode(0x202F) + '000 méthodes', '3 appels externes'];
  assert.deepEqual(traitsDe(e), attendus);
  assert.deepEqual(traitsDe({ kind: 'page' }), []);
  // Accord : un seul trait se dit au singulier.
  assert.deepEqual(traitsDe({ kind: 'page', features: { scripts: 1, fetch: 1, foreignKeys: 1, events: 2 } }), ['1 script', '1 appel réseau', '1 clé étrangère', '2 événements']);
  assert.deepEqual(membresDe({ kind: 'page', membres: [{ id: 'a', lines: 1 }, { id: 'b', lines: 2 }] }).liste.map((m) => m.detail), ['1 ligne', '2 lignes']);
});

test('le fichier cherché ressort dans le contenu, même au-delà des fichiers listés', () => {
  const e = { kind: 'file', module: 'app', membres: Array.from({ length: 5 }, (_, i) => ({ id: 'f' + i, name: 'f' + i + '.php', path: 'app/f' + i + '.php', lines: 10, module: 'app' })) };
  const sans = membresDe(e, 3);
  assert.deepEqual(sans.liste.map((m) => m.nom), ['f0.php', 'f1.php', 'f2.php']);
  assert.ok(sans.liste.every((m) => !m.cherche));
  assert.equal(sans.reste, 2);
  const dedans = membresDe(e, 3, 'f1');
  assert.deepEqual(dedans.liste.map((m) => m.cherche), [false, true, false]);
  const dehors = membresDe(e, 3, 'f4');
  assert.deepEqual(dehors.liste.map((m) => m.nom), ['f4.php', 'f0.php', 'f1.php']);
  assert.equal(dehors.liste[0].cherche, true);
  assert.equal(dehors.reste, 2);
  assert.ok(membresDe(e, 3, 'inconnu').liste.every((m) => !m.cherche));
});

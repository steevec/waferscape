import assert from 'node:assert/strict';
import test from 'node:test';
import { construireLiens } from '../analyzer/liens.js';
import { extraire } from '../analyzer/scan.js';
import { regrouper } from '../viewer/regroupement.js';

// `refs` règle la cadence des impulsions (viewer/main.js) : il doit compter les références réellement
// relevées dans le code, toutes natures et deux sens confondus, et survivre au regroupement en bâtiments.
const rec = (n, chemin, e, layer = 'server') => ({ n, chemin, langue: 'php', layer, module: 'm', e });

test('refs : une référence relevée par appel, inclusion ou table citée, sens et natures confondus', () => {
  const recs = [
    rec(0, 'a.php', { appels: ['f', 'g', 'h'], includes: [['b.php', 0, false]] }),
    rec(1, 'b.php', { def: ['f', 'g'], appels: ['k'] }),
    rec(2, 'c.php', { def: ['h', 'k'], citations: [['commandes', 1, 0, 0]] }),
  ];
  const tables = [{ n: 3, nom: 'commandes', fks: [] }];
  const { liens } = construireLiens({ recs, tables, aliasTs: [], maxLinks: 100 });
  const de = (a, b) => liens.find((l) => (l.from === a && l.to === b) || (l.from === b && l.to === a));
  // a -> b : deux appels (f, g) et une inclusion ; l'inclusion, plus structurante, donne la nature.
  assert.deepEqual(de('e0', 'e1'), { from: 'e0', to: 'e1', kind: 'include', refs: 3 });
  // a -> c (h) et b -> c (k) : une référence chacun.
  assert.equal(de('e0', 'e2').refs, 1);
  assert.equal(de('e1', 'e2').refs, 1);
  assert.deepEqual(de('e2', 'e3'), { from: 'e2', to: 'e3', kind: 'sql', refs: 1 });
});

test('refs : un import JS ou Python compte les noms qu il fait entrer', () => {
  const e = extraire('js', [
    "import x, { a, b as c } from './lib';",
    "import * as ns from './ns';",
    "import './effet';",
    "import type { T, U } from './types';",
    "export { p, q } from './lib';",
    "const r = require('./cjs');",
  ].join('\n'));
  assert.deepEqual(e.noms, { './lib': 5, './types': 2 }, 'x, a, b puis p, q ; ce qui vaut 1 n est pas gardé');
  const recs = [
    { n: 0, chemin: 'src/app.js', langue: 'js', layer: 'front', module: 'm', e },
    { n: 1, chemin: 'src/lib.js', langue: 'js', layer: 'front', module: 'm', e: {} },
    { n: 2, chemin: 'src/ns.js', langue: 'js', layer: 'front', module: 'm', e: {} },
    { n: 3, chemin: 'p/vue.py', langue: 'py', layer: 'server', module: 'p', e: { imports: ['.modele:A,B,C'] } },
    { n: 4, chemin: 'p/modele.py', langue: 'py', layer: 'server', module: 'p', e: {} },
  ];
  const { liens } = construireLiens({ recs, tables: [], aliasTs: [], maxLinks: 100 });
  const refs = Object.fromEntries(liens.map((l) => [l.from + '>' + l.to, l.refs]));
  assert.deepEqual(refs, { 'e0>e1': 5, 'e0>e2': 1, 'e3>e4': 3 });
});

test('refs : additionné quand des liens se regroupent sur deux bâtiments, 1 par défaut', () => {
  const elements = [{ id: 'coeur', name: 'index', path: 'index.php', layer: 'interface', module: 'racine', kind: 'entry', lines: 10, complexity: 0.2, features: {} }];
  for (let i = 0; i < 3000; i++) elements.push({ id: 'f' + i, name: `f${i}.php`, path: `racine/f${i}.php`, layer: 'server', module: 'racine', kind: 'functions', lines: 10, complexity: 0.1, features: {} });
  const links = [
    { from: 'f0', to: 'coeur', kind: 'call', refs: 4 },
    { from: 'f1', to: 'coeur', kind: 'call', refs: 2 },
    { from: 'f2', to: 'coeur', kind: 'call' },
  ];
  const m = regrouper({ format: 'waferscape/0', project: { name: 'gros' }, layers: [], modules: [], elements, links });
  assert.ok(m.regroupement, 'le projet doit être regroupé');
  const vers = m.links.filter((l) => l.to === 'coeur');
  assert.equal(vers.reduce((s, l) => s + l.refs, 0), 7);
  for (const l of m.links) assert.ok(l.refs >= 1);
});

test('imports TypeScript écrits en « .js » : la source est retrouvée, le vrai .js reste prioritaire', () => {
  const imports = ['./util.js', './dir/mod.jsx', './esm.mjs', './com.cjs', './dir/index.js', '@/alias.js', './reel.js'];
  const cibles = ['src/util.ts', 'src/dir/mod.tsx', 'src/esm.mts', 'src/com.cts', 'src/dir/index.ts', 'src/alias.ts', 'src/reel.js', 'src/reel.ts'];
  const recs = [{ n: 0, chemin: 'src/main.ts', langue: 'ts', layer: 'server', module: 'm', e: { imports } }]
    .concat(cibles.map((chemin, i) => ({ n: i + 1, chemin, langue: chemin.endsWith('.js') ? 'js' : 'ts', layer: 'server', module: 'm', e: {} })));
  const { liens } = construireLiens({ recs, tables: [], aliasTs: [['@/', ['src/']]], maxLinks: 100 });
  assert.deepEqual(liens.map((l) => cibles[Number(l.to.slice(1)) - 1]), cibles.slice(0, -1));
});

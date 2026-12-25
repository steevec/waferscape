// Les imports différés : ceux que rien n'exécute au chargement du fichier (analyzer/scan.js), et ce qu'en disent les
// liens (`deferred`, `back`, analyzer/liens.js).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { analyser } from '../analyzer/analyze.js';
import { extraire } from '../analyzer/scan.js';
import { regrouper } from '../viewer/regroupement.js';

const differes = (code, langue = 'js') => (extraire(langue, code).differes || []).join(' ');

test('JS : import() et require dans une fonction sont différés', () => {
  for (const code of [
    "import('a');", "import('a').then(f);", "async function f() { await import('a'); }",
    "function f() { return require('a'); }", "function f()\n{\n  if (x) { require('a'); }\n}", "const f = function* () { require('a'); };",
    "const f = () => require('a');", "const f = () => { require('a'); };", "const f = async (x) => g(require('a').b);", "app.on('x', (e) => { require('a'); });",
    "class A { m() { require('a'); } }", "const o = { m(x) { require('a'); }, b: 1 };", "function f({ x = require('a') } = {}) {}",
    "const o = { catch: () => require('a') };",
  ]) assert.equal(differes(code), 'a', code);
  for (const code of ["function f(): Promise<A> { require('a'); }", "function f(): Promise<{ a: 1; b: 2 }> { require('a'); }", "function f(): { a: 1 }[] { require('a'); }", "function f(): { a: 1 } | null { require('a'); }", "function f(): { a: 1 } { require('a'); }", "class A { m(x: B): C { require('a'); } }", "const f = (x: B): C => { require('a'); };"]) assert.equal(differes(code, 'ts'), 'a', code);
});

test('JS : ce qui s’exécute au chargement ne l’est pas', () => {
  for (const code of [
    "import a from 'a';", "import 'a';", "export * from 'a';", "const a = require('a');", "const { b } = await import('a');",
    "try { require('a'); } catch (e) {}", "if (x) { require('a'); } else { f(); }", "for (const x of y) { require('a'); }", "{ require('a'); }",
    "(() => { require('a'); })();", "(function () { require('a'); }());", "(function () { require('a'); }).call(this);",
    "const f = () => 1; const a = require('a');", "const f = () => 1\nconst a = require('a')", "const f = () => 'x'\nconst a = require('a')", "const f = () => { g(); }\nconst a = require('a')",
    "const o = { f: () => 1, a: require('a') };", "const a = x ? f(y) : { b: require('a') };", "const a = [() => 1, require('a')];",
    "function f() { require('a'); }\nrequire('a');", "require('a'); import('a');", "// () => {\nrequire('a');", "const s = '() => {'; require('a');",
  ]) assert.equal(differes(code), '', code);
});

test('TS : un import de types seuls est différé, sauf si le même fichier est aussi importé pour de bon', () => {
  for (const code of ["import type { A } from 'a';", "import type A from 'a';", "import type{ A } from 'a';", "import type * as A from 'a';", "export type { A } from 'a';",
    "import { type A } from 'a';", "import{type A, type B as C,} from 'a';", "import {\n  type A,\n  type B,\n} from 'a';", "export { type A } from 'a';", "import { type as as b } from 'a';"]) assert.equal(differes(code, 'ts'), 'a', code);
  for (const code of ["import type from 'a';", "import type, { b } from 'a';", "import { type A, b } from 'a';", "import b, { type A } from 'a';", "import { type } from 'a';", "import { type as b } from 'a';", "import { typeA } from 'a';", "import {} from 'a';", "import { type A } from 'a'; import 'a';", "import type { A } from 'a'; import { b } from 'a';"]) assert.equal(differes(code, 'ts'), '', code);
});

test('Python : dans une fonction ou sous TYPE_CHECKING', () => {
  for (const code of [
    'def f():\n    import a\n', 'class A:\n    async def f(self):\n        if x:\n            import a\n', 'def f():\n\timport a\n',
    'if TYPE_CHECKING:\n    import a\n', 'if typing.TYPE_CHECKING:\n    import a\n',
  ]) assert.equal(differes(code, 'py'), 'a', code);
  for (const code of [
    'import a\n', 'try:\n    import a\nexcept ImportError:\n    pass\n', 'def f():\n    pass\nimport a\n', 'def f():\n    pass\nif x:\n    import a\n',
    'class A:\n    import a\n', 'if TYPE_CHECKING:\n    pass\nelse:\n    import a\n', 'def f():\n    import a\nimport a\n',
  ]) assert.equal(differes(code, 'py'), '', code);
  assert.equal(differes('from x import y\ndef f():\n    from .b import c, d\n', 'py'), '.b:c,d');
});

test('composants, pages : le script y est lu de même', () => {
  assert.equal(differes("<script>import x from './x'; const f = () => import('./a');</script>", 'vue'), './a');
  assert.equal(differes('<script src="./a"></script><script>const f = () => import("./a");</script>', 'vue'), '');
  assert.equal(differes('<script type="module">const f = () => import("./a.js");</script>', 'html'), './a.js');
  assert.deepEqual(extraire('php', '<?php f(); ?><script type="module">const f = () => import("./a.js");</script>').jsEnLigne?.differes, ['./a.js']);
});

// Les liens d'un petit projet, « de>vers nature deferred back ».
function liens(t, arbre) {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'waferscape-test-'));
  t.after(() => fs.rmSync(racine, { recursive: true, force: true }));
  for (const [nom, contenu] of Object.entries(arbre)) {
    fs.mkdirSync(path.dirname(path.join(racine, nom)), { recursive: true });
    fs.writeFileSync(path.join(racine, nom), contenu);
  }
  const m = analyser(racine, { cache: false }), noms = new Map(m.elements.map((e) => [e.id, e.path]));
  return m.links.map((l) => [noms.get(l.from) + '>' + noms.get(l.to), l.kind, l.deferred ?? '-', l.back ?? '-'].join(' '));
}

test('liens : un seul par paire, qui dit ce que vaut chaque sens', (t) => {
  assert.deepEqual(liens(t, { 'a.js': "import './b.js';", 'b.js': 'f();' }), ['a.js>b.js import - -']);
  assert.deepEqual(liens(t, { 'a.js': "import('./b.js');", 'b.js': 'f();' }), ['a.js>b.js import true -']);
  assert.deepEqual(liens(t, { 'a.js': "import './b.js';", 'b.js': "import './a.js';" }), ['a.js>b.js import - load']);
  assert.deepEqual(liens(t, { 'a.js': "import './b.js';", 'b.js': "import('./a.js');" }), ['a.js>b.js import - deferred']);
  assert.deepEqual(liens(t, { 'a.js': "import('./b.js');", 'b.js': "import './a.js';" }), ['a.js>b.js import true load']);
  assert.deepEqual(liens(t, { 'a.py': 'import b\n', 'b.py': 'def f():\n    import a\n' }), ['a.py>b.py import - deferred']);
});

test('liens : « import { type A } » charge le fichier sous verbatimModuleSyntax, réglé par le tsconfig le plus proche', (t) => {
  const a = "import { type B } from './b';", b = "import { a } from './a';", types = "import type { B } from './b';";
  const actif = '{"compilerOptions":{"verbatimModuleSyntax":true}}';
  assert.deepEqual(liens(t, { 'a.ts': a, 'b.ts': 'f();' }), ['a.ts>b.ts import true -']);
  assert.deepEqual(liens(t, { 'a.ts': a, 'b.ts': b }), ['a.ts>b.ts import true load']);
  assert.deepEqual(liens(t, { 'tsconfig.json': actif, 'a.ts': a, 'b.ts': b }), ['a.ts>b.ts import - load']);
  assert.deepEqual(liens(t, { 'tsconfig.json': actif, 'a.ts': types, 'b.ts': b }), ['a.ts>b.ts import true load']);
  // Gabarit de Vite : l'option est dans un tsconfig référencé ; un tsconfig qui en étend un autre peut la couper.
  assert.deepEqual(liens(t, { 'tsconfig.json': '{"files":[],"references":[{"path":"./tsconfig.app.json"}]}', 'tsconfig.app.json': actif, 'a.ts': a, 'b.ts': b }), ['a.ts>b.ts import - load']);
  assert.deepEqual(liens(t, { 'tsconfig.json': '{"extends":"./base.json","compilerOptions":{"verbatimModuleSyntax":false}}', 'base.json': actif, 'a.ts': a, 'b.ts': b }), ['a.ts>b.ts import true load']);
  // Un paquet référencé ne suit que son propre tsconfig.
  assert.deepEqual(liens(t, { 'tsconfig.json': '{"references":[{"path":"./p"}],"compilerOptions":{"verbatimModuleSyntax":true}}', 'p/tsconfig.json': '{}', 'p/a.ts': a, 'p/b.ts': b }), ['p/a.ts>p/b.ts import true load']);
});

test('liens : deux écritures du même fichier, une seule exécutée au chargement suffit', (t) => {
  assert.deepEqual(liens(t, { 'a.js': "import('./b'); import './b.js';", 'b.js': 'f();' }), ['a.js>b.js import - -']);
});

test('regroupé : le bus de deux bâtiments ne porte pas ces champs, les liens d’origine les gardent', () => {
  const elements = ['a1', 'a2', 'b1', 'b2'].map((id) => ({ id, kind: id[0] === 'a' ? 'class' : 'routes', module: 'm', layer: 'server' }));
  const g = regrouper({ elements, links: [{ from: 'a1', to: 'b1', kind: 'import', refs: 1, deferred: true, back: 'load' }] }, { seuil: 1, batimentsMax: 3 });
  assert.equal(g.links.length, 1);
  assert.ok(!('deferred' in g.links[0]) && !('back' in g.links[0]));
  assert.deepEqual([g.origine.links[0].deferred, g.origine.links[0].back], [true, 'load']);
});

test('liens : le retour dit sa nature quand elle diffère', (t) => {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'waferscape-test-'));
  t.after(() => fs.rmSync(racine, { recursive: true, force: true }));
  const lus = (b) => {
    fs.writeFileSync(path.join(racine, 'a.php'), "<?php\nrequire 'b.php';\nclass Alpha {}\n");
    fs.writeFileSync(path.join(racine, 'b.php'), b);
    return analyser(racine, { cache: false }).links.map((l) => [l.kind, l.back ?? '-', l.backKind ?? '-'].join(' '));
  };
  assert.deepEqual(lus("<?php\n$x = new Alpha();\n"), ['include load import']);
  assert.deepEqual(lus("<?php\nrequire 'a.php';\n$x = new Alpha();\n"), ['include load -']);
});

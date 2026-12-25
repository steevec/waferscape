// Les fichiers désignés par un chemin bâti sur le dossier du script (analyzer/scan.js, releverDesignes ;
// analyzer/chemins-python.js) et leurs liens
// « path » (analyzer/liens.js).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { analyser } from '../analyzer/analyze.js';
import { extraire } from '../analyzer/scan.js';
import { boucles } from '../viewer/boucles.js';

const designes = (code, langue = 'js') => (extraire(langue, code).designes || []).join(' ');

test('les formes suivies', () => {
  for (const [code, attendu] of [
    ["path.join(__dirname, 'a', 'b.html');", 'a/b.html'], ['path.resolve(__dirname, "../a.py");', '../a.py'], ["join(\n  __dirname,\n  'a',\n  'b.js',\n);", 'a/b.js'],
    ["path.join(import.meta.dirname, 'a.js');", 'a.js'], ["path.join(__dirname, '/a.js');", '/a.js'],
    ["f(__dirname + '/a.py');", 'a.py'],
    ["new URL('./a.js', import.meta.url);", './a.js'], ["new Worker(new URL('../a.js?x=1', import.meta.url), { type: 'module' });", '../a.js'],
    ["path.join(__dirname, 'a.js'); path.resolve(__dirname, 'a.js');", 'a.js'],
  ]) assert.equal(designes(code), attendu, code);
  assert.equal(designes("const p: string = path.join(__dirname, 'a.js');", 'ts'), 'a.js');
});

test('ce qui n’est pas un chemin écrit en clair n’est pas relevé', () => {
  for (const code of [
    "path.join(__dirname, nom);", "path.join(__dirname, 'a', nom);", "path.join(__dirname, 'a', nom, 'b.js');", "path.join(__dirname, 'a' + nom);", "path.join(__dirname, `a/${nom}.js`);",
    "path.join(RACINE, 'a.js');", "path.join(o.__dirname, 'a.js');", "path.resolve(__dirname, '/a.js');", "__dirname + '/a' + nom;", "__dirname + 'a.js';",
    "new URL(nom, import.meta.url);", "new URL('https://a.b/c.js', import.meta.url);", "new URL('/a.js', import.meta.url);", "new URL('./a.js', base);",
    "// path.join(__dirname, 'a.js')", "/* new URL('./a.js', import.meta.url) */", "const s = \"path.join(__dirname, 'a.js')\";", "const s = `path.join(__dirname, 'a.js')`;",
  ]) assert.equal(designes(code), '', code);
});

test('coût linéaire sur un appel jamais fermé', () => {
  const debut = performance.now();
  extraire('js', 'join(__dirname' + ", 'a'".repeat(40000) + ' '.repeat(40000));
  extraire('js', "join(__dirname, 'a' ".repeat(20000));
  for (const code of ["join(R, 'a' ".repeat(20000), "join('a'" + ", 'a'".repeat(40000), 'join(' + 'a.'.repeat(40000), "importScripts('a', ".repeat(20000), "'" + 'a/'.repeat(80000) + "'", "f('a/" + '.a'.repeat(80000) + "')", "'a/b.js'" + ' '.repeat(80000)]) extraire('js', code);
  assert.ok(performance.now() - debut < 4000);
});

test('les liens « path » : fichier exact seulement, l’import l’emporte, aucune boucle', () => {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'waferscape-chemins-'));
  try {
    const fichiers = {
      'src/serveur.js': "path.join(__dirname, 'ui', 'page.html'); path.join(__dirname, '../outils/x.py'); path.join(__dirname, 'ui'); path.join(__dirname, 'lib/a'); path.join(__dirname, '../../hors.js'); path.join(__dirname, 'serveur.js');\n",
      'src/ui/page.html': '<p>x</p>\n', 'outils/x.py': 'def f():\n    pass\n',
      'src/lib/a.js': "import { b } from './b.js';\n",
      'src/lib/b.js': "export const b = new URL('./a.js', import.meta.url);\n",
      'src/lib/c.js': "export const c = new URL('./d.js', import.meta.url);\n",
      'src/lib/d.js': "export const d = new URL('./c.js', import.meta.url);\n",
    };
    for (const [nom, texte] of Object.entries(fichiers)) {
      fs.mkdirSync(path.dirname(path.join(racine, nom)), { recursive: true });
      fs.writeFileSync(path.join(racine, nom), texte);
    }
    const m = analyser(racine, { cache: false }), noms = new Map(m.elements.map((e) => [e.id, e.path]));
    assert.deepEqual(m.links.map((l) => `${noms.get(l.from)} ${l.kind} ${noms.get(l.to)}`).sort(), [
      'src/lib/a.js import src/lib/b.js', 'src/lib/c.js path src/lib/d.js', 'src/serveur.js path outils/x.py', 'src/serveur.js path src/ui/page.html',
    ]);
    assert.equal(boucles(m).size, 0);
  } finally { fs.rmSync(racine, { recursive: true, force: true }); }
});

const depuisRacine = (code) => (extraire('js', code).depuisRacine || []).join(' ');

test('un chemin écrit depuis la racine : les formes suivies', () => {
  for (const [code, attendu] of [
    ["const cmd = (a) => ['node', 'src/x/traiter.js', a];", 'src/x/traiter.js'], ['run([python(), "scripts/a.py"]);', 'scripts/a.py'], ["fork('./src/a.js');", 'src/a.js'],
    ["path.join(RACINE, 'src', 'server', 'a.js');", 'src/server/a.js'], ["require(path.join(RACINE, 'src/a.js'));", 'src/a.js'], ["path.resolve(process.cwd(), 'src/a.js');", 'src/a.js'],
    ["path.join(cfg.racine,\n  'src',\n  'a.js',\n);", 'src/a.js'], ["path.resolve('src/a.js'); path.join('src', 'b.js');", 'src/a.js src/b.js'],
  ]) assert.equal(depuisRacine(code), attendu, code);
});

test('un chemin écrit depuis la racine : ce qui n’est pas relevé', () => {
  for (const code of [
    "f('a.js');", "f('./a.js');", "f('/src/a.js');", "f('../src/a.js');", "f('src/../a.js');", "f('src/a');", "f('node src/a.js');", "f('https://a.b/c.js');", "f('src/*.js');",
    "f('src/a.js' + nom);", "f(nom + 'src/a.js');", "f('src/a.js'.length);", "f(`src/${nom}/a.js`);", "// f('src/a.js')", "f(\"voir 'src/a.js'\");",
    "path.join(__dirname, 'src/a.js');", "path.join(RACINE, nom, 'src/a.js');", "path.join(RACINE, 'src/a.js', nom);", "path.join(RACINE, 'a.js');", "path.join(RACINE, '..', 'src/a.js');",
    "path.resolve(RACINE, '/src/a.js');", "new URL('src/a.js', import.meta.url);", "import a from 'src/a.js';", "require('src/a.js');",
  ]) assert.equal(depuisRacine(code), '', code);
});

test('importScripts : des imports relatifs au fichier', () => {
  const imports = (code) => (extraire('js', code).imports || []).join(' ');
  assert.equal(imports("importScripts('a.js', './b.js', '../c.js', '/d.js');"), './a.js ./b.js ../c.js /d.js');
  assert.equal(imports("self.importScripts('a/b.js');"), './a/b.js');
  assert.equal(depuisRacine("importScripts('a/b.js');"), '');
  assert.deepEqual(extraire('js', "importScripts('a.js'); function f() { importScripts('b.js'); }").differes, ['./b.js']);
  for (const code of ["importScripts(nom);", "importScripts('https://a.b/c.js');", "o.importScripts('a.js');", "// importScripts('a.js')", 'f("importScripts(\'a.js\')");']) assert.equal(imports(code), '', code);
});

test('les liens d’un chemin écrit depuis la racine : ni depuis un test, ni depuis un réglage', () => {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'waferscape-racine-'));
  try {
    const code = "export const cmd = ['node', 'src/x/traiter.js', 'src/x/absent.js', 'src/x/traiter'];\n";
    const fichiers = {
      'src/serveur.js': code, 'tests/serveur.test.js': code, 'eslint.config.js': code, 'src/x/traiter.js': 'export const a = 1;\n',
      'ext/fond.js': "importScripts('page.js');\n", 'ext/page.js': 'const p = 1;\n', 'page.js': 'const q = 1;\n',
    };
    for (const [nom, texte] of Object.entries(fichiers)) {
      fs.mkdirSync(path.dirname(path.join(racine, nom)), { recursive: true });
      fs.writeFileSync(path.join(racine, nom), texte);
    }
    const m = analyser(racine, { cache: false }), noms = new Map(m.elements.map((e) => [e.id, e.path]));
    assert.equal(m.elements.length, 7);
    assert.deepEqual(m.links.map((l) => `${noms.get(l.from)} ${l.kind} ${noms.get(l.to)}`).sort(), ['ext/fond.js import ext/page.js', 'src/serveur.js path src/x/traiter.js']);
  } finally { fs.rmSync(racine, { recursive: true, force: true }); }
});

const OS = 'ICI = os.path.dirname(os.path.abspath(__file__))\n', PATHLIB = 'ICI = Path(__file__).resolve().parent\n';
const enPython = (code) => (extraire('py', code, 'tests/moi.py').designes || []).join(' ');

test('Python : les formes suivies', () => {
  for (const [code, attendu] of [
    ['os.path.join(os.path.dirname(__file__), "a", "b.sh")', 'a/b.sh'], ['open(os.path.dirname(os.path.realpath(__file__)) + "/a.py")', 'a.py'],
    ['os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "a.py")', '../a.py'], ['os.path.join(os.path.dirname(__file__), os.pardir, "a.py")', '../a.py'],
    [OS + 'x = os.path.join(ICI, "a.sh")', 'a.sh'], [OS + 'x = os.path.join(\n    ICI,  # ici\n    "a",\n    "b.py",\n)', 'a/b.py'],
    ['(Path(__file__).parent / "s/i.html").read_text()', 's/i.html'], ['pathlib.Path(__file__).resolve().parents[1] / "a/b.py"', '../a/b.py'],
    ['spec_from_file_location("x", Path(__file__).with_name("a-b.py"))', 'a-b.py'], ['Path(__file__).with_suffix(".sql")', 'moi.sql'],
    [PATHLIB + 'RACINE: Path = ICI.parent\nx = (\n    RACINE\n    / "a"\n    / "b.py"\n)', '../a/b.py'], [PATHLIB + 'NOM = "a.py"\nstr(ICI / NOM)', 'a.py'],
    [PATHLIB + 'ICI.joinpath("a", "b.py").exists()', 'a/b.py'], [PATHLIB + 'run(\n    cwd=ICI,\n)\nx = ICI / "a.py"', 'a.py'],
    [PATHLIB + 'def f(x=ICI):\n    return ICI / "a.py"', 'a.py'], ['H = r"D:\\o\\a.py"', 'D:/o/a.py'], ['R = "/o"\nos.path.join(R, "a.py")', '/o/a.py'],
  ]) assert.equal(enPython(code), attendu, code);
});

test('Python : un morceau inconnu ou une variable incertaine, et rien n’est relevé', () => {
  for (const code of [
    'os.path.join(ICI, "a.py")', OS + 'os.path.join(ICI, nom, "a.py")', OS + 'os.path.join(ICI, "a.py") + nom', OS + 'open(ICI + "a.py")', OS + 'os.path.join(ICI, "%s.py" % n)',
    PATHLIB + 'ICI / nom / "a.py"', PATHLIB + 'ICI / "a.py" / nom', PATHLIB + 'ICI / f"{nom}.py"', PATHLIB + 'ICI / "a.py".lower()',
    PATHLIB + 'ICI = autre\nICI / "a.py"', PATHLIB + 'def f(ICI):\n    return ICI / "a.py"', PATHLIB + 'for ICI in liste:\n    ICI / "a.py"', PATHLIB + 'with x() as ICI:\n    ICI / "a.py"',
    'Path("a.py")', 'Path(__file__)', 'x = "/api/notes"', '"""\nPath(__file__).parent / "a.py"\n"""', '# Path(__file__).parent / "a.py"', '"os.path.join(__file__, \'..\', \'a.py\')"',
  ]) assert.equal(enPython(code), '', code);
});

test('Python : coût linéaire sur des expressions sans fin', () => {
  const debut = performance.now();
  for (const code of [
    PATHLIB + 'join(ICI, "a" '.repeat(20000), PATHLIB + '('.repeat(80000), 'Path(__file__, '.repeat(20000), 'x = "/a"' + ' + "/a"'.repeat(40000), 'R = "/a"\nx = R' + ' / R'.repeat(20000),
    PATHLIB + 'def f('.repeat(20000), PATHLIB + 'x = ICI' + ' '.repeat(100000), 'A0 = "/aaaa"\n' + Array.from({ length: 5000 }, (_, k) => `A${k + 1} = A${k} + A${k}\n`).join(''),
  ]) extraire('py', code);
  assert.ok(performance.now() - debut < 4000);
});

test('Python : les liens « path », un chemin absolu sous la racine compris', () => {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'waferscape-chemins-py-'));
  try {
    const absolu = (nom) => path.join(racine, nom);
    const fichiers = {
      'tests/test_a.py': `${OS}A = os.path.join(ICI, "..", "outil.sh")\nB = r"${absolu('b.py').toUpperCase().replace(/PY$/, 'py')}"\nC = r"${absolu('..').replace(/[\\/]$/, '')}${path.sep}hors.py"\nD = ICI + "/test_a.py"\n`,
      'tests/test_i.py': 'from page import f\nx = Path(__file__).parents[1] / "page.py"\ny = Path(__file__).parents[1] / "page.html"\nz = Path(__file__).parents[1] / "page"\nw = Path(__file__).parents[5] / "b.py"\n',
      'outil.sh': 'echo x\n', 'b.py': 'def g():\n    pass\n', 'hors.py': 'def h():\n    pass\n', 'page.py': 'def f():\n    pass\n', 'page.html': '<p>x</p>\n',
    };
    for (const [nom, texte] of Object.entries(fichiers)) {
      fs.mkdirSync(path.dirname(absolu(nom)), { recursive: true });
      fs.writeFileSync(absolu(nom), texte);
    }
    const m = analyser(racine, { cache: false }), noms = new Map(m.elements.map((e) => [e.id, e.path]));
    assert.deepEqual(m.links.map((l) => `${noms.get(l.from)} ${l.kind} ${noms.get(l.to)}`).sort(), [
      'tests/test_a.py path b.py', 'tests/test_a.py path outil.sh', 'tests/test_i.py import page.py', 'tests/test_i.py path page.html',
    ]);
  } finally { fs.rmSync(racine, { recursive: true, force: true }); }
});

// Les fichiers désignés par un chemin bâti sur le dossier du script (analyzer/scan.js, releverDesignes) et leurs liens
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

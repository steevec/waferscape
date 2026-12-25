import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { analyser } from '../analyzer/analyze.js';

// Les scripts et styles qu'une page charge par une adresse absolue, servis depuis un dossier maison.
function liensDe(fichiers) {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'waferscape-balises-'));
  try {
    for (const [nom, contenu] of Object.entries(fichiers)) {
      fs.mkdirSync(path.dirname(path.join(racine, nom)), { recursive: true });
      fs.writeFileSync(path.join(racine, nom), contenu);
    }
    const m = analyser(racine, { cache: false });
    const chemin = new Map(m.elements.map((e) => [e.id, e.path]));
    return m.links.map((l) => `${l.kind} ${chemin.get(l.from)} > ${chemin.get(l.to)}`).sort();
  } finally { fs.rmSync(racine, { recursive: true, force: true }); }
}
const JS = 'export const x = 1;\n', CSS = '.a { color: red; }\n';
const page = (...adresses) => '<!doctype html><html><body><p>a</p>'
  + adresses.map((a) => (/\.css/.test(a) ? `<link rel="stylesheet" href="${a}">` : `<script src="${a}"></script>`)).join('') + '</body></html>\n';

test('balises : un dossier maison est retrouvé par la fin du chemin, paramètre compris', () => {
  assert.deepEqual(liensDe({
    'src/server/page.html': page('/ui/x.js?v=3', '/ui/x.css', '/UI/Casse.js'),
    'src/server/vue.php': page('/ui/x.js'),
    'src/server/ui/x.js': JS,
    'src/server/ui/x.css': CSS,
    'src/server/ui/casse.js': JS,
  }), [
    'include src/server/page.html > src/server/ui/casse.js',
    'include src/server/page.html > src/server/ui/x.css',
    'include src/server/page.html > src/server/ui/x.js',
    'include src/server/vue.php > src/server/ui/x.js',
  ]);
});

test('balises : l’adresse entière doit correspondre, dossier compris', () => {
  assert.deepEqual(liensDe({
    'src/page.html': page('/ui/x.js', '/ui/y.js', '//hote.example/ui/z.js', 'https://hote.example/ui/z.js'),
    'src/autre/x.js': JS,
    'src/gui/y.js': JS,
    'src/ui/z.js': JS,
  }), []);
});

test('balises : entre plusieurs fichiers, le plus proche de la page, aucun à égalité', () => {
  const fichiers = { 'apps/a/ui/x.js': JS, 'apps/b/ui/x.js': JS };
  assert.deepEqual(liensDe({ ...fichiers, 'apps/b/pages/p.html': page('/ui/x.js') }), ['include apps/b/pages/p.html > apps/b/ui/x.js']);
  assert.deepEqual(liensDe({ ...fichiers, 'apps/c/p.html': page('/ui/x.js') }), []);
});

test('balises : une racine web connue reste prioritaire', () => {
  assert.deepEqual(liensDe({
    'src/server/page.html': page('/ui/x.js'),
    'src/server/ui/x.js': JS,
    'public/ui/x.js': JS,
  }), ['include src/server/page.html > public/ui/x.js']);
});

test('balises : une adresse citée hors d’une balise ne profite pas du repli', () => {
  assert.deepEqual(liensDe({
    'src/client/app.js': "document.title = 'a';\nfetch('/ui/x.php');\n",
    'src/server/ui/x.php': '<?php\necho json_encode([1]);\n',
  }), []);
});

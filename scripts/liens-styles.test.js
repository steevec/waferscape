import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { analyser } from '../analyzer/analyze.js';
import { extraire } from '../analyzer/scan.js';

// Les feuilles de style reliées par « @import », « @use » et « @forward ».
function liensDe(fichiers) {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'waferscape-styles-'));
  try {
    for (const [nom, contenu] of Object.entries(fichiers)) {
      fs.mkdirSync(path.dirname(path.join(racine, nom)), { recursive: true });
      fs.writeFileSync(path.join(racine, nom), contenu);
    }
    const m = analyser(racine, { cache: false });
    const chemin = new Map(m.elements.map((e) => [e.id, e.path]));
    return m.links.map((l) => `${l.kind} ${[chemin.get(l.from), chemin.get(l.to)].sort().join(' ~ ')}`).sort();
  } finally { fs.rmSync(racine, { recursive: true, force: true }); }
}
const paire = (a, b) => `import ${[a, b].sort().join(' ~ ')}`;
const REGLE = '.a { color: red; }\n';

test('styles : les directives sont relevées hors commentaires et chaînes', () => {
  const { imports } = extraire('css', [
    "// l'ancien thème : @import 'commente-ligne';",
    "/* @import 'commente-bloc'; */",
    ".a::after { content: \"@import 'chaine'\"; }",
    "@import 'a', \"b\";",
    '@import url(c.css) screen and (orientation: landscape);',
    '@import url("d.css");',
    "@import (reference) 'e';",
    "@use 'f' with ($x: 1);",
    "@forward 'g' show h;",
    '@import indente',
    '.b { background: url(//hote/i.png); }',
  ].join('\n'));
  assert.deepEqual(imports, ['a', 'b', 'c.css', 'd.css', 'e', 'f', 'g', 'indente']);
});

test('styles : CSS, partiels SCSS, index, Less et blocs <style>', () => {
  const liens = liensDe({
    'css/main.css': "@import './base.css';\n@import url(\"theme.css\");\n@import url(https://fonts.example/x.css);\n",
    'css/base.css': REGLE,
    'css/theme.css': REGLE,
    'scss/app.scss': "@use 'sass:math';\n@use 'vars';\n@import 'mixins';\n@forward 'outils';\n@use 'bootstrap';\n",
    'scss/_vars.scss': REGLE,
    'scss/_mixins.scss': REGLE,
    'scss/outils/_index.scss': REGLE,
    'scss/vars.js': 'export const x = 1;\n',
    'less/page.less': '@import "couleurs";\n',
    'less/couleurs.less': REGLE,
    'less/couleurs.scss': REGLE,
    'src/App.vue': "<template><div></div></template>\n<!-- <style>@import './mort.css';</style> -->\n<style scoped lang=\"scss\">\n@import '@/styles/app';\n</style>\n",
    'src/styles/_app.scss': REGLE,
    'src/mort.css': REGLE,
  });
  assert.deepEqual(liens, [
    paire('css/main.css', 'css/base.css'), paire('css/main.css', 'css/theme.css'),
    paire('scss/app.scss', 'scss/_vars.scss'), paire('scss/app.scss', 'scss/_mixins.scss'), paire('scss/app.scss', 'scss/outils/_index.scss'),
    paire('less/page.less', 'less/couleurs.less'),
    paire('src/App.vue', 'src/styles/_app.scss'),
  ].sort());
});

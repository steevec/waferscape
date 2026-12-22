import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { analyser } from '../analyzer/analyze.js';

// Imports entre paquets d'un même dépôt et imports « #… » : résolus d'après les package.json.
function liensDe(fichiers) {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'waferscape-paquets-'));
  try {
    for (const [nom, contenu] of Object.entries(fichiers)) {
      fs.mkdirSync(path.dirname(path.join(racine, nom)), { recursive: true });
      fs.writeFileSync(path.join(racine, nom), typeof contenu === 'string' ? contenu : JSON.stringify(contenu));
    }
    const m = analyser(racine, { cache: false });
    const chemin = new Map(m.elements.map((e) => [e.id, e.path]));
    return m.links.map((l) => [chemin.get(l.from), chemin.get(l.to)].sort().join(' ~ ')).sort();
  } finally { fs.rmSync(racine, { recursive: true, force: true }); }
}
const paire = (a, b) => [a, b].sort().join(' ~ ');
const CODE = 'export const x = 1;\n';
const importe = (...specs) => specs.map((s, i) => `import a${i} from '${s}';`).join('\n') + '\n';

test('paquets : nom, sous-chemin, exports et entrée dans dist/ mènent aux sources', () => {
  const liens = liensDe({
    'package.json': { name: 'racine', workspaces: ['packages/*'] },
    'packages/core/package.json': { name: '@acme/core', main: 'src/index.ts' },
    'packages/core/src/index.ts': CODE,
    'packages/core/outils.ts': CODE,
    'packages/bati/package.json': { name: 'bati', main: './dist/bati.cjs.js', types: 'dist/bati.d.ts' },
    'packages/bati/src/bati.ts': CODE,
    'packages/carte/package.json': { name: 'carte', exports: { '.': { import: './dist/esm/entree.mjs' }, './f/*': './dist/f/*.js' } },
    'packages/carte/src/entree.ts': CODE,
    'packages/carte/src/f/un.ts': CODE,
    'packages/carte/src/cache.ts': CODE,
    'packages/app/package.json': { name: 'app' },
    'packages/app/src/main.ts': importe('@acme/core', '@acme/core/outils', 'bati', 'carte', 'carte/f/un', 'carte/cache', 'react', '@acme/absent'),
  });
  assert.deepEqual(liens, ['packages/core/src/index.ts', 'packages/core/outils.ts', 'packages/bati/src/bati.ts', 'packages/carte/src/entree.ts', 'packages/carte/src/f/un.ts']
    .map((c) => paire('packages/app/src/main.ts', c)).sort());
});

test('paquets : « #… » suit le package.json le plus proche ; un jeu d’essai ne capte pas un nom externe', () => {
  const liens = liensDe({
    'package.json': { imports: { '#lib/*': './src/lib/*', '#dep': 'voisin', '#ext': 'lodash' } },
    'src/main.js': importe('#lib/a.js', '#dep', '#ext', '#inconnu', 'react'),
    'src/lib/a.js': CODE,
    'voisin/package.json': { name: 'voisin' },
    'voisin/index.js': CODE,
    'test/fixtures/react/package.json': { name: 'react' },
    'test/fixtures/react/index.js': CODE,
  });
  assert.deepEqual(liens, [paire('src/main.js', 'src/lib/a.js'), paire('src/main.js', 'voisin/index.js')].sort());
});

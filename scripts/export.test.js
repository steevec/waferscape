// `--export` : le dossier écrit se suffit à lui-même, ne dit rien du poste, et n'écrase jamais rien.
import './francais.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const racine = fileURLToPath(new URL('..', import.meta.url));
const lancer = (args, locale = 'fr-FR') => spawnSync(process.execPath, [path.join(racine, 'bin', 'waferscape.js'), ...args],
  { cwd: racine, env: { ...process.env, LC_MESSAGES: locale }, windowsHide: true, encoding: 'utf8', timeout: 60000 });

function atelier(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'waferscape-export-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const projet = path.join(d, 'projet');
  fs.mkdirSync(projet);
  fs.writeFileSync(path.join(projet, 'index.html'), '<!doctype html><html><head><script src="app.js"></script></head></html>');
  fs.writeFileSync(path.join(projet, 'app.js'), "const CONTENU_DU_CODE = 'Waferscape';\n");
  fs.writeFileSync(path.join(projet, 'bundle.min.js'), 'x');
  return { d, projet, sortie: path.join(d, 'un', 'ville') };
}
const lire = (sortie, nom) => fs.readFileSync(path.join(sortie, nom), 'utf8');

test('export : page, modules, textures et modèle, sans rien qui manque', { timeout: 60000 }, (t) => {
  const { projet, sortie } = atelier(t);
  const r = lancer([projet, '--no-cache', '--export', sortie]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Ville exportée dans .*ville \(\d+ fichiers, [\d,]+ Mo\)/);
  assert.match(r.stdout, /noms et chemins/);
  assert.match(r.stdout, /double-clic/);
  assert.doesNotMatch(r.stdout, /http:\/\/127|exclude/);

  const page = lire(sortie, 'index.html');
  assert.match(page, /<meta charset="utf-8">\n<meta name="waferscape-model" content="\.\/model\.json">/);
  for (const nom of ['LICENSE', 'CREDITS.md', 'three/LICENSE', 'viewer/textures/studio.hdr']) assert.ok(fs.existsSync(path.join(sortie, nom)), nom);
  for (const nom of fs.readdirSync(path.join(racine, 'viewer', 'textures'))) assert.ok(fs.existsSync(path.join(sortie, 'viewer', 'textures', nom)), nom);

  // Toute citation entre guillemets précédée de from ou import : un relevé plus large que celui de bin/exporter.js,
  // débarrassé des commentaires, pour qu'un import qu'il manquerait se voie ici.
  const { imports } = JSON.parse(page.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
  const modules = fs.readdirSync(sortie, { recursive: true }).map(String).filter((f) => f.endsWith('.js'));
  let vus = 0;
  for (const f of modules) {
    const code = lire(sortie, f).replace(/^\s*(?:\/\*[\s\S]*?\*\/|\/\/.*|\*.*)/gm, '');
    for (const [, cite] of code.matchAll(/\b(?:from|import)\s*\(?\s*['"]((?:\.{1,2}\/|three)[^'"\s]*)['"]/g)) {
      const cle = Object.keys(imports).find((k) => k === cite || (k.endsWith('/') && cite.startsWith(k)));
      const cible = cle ? path.join(sortie, imports[cle], cite.slice(cle.length)) : path.join(sortie, path.dirname(f), cite);
      assert.ok(fs.existsSync(cible), `${f} importe ${cite}`);
      vus++;
    }
  }
  assert.ok(vus > 20, `${vus} imports relevés`);
});

test('export : le modèle ne porte ni chemin du poste, ni code, et parle les deux langues', { timeout: 60000 }, (t) => {
  const { d, projet, sortie } = atelier(t);
  assert.equal(lancer([projet, '--no-cache', '--export', sortie]).status, 0);
  const brut = lire(sortie, 'model.json'), modele = JSON.parse(brut);
  assert.deepEqual(Object.keys(modele).sort(), ['analyses', 'elements', 'format', 'layers', 'links', 'maxLinks', 'models', 'modules', 'project']);
  assert.deepEqual(modele.project, { name: 'projet', key: 'export' });
  assert.ok(modele.elements.some((e) => e.path === 'app.js'));
  // Le dossier temporaire porte un nom tiré au sort : sa présence, sous n'importe quelle écriture, trahirait le chemin.
  assert.ok(!brut.toLowerCase().includes(path.basename(d).toLowerCase()));
  assert.ok(!brut.includes('CONTENU_DU_CODE'));
  assert.match(modele.analyses.fr.limits[0], /1 fichier compressé/);
  assert.match(modele.analyses.en.limits[0], /1 minified or bundled file/);
});

test('export : un dossier occupé ou un fichier est refusé, et reste intact', { timeout: 60000 }, (t) => {
  const { d, projet } = atelier(t);
  const avant = fs.readdirSync(projet).sort();
  const occupe = lancer([projet, '--no-cache', '--export', projet]);
  assert.equal(occupe.status, 2);
  assert.match(occupe.stderr, /n’est pas vide/);
  assert.deepEqual(fs.readdirSync(projet).sort(), avant);
  const fichier = lancer([projet, '--no-cache', '--export', path.join(projet, 'app.js')]);
  assert.equal(fichier.status, 2);
  assert.match(fichier.stderr, /pas un dossier/);
  const vide = path.join(d, 'vide');
  fs.mkdirSync(vide);
  assert.equal(lancer([projet, '--no-cache', '--export', vide]).status, 0);
  for (const args of [['--export'], ['--export', '--no-open']]) {
    const r = lancer(args, 'en-US');
    assert.equal(r.status, 2);
    assert.match(r.stderr, /Missing value for --export/);
  }
});

test('export : dans le projet, conseille de l’exclure ; la démonstration s’exporte aussi', { timeout: 60000 }, (t) => {
  const { d, projet } = atelier(t);
  const dedans = lancer([projet, '--no-cache', '--export', path.join(projet, 'docs', 'ville')], 'en-US');
  assert.equal(dedans.status, 0, dedans.stderr);
  assert.match(dedans.stdout, /add it to "exclude"/);
  const demo = lancer(['--demo', '--seed', '3', '--export', path.join(d, 'demo')]);
  assert.equal(demo.status, 0, demo.stderr);
  assert.doesNotMatch(demo.stdout, /noms et chemins/);
  const modele = JSON.parse(lire(path.join(d, 'demo'), 'model.json'));
  assert.ok(modele.elements.length > 100);
  assert.equal(modele.project.key, undefined);
});

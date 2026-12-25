// Les routes déclarées en JS/TS (analyzer/scan.js, releverRoutesVerbe) et les liens « http » qui y mènent (analyzer/liens.js).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { analyser } from '../analyzer/analyze.js';
import { extraire } from '../analyzer/scan.js';

const routes = (code) => (extraire('js', code).chemins || []).join(' ');
const demandes = (code) => (extraire('js', code).demandes || []).join(' ');

test('le verbe en premier, quel que soit le nom de la méthode', () => {
  for (const [code, attendu] of [
    ["routeur.ajouter('GET', '/archives', (req, res) => {});", '/archives'],
    ['router.on("POST", "/a/:id", handler);', '/a/:id'],
    ["this.router\n  .add('DELETE', '/a', h)\n  .add('PUT', '/b', h);", '/a /b'],
    ["r.ajouter('GET', '/a', h); r.ajouter('*', '/b', h); r.ajouter(null, '/c/', h);", '/a /b /c/'],
    ["r.ajouter('*', '/b', h); r.ajouter('GET', '/a', h);", '/b /a'],
    ["fastify.route({ method: 'GET', url: '/x', handler: h });", '/x'],
    ["fastify.route({ schema: { url: '/non' }, url: '/x', method: ['GET', 'HEAD'], handler() {} });", '/x'],
  ]) assert.equal(routes(code), attendu, code);
});

test('un appel sortant n’est pas une route', () => {
  for (const code of [
    "xhr.open('GET', '/x', true);", "xhr.open('GET', '/x', asynchrone);", "client.request('GET', '/x', corps);", "apiClient.faire('GET', '/x', corps);", "axios.lancer('GET', '/x', o);",
    "cy.intercept('GET', '/x', reponse);", "const r = await outils.boucle('GET', '/x', corps);", "const r = outils.boucle('GET', '/x', corps);", "outils.boucle('GET', '/x');", "outils.boucle('GET', '/x', null);",
    "history.pushState(null, '/x', y);", "f.call(null, '/x', y);", "bus.emettre('*', '/x', y);",
    "$.ajax({ method: 'GET', url: '/x' });", "axios({ method: 'GET', url: '/x' });", "cy.route({ method: 'GET', url: '/x' });", "f.route({ url: '/x' });",
    "http.request({ host: h, port: 80, path: '/x' });", "http.get({ path: '/x', port });", "https.get({ path: '/x' });",
    "// routeur.ajouter('GET', '/x', h)", "const s = \"routeur.ajouter('GET', '/x', h)\";",
  ]) assert.equal(routes(code), '', code);
  assert.equal(routes("const r = [{ path: '/x', component: A }];"), '/x', 'la forme « path » d’un routeur reste lue');
});

test('l’adresse comparée à la main, dans un fichier qui crée un serveur', () => {
  const serveur = (corps) => `http.createServer((req, res) => { ${corps} });`;
  assert.equal(routes(serveur("let p; p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/api/a') f(); if (nom === '/non') g();")), '/api/a');
  assert.equal(routes(serveur("const { pathname } = new URL(req.url, b); if (pathname === '/a') f(); if (u.pathname == '/b') f(); if (req.url === '/c') f();")), '/a /b /c');
  assert.equal(routes("const p = location.pathname; if (p === '/a') f();"), '', 'sans serveur');
});

test('l’adresse d’un fetch, courte ou relative', () => {
  assert.equal(demandes("fetch('/etat'); fetch('./api/model', { cache: 'no-store' }); window.fetch(`/notes?x=${y}`); fetch('/conversation/' + id);"), '/etat /api/model /notes');
  assert.equal(demandes("fetch('./donnees.json'); fetch('https://a.b/c'); fetch('//a.b/c'); fetch(u); mandataire.fetch('/x'); fetch(`/notes${y}`); // fetch('/y')"), '');
});

test('coût linéaire', () => {
  const debut = performance.now();
  for (const code of ["a.b('GET', '/x', ".repeat(20000), "a.b('GET'" + ' '.repeat(200000), 'a.route({ '.repeat(20000), 'createServer(); ' + 'p = '.repeat(40000), 'createServer(); ' + 'a = b.c '.repeat(20000), "path: '/x', ".repeat(20000), "fetch('/".repeat(20000)]) extraire('js', code);
  assert.ok(performance.now() - debut < 8000);
});

test('la page est reliée au fichier de routes, pas au client ni au test', () => {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'waferscape-routes-'));
  try {
    const fichiers = {
      'public/page.html': "<script>fetch('/archives'); fetch('./api/etat'); fetch('/conversation/' + id);</script>\n",
      'server/a.js': "module.exports = (routeur) => { routeur.ajouter('GET', '/archives', f); };\n",
      'server/b.js': "module.exports = (routeur) => { routeur.prefixe('GET', '/api/etat', f); };\n",
      'server/c.js': "module.exports = (routeur) => { routeur.prefixe('GET', '/x', f); routeur.prefixe(null, '/conversation/', f); };\n",
      'server/client.js': "http.get({ host: 'h', path: '/archives' });\n",
      'server/archives.js': 'function f() {}\n',
      'server/a.test.js': "test('x', () => { app.get('/archives', f); });\n",
    };
    for (const [nom, texte] of Object.entries(fichiers)) {
      fs.mkdirSync(path.dirname(path.join(racine, nom)), { recursive: true });
      fs.writeFileSync(path.join(racine, nom), texte);
    }
    const m = analyser(racine, { cache: false }), noms = new Map(m.elements.map((e) => [e.id, e.path]));
    assert.deepEqual(m.links.filter((l) => l.kind === 'http').map((l) => `${noms.get(l.from)} ${noms.get(l.to)}`).sort(),
      ['public/page.html server/a.js', 'public/page.html server/b.js', 'public/page.html server/c.js']);
  } finally { fs.rmSync(racine, { recursive: true, force: true }); }
});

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

test('les exports confirment les routes Next.js et SvelteKit, même en monorepo', () => {
  for (const [chemin, code, adresse] of [
    ['app/api/users/route.ts', 'export async function GET() {}', '/api/users'],
    ['app/web/src/app/(admin)/@modal/users/[id]/route.js', 'export const POST = f', '/users/{id}'],
    ['app/api/auth/route.ts', 'export const { GET, POST } = handlers', '/api/auth'],
    ['src/app/api/auth/[...nextauth]/route.ts', 'export { handler as GET, handler as POST }', '/api/auth/*'],
    ['pages/api/index.js', 'export default handler', '/api'],
    ['apps/web/src/pages/api/users/[id].ts', 'export default function f() {}', '/api/users/{id}'],
    ['pages/api/users/index.ts', "export { default } from './f'", '/api/users'],
    ['apps/web/src/routes/(auth)/session/+server.js', "export { DELETE } from './handler'", '/session'],
    ['src/routes/[lang]/news/+server.ts', 'export const PATCH: RequestHandler = f', '/{lang}/news'],
  ]) assert.deepEqual(extraire('js', code, chemin).chemins, [adresse], chemin);

  for (const [chemin, code] of [
    ['app/api/users/route.ts', 'function GET() {} // export { GET }'],
    ['app/route.js', "export default 'export const GET = f'"],
    ['app/route.ts', 'export { GET as autre }'],
    ['app/page.tsx', 'export default function Page() {}'],
    ['app/_interne/route.ts', 'export const HEAD = f'],
    ['api/route.js', 'export function GET() {}'],
    ['pages/api/users.ts', 'export const GET = f'],
    ['pages/api/types.d.ts', 'export default interface User {}'],
    ['pages/index.js', 'export default f'],
    ['routes/+server.js', 'export const GET = f'],
    ['src/routes/+server.ts', 'export type GET = string'],
  ]) assert.equal(extraire('js', code, chemin).chemins, undefined, chemin);
});

function analyserRoutes(fichiers) {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'waferscape-routes-'));
  try {
    for (const [nom, texte] of Object.entries(fichiers)) {
      fs.mkdirSync(path.dirname(path.join(racine, nom)), { recursive: true });
      fs.writeFileSync(path.join(racine, nom), texte);
    }
    const m = analyser(racine, { cache: false }), noms = new Map(m.elements.map((e) => [e.id, e.path]));
    const liens = m.links.filter((l) => l.kind === 'http').map((l) => `${noms.get(l.from)} ${noms.get(l.to)}`).sort();
    return { liens, elements: m.elements };
  } finally { fs.rmSync(racine, { recursive: true, force: true }); }
}

test('la page est reliée au fichier de routes, pas au client ni au test', () => {
  const { liens } = analyserRoutes({
    'public/page.html': "<script>fetch('/archives'); fetch('./api/etat'); fetch('/conversation/' + id);</script>\n",
    'server/a.js': "module.exports = (routeur) => { routeur.ajouter('GET', '/archives', f); };\n",
    'server/b.js': "module.exports = (routeur) => { routeur.prefixe('GET', '/api/etat', f); };\n",
    'server/c.js': "module.exports = (routeur) => { routeur.prefixe('GET', '/x', f); routeur.prefixe(null, '/conversation/', f); };\n",
    'server/client.js': "http.get({ host: 'h', path: '/archives' });\n",
    'server/archives.js': 'function f() {}\n',
    'server/a.test.js': "test('x', () => { app.get('/archives', f); });\n",
  });
  assert.deepEqual(liens,
    ['public/page.html server/a.js', 'public/page.html server/b.js', 'public/page.html server/c.js']);
});

test('les pages atteignent les routes par leur adresse, visible dans la fiche', () => {
  const get = 'export async function GET() {}';
  const { liens, elements } = analyserRoutes({
    'app/users/page.tsx': "fetch('/api/users'); fetch('/api/users/42'); fetch('/api/users/me'); fetch('/');",
    'app/api/users/route.ts': get,
    'app/api/users/[id]/route.ts': get,
    'app/route.ts': get,
    'pages/api/users/me.js': 'export default handler',
    'src/routes/+page.svelte': "<script>fetch('/status'); fetch('/fr/news');</script>",
    'src/routes/(admin)/status/+server.ts': get,
    'src/routes/[lang]/news/+server.js': get,
  });
  assert.deepEqual(liens, [
    'app/users/page.tsx app/api/users/[id]/route.ts',
    'app/users/page.tsx app/api/users/route.ts',
    'app/users/page.tsx app/route.ts',
    'app/users/page.tsx pages/api/users/me.js',
    'src/routes/+page.svelte src/routes/(admin)/status/+server.ts',
    'src/routes/+page.svelte src/routes/[lang]/news/+server.js',
  ]);
  for (const e of elements.filter((e) => !e.path.includes('page.'))) {
    assert.deepEqual(e.role ?? { layer: e.layer, kind: e.kind }, { layer: 'server', kind: 'routes' }, e.path);
    assert.equal(e.routes.length, 1);
  }
  assert.deepEqual(elements.find((e) => e.path === 'app/api/users/[id]/route.ts').routes, ['/api/users/{id}']);
});

test('un joker Next.js obligatoire refuse le chemin vide, un joker facultatif le sert', () => {
  const get = 'export const GET = handler';
  const { liens } = analyserRoutes({
    'app/files/[...x]/route.ts': get,
    'app/docs/[[...x]]/route.ts': get,
    'app/docs/a/route.ts': get,
    'pages/racine.tsx': "fetch('/files'); fetch('/docs');",
    'pages/profond.tsx': "fetch('/files/a/b'); fetch('/docs/a/b');",
    'pages/exact.tsx': "fetch('/docs/a');",
  });
  assert.deepEqual(liens, [
    'pages/exact.tsx app/docs/a/route.ts',
    'pages/profond.tsx app/docs/[[...x]]/route.ts',
    'pages/profond.tsx app/files/[...x]/route.ts',
    'pages/racine.tsx app/docs/[[...x]]/route.ts',
  ]);
});

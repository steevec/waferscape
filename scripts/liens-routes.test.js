// Les routes déclarées en JS/TS et PHP et les liens « http » qui y mènent (analyzer/liens.js).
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

test('une clé de collection ou une adresse calculée n’est pas une route', () => {
  for (const code of [
    "const urls = new Set(); urls.delete('/' + x);", "const urls = new Set(); urls.delete('/a');", "const m = new Map(); m.get('/a');",
    "cache.delete('/a/' + id);", "this.cache.get('/a', );", "m.get('/a' /* clé */);", "app.get('/' + x, h);", "app.get('/a'\n  + x, h);", "const r = [{ path: '/a/' + x, component: A }];",
  ]) assert.equal(routes(code), '', code);
  for (const [code, attendu] of [
    ["app.delete('/a', h);", '/a'],
    ["app.get(\n  '/a', // liste\n  h,\n);", '/a'],
    ["app.get('/a' /* liste */, h); app.all('/b', garde, h);", '/a /b'],
    ["router.route('/x').get(h);", '/x'],
    ["const m = new Map(); m.get('/non'); app.get('/a', h);", '/a'],
  ]) assert.equal(routes(code), attendu, code);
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

test('seules les adresses littérales des appels réseau comptent comme demandes relatives', () => {
  assert.equal(demandes(`
    fetch('save.php?x=1'); $.ajax({ data: {url: 'non.php'}, "url": './ajax/a.php' });
    $.post('b.php', {}); $.get('c.php'); $.getJSON('d.php');
    xhr.open("POST", "../e.php", true); axios.put('f.php#suite', data);
    axios({url: 'g.php'}); axios.request({method: 'get', url: 'h.php'});
  `), 'save.php ./ajax/a.php b.php c.php d.php ../e.php f.php g.php h.php');
  assert.equal(demandes(`
    const url = 'seul.php', exemple = "fetch('faux.php')";
    // $.post('ignore.php')
    fetch('prefixe.php' + suffixe); window.open('page.php'); $.ajax({data: {url:'x.php'}});
    axios.get('//ailleurs/x.php'); xhr.open('GET', 'https://ailleurs/y.php');
  `), '');
});

test('Symfony combine les attributs de classe et de méthode, même groupés ou répétés', () => {
  const e = extraire('php', String.raw`<?php
    use Symfony\Component\Routing\Attribute\Route as Adresse;
    #[Adresse('/admin/'), Acces('a,b')]
    final class Administration {
      #[Adresse(
        defaults: ['options' => [1, 2]], path: 'voir/{id}', methods: ['GET', 'POST'],
      )]
      #[Adresse('/lire'), Adresse('/lire')]
      public function voir() {}
    }
    #[Adresse('/profil')]
    class Profil {
      #[Adresse('')] function index() {}
      #[Adresse('/edit')] function modifier() {}
    }
    class Libre {
      #[Adresse('libre')] function page() {}
    }
    #[Adresse('/unique')] class Action { public function __invoke() {} }`);
  assert.deepEqual(e.chemins, ['/admin/voir/{id}', '/admin/lire', '/profil', '/profil/edit', '/libre', '/unique']);
  assert.equal(e.routes, 6);
});

test('Symfony ignore les calculs, les traductions, les commentaires et les chaînes', () => {
  const e = extraire('php', `<?php
    #[Route(PREFIXE)] class Inconnu {
      #[Route('/x')] public function page() {}
    }
    class Controleur {
      #[Route(path: ['fr' => '/a', 'en' => '/b'])] function langues() {}
      #[Route('/x' . SUITE)] function calcul() {}
      // #[Route('/oublie')]
      /** @Route("/ancien") */
      function ancien() { return "#[Route('/chaine')]"; }
      #[Route('/ok')] public function testRouteValide() {}
    }`);
  assert.deepEqual(e.chemins, ['/ok']);
});

test('Laravel et Slim cumulent les préfixes littéraux et sortent du groupe à la parenthèse fermante', () => {
  const e = extraire('php', `<?php
    Route::middleware('auth')->group(function () {
      Route::get('pages', 'liste');
      Route::prefix('/admin/')->group(function () {
        Route::get('/', 'accueil');
        Route::middleware(['x', 'y'])->prefix('v1')->group(function () {
          Route::group(['middleware' => ['a', 'b'], 'prefix' => 'blog'], function () {
            Route::post('/articles', 'ajout');
          });
        });
        Route::resource('photos', PhotoController::class);
      });
      Route::group(['middleware' => 'web'], function () { Route::apiResource('categories', C::class); });
    });
    $app->group('/a', function () { $this->group('/b', function () { $this->get('/c', 'action'); }); });
    Route::get('fin', 'action');`);
  assert.deepEqual(e.chemins, ['/pages', '/admin', '/admin/v1/blog/articles', '/admin/photos',
    '/admin/photos/{photo}', '/categories', '/categories/{category}', '/a/b/c', '/fin']);
});

test('PHP écarte les chemins calculés, les groupes incertains et les clés de collection', () => {
  const e = extraire('php', `<?php
    Route::prefix($zone)->middleware('auth')->group(function () {
      Route::prefix('v1')->group(function () { Route::get('/secret', 'f'); });
    });
    Route::group(['prefix' => 'x' . $id], function () { Route::get('/x', 'f'); });
    Route::group($options, function () { Route::get('/y', 'f'); });
    $app->group("/$zone", function () { $this->get('/z', 'f'); });
    Route::get('pages/' . $id, 'f'); Route::post("/pages/$id", 'f');
    $collection->get('cle'); Cache::get('cle'); $client->get('/api');
    $exemple = "Route::get('/faux', 'f')";
    Route::get('/ok', 'f');`);
  assert.deepEqual(e.chemins, ['/ok']);
});

test('Laravel relie une requête au fichier monté explicitement par le fournisseur de routes', () => {
  const { liens, elements } = analyserRoutes({
    'app/Providers/RouteServiceProvider.php': `<?php Route::group([
      'namespace' => $this->namespace, 'prefix' => 'api',
    ], function () { require base_path('routes/api.php'); });`,
    'routes/api.php': "<?php Route::apiResource('photos', PhotoController::class);",
    'routes/web.php': "<?php Route::prefix('admin')->group(function () { Route::get('pages', 'f'); });",
    'public/page.html': "<script>fetch('/api/photos/42'); fetch('/admin/pages')</script>",
    'public/autre.html': "<script>fetch('/photos'); fetch('/pages')</script>",
  });
  assert.deepEqual(elements.find((e) => e.path === 'routes/api.php').routes, ['/api/photos', '/api/photos/{photo}']);
  assert.deepEqual(liens, ['public/page.html routes/api.php', 'public/page.html routes/web.php']);
});

test('Laravel ne déduit aucun préfixe du nom api.php et isole les applications', () => {
  const { elements } = analyserRoutes({
    'a/app/Providers/RouteServiceProvider.php': "<?php Route::prefix('v2')->group(base_path('routes/api.php'));",
    'b/app/Providers/RouteServiceProvider.php': "<?php Route::prefix($api)->group(base_path('routes/api.php'));",
    'a/routes/api.php': "<?php Route::get('pages', 'f');",
    'b/routes/api.php': "<?php Route::get('pages', 'f');",
    'c/routes/api.php': "<?php Route::get('pages', 'f');",
  });
  const routesDe = (nom) => elements.find((e) => e.path === nom + '/routes/api.php').routes;
  assert.deepEqual(routesDe('a'), ['/v2/pages']);
  assert.equal(routesDe('b'), undefined);
  assert.deepEqual(routesDe('c'), ['/pages']);
});

test('coût linéaire', () => {
  const debut = performance.now();
  const imbriques = "Route::middleware('auth')->group(function () {".repeat(10000);
  assert.deepEqual(extraire('php', '<?php ' + imbriques + "Route::get('ok', 'f');" + '});'.repeat(10000)).chemins, ['/ok']);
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
    return { liens, elements: m.elements, links: m.links };
  } finally { fs.rmSync(racine, { recursive: true, force: true }); }
}

test('les scripts intégrés et les formulaires visent les fichiers depuis la page', () => {
  const page = `<form action="ajax/save.php?x=1"></form><main></main>
    <script>document.querySelector('form').addEventListener('submit', () => fetch('../load.php'));</script>`;
  const php = '<?php echo 1; ?>' + page;
  const { liens, elements } = analyserRoutes({
    'vue/page.php': php, 'vue/page.html': page,
    'fragment.php': "<script>fetch('load.php')</script>",
    'vue/ajax/save.php': '<?php echo 1;', 'ajax/save.php': '<?php echo 2;', 'load.php': '<?php echo 3;',
  });
  assert.deepEqual(liens, ['fragment.php load.php', 'vue/page.html load.php', 'vue/page.html vue/ajax/save.php',
    'vue/page.php load.php', 'vue/page.php vue/ajax/save.php']);
  for (const ext of ['php', 'html']) {
    assert.deepEqual(elements.find((e) => e.path === 'vue/page.' + ext).features, { fetch: 1, events: 1, dom: 2 });
  }
});

test('ni le dossier du script ni un chemin concurrent à la racine ne tranchent une ambiguïté', () => {
  const { liens, elements, links } = analyserRoutes({
    'vue/page.html': '<script src="../js/app.js"></script>',
    'js/app.js': "fetch('ajax/save.php'); fetch('local.php'); fetch('/unique.php');",
    'js/local.php': '<?php echo 1;', 'vue/ajax/save.php': '<?php echo 2;', 'ajax/save.php': '<?php echo 3;',
    'www/unique.php': '<?php echo 4;',
  });
  assert.deepEqual(liens, ['js/app.js www/unique.php']);
  const script = elements.find((e) => e.path === 'js/app.js');
  assert.ok(!links.some((l) => l.from === script.id && l.kind === 'path'));
});

test('un script chargé depuis plusieurs pages ne devine ni dossier, ni extension', () => {
  const { liens } = analyserRoutes({
    'a.js': `$.post('ajax/x.php'); xhr.open("POST","local.php"); $.getJSON('commun.php');
      fetch('conflit.php'); fetch('/etat'); fetch('seul.js'); fetch('absent.php'); const url = 'seul.php';`,
    'un/page.php': '<script src="../a.js"></script>', 'deux/page.html': '<script src="/a.js?v=3"></script>',
    'un/local.php': '<?php echo 1;', 'un/conflit.php': '<?php echo 2;', 'deux/conflit.php': '<?php echo 3;',
    'ajax/x.php': '<?php echo 4;', 'public/commun.php': '<?php echo 5;',
    'seul.php': '<?php echo 6;', 'seul.js': 'f()', 'etat.js': 'g()', 'absent.php.js': 'h()',
  });
  assert.deepEqual(liens, ['a.js ajax/x.php', 'a.js public/commun.php', 'a.js un/local.php']);
});

test('chaque routeur Python garde son préfixe, même en présence de chaînes et d’appels imbriqués', () => {
  const e = extraire('py', `
api = APIRouter(
    tags=[tag(prefix='/faux')], # prefix='/commentaire'
    prefix="/api/ca",
)
bp = Blueprint("bp", __name__, url_prefix="/boutique")
@api.get("/ping")
@bp.route("/ping")
@app.get("/ping")
def ping(): pass
`);
  assert.deepEqual(e.chemins, ['/api/ca/ping', '/boutique/ping', '/ping']);
});

test('FastAPI cumule les préfixes et Flask remplace celui du Blueprint sur le seul objet importé', () => {
  const { liens, elements } = analyserRoutes({
    'public/a.html': "<script>fetch('/v1/ca/ping')</script>",
    'public/b.html': "<script>fetch('/boutique/ping')</script>",
    'public/c.html': "<script>fetch('/ping'); fetch('/ancien/ping')</script>",
    'server/main.py': `from . import ca as service
from .vues import bp as boutique
app.include_router(service.router, prefix='/v1')
app.include_router(service.router, prefix='/v2')
app.register_blueprint(boutique, url_prefix='/boutique')`,
    'server/ca.py': "router = APIRouter(prefix='/ca')\n@router.get('/ping')\ndef ping(): pass",
    'server/axa.py': "router = APIRouter(prefix='/axa')\n@router.get('/ping')\ndef ping(): pass",
    'server/vues.py': `bp = Blueprint('bp', __name__, url_prefix='/ancien')
autre = Blueprint('autre', __name__, url_prefix='/ailleurs')
@bp.route('/ping')
@autre.route('/ping')
def ping(): pass`,
  });
  const routesDe = (nom) => elements.find((e) => e.path === nom).routes;
  assert.deepEqual(routesDe('server/ca.py'), ['/v1/ca/ping', '/v2/ca/ping']);
  assert.deepEqual(routesDe('server/axa.py'), ['/axa/ping']);
  assert.deepEqual(routesDe('server/vues.py'), ['/boutique/ping', '/ailleurs/ping']);
  assert.deepEqual(liens, ['public/a.html server/ca.py', 'public/b.html server/vues.py']);
});

test('Express monte la racine et les paramètres par require direct, variable et import', () => {
  const { liens, elements } = analyserRoutes({
    'public/a.html': "<script>fetch('/api/users')</script>",
    'public/b.html': "<script>fetch('/api/users/3/orders')</script>",
    'public/c.html': "<script>fetch('/v2/3/orders')</script>",
    'public/d.html': "<script>fetch('/v3')</script>",
    'server/main.js': `import clients from './routes/users';
const autres = require('./routes/users');
app.use('/api/users', require('./routes/users'));
app.use('/v2/', autres);
app.use('/v3', clients);`,
    'server/routes/users.js': "router.get('/', f); router.get('/:id/orders', f); app.get('/etat', f); module.exports = router;",
    'server/app.test.js': "app.use('/faux', require('./routes/users'));",
  });
  const cible = elements.find((e) => e.path === 'server/routes/users.js');
  assert.deepEqual(cible.routes.sort(), ['/api/users', '/api/users/:id/orders', '/etat', '/v2', '/v2/:id/orders', '/v3', '/v3/:id/orders']);
  assert.equal(cible.features.routes, 7);
  assert.deepEqual(liens, [...'abcd'].map((lettre) => 'public/' + lettre + '.html server/routes/users.js'));
});

test('cinq appels HTTP retrouvent les routes Express, NestJS, Koa et Hono', () => {
  const { liens } = analyserRoutes({
    'a.html': "<script>fetch('/items')</script>",
    'b.html': "<script>fetch('/cats')</script>",
    'c.html': "<script>fetch('/cats/42')</script>",
    'd.html': "<script>fetch('/v1/x')</script>",
    'e.html': "<script>fetch('/api/y')</script>",
    'items.js': "router.route('/items').get(lire).post(creer)",
    'cats.ts': "@Controller('cats') export class Cats { @Get() liste() {} @Get(':id') un() {} }",
    'koa.js': "const router = new Router({ prefix: '/v1' }); router.get('/x', f)",
    'hono.ts': "const app = new Hono().basePath('/api'); app.get('/y', f)",
  });
  assert.deepEqual(liens, ['a.html items.js', 'b.html cats.ts', 'c.html cats.ts', 'd.html koa.js', 'e.html hono.ts']);
});

test('Express monte les chaînes de verbes et ignore les simples appels à route', () => {
  const { elements } = analyserRoutes({
    'main.js': "app.use('/v1', require('./items'))",
    'items.js': `router
      .route('/')
      .post(creer).get(lire);
      router.route('/:id').delete(retirer);
      router.route('/seul'); router.route('/autre').handler(f);
      client.route('/sortant').get(f);
      const exemple = "router.route('/texte').get(f)";
      module.exports = router;`,
  });
  assert.deepEqual(elements.find((e) => e.path === 'items.js').routes, ['/v1', '/v1/:id']);
});

test('NestJS limite chaque préfixe aux méthodes de la classe décorée', () => {
  assert.equal(routes(`
    @Controller({ version: '1', path: '/admin/' })
    @UseGuards(Auth) export class Admin {
      @Post('') creer() {}
      @Put('/a') modifier() {}
      @Patch('b') corriger() {}
      @Delete() retirer() {}
      @All('*') reste() {}
      @Get(variable) calcul() {}
    }
    @Controller({ path: '/vide' }) class Vide {}
    @Controller() class Base { @Get('etat') etat() {} }
    class Autre { @Get('ignore') a() {} @Get() b() {} @Get('/public') c() {} }
    const exemple = "@Get('/texte')";
  `), '/admin /admin/a /admin/b /admin/* /etat /public');
});

test('Koa et Hono isolent les routeurs et laissent les préfixes calculés de côté', () => {
  assert.equal(routes(`
    const a = new Router({ options: { prefix: '/non' }, prefix: '/a/' });
    const api = new Hono().basePath('/b');
    const c = new Router({ prefix: '/c' + version });
    const d = new Hono().basePath(base);
    const e = new Hono().basePath(\`/e/\${version}\`);
    a.get('/', h); api.post('/x', h); c.get('/y', h); d.get('/z', h); e.get('/w', h);
    autre.get('/local', h);
  `), '/a /b/x /y /z /w /local');
});

test('un préfixe calculé ou un import ambigu ne remplace pas les chemins locaux', () => {
  const { elements } = analyserRoutes({
    'main.py': `import a as vues
import b as vues
app.include_router(vues.router, prefix='/ambigu')
import a
app.include_router(a.router, prefix='/base' + version)`,
    'a.py': "router = APIRouter(prefix='/local')\n@router.get('/ping')\ndef ping(): pass",
    'b.py': "router = APIRouter(prefix=variable)\n@router.get('/ping')\ndef ping(): pass",
    'server/main.py': "import a\napp.include_router(a.router, prefix='/ambigu')",
    'server/a.py': "router = APIRouter()\n@router.get('/etat')\ndef etat(): pass",
    'server/main.js': "const r = require('./r'); app.use(base, r); app.use('/x', inconnu); // app.use('/faux', r)",
    'server/r.js': "router.get('/ping', f);",
  });
  const routesDe = (nom) => elements.find((e) => e.path === nom).routes;
  assert.deepEqual(routesDe('a.py'), ['/local/ping']);
  assert.deepEqual(routesDe('b.py'), ['/ping']);
  assert.deepEqual(routesDe('server/a.py'), ['/etat']);
  assert.deepEqual(routesDe('server/r.js'), ['/ping']);
});

test('un changement de montage actualise les adresses du routeur repris du cache', () => {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'waferscape-montage-'));
  try {
    fs.writeFileSync(path.join(racine, 'routes.py'), "router = APIRouter(prefix='/clients')\n@router.get('/ping')\ndef ping(): pass");
    const monter = (prefixe) => {
      fs.writeFileSync(path.join(racine, 'main.py'), `from routes import router as clients
app.include_router(clients, prefix='${prefixe}')`);
      const modele = analyser(racine);
      assert.deepEqual(modele.elements.find((e) => e.path === 'routes.py').routes, [prefixe + '/clients/ping']);
      return modele.analysis.cache;
    };
    monter('/v1');
    assert.equal(monter('/version2').reused, 1);
  } finally { fs.rmSync(racine, { recursive: true, force: true }); }
});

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

// Le lanceur sur un vrai dossier : analyse au démarrage, modèle servi par /api/model, bilan affiché, erreurs
// d'utilisation, port déjà pris. Le serveur est joué en processus enfant, sans fenêtre (`windowsHide`), sur un
// port que le système choisit.
import './francais.js';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { analyser } from '../analyzer/analyze.js';
import { generateDemo } from '../demo/generate-demo.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const SERVEUR = path.join(racine, 'bin', 'waferscape.js');
const attends = (ms) => new Promise((r) => setTimeout(r, ms));

// Petit projet écrit pour l'occasion : une page, son script, son réglage. Rendu, puis effacé en fin de test.
function projet(t, fichiers = {}) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'waferscape-cli-'));
  fs.writeFileSync(path.join(d, 'index.html'), '<!doctype html><html><head><script src="app.js"></script></head><body><a href="/x">x</a></body></html>');
  fs.writeFileSync(path.join(d, 'app.js'), "document.title = 'Waferscape';\n");
  fs.writeFileSync(path.join(d, '.waferscape.json'), '{"name":"Projet d\'essai"}');
  for (const [nom, contenu] of Object.entries(fichiers)) {
    fs.mkdirSync(path.dirname(path.join(d, nom)), { recursive: true });
    fs.writeFileSync(path.join(d, nom), contenu);
  }
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
}

function portLibre() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}

function lancer(args, locale = 'fr-FR') {
  const enfant = spawn(process.execPath, [SERVEUR, '--no-open', ...args], { cwd: racine, env: { ...process.env, LC_MESSAGES: locale }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const etat = { enfant, code: null, sortie: '', erreurs: '' };
  enfant.stdout.setEncoding('utf8').on('data', (d) => { etat.sortie += d; });
  enfant.stderr.setEncoding('utf8').on('data', (d) => { etat.erreurs += d; });
  etat.fin = new Promise((r) => enfant.once('close', (code) => { etat.code = code; r(etat); }));
  return etat;
}
// Lance le serveur et attend qu'il réponde ; un serveur qui s'arrête avant rend sa fin.
async function demarrer(args, locale) {
  const etat = lancer(args, locale);
  const port = Number(args[args.indexOf('--port') + 1]);
  const limite = Date.now() + 20000;
  for (;;) {
    if (etat.code !== null) throw new Error(`serveur arrêté (code ${etat.code}) : ${etat.erreurs}`);
    try { if ((await fetch(`http://127.0.0.1:${port}/`)).ok) break; } catch { /* pas encore prêt */ }
    if (Date.now() > limite) { etat.enfant.kill(); await etat.fin; throw new Error(`serveur muet : ${etat.sortie} ${etat.erreurs}`); }
    await attends(100);
  }
  return etat;
}
// Attend que le journal du serveur contienne `motif` (5 s au plus), et rend ce journal.
async function journal(etat, motif) {
  for (const limite = Date.now() + 5000; !motif.test(etat.sortie + etat.erreurs) && Date.now() < limite;) await attends(25);
  return etat.sortie + etat.erreurs;
}

test('un dossier en argument : il est analysé au démarrage et servi à la place de la démo', { timeout: 60000 }, async (t) => {
  const dossier = projet(t);
  const port = await portLibre();
  const etat = demarrer([dossier, '--port', String(port)]);
  t.after(() => etat.then((e) => e.enfant.kill()).catch(() => {}));
  const serveur = await etat;
  const texte = await journal(serveur, /Projet « /);
  // Ajouté après le lancement : la première page reçoit le modèle déjà construit, sans ce fichier.
  fs.writeFileSync(path.join(dossier, 'styles.css'), 'body { margin: 0; }\n');
  assert.match(texte, new RegExp(`Waferscape : http://127\\.0\\.0\\.1:${port}/`));
  assert.match(texte, /Projet « Projet d'essai » : 2 fichiers, 0 table, 1 lien \((?:[0-9]+ ms|[0-9]+(?:,[0-9])? s)\)\./);
  assert.doesNotMatch(texte, /\(démo\)/);

  const m = await (await fetch(`http://127.0.0.1:${port}/api/model`)).json();
  assert.equal(m.format, 'waferscape/0');
  assert.equal(m.project.name, "Projet d'essai");
  assert.equal(m.project.key, dossier.replace(/\\/g, '/').toLowerCase());
  assert.equal(m.racine, dossier, 'le serveur local donne le dossier du projet');
  assert.ok(!('racine' in analyser(dossier, { cache: false })), 'l analyseur seul ne le donne pas');
  assert.equal(m.elements[0].path, 'index.html');
  assert.ok(Array.isArray(m.models), 'la visionneuse reçoit la liste des modèles 3D');
  assert.equal(m.arretSeul, undefined);
  assert.ok(!m.elements.some((e) => e.path === 'styles.css'), 'pas de seconde analyse au premier chargement');
  const page = m.elements.find((e) => e.path === 'index.html'), script = m.elements.find((e) => e.path === 'app.js');
  assert.ok(m.links.some((l) => l.from === page.id && l.to === script.id && l.kind === 'include'), 'la page charge son script');
  assert.ok(fs.existsSync(path.join(dossier, '.waferscape-cache', 'extraits.json')), 'cache écrit dans le projet');

  // Chaque rechargement relance l'analyse (avec le cache) : le fichier ajouté apparaît.
  fs.appendFileSync(path.join(dossier, 'index.html'), '</html>\n');
  const relu = await (await fetch(`http://127.0.0.1:${port}/api/model`)).json();
  assert.ok(relu.elements.some((e) => e.path === 'styles.css'));
  assert.equal(relu.analysis.cache.reused, 1, 'le script inchangé n\'est pas relu');
});

test('/api/declarations : seul un fichier du dernier modèle est lu, à la demande', { timeout: 60000 }, async (t) => {
  const nom = 'src/a + b.js', dossier = projet(t, { [nom]: 'function avantOuvertureFiche() {}' }), port = await portLibre();
  const serveur = await demarrer([dossier, '--port', String(port)]);
  t.after(() => serveur.enfant.kill());
  const base = `http://127.0.0.1:${port}/api/`;
  const lire = (fichier) => fetch(base + 'declarations?' + new URLSearchParams({ fichier }));
  const modele = await (await fetch(base + 'model')).json();
  assert.ok(modele.elements.some((e) => e.path === nom));
  assert.ok(!JSON.stringify(modele).includes('avantOuvertureFiche'));
  fs.writeFileSync(path.join(dossier, nom), '// ligne 1\nfunction apres() {}');
  const reponse = await lire(nom);
  assert.equal(reponse.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await reponse.json(), [{ nom: 'apres', ligne: 2, genre: 'fonction' }]);
  const etranger = await new Promise((resolve, reject) => {
    http.get(base + 'declarations?fichier=app.js', { headers: { host: 'attacker.example' } }, (res) => {
      res.resume(); resolve(res.statusCode);
    }).on('error', reject);
  });
  assert.equal(etranger, 403);
  fs.writeFileSync(path.join(dossier, 'nouveau.js'), 'function cachee() {}');
  for (const f of ['nouveau.js', '.waferscape.json', '../app.js', 'src/../app.js', path.join(dossier, nom), '']) {
    assert.equal((await lire(f)).status, 404, f);
  }
  fs.unlinkSync(path.join(dossier, nom));
  assert.deepEqual(await (await lire(nom)).json(), []);
  await fetch(base + 'model');
  assert.equal((await lire(nom)).status, 404);
  assert.equal((await lire('nouveau.js')).status, 200);
});

test('/api/empreinte : dit si le projet a bougé depuis le modèle servi, sans erreur quand il est illisible', { timeout: 60000 }, async (t) => {
  const dossier = projet(t), port = await portLibre();
  const serveur = await demarrer([dossier, '--port', String(port)]);
  t.after(() => serveur.enfant.kill());
  const lire = async (chemin) => (await fetch(`http://127.0.0.1:${port}${chemin}`)).json();
  const { fingerprint } = (await lire('/api/model')).analysis;
  assert.deepEqual(await lire('/api/empreinte'), { fingerprint });
  fs.appendFileSync(path.join(dossier, 'app.js'), 'let suite;\n');
  assert.notEqual((await lire('/api/empreinte')).fingerprint, fingerprint);
  assert.equal((await lire('/api/empreinte')).fingerprint, (await lire('/api/model')).analysis.fingerprint, 'recharger remet la page à jour');
  fs.writeFileSync(path.join(dossier, '.waferscape.json'), '{');
  assert.deepEqual(await lire('/api/empreinte'), { fingerprint: null });
  // Même garde que les autres adresses : un domaine tiers pointé sur la boucle locale est refusé.
  const code = await new Promise((r) => http.get({ host: '127.0.0.1', port, path: '/api/empreinte', headers: { Host: 'ailleurs.example' } }, (res) => { res.resume(); r(res.statusCode); }));
  assert.equal(code, 403);
});

test('/api/empreinte n existe pas pour la démonstration', { timeout: 60000 }, async (t) => {
  const port = await portLibre();
  const serveur = await demarrer(['--demo', '--port', String(port)]);
  t.after(() => serveur.enfant.kill());
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/empreinte`)).status, 404);
  assert.equal((await (await fetch(`http://127.0.0.1:${port}/api/model`)).json()).analysis?.fingerprint, undefined);
});

test('cache rangé ailleurs : relu au passage suivant, et rien n est écrit dans le projet', (t) => {
  const dossier = projet(t), cache = path.join(projet(t), 'ailleurs');
  assert.deepEqual(analyser(dossier, { cache }).analysis.cache, { reused: 0, read: 2 });
  assert.deepEqual(analyser(dossier, { cache }).analysis.cache, { reused: 2, read: 0 });
  assert.ok(fs.existsSync(path.join(cache, 'extraits.json')));
  assert.ok(!fs.existsSync(path.join(dossier, '.waferscape-cache')));
});

test('la visionneuse ne demande que des adresses relatives : elle se sert aussi sous un sous-chemin', () => {
  const viewer = path.join(racine, 'viewer');
  for (const nom of fs.readdirSync(viewer).filter((n) => /\.(js|html)$/.test(n))) {
    const source = fs.readFileSync(path.join(viewer, nom), 'utf8');
    assert.doesNotMatch(source, /(?:fetch|EventSource|load|loadAsync)\(\s*['"`]\/|(?:src|href)="\/|:\s*"\/three/, nom);
  }
});

test('--no-cache : le dossier .waferscape-cache n est ni lu ni écrit', { timeout: 60000 }, async (t) => {
  const dossier = projet(t, { '.waferscape-cache/extraits.json': '{pas du JSON' });
  const port = await portLibre();
  const etat = demarrer([dossier, '--no-cache', '--port', String(port)]);
  t.after(() => etat.then((e) => e.enfant.kill()).catch(() => {}));
  await etat;
  const m = await (await fetch(`http://127.0.0.1:${port}/api/model`)).json();
  assert.deepEqual(m.analysis.cache, { reused: 0, read: 2 });
  assert.equal(fs.readFileSync(path.join(dossier, '.waferscape-cache', 'extraits.json'), 'utf8'), '{pas du JSON', 'cache en place intacté');
});

test('un réglage cassé pendant que le serveur tourne : /api/model répond 500 avec la cause, puis repart une fois réparé', { timeout: 60000 }, async (t) => {
  const dossier = projet(t);
  const port = await portLibre();
  const etat = demarrer([dossier, '--port', String(port)]);
  t.after(() => etat.then((e) => e.enfant.kill()).catch(() => {}));
  await etat;
  assert.ok((await fetch(`http://127.0.0.1:${port}/api/model`)).ok);
  fs.writeFileSync(path.join(dossier, '.waferscape.json'), '{"name": ');
  const refusee = await fetch(`http://127.0.0.1:${port}/api/model`);
  assert.equal(refusee.status, 500);
  assert.match(await refusee.text(), /^analyse impossible : \.waferscape\.json n'est pas du JSON valide \(ligne 1, colonne 10\) : le texte s'arrête avant la fin$/);
  fs.writeFileSync(path.join(dossier, '.waferscape.json'), '{"name":"Réparé"}');
  assert.equal((await (await fetch(`http://127.0.0.1:${port}/api/model`)).json()).project.name, 'Réparé');
});

test('sans dossier ni --demo : la démonstration, comme avant', { timeout: 60000 }, async (t) => {
  const port = await portLibre();
  const etat = demarrer(['--port', String(port)]);
  t.after(() => etat.then((e) => e.enfant.kill()).catch(() => {}));
  await etat;
  const m = await (await fetch(`http://127.0.0.1:${port}/api/model`)).json();
  assert.equal(m.project.name, 'Demo shop');
  assert.ok(!('racine' in m));
});

test('port 0 : la démo conserve la graine par défaut et les écritures entières exactes', { timeout: 30000 }, async () => {
  for (const seed of [undefined, '0', '-3', '+007.00', '.7e1', '-300e-2', '0e-500', '0x1e', '0b11', '0o10', '9007199254740992']) {
    const etat = lancer(['--port', '0', ...(seed === undefined ? [] : ['--seed', seed])]);
    try {
      const adresse = /http:\/\/127\.0\.0\.1:\d+\//;
      const sortie = await journal(etat, adresse);
      assert.match(sortie, adresse);
      const modele = await (await fetch(sortie.match(adresse)[0] + 'api/model')).json();
      assert.deepEqual(modele.elements, generateDemo({ seed: Number(seed ?? 7) }).elements, seed);
    } finally { etat.enfant.kill(); await etat.fin; }
  }
});

for (const [args, motif, locale] of [
  [['--port', '0', '--seed', 'abc'], /Graine invalide.*abc/],
  [['--port', '0', '--seed', '7.5'], /Graine invalide.*7\.5/],
  [['--port', '0', '--seed', '7.0000000000000001'], /Graine invalide.*7\.0000000000000001/],
  [['--port', '0', '--seed', '1e-500'], /Invalid seed.*1e-500/, 'en'],
  [['--port', '0', '--seed', '7', '--seed', '-2.9999999999999999'], /Invalid seed.*-2\.9999999999999999/, 'en'],
  [['--port', '0', '--seed', '9007199254740993'], /Graine invalide.*9007199254740993/],
  [['--port', '0', '--seed', '0x20000000000001'], /Invalid seed.*0x20000000000001/, 'en'],
  [['--port', '0', '--seed', 'Infinity'], /Invalid seed.*Infinity/, 'en'],
  [['--port', '0', '--seed', '  '], /Valeur manquante.*--seed/],
  [['--port', '0', '--seed'], /Valeur manquante.*--seed/],
  [['--port'], /Valeur manquante.*--port/],
  [['--seed', '--port', '0'], /Valeur manquante.*--seed/],
  [['--port', '--demo'], /Missing value.*--port/, 'en'],
  [['--port', '0', '--seed', '7', '--seed'], /Valeur manquante.*--seed/],
]) {
  test(`option numérique refusée avant écoute : ${args.join(' ')}`, { timeout: 30000 }, async (t) => {
    const etat = lancer(args, locale);
    t.after(() => etat.enfant.kill());
    const { code, sortie, erreurs } = await etat.fin;
    assert.equal(code, 2);
    assert.match(erreurs, motif);
    assert.equal(sortie, '');
  });
}

test('dossier absent, deux dossiers, réglage invalide : la cause en une ligne, code 2, rien d écouté', { timeout: 60000 }, async (t) => {
  const absent = path.join(os.tmpdir(), 'waferscape-inexistant');
  const cas = [
    [[absent], /« .+ » n'est pas un dossier\./],
    [[projet(t), projet(t)], /Un seul dossier attendu : « .+ » est en trop\./],
    [[projet(t, { '.waferscape.json': '{"exlude": []}' })], /\.waferscape\.json : clé « exlude » inconnue\./],
  ];
  for (const [args, motif] of cas) {
    const port = await portLibre();
    const { code, sortie, erreurs } = await lancer([...args, '--port', String(port)]).fin;
    assert.equal(code, 2, String(motif));
    assert.match(erreurs + sortie, motif);
    assert.doesNotMatch(erreurs + sortie, /Waferscape : |    at /, 'ni écoute, ni pile d\'appels');
  }
});

test('--help, --version, option inconnue : rien d écouté, code 0 ou 2', { timeout: 60000 }, async () => {
  const version = JSON.parse(fs.readFileSync(path.join(racine, 'package.json'), 'utf8')).version;
  const cas = [
    [['--help'], 0, /--port <n>/],
    [['-h'], 0, /Usage : waferscape/],
    [['--version'], 0, new RegExp(`^${version.replace(/\./g, '\\.')}\\s*$`)],
    [['--prot', '5000'], 2, /^Option inconnue : --prot \(waferscape --help pour la liste\)\.\s*$/],
    [['--nocache'], 2, /Option inconnue : --nocache/],
  ];
  for (const [args, attendu, motif] of cas) {
    const port = await portLibre();
    const { code, sortie, erreurs } = await lancer([...args, '--port', String(port)]).fin;
    assert.equal(code, attendu, args.join(' '));
    assert.match(sortie + erreurs, motif);
    assert.doesNotMatch(sortie + erreurs, /Waferscape : /, 'rien d écouté');
  }
});

test('port tenu par un Waferscape : le même projet rouvre sa page, un autre projet rend la main', { timeout: 90000 }, async (t) => {
  const port = await portLibre();
  const dossier = projet(t);
  const premier = demarrer([dossier, '--port', String(port)]);
  t.after(() => premier.then((e) => e.enfant.kill()).catch(() => {}));
  await premier;
  fs.writeFileSync(path.join(dossier, 'styles.css'), 'body { margin: 0; }\n');
  // Même dossier : sa page est rouverte, le premier continue.
  const pareil = await lancer([dossier, '--port', String(port)]).fin;
  assert.equal(pareil.code, 0, pareil.sortie + pareil.erreurs);
  assert.match(pareil.sortie, new RegExp(`Waferscape tourne déjà : http://127\\.0\\.0\\.1:${port}/`));
  // Autre projet, ou la démo : la main est rendue, avec la cause et la relance.
  for (const args of [[projet(t)], ['--demo']]) {
    const autre = await lancer([...args, '--port', String(port)]).fin;
    assert.equal(autre.code, 1, autre.sortie + autre.erreurs);
    assert.match(autre.erreurs, new RegExp(`Le port ${port} est tenu par un Waferscape qui sert un autre projet\\. Relance avec --port ${port + 1}\\.`));
    assert.doesNotMatch(autre.sortie + autre.erreurs, /tourne déjà/);
  }
  // Ces lancements ont seulement demandé qui tient le port : le modèle du lancement attend toujours sa page.
  const m = await (await fetch(`http://127.0.0.1:${port}/api/model`)).json();
  assert.ok(!m.elements.some((e) => e.path === 'styles.css'), 'le premier serveur continue, sans avoir donné son modèle');
});

test('port tenu par la démo : seule la même graine rouvre la page', { timeout: 60000 }, async (t) => {
  const premier = lancer(['--demo', '--port', '0']);
  t.after(async () => { premier.enfant.kill(); await premier.fin; });
  const adresse = /http:\/\/127\.0\.0\.1:\d+\//;
  const sortie = await journal(premier, adresse);
  assert.match(sortie, adresse);
  const url = new URL(sortie.match(adresse)[0]);
  const relancer = (args, locale) => lancer([...args, '--port', url.port], locale).fin;

  const pareil = await relancer(['--seed', '7']);
  assert.equal(pareil.code, 0, pareil.erreurs);
  assert.ok(pareil.sortie.includes('Waferscape tourne déjà : ' + url.href));
  for (const [args, locale, motif] of [
    [['--demo', '--seed', '8'], 'fr', /démo avec une autre graine/],
    [['--seed', '0'], 'en', /demo with a different seed/],
    [[projet(t)], 'fr', /sert la démo/],
  ]) {
    const autre = await relancer(args, locale);
    assert.equal(autre.code, 1, autre.sortie + autre.erreurs);
    assert.match(autre.erreurs, motif);
    if (url.port === '65535') assert.match(autre.erreurs, /autre port|another port/);
    else assert.ok(autre.erreurs.includes('--port ' + (Number(url.port) + 1)));
    assert.doesNotMatch(autre.sortie, /tourne déjà|already running/);
  }
  const modele = await (await fetch(new URL('api/model', url))).json();
  const attendu = generateDemo({ seed: 7 });
  assert.deepEqual(modele.project, attendu.project);
  assert.deepEqual(modele.elements, attendu.elements);
});

test('terminal anglais et navigateur français dès la première page, sans seconde analyse', { timeout: 60000 }, async (t) => {
  const dossier = projet(t, { '.waferscape.json': '{"exclude":["*.html","app.js"]}', 'bundle.min.js': 'x' });
  const port = await portLibre();
  const serveur = await demarrer([dossier, '--port', String(port)], 'de-DE');
  t.after(() => serveur.enfant.kill());
  const sortie = await journal(serveur, /Nothing to draw/);
  assert.match(sortie, /0 files, 0 tables, 0 links/);
  assert.match(sortie, /Nothing to draw/);
  assert.match(await journal(serveur, /bundled file/), /1 minified or bundled file skipped/);
  const api = (locale) => fetch(`http://127.0.0.1:${port}/api/model`, { headers: { 'Accept-Language': locale } });
  fs.writeFileSync(path.join(dossier, 'apres.css'), 'body {}');
  const premier = await (await api('fr-CA')).json();
  assert.match(premier.analysis.empty, /^Rien à dessiner/);
  assert.match(premier.analysis.limits[0], /1 fichier compressé/);
  assert.equal(premier.analysis.files, 0);
  assert.equal((await (await api('en-US')).json()).analysis.files, 1);
  fs.writeFileSync(path.join(dossier, '.waferscape.json'), '{"rules":[{"layer":"abc","path":"*"}]}');
  assert.match(await (await api('en')).text(), /Analysis failed: .*unknown layer/);
  assert.match(await (await api('fr')).text(), /analyse impossible : .*couche « abc » inconnue/);
});

test('aide et erreurs suivent la langue du terminal', async () => {
  assert.match((await lancer(['--help'], 'fr_CA.UTF-8').fin).sortie, /Affiche cette aide/);
  assert.match((await lancer(['--help'], 'en-GB').fin).sortie, /Shows this help/);
  assert.match((await lancer(['--port', 'abc'], 'es').fin).erreurs, /Invalid port/);
});

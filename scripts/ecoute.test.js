// Mise en écoute du serveur local : port occupé, port refusé, arrêt seul.
// Le serveur est joué en processus enfant, sans fenêtre (`windowsHide`), sur un port que le système choisit.
import './francais.js';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createVeille } from '../bin/ecoute.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const attends = (ms) => new Promise((r) => setTimeout(r, ms));

async function portLibre() {
  const s = http.createServer();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const { port } = s.address();
  await new Promise((r) => s.close(r));
  return port;
}

async function servir(handler) {
  const s = http.createServer(handler);
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return s;
}

function lancer(args) {
  const proc = spawn(process.execPath, ['bin/waferscape.js', '--demo', '--no-open', ...args], { cwd: racine, windowsHide: true });
  let sortie = '';
  proc.stdout.setEncoding('utf8').on('data', (d) => { sortie += d; });
  proc.stderr.setEncoding('utf8').on('data', (d) => { sortie += d; });
  return { proc, fin: new Promise((r) => proc.on('close', (code) => r({ code, sortie }))) };
}

// Attend que le serveur réponde sur /api/model (10 s au plus).
async function pret(port) {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`http://127.0.0.1:${port}/api/model`)).ok) return; } catch { /* pas encore */ }
    await attends(100);
  }
  assert.fail(`le serveur n'a pas répondu sur le port ${port}`);
}

test('un port tenu par un autre programme est refusé : code 1, message, pas de « tourne déjà »', async () => {
  const cas = [
    ['un service sans rapport', 'text/html', 'Bonjour.'],
    ['un service qui répond aussi sur /api/model', 'application/json', '{"format":"autre/1","elements":[]}'],
    ['un service qui ne répond jamais', null, null],
  ];
  for (const [nom, type, corps] of cas) {
    const tiers = await servir((req, res) => { if (type) { res.writeHead(200, { 'Content-Type': type }); res.end(corps); } });
    const port = tiers.address().port;
    try {
      const { fin } = lancer(['--port', String(port)]);
      const { code, sortie } = await Promise.race([fin, attends(8000).then(() => ({ code: 'non terminé', sortie: '' }))]);
      assert.equal(code, 1, nom);
      assert.match(sortie, new RegExp(`Le port ${port} est occupé par un autre programme`), nom);
      assert.doesNotMatch(sortie, /tourne déjà|Error|    at /, nom);
    } finally { tiers.closeAllConnections(); tiers.close(); }
  }
});

test('un port tenu par un autre Waferscape : « tourne déjà », code 0, et le premier continue', async (t) => {
  const port = await portLibre();
  const premier = lancer(['--port', String(port)]);
  t.after(() => premier.proc.kill());
  await pret(port);
  const { code, sortie } = await lancer(['--port', String(port)]).fin;
  assert.equal(code, 0);
  assert.match(sortie, new RegExp(`Waferscape tourne déjà : http://127.0.0.1:${port}/`));
  assert.equal((await fetch(`http://127.0.0.1:${port}/`)).status, 200);
});

test('sans --arret-seul, la page ne reçoit pas le signal et /api/flux n existe pas', async (t) => {
  const port = await portLibre();
  const serveur = lancer(['--port', String(port)]);
  t.after(() => serveur.proc.kill());
  await pret(port);
  assert.equal('arretSeul' in await (await fetch(`http://127.0.0.1:${port}/api/model`)).json(), false);
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/flux`)).status, 404);
});

test('avec --arret-seul, la page reçoit le signal et /api/flux reste ouverte', async (t) => {
  const port = await portLibre();
  const serveur = lancer(['--port', String(port), '--arret-seul']);
  t.after(() => serveur.proc.kill());
  await pret(port);
  assert.equal((await (await fetch(`http://127.0.0.1:${port}/api/model`)).json()).arretSeul, true);
  const flux = await fetch(`http://127.0.0.1:${port}/api/flux`);
  t.after(() => flux.body.cancel().catch(() => {}));
  assert.equal(flux.status, 200);
  assert.match(flux.headers.get('content-type'), /text\/event-stream/);
});

// Horloge pilotée : le délai de la veille n'avance qu'avec `tick`, et chaque ouverture ou fermeture de page
// est attendue côté serveur. Un poste chargé ralentit le test sans changer son résultat.
test('arrêt seul : le serveur reste tant qu une page tient /api/flux, et sort après la dernière fermée', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let arrets = 0, tenue;
  const veille = createVeille(200, () => arrets++);
  const serveur = await servir((req, res) => {
    veille.tenir(res);
    // Écouteur posé après celui de la veille : quand il passe, le délai d'arrêt est déjà armé.
    tenue(new Promise((r) => res.on('close', r)));
  });
  const pages = [];
  t.after(() => { pages.forEach((p) => p.destroy()); serveur.closeAllConnections(); serveur.close(); });
  // Rend la page une fois que le serveur la tient ; `fermer` rend la main quand il a vu la connexion se fermer.
  const ouvrirPage = async () => {
    let page;
    const { fermee } = await new Promise((r) => {
      tenue = (fermee) => r({ fermee });
      page = http.get({ host: '127.0.0.1', port: serveur.address().port, path: '/api/flux' });
      page.on('error', () => {}); // fermée par nous, parfois avant d'avoir lu la réponse : « socket hang up » attendu
      pages.push(page);
    });
    return { fermer: () => { page.destroy(); return fermee; } };
  };
  veille.demarrer();
  const page = await ouvrirPage();
  t.mock.timers.tick(10_000);
  assert.equal(arrets, 0, 'une page ouverte retient le serveur');
  await page.fermer();
  // Une page rouverte avant le délai annule l'arrêt.
  t.mock.timers.tick(199);
  const rouverte = await ouvrirPage();
  t.mock.timers.tick(10_000);
  assert.equal(arrets, 0, 'une page rouverte annule l arrêt');
  await rouverte.fermer();
  t.mock.timers.tick(199);
  assert.equal(arrets, 0, 'pas d arrêt avant la fin du délai');
  t.mock.timers.tick(1);
  assert.equal(arrets, 1, 'la dernière page fermée arrête le serveur');
});

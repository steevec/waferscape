// Entrées imprévues : une adresse mal formée ne doit pas arrêter le serveur local, et un modèle
// incomplet doit s'afficher entier au lieu de perdre des bâtiments ou de planter la scène.
import './francais.js';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { generateDemo } from '../demo/generate-demo.js';
import { layoutRadial, RING_LAYERS } from '../viewer/layout.js';
import { buildCity } from '../viewer/city.js';
import { buildCore, buildElement } from '../viewer/kit.js';

// ---- Modèles imparfaits ---------------------------------------------------------------------------

const GENRES = ['entry', 'page', 'component', 'style', 'class', 'functions', 'routes', 'test', 'model', 'table'];
const COUCHES = ['front', 'server', 'data', 'database'];

function element(i, champs = {}) {
  return { id: 'e' + i, name: 'Élément ' + i, layer: COUCHES[i % 4], module: i % 2 ? 'a' : 'b', kind: GENRES[1 + (i % 8)], lines: 40 + i * 15, complexity: 0.2 + (i % 5) * 0.1, features: { dom: 2, sql: 3 }, ...champs };
}
// Modèle complet de vingt bâtiments et d'une interface ; `elements` remplace, `extra` complète.
function modele({ elements, ...extra } = {}) {
  return { project: { name: 'Boutique' }, layers: ['interface', ...COUCHES], modules: ['a', 'b'], links: [], elements: elements || [element(0, { layer: 'interface', module: '*', kind: 'entry', lines: 420, complexity: 0.75 }), ...Array.from({ length: 20 }, (_, i) => element(i + 1))], ...extra };
}

// La disposition place tout `attendu` éléments, avec des coordonnées et des rayons finis.
function verifier(model, attendu = model.elements.length) {
  const L = layoutRadial(model);
  assert.equal(L.placed.length + (L.core ? 1 : 0), attendu, 'éléments placés');
  assert.deepEqual(L.ignores, [], 'rien ignoré');
  const valeurs = [L.R0, L.Rmax, ...L.rings.flatMap((g) => [g.Ra, g.Rb]), ...L.sectors.flatMap((s) => [s.t0, s.t1]), ...L.placed.flatMap((p) => [p.x, p.z, p.r, p.s, p.theta])];
  assert.ok(valeurs.every(Number.isFinite), 'aucune coordonnée infinie ni NaN');
  return L;
}

// Sans navigateur : un `document` réduit à ce qu'utilise CSS2DObject, et une matière factice
// unique pour toutes les teintes (une matière neuve à chaque appel fait exploser le nombre de maillages).
globalThis.document = { createElement: () => ({ className: '', textContent: '', style: {}, setAttribute() {} }), querySelectorAll: () => [] };
globalThis.ResizeObserver = class { observe() {} };
function matieres() {
  const matiere = {};
  const M = { parts: new Map() };
  for (const nom of ['ceramic', 'rempart', 'gunmetal', 'circuit', 'deep', 'glass', 'metal', 'chrome', 'smooth', 'light', 'dark']) M[nom] = () => matiere;
  return M;
}
// Tout maillage d'un groupe a une géométrie finie (une taille NaN donne un bâtiment invisible).
function verifierGeometrie(groupe) {
  let maillages = 0;
  groupe.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.computeBoundingSphere(); maillages++;
    assert.ok(Number.isFinite(o.geometry.boundingSphere.radius), 'géométrie finie');
  });
  assert.ok(maillages > 0, 'au moins un maillage');
}

test('disposition : deux interfaces, une couche inconnue et un module non déclaré placent tout', () => {
  const base = verifier(modele());
  assert.deepEqual(base.rings.map((g) => g.layer), COUCHES, 'anneaux du modèle complet inchangés');

  const deuxInterfaces = modele({ elements: [element(0, { layer: 'interface', kind: 'entry' }), element(1, { layer: 'interface', kind: 'page' }), ...Array.from({ length: 19 }, (_, i) => element(i + 2))] });
  const L1 = verifier(deuxInterfaces);
  assert.equal(L1.rings[0].layer, 'interface', 'la seconde interface a son anneau, autour du cœur');

  const coucheInconnue = modele({ elements: modele().elements.map((e, i) => (i === 5 ? { ...e, layer: 'config' } : e)) });
  const L2 = verifier(coucheInconnue);
  assert.equal(L2.rings.at(-1).layer, 'config', 'la couche inconnue ferme la marche');

  const moduleFantome = modele({ elements: modele().elements.map((e, i) => (i === 3 ? { ...e, module: 'outils' } : e)) });
  assert.ok(verifier(moduleFantome).sectors.some((s) => s.module === 'outils'), 'secteur créé pour le module non déclaré');
});

test('disposition : `complexity` et `lines` absentes, traits non numériques, entrées vides', () => {
  const sans = ({ complexity, lines, ...e }) => e;
  verifier(modele({ elements: modele().elements.map((e, i) => (i % 3 ? sans(e) : { ...e, features: { columns: 'beaucoup', sql: -1, dom: 4 }, lines: -8 })) }));
  const ordre = verifier(modele({ layers: ['database', 'front', 'interface'] }));
  assert.deepEqual(ordre.rings.map((g) => g.layer), ['database', 'front', 'server', 'data'], 'ordre des anneaux lu dans le modèle');
  verifier(modele({ layers: [], modules: [] }), 21);

  const vide = layoutRadial({ elements: [null, element(0)] });
  assert.equal(vide.placed.length, 1);
  assert.deepEqual(vide.ignores, ["l'entrée n°1 n'est pas un élément"]);
  const musele = layoutRadial({ elements: [element(0, { layer: 'interface' }), element(1), { id: 'e2', name: 'Perdu', kind: 'page' }, 'hors-jeu'] });
  assert.deepEqual(musele.ignores, ["l'entrée n°4 n'est pas un élément"]);
});

test('disposition : la démo (graine 7) place chacun de ses éléments, anneaux et secteurs compris', () => {
  const model = generateDemo({ seed: 7 });
  assert.equal(model.elements.length, 166);
  const L = verifier(model);
  assert.deepEqual(L.rings.map((g) => g.layer), COUCHES);
  assert.deepEqual(L.sectors.map((s) => s.module), model.modules);
});

test('bâtiments : chaque genre se construit sans `features`, sans `lines` ni `complexity`', () => {
  const M = matieres();
  for (const kind of GENRES) verifierGeometrie(buildElement(M, { id: 'x' + kind, kind }, 3));
  verifierGeometrie(buildElement(M, { id: 'inconnu', kind: 'plugin' }, 3));
  verifierGeometrie(buildElement(M, { id: 'nul', kind: 'class', lines: 'beaucoup', complexity: NaN, features: { methods: 'abc' } }, 3));
  verifierGeometrie(buildCore(M, { id: 'coeur' }, 13));
});

test('cœur : ses hauteurs suivent son rayon, sous plafond, sans changer la démo', () => {
  // Une matière distincte par nom : les maillages restent séparés, le premier est la coque (posée en premier).
  const M = { parts: new Map() };
  for (const nom of ['ceramic', 'rempart', 'gunmetal', 'circuit', 'deep', 'glass', 'metal', 'chrome', 'smooth', 'light', 'dark']) M[nom] = () => ({ nom });
  const couronne = (e, R) => {
    const g = buildCore(M, e, R);
    verifierGeometrie(g);
    g.children[0].geometry.computeBoundingBox();
    return g.children[0].geometry.boundingBox.max.y;
  };
  // Les sommets sont rangés en float32 : 5,2 y devient 5,1999998.
  const proche = (mesure, attendu) => assert.ok(Math.abs(mesure - attendu) < 1e-4, `${mesure} attendu ${attendu}`);
  const { core, R0 } = layoutRadial(generateDemo({ seed: 7 }));
  proche(couronne(core, R0), 5.2);
  assert.equal(couronne(core, 8), couronne(core, R0), 'plus petit que la démo : jamais aplati');
  proche(couronne(core, R0 * 2), 10.4);
  proche(couronne(core, 164), 5.2 * 6);
  assert.equal(couronne(core, 770), couronne(core, 164), 'plafond');
});

test('ville : la scène s\'assemble sur un modèle incomplet', () => {
  const elements = [element(0, { layer: 'interface', kind: 'entry', complexity: undefined }), element(1, { layer: 'interface', kind: 'page' }), element(2, { layer: 'config', module: 'outils', lines: undefined })];
  const { city, pickables, layout } = buildCity({ elements, links: [{ from: 'e0', to: 'e2' }] }, matieres());
  assert.equal(layout.placed.length + 1, elements.length);
  assert.deepEqual(layout.ignores, []);
  assert.ok(pickables.length > 0);
  verifierGeometrie(city);
});

// ---- Serveur local --------------------------------------------------------------------------------

const SERVEUR = fileURLToPath(new URL('../bin/waferscape.js', import.meta.url));
const PAUSE = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function portLibre() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}
function demander(port, chemin) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: chemin }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); }).on('error', reject);
  });
}
// Requête écrite à la main sur la socket : pour les adresses que le client HTTP de Node refuse lui-même.
function demanderBrut(port, chemin) {
  return new Promise((resolve, reject) => {
    const s = net.connect(port, '127.0.0.1', () => s.write(`GET ${chemin} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n`));
    let reponse = '';
    s.setEncoding('latin1');
    s.on('data', (d) => { reponse += d; });
    s.on('end', () => resolve(reponse));
    s.on('error', reject);
  });
}
function lancer(args) {
  const enfant = spawn(process.execPath, [SERVEUR, '--demo', '--no-open', ...args], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const etat = { enfant, code: null, sortie: '', erreurs: '' };
  enfant.stdout.on('data', (d) => { etat.sortie += d; });
  enfant.stderr.on('data', (d) => { etat.erreurs += d; });
  enfant.on('exit', (code) => { etat.code = code; });
  return etat;
}
// Démarre le serveur sur un port libre et attend qu'il réponde.
async function demarrer(args) {
  const port = await portLibre();
  const etat = lancer(['--port', port, ...args]);
  const fin = new Promise((resolve) => etat.enfant.once('exit', resolve));
  try {
    const limite = Date.now() + 15000;
    for (;;) {
      if (etat.code !== null) throw new Error(`serveur arrêté (code ${etat.code}) : ${etat.erreurs}`);
      try { if ((await demander(port, '/')) === 200) break; } catch { /* pas encore prêt */ }
      if (Date.now() > limite) throw new Error(`serveur muet : ${etat.sortie} ${etat.erreurs}`);
      await PAUSE(100);
    }
  } catch (err) { etat.enfant.kill(); await fin; throw err; }
  return Object.assign(etat, { port, fin }); // même objet : les journaux arrivent après
}

test('serveur : une adresse mal formée reçoit 400 et le serveur continue', { timeout: 40000 }, async () => {
  const s = await demarrer([]);
  try {
    for (const chemin of ['/%E0%A4%A', '/viewer/main.js%ZZ', '/viewer/%00']) {
      assert.equal(await demander(s.port, chemin), 400, chemin);
    }
    assert.match(await demanderBrut(s.port, '//['), /^HTTP\/1\.1 400/, 'adresse illisible pour la classe URL');
    assert.equal(await demander(s.port, '/viewer/..%5c..%5cpackage.json'), 403, 'sortie du dossier toujours refusée');
    assert.equal(await demander(s.port, '/viewer/inconnu.js'), 404);
    assert.equal(await demander(s.port, '/'), 200, 'la page est servie après les requêtes refusées');
    assert.equal(await demander(s.port, '/api/model'), 200);
    // Les journaux du processus arrivent par un tube, après les réponses.
    for (const limite = Date.now() + 3000; !/\(400\) : Invalid URL/.test(s.erreurs) && Date.now() < limite;) await PAUSE(50);
    // Les motifs restent en ASCII : le journal du serveur est relu octet pour octet, pas son orthographe.
    assert.equal((s.erreurs.match(/\(400\) : /g) || []).length, 4, 'quatre refus, chacun journalisé');
    for (const raison of ['URI malformed', 'octet nul dans le chemin', 'Invalid URL']) assert.ok(s.erreurs.includes(raison), raison);
  } finally { s.enfant.kill(); await s.fin; }
});

// Rebinding DNS : une page tierce dont le domaine pointe sur 127.0.0.1 envoie son propre Host.
test('serveur : un en-tête Host étranger à la boucle locale reçoit 403', { timeout: 40000 }, async () => {
  const s = await demarrer([]);
  const avecHote = (host) => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: s.port, path: '/api/model', headers: { host } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); }).on('error', reject);
  });
  try {
    for (const host of [`attacker.example:${s.port}`, 'attacker.example', `127.0.0.1.attacker.example:${s.port}`, `localhost:${s.port + 1}`, `localhost:${s.port}@x`]) {
      assert.equal(await avecHote(host), 403, host);
    }
    for (const host of [`127.0.0.1:${s.port}`, `localhost:${s.port}`, `LOCALHOST:${s.port}`, `[::1]:${s.port}`, 'localhost']) {
      assert.equal(await avecHote(host), 200, host);
    }
  } finally { s.enfant.kill(); await s.fin; }
});

// Cinq démarrages de Node : environ 200 ms chacun à vide, mais plus de 20 s à la suite sur une machine saturée.
// D'où le lancement de front et le délai large. « close » et non « exit » : le message d'erreur est alors lu en entier.
test('serveur : un port invalide s\'explique et rend le code 2', { timeout: 60000 }, async () => {
  await Promise.all(['abc', '70000', '-1', '1e3', '4173x'].map(async (port) => {
    const etat = lancer(['--port', port]);
    await new Promise((resolve) => etat.enfant.once('close', resolve));
    assert.equal(etat.code, 2, port);
    assert.match(etat.erreurs, /Port invalide : « [\s\S]*» \(entier de 0 à 65535 attendu\)\./);
  }));
});

// Deux bâtiments ne doivent jamais se recouvrir, quel que soit le nombre
// de modules. Avant la correction du 16/12/2026 (viewer/layout.js), un secteur étroit posait quand
// même son plus gros bâtiment, à cheval sur l'avenue : 9 paires recouvrées à 24 modules, 463 à 80.
import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { cadrageDepart, cadrageProche, cadrageZone, couchesDe, dansZone, directionDepart, layoutRadial } from '../viewer/layout.js';
import { generateDemo } from '../demo/generate-demo.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const COUCHE = { page: 'front', component: 'front', style: 'front', routes: 'server', class: 'server', functions: 'server', test: 'server', model: 'data', table: 'database' };

// Projet fictif de n modules de 6 éléments : page, routes, dépôt, table, puis 2 tirés au sort.
function modeleLarge(n, seed = 1) {
  const r = rng(seed), pick = (a) => a[Math.floor(r() * a.length)], skew = () => Math.pow(r(), 1.8);
  const elements = [], add = (e) => { e.id = 'e' + elements.length; elements.push(e); return e; };
  add({ name: 'index.html', layer: 'interface', module: '*', kind: 'entry', lines: 420, complexity: 0.75, features: {} });
  for (let m = 0; m < n; m++) {
    const module = 'module' + m;
    const tirage = (kind) => {
      if (kind === 'table') { const cols = Math.round(3 + r() * 29); return { kind, lines: cols, complexity: cols / 32, features: { columns: cols } }; }
      return { kind, lines: Math.round(40 + skew() * 1200), complexity: skew(), features: {} };
    };
    for (const kind of ['page', 'routes', 'model', 'table', pick(Object.keys(COUCHE)), pick(Object.keys(COUCHE))]) {
      add({ ...tirage(kind), name: module + '-' + kind, layer: COUCHE[kind], module });
    }
  }
  return { project: { name: 'Projet large' }, layers: ['interface', 'front', 'server', 'data', 'database'], modules: elements.map((e) => e.module), links: [], elements };
}

// Deux bâtiments carrés, tournés chacun vers l'extérieur, se recouvrent-ils réellement ? Deux
// formes convexes se recouvrent s'il n'existe aucun axe (normale d'un côté de l'une ou de l'autre)
// qui les sépare.
function seRecouvrent(a, b) {
  const vecteurs = (p) => [[Math.cos(p.theta), -Math.sin(p.theta)], [Math.sin(p.theta), Math.cos(p.theta)]];
  const [xa, za, xb, zb] = [...vecteurs(a), ...vecteurs(b)], dx = a.x - b.x, dz = a.z - b.z;
  const portee = (axe, x, z, p) => (p.s / 2) * (Math.abs(axe[0] * x[0] + axe[1] * x[1]) + Math.abs(axe[0] * z[0] + axe[1] * z[1]));
  return [xa, za, xb, zb].every((axe) => Math.abs(dx * axe[0] + dz * axe[1]) <= portee(axe, xa, za, a) + portee(axe, xb, zb, b));
}

// Paires qui se recouvrent, même dans un quartier, et coins sortis du secteur ou de l'anneau.
function conflits(L) {
  let paires = 0; const sortis = [];
  for (const p of L.placed) {
    // Secteur du module dans l'anneau du bâtiment (il y déborde sur l'angle prêté par un absent).
    const g = L.rings.find((g) => g.layer === p.e.layer);
    const sec = g.secteurs.find((s) => s.module === p.e.module);
    const h = p.s / 2, angle = Math.atan2(h, p.r - h) + L.AVENUE / 2 / (p.r - h);
    if (!(h > 0 && p.r - h >= g.Ra && Math.hypot(p.r + h, h) <= g.Rb &&
      p.theta - angle >= sec.t0 && p.theta + angle <= sec.t1)) sortis.push(p.e.id);
  }
  for (let i = 0; i < L.placed.length; i++) for (let j = i + 1; j < L.placed.length; j++) {
    if (seRecouvrent(L.placed[i], L.placed[j])) paires++;
  }
  return { paires, sortis };
}

test('la démo densifie aussi ses quartiers les plus vides', () => {
  const L = layoutRadial(generateDemo());
  assert.deepEqual(conflits(L), { paires: 0, sortis: [] });
  assert.ok(L.Rmax < 77, `rayon ${L.Rmax}`);
  let bati = 0, surface = 0;
  for (const g of L.rings) for (const s of g.secteurs) {
    const aire = (g.Rb ** 2 - g.Ra ** 2) * (s.t1 - s.t0) / 2;
    const part = L.placed.filter((p) => p.e.layer === g.layer && p.e.module === s.module)
      .reduce((a, p) => a + p.s ** 2, 0);
    assert.ok(part / aire > 0.085, `${g.layer}/${s.module} : ${part / aire}`);
    bati += part;
    surface += aire;
  }
  // Avant l'agrandissement : 25,8 % des secteurs et 3,4 % du moins occupé.
  assert.ok(bati / surface > 0.38, `part bâtie ${bati / surface}`);
});

test('aucun bâtiment ne recouvre son voisin, de 8 à 160 modules', () => {
  for (const n of [8, 16, 24, 40, 80, 160]) {
    const L = layoutRadial(modeleLarge(n));
    assert.equal(L.placed.length, n * 6, `${n} modules : tout est placé`);
    const { paires, sortis } = conflits(L);
    assert.deepEqual({ paires, sortis }, { paires: 0, sortis: [] }, `${n} modules`);
  }
});

test('le cœur grandit avec le nombre de modules et reste borné', () => {
  const coeur = (n) => layoutRadial(modeleLarge(n)).R0;
  assert.ok(coeur(8) < coeur(24) && coeur(24) < coeur(80), 'plus de modules, plus grand cœur');
  // Le pire cas : autant de modules que d'éléments, chacun portant le plus large bâtiment possible.
  const monstres = { layers: ['interface', 'front'], modules: [], links: [], elements: Array.from({ length: 400 }, (_, i) => ({ id: 'm' + i, layer: 'front', module: 'mod' + i, kind: 'page', lines: 1e6, complexity: 1, features: {} })) };
  const L = layoutRadial(monstres);
  // 400 côtés de 9 posés côte à côte font 4 800 d'arc : aucun cercle ne fait moins de ~770 de rayon.
  assert.ok(Number.isFinite(L.R0) && L.R0 < 1100, `cœur borné (${L.R0.toFixed(1)})`);
  assert.equal(conflits(L).paires, 0);
});

test('un module presque vide garde sa place parmi des modules chargés', () => {
  const model = modeleLarge(60);
  model.elements.push({ id: 'peu', name: 'petit', layer: 'front', module: 'annexe', kind: 'style', lines: 3, complexity: 0.1, features: {} });
  const L = layoutRadial(model);
  assert.ok(L.sectors.some((s) => s.module === 'annexe' && s.t1 > s.t0), 'secteur non vide');
  assert.deepEqual(conflits(L), { paires: 0, sortis: [] });
});

// Projet déséquilibré, à la kanboard : un module racine chargé côté serveur, 29 petits modules dont
// chacun tient dans une seule couche, tirée au sort.
function modeleDesequilibre(seed) {
  const r = rng(seed), couches = ['front', 'server', 'data', 'database'];
  const elements = [{ id: 'coeur', layer: 'interface', module: '*', kind: 'entry', lines: 400, complexity: 0.6, features: {} }];
  const add = (module, layer, n) => { for (let i = 0; i < n; i++) elements.push({ id: `${module}/${elements.length}`, layer, module, kind: 'class', lines: Math.round(200 + r() * 2000), complexity: r(), features: {} }); };
  add('racine', 'server', 50); add('racine', 'front', 6);
  for (let m = 0; m < 29; m++) add('m' + m, couches[Math.floor(r() * 4)], 2 + Math.floor(r() * 7));
  return { layers: ['interface', ...couches], modules: [], links: [], elements };
}

test('un projet déséquilibré remplit son disque (part de surface bâtie)', () => {
  // Avant le 17/12/2026 (secteurs au prorata de l'emprise totale, cœur à la règle des trois quarts),
  // graines 1 à 5 : disque de 224 à 229, 7,7 à 9,0 % de surface bâtie ; puis 190 à 200, 10,2 à 12,1 % ;
  // depuis que l'angle d'un module absent d'un anneau est prêté à ses voisins, 148 à 153, 17,9 à 19,5 %.
  for (const seed of [1, 2, 3, 4, 5]) {
    const L = layoutRadial(modeleDesequilibre(seed));
    const plein = L.placed.reduce((a, p) => a + p.s * p.s, 0) / (Math.PI * L.Rmax ** 2);
    assert.ok(plein > 0.16, `graine ${seed} : ${(100 * plein).toFixed(1)} % bâtis`);
    assert.deepEqual(conflits(L), { paires: 0, sortis: [] }, `graine ${seed}`);
    // Le secteur d'un module dans chacun de ses anneaux contient son secteur : l'alignement radial tient.
    for (const g of L.rings) for (const s of g.secteurs) {
      const m = L.sectors.find((x) => x.module === s.module);
      assert.ok(s.t0 <= m.t0 + 1e-9 && s.t1 >= m.t1 - 1e-9, `graine ${seed} : ${s.module} dans ${g.layer}`);
    }
  }
});

// Petits projets : à disque égal, la disposition sans prêt d'angle gagnait et laissait des plaques noires
// nues là où un module n'a rien (ce dépôt : front/analyzer, server/viewer…).
test('un petit projet ne laisse aucun trou dans ses anneaux', () => {
  const couches = ['front', 'server', 'data', 'database'];
  for (let seed = 1; seed <= 60; seed++) {
    const r = rng(seed), elements = [], modules = 2 + Math.floor(r() * 5);
    if (seed % 2) elements.push({ id: 'coeur', layer: 'interface', module: '*', kind: 'entry', lines: 300, complexity: 0.5, features: {} });
    for (let m = 0; m < modules; m++) for (const layer of couches) {
      if (r() < 0.5) continue;
      for (let i = 0, n = 1 + Math.floor(r() * 9); i < n; i++) elements.push({ id: `${m}/${layer}/${i}`, layer, module: 'm' + m, kind: 'functions', lines: Math.round(20 + r() * 900), complexity: r(), features: {} });
    }
    const L = layoutRadial({ layers: ['interface', ...couches], modules: [], links: [], elements });
    assert.deepEqual(conflits(L), { paires: 0, sortis: [] }, `graine ${seed}`);
    for (const g of L.rings) {
      const tour = g.secteurs.reduce((a, s) => a + s.t1 - s.t0, 0);
      assert.ok(Math.abs(tour - Math.PI * 2) < 1e-6, `graine ${seed} : ${g.layer} couvre ${(tour * 57.3).toFixed(0)}°`);
    }
  }
});

// Avant le 23/12/2026, « vue=proche » visait presque le centre : le cœur prenait plus de la moitié de l'écran.
test('vue rapprochée : vise un quartier bâti, le cœur derrière lui', () => {
  const petit = { ...modeleLarge(1), links: [] };
  for (const [nom, modele] of [['démo', generateDemo({ seed: 7 })], ['petit', petit], ['24 modules', modeleLarge(24)]]) {
    const L = layoutRadial(modele), { cible, position } = cadrageProche(L);
    const rCible = Math.hypot(cible[0], cible[2]), dCible = Math.hypot(...position.map((v, i) => v - cible[i]));
    assert.ok(rCible > L.R0 && rCible < L.Rmax, `${nom} : cible hors de la couronne bâtie`);
    assert.ok(Math.hypot(...position) > dCible + L.R0, `${nom} : le cœur est aussi près que le quartier`);
    const bati = (x, z) => L.placed.filter((p) => Math.hypot(p.x - x, p.z - z) < (L.Rmax - L.R0) / 2).length;
    assert.ok(bati(cible[0], cible[2]) > 0, `${nom} : aucun bâtiment autour de la cible`);
  }
  // Projet réduit à son cœur : un cadrage fini malgré tout.
  const seul = cadrageProche(layoutRadial({ layers: ['interface'], modules: [], links: [], elements: [petit.elements[0]] }));
  assert.ok([...seul.cible, ...seul.position].every(Number.isFinite));
});

// Avant le 23/12/2026, la vue du départ ne connaissait que le rayon du wafer : le haut du cœur était coupé.
test('vue du départ : le sommet du cœur et le bord du wafer tiennent à l’écran', () => {
  const rayon = 40, haut = 0.08, fov = 30;
  for (const aspect of [16 / 9, 390 / 844, 844 / 390]) for (const sommet of [2, 20, 40, 80]) {
    const points = [[-6, sommet, -6], [6, sommet, -6], [-6, sommet, 6], [6, sommet, 6]];
    const { position, cible } = cadrageDepart({ points, rayon, aspect, fov, haut });
    const camera = new PerspectiveCamera(fov, aspect, 0.5, rayon * 100);
    camera.position.set(...position); camera.lookAt(...cible); camera.updateMatrixWorld();
    const y = (p) => (1 - new Vector3(...p).project(camera).y) / 2, cas = `aspect ${aspect.toFixed(2)}, sommet ${sommet}`;
    for (const p of points) assert.ok(y(p) >= haut - 1e-9, `${cas} : sommet coupé`);
    assert.ok(y([0, 0, rayon]) <= 0.93 + 1e-9, `${cas} : bord du wafer coupé`);
  }
  // Une ville basse garde le recul et la cible d'origine ; une ville vide aussi.
  for (const points of [[], [[0, 2, 0]]]) {
    const vue = cadrageDepart({ points, rayon, aspect: 16 / 9, fov, haut });
    assert.equal(vue.recul, rayon * 2.62);
    assert.deepEqual(vue.cible, [0, -0.15 * rayon, 0]);
  }
});

// Avant le 25/12/2026, la plongée était la même partout : en portrait, la ville n'était qu'une galette aplatie.
test('vue du départ : plus plongeante sur écran vertical, inchangée sur écran large', () => {
  const rayon = 40, haut = 0.08, fov = 30, points = [[0, 8, 0], [-30, 3, 0], [30, 3, 0]];
  const plongee = (aspect) => { const [x, y, z] = directionDepart(aspect); return (Math.atan2(y, Math.hypot(x, z)) * 180) / Math.PI; };
  for (const aspect of [21 / 9, 16 / 9, 4 / 3]) {
    const { position, recul } = cadrageDepart({ points, rayon, aspect, fov, haut }), norme = Math.hypot(0.12, 0.45, 0.89);
    assert.deepEqual(position, [0.12, 0.45, 0.89].map((v) => (v / norme) * recul), `aspect ${aspect.toFixed(2)} : direction changée`);
  }
  // Continue et sans retour en arrière : redimensionner la fenêtre ne fait pas sauter la vue.
  for (let a = 2; a > 0.3; a -= 0.01) {
    const pas = plongee(a - 0.01) - plongee(a);
    assert.ok(pas >= -1e-9 && pas < 0.5, `aspect ${a.toFixed(2)} : saut de ${pas.toFixed(2)}°`);
  }
  assert.ok(plongee(390 / 844) > 45 && plongee(390 / 844) < 60, 'téléphone : plongeante, sans vue de dessus');
  assert.ok(plongee(768 / 1024) > 35, 'tablette : déjà relevée');
  for (const aspect of [390 / 844, 768 / 1024, 1, 1.2]) {
    const { position, cible } = cadrageDepart({ points, rayon, aspect, fov, haut });
    const camera = new PerspectiveCamera(fov, aspect, 0.5, rayon * 100);
    camera.position.set(...position); camera.lookAt(...cible); camera.updateMatrixWorld();
    const bord = Array.from({ length: 72 }, (_, i) => [rayon * Math.cos((i * Math.PI) / 36), 0, rayon * Math.sin((i * Math.PI) / 36)]);
    for (const p of [...points, ...bord]) {
      const v = new Vector3(...p).project(camera);
      assert.ok(Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1, `aspect ${aspect.toFixed(2)} : point hors de l’écran`);
    }
  }
});

// Avant le 25/12/2026, la vue était centrée sur l'écran entier : la légende ouverte cachait le bord gauche de la ville.
test('vue du départ : la ville glisse à côté de la légende sans rapetisser ni sortir à droite', () => {
  const rayon = 40, rempart = 43.1, haut = 0.08, fov = 30, points = [[0, 8, 0], [-30, 3, 0], [30, 3, 0], [60, 9, 60]];
  for (const [l, h] of [[1100, 700], [1440, 900], [1920, 1080], [2560, 1080]]) {
    const aspect = l / h, gauche = 292 / l, commun = { points, rayon, rempart, aspect, fov, haut }, sans = cadrageDepart(commun), vue = cadrageDepart({ ...commun, gauche });
    const bords = ({ position, cible, decalage }) => {
      const camera = new PerspectiveCamera(fov, aspect, 0.5, rayon * 100);
      camera.position.set(...position); camera.lookAt(...cible); camera.setViewOffset(l, h, -decalage * l, 0, l, h); camera.updateMatrixWorld();
      const x = Array.from({ length: 72 }, (_, i) => (new Vector3(rempart * Math.cos((i * Math.PI) / 36), 0, rempart * Math.sin((i * Math.PI) / 36)).project(camera).x + 1) / 2);
      return [Math.min(...x), Math.max(...x)];
    };
    const cas = `${l}×${h}`, [g0] = bords(sans), [g, d] = bords(vue);
    assert.equal(sans.decalage, 0);
    assert.ok(vue.recul <= sans.recul * 1.08 + 1e-9, `${cas} : ville rapetissée`);
    assert.ok(d <= 1, `${cas} : bord droit coupé`);
    assert.ok(g > g0, `${cas} : la ville n’a pas glissé`);
    if (l >= 2560) assert.ok(g >= gauche && Math.abs(g - gauche - (1 - d)) < 0.01, `${cas} : pas centrée dans la place libre`);
  }
});

test('cadrage dans une zone libre : tout y tient, au plus près, et rien à refaire ensuite', () => {
  const zone = { gauche: -0.4, droite: 0.2, bas: -0.25, haut: 0.2 }; // fiche à droite : zone décentrée
  const nuages = [[[0, 0, 0]], [[-10, 0, 3], [30, 4, -20], [5, 9, 12]], [[0, -40, 0], [1, 25, 6]]];
  for (const points of nuages) {
    const { recul, position } = cadrageZone(points, zone), vus = (z) => points.map((p) => p.map((v, k) => v - position(z)[k]));
    assert.ok(dansZone(vus(recul + 1e-6), zone));
    assert.ok(!dansZone(vus(recul - 0.01), zone), 'un recul plus court coupe un point');
    assert.ok(dansZone(vus(recul + 50), zone), 'un recul plus long reste centré dans la zone');
  }
  assert.ok(!dansZone([[0, 0, 5]], zone), 'un point derrière la caméra n’est pas vu');
});

test('couches de la légende : du cœur vers le bord, celles du projet seulement, fichiers regroupés comptés', () => {
  const el = (id, layer, plus = {}) => ({ id, name: id, layer, module: 'm', kind: 'class', lines: 100, complexity: 0.5, features: {}, ...plus });
  const lire = (elements) => couchesDe(layoutRadial({ elements }), elements).map((c) => `${c.entree ? 'entrée' : c.layer} ${c.nombre}`);
  const base = [el('t', 'database', { kind: 'table' }), el('a', 'server', { membres: [{}, {}, {}] }), el('b', 'server')];
  assert.deepEqual(lire([...base, el('i', 'interface')]), ['interface 1', 'server 4', 'database 1']);
  assert.deepEqual(lire(base), ['server 4', 'database 1']);
  // Un fichier du serveur posé au cœur faute de page n'est pas une interface ; à côté d'une vraie page, si.
  const entree = el('i', 'interface', { role: { layer: 'server', kind: 'class' } });
  assert.deepEqual(lire([...base, entree]), ['entrée 1', 'server 4', 'database 1']);
  const deux = [...base, entree, el('p', 'interface', { kind: 'page' })], L = layoutRadial({ elements: deux }), zones = couchesDe(L, deux);
  assert.deepEqual(zones.map((c) => `${c.layer} ${c.nombre}`), ['interface 2', 'server 4', 'database 1']);
  // Le disque du cœur et l'anneau des autres pages ne font qu'un ; chaque zone commence après la précédente.
  assert.equal(zones[0].Ra, 0);
  assert.equal(zones[0].Rb, L.rings[0].Rb);
  zones.slice(1).forEach((z, i) => assert.ok(z.Ra >= zones[i].Rb && z.Rb > z.Ra));
});

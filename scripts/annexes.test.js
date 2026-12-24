// Annexes d'un bâtiment (viewer/annexes.js, viewer/kit.js) : ce que le code réclame, où cela se
// pose (cour réservée, toit plat d'une pièce 3D, repli dans la cour quand le toit ne convient pas)
// et comment la ville les pose en instances que la souris rend au bâtiment qui les porte.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { generateDemo } from '../demo/generate-demo.js';
import { regrouper } from '../viewer/regroupement.js';
import { ACCENT, LINK_COLOR } from '../viewer/materials.js';
import { TYPES, annexesDe, construireKit, creerPoseur, developper, paliers, placeCour } from '../viewer/annexes.js';
import { mergeGeometries, seeded } from '../viewer/primitives.js';
import { profile } from '../viewer/variants.js';
import { buildElement } from '../viewer/kit.js';
import { buildCity } from '../viewer/city.js';

// ---- Outils -----------------------------------------------------------------------------------------

const SORTES = Object.keys(TYPES);
const BLANC = '#e6f2ff'; // couleur des annexes de réglage (annexes.js)

// Sans navigateur : un `document` réduit à ce qu'utilise CSS2DObject, et des matières factices, une
// par nom (comme dans la ville) : les maillages d'une sorte restent séparés par matière.
globalThis.document = { createElement: () => ({ className: '', textContent: '', style: {}, setAttribute() {} }), querySelectorAll: () => [] };
globalThis.ResizeObserver = class { observe() {} };
function matieres() {
  const fait = {}, M = { parts: new Map() };
  for (const nom of ['ceramic', 'rempart', 'gunmetal', 'circuit', 'deep', 'glass', 'metal', 'chrome', 'smooth', 'light', 'dark']) M[nom] = () => (fait[nom] ??= { nom });
  return M;
}
// Tout maillage d'un groupe a une géométrie finie (une taille NaN donne un bâtiment invisible).
function verifierGeometrie(groupe) {
  let maillages = 0;
  groupe.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.computeBoundingSphere();
    maillages++;
    assert.ok(Number.isFinite(o.geometry.boundingSphere.radius), 'géométrie finie');
  });
  assert.ok(maillages > 0, 'au moins un maillage');
}
function element(champs = {}) {
  return { id: 'e1', name: 'Fichier', layer: 'server', module: 'account', kind: 'class', lines: 300, complexity: 0.3, features: {}, ...champs };
}
// Annexes réclamées par un élément, comptées par sorte.
function comptes(e) {
  const n = {};
  for (const a of annexesDe(e)) n[a.type] = (n[a.type] || 0) + a.n;
  return n;
}
const poses = (groupe) => groupe.userData.annexes || [];
const SOCLE = (c) => 0.12 + 0.6 * c ** 1.5; // hauteur du socle (kit.js)

// Parcelle carrée de côté s dont la cour est réservée (kit.js, buildElement) : côté P du carré du
// bâtiment et ses deux positions, au centre (campus) ou collé à l'arrière de la parcelle (façade).
function reservation(s, cote = 1) {
  const bande = Math.min(1, Math.max(0.45, 0.18 * s)), P = Math.max(0.5, 1 - (2 * bande) / s) * s;
  return { P, decalages: [0, (cote * (P - s)) / 2] };
}
// Une annexe en cour ne mord pas sur le carré de la pièce (marge de 0,02, placeCour).
const horsDe = (p, cx, P) => Math.abs(p.x - cx) - p.hx >= P / 2 + 0.02 - 1e-9 || Math.abs(p.z) - p.hz >= P / 2 + 0.02 - 1e-9;

// Une annexe posée en cour est posée sur le socle, dedans, hors du carré de la pièce, avec
// l'emprise de sa sorte tournée, et hors des annexes posées avant elle.
function verifierCour(p, t, { s, cx, P, H }, prises = []) {
  assert.equal(p.y, H, 'posée sur le socle');
  assert.ok(Math.abs(p.x) + p.hx <= s / 2 + 1e-9 && Math.abs(p.z) + p.hz <= s / 2 + 1e-9, 'dans le socle');
  assert.ok(horsDe(p, cx, P), 'hors du bâtiment');
  const c = Math.abs(Math.cos(p.ry)), u = Math.abs(Math.sin(p.ry));
  assert.ok(Math.abs(p.hx - ((c * t.w + u * t.p) * p.k / 2 + 0.01)) < 1e-9, 'emprise prise dans le sens de la pose');
  assert.ok(Math.abs(p.hz - ((u * t.w + c * t.p) * p.k / 2 + 0.01)) < 1e-9, 'emprise prise dans le sens de la pose');
  for (const q of prises) {
    assert.ok(Math.abs(p.x - q.x) >= p.hx + q.hx + 0.04 - 1e-9 || Math.abs(p.z - q.z) >= p.hz + q.hz + 0.04 - 1e-9, 'hors des prises');
  }
}

// Annexes posées par buildElement sur un bâtiment procédural : celles de la cour sont sur le socle,
// hors du même bâtiment (au centre ou à l'arrière de la parcelle), sans se chevaucher ; les autres
// sont plus haut, sur un toit. `surToit` : combien sont attendues sur les toits.
function verifierPoses(groupe, e, s, cote = 1, surToit = 0) {
  const liste = poses(groupe), { P, decalages } = reservation(s, cote), H = SOCLE(e.complexity);
  const cour = liste.filter((p) => p.y === H), haut = liste.filter((p) => p.y > H);
  assert.equal(liste.length, cour.length + haut.length, 'aucune annexe sous le socle');
  assert.equal(haut.length, surToit, 'autant sur les toits que demandé');
  const bonne = decalages.find((cx) => cour.every((p) => horsDe(p, cx, P)));
  assert.ok(bonne !== undefined, 'toutes posées sur le socle, hors du même bâtiment');
  cour.forEach((p, n) => verifierCour(p, TYPES[p.type], { s, cx: bonne, P, H }, cour.slice(0, n)));
  return cour;
}

// Pièces factices normalisées (carré unité, base sur y = 0). `plate` : une dalle de 0,3 surmontée
// d'une tour fine de 0,09 : son toit plat est la dalle. `mat` : une colonne fine sans toit plat.
function piecePlate() {
  const dalle = new THREE.BoxGeometry(1, 0.3, 1).translate(0, 0.15, 0), tour = new THREE.BoxGeometry(0.09, 0.5, 0.09).translate(-0.4, 0.55, 0.4);
  const mesh = new THREE.Mesh(mergeGeometries([dalle, tour]));
  mesh.name = 'piece';
  return mesh;
}
function pieceMat() {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 12).translate(0, 0.5, 0));
  mesh.name = 'piece';
  return mesh;
}

// Bâtiment monté avec une pièce factice à la place de son modèle. Rend la pièce clonée (côté P,
// décrochement cx, hauteur H) et les annexes posées en cour, déjà contrôlées.
function avecPiece(piece, e, size, cote = 1) {
  const M = matieres(), { key, base } = profile(e);
  M.parts.set(key || base, [piece]);
  const groupe = buildElement(M, e, size, cote);
  verifierGeometrie(groupe);
  const clone = groupe.children.find((o) => o.name === 'piece');
  assert.ok(clone, 'la pièce est clonée dans le bâtiment');
  const parcelle = { s: size, cx: clone.position.x, P: clone.scale.x, H: clone.position.y };
  const cour = poses(groupe).filter((p) => p.y === parcelle.H);
  cour.forEach((p, n) => verifierCour(p, TYPES[p.type], parcelle, cour.slice(0, n)));
  for (const p of poses(groupe)) {
    if (p.y > parcelle.H) assert.ok(Math.abs(p.x - parcelle.cx) <= parcelle.P / 2 && Math.abs(p.z) <= parcelle.P / 2, 'posée sur la pièce');
  }
  return { clone, liste: poses(groupe), cour };
}

// ---- Ce que le code réclame -----------------------------------------------------------------------

// [légende, genre, mesures, annexes attendues par sorte]
const CAS = [
  ['une requête SQL', 'class', { sql: 1 }, { cuve: 1 }],
  ['quatre requêtes : un conduit', 'class', { sql: 4 }, { cuve: 2, conduit: 1 }],
  ['beaucoup de requêtes : quatre cuves, trois conduits au plus', 'class', { sql: 256 }, { cuve: 4, conduit: 3 }],
  ['un milliard de requêtes : mêmes plafonds', 'class', { sql: 1e9 }, { cuve: 4, conduit: 3 }],
  ['un appel externe : un pylône', 'class', { externalCalls: 1 }, { pylone: 1 }],
  ['quatre appels externes : deux pylônes', 'class', { externalCalls: 4 }, { pylone: 2 }],
  ['un modèle qui parle SQL a des cuves', 'model', { sql: 1 }, { cuve: 1 }],
  ['un modèle qui cite deux tables a deux silos', 'model', { sql: 5, tables: 2 }, { cuve: 2, silo: 2 }],
  ['neuf tables : trois silos au plus', 'model', { tables: 9 }, { silo: 3 }],
  ['une table modeste : rien', 'table', { rows: 9999 }, {}],
  ['10 000 lignes : une cuve', 'table', { rows: 10000 }, { cuve: 1 }],
  ['un million de lignes : trois cuves', 'table', { rows: 1e6 }, { cuve: 3 }],
  ['deux clés étrangères : deux bornes', 'table', { foreignKeys: 2 }, { borne: 2 }],
  ['neuf clés étrangères : quatre bornes au plus', 'table', { foreignKeys: 9 }, { borne: 4 }],
  ['une requête réseau : une parabole', 'page', { fetch: 1 }, { parabole: 1 }],
  ['trois requêtes : toujours une', 'page', { fetch: 3 }, { parabole: 1 }],
  ['quatre requêtes : deux paraboles', 'page', { fetch: 4 }, { parabole: 2 }],
  ['beaucoup de requêtes : deux paraboles', 'page', { fetch: 40, dom: 4 }, { parabole: 2 }],
  ['cinq opérations DOM : un capteur', 'page', { dom: 5 }, { capteur: 1 }],
  ['95 opérations DOM : trois capteurs au plus', 'page', { dom: 95 }, { capteur: 3 }],
  ['un composant qui requête et touche au DOM', 'component', { fetch: 40, events: 4, dom: 12 }, { parabole: 2, capteur: 2 }],
  ['un composant réactif : un capteur de plus', 'component', { events: 5, dom: 25 }, { capteur: 4 }],
  ['une route : une borne', 'routes', { routes: 1 }, { borne: 1 }],
  ['500 routes : quatre bornes au plus', 'routes', { routes: 500 }, { borne: 4 }],
  ['neuf fonctions : une cheminée', 'functions', { functions: 9 }, { cheminee: 1 }],
  ['dix fonctions : deux cheminées', 'functions', { functions: 10 }, { cheminee: 2 }],
  ['beaucoup de fonctions : deux au plus', 'functions', { functions: 900 }, { cheminee: 2 }],
  ['dix-neuf tests : une balise', 'test', { tests: 19 }, { balise: 1 }],
  ['20 tests : deux balises', 'test', { tests: 20 }, { balise: 2 }],
  ['349 lignes de style : un panneau', 'style', { lines: 349 }, { panneau: 1 }],
  ['350 lignes : deux panneaux', 'style', { lines: 350 }, { panneau: 2 }],
  ['le point d entrée : rien, même avec tout', 'entry', { sql: 9, externalCalls: 9, fetch: 9, dom: 90, events: 9, routes: 9, functions: 90, tests: 90, rows: 1e6, tables: 9, foreignKeys: 9 }, {}],
];

test('annexesDe : la mesure de chaque trait dit quelle annexe, et combien', () => {
  for (const [legende, kind, mesures, attendu] of CAS) {
    const { lines, ...features } = mesures; // la taille d'une feuille de style est sa mesure
    assert.deepEqual(comptes(element({ kind, features, lines: lines ?? 300 })), attendu, legende);
  }
});

test('annexesDe : sans mesure, rien ; la complexité et les méthodes ne demandent que des climatiseuses', () => {
  const sans = [undefined, null, 'x', {}, { sql: NaN, fetch: -3, rows: '12', dom: Infinity, tests: null, externalCalls: -1 }];
  for (const kind of ['entry', 'page', 'component', 'style', 'class', 'functions', 'routes', 'test', 'model', 'table']) {
    for (const features of sans) assert.deepEqual(annexesDe(element({ kind, features, lines: 0 })), [], kind + ' : rien sans mesure');
    for (const complexity of [-1, 0, 0.3, 0.499]) assert.deepEqual(annexesDe(element({ kind, complexity, lines: 0 })), [], kind + ' : code simple');
    assert.deepEqual(annexesDe(element({ kind, lines: 0, features: { sql: '8', tables: -2, rows: true } })), [], kind + ' : mesure invalide');
  }
  for (const [complexity, methods, attendu] of [[0.5, 0, 1], [0.75, 0, 2], [0.99, 0, 2], [1, 0, 3], [0, 8, 1], [0, 20, 2], [0, 500, 3], [0.2, 500, 3], [1, 500, 3], [0.3, 7, 0]]) {
    assert.deepEqual(annexesDe(element({ kind: 'entry', complexity, features: { methods } })), attendu ? [{ type: 'clim', lieu: 'toit', n: attendu, coul: BLANC, avant: false }] : [], `complexité ${complexity}, ${methods} méthodes`);
  }
});

test('annexesDe : chaque annexe a sa place, la couleur de son lien ou de son genre, et un ordre stable', () => {
  // [sorte, genre, mesures, lieu, couleur, devant]
  const SIGNES = [
    ['cuve', 'class', { sql: 1 }, 'cour', LINK_COLOR.sql, false], ['cuve', 'model', { sql: 1 }, 'cour', LINK_COLOR.sql, false],
    ['conduit', 'class', { sql: 4 }, 'cour', LINK_COLOR.sql, false], ['silo', 'model', { tables: 1 }, 'cour', ACCENT.model, false],
    ['cuve', 'table', { rows: 1e4 }, 'cour', ACCENT.table, false], ['pylone', 'class', { externalCalls: 1 }, 'toit', LINK_COLOR.http, false],
    ['parabole', 'page', { fetch: 1 }, 'toit', LINK_COLOR.http, false], ['parabole', 'component', { fetch: 1 }, 'toit', LINK_COLOR.http, false],
    ['capteur', 'page', { dom: 5 }, 'cour', ACCENT.page, true], ['capteur', 'component', { events: 5 }, 'cour', ACCENT.component, true],
    ['borne', 'routes', { routes: 1 }, 'cour', ACCENT.routes, true], ['borne', 'table', { foreignKeys: 1 }, 'cour', LINK_COLOR.fk, true],
    ['cheminee', 'functions', { functions: 1 }, 'toit', ACCENT.functions, false], ['balise', 'test', { tests: 1 }, 'cour', ACCENT.test, true],
    ['panneau', 'style', { lines: 1 }, 'cour', ACCENT.style, true], ['clim', 'test', { complexity: 0.5 }, 'toit', BLANC, false],
  ];
  for (const [type, kind, mesures, lieu, coul, avant] of SIGNES) {
    const complexite = mesures.complexity ?? 0.3;
    assert.deepEqual(annexesDe(element({ kind, complexity: complexite, features: { ...mesures, complexity: undefined } })).find((a) => a.type === type), { type, lieu, n: 1, coul, avant }, `${type} de ${kind}`);
  }
  for (const coul of new Set(SIGNES.map((s) => s[4]))) assert.match(coul, /^#[0-9a-f]{6}$/, 'couleur notée comme celles de materials.js');
  // Un élément complet cumule ses annexes par ordre de priorité de pose, et deux lectures rendent la même liste.
  const tout = element({ features: { sql: 1e9, externalCalls: 9, methods: 500 }, complexity: 1 });
  const attendu = [['cuve', 4], ['conduit', 3], ['pylone', 2], ['clim', 3]];
  assert.deepEqual(annexesDe(tout).map((a) => [a.type, a.n]), attendu);
  assert.deepEqual(annexesDe(tout), annexesDe({ ...tout }));
});

test('paliers et developper : zéro sous le seuil, puis un de plus par palier de quatre, quatre au plus', () => {
  for (const [v, seuil, attendu] of [[0, 1, 0], [0.9, 1, 0], [1, 1, 1], [3.99, 1, 1], [4, 1, 2], [15.9, 1, 2], [16, 1, 3], [63, 1, 3], [64, 1, 4], [1e9, 1, 4], [NaN, 1, 0], [undefined, 1, 0], [5, 5, 1], [6, 5, 1], [20, 5, 2], [80, 5, 3], [320, 5, 4]]) {
    assert.equal(paliers(v, seuil), attendu, `paliers(${v}, ${seuil})`);
  }
  assert.deepEqual(developper([{ type: 'cuve', n: 2 }, { type: 'silo', n: 0 }, { type: 'borne', n: 3 }]).map((a) => a.type), ['cuve', 'cuve', 'borne', 'borne', 'borne']);
  assert.deepEqual(developper([]), []);
});

// ---- Les objets ------------------------------------------------------------------------------------

test('chaque sorte tient dans son emprise déclarée, posée sur le sol, et reste légère', () => {
  const kit = construireKit(matieres()), boite = new THREE.Box3();
  let triangles = 0;
  assert.equal(SORTES.length, 11);
  for (const nom of SORTES) {
    const t = TYPES[nom], morceaux = kit(nom, '#112233');
    boite.makeEmpty();
    let n = 0;
    for (const { geometry } of morceaux) { geometry.computeBoundingBox(); boite.union(geometry.boundingBox); n += geometry.attributes.position.count / 3; }
    assert.ok(morceaux.length >= 2 && morceaux.length <= 5, nom + ' : quelques matières');
    assert.ok(boite.min.x >= -t.w / 2 - 2e-3 && boite.max.x <= t.w / 2 + 2e-3, `${nom} : dans sa longueur (${boite.min.x}, ${boite.max.x})`);
    assert.ok(boite.min.z >= -t.p / 2 - 2e-3 && boite.max.z <= t.p / 2 + 2e-3, `${nom} : dans sa largeur (${boite.min.z}, ${boite.max.z})`);
    assert.ok(Math.abs(boite.min.y) <= 5e-3, nom + ' : posée sur le sol');
    assert.ok(Math.abs(boite.max.y - t.h) <= 0.015, `${nom} : hauteur déclarée (${boite.max.y})`);
    assert.ok(n < 2500, nom + ' : légère');
    triangles += n;
  }
  assert.ok(triangles < 8000, `les onze sortes pèsent ${triangles} triangles`);
  assert.equal(kit('cuve', '#112233'), kit('cuve', '#112233'), 'mise en cache');
  assert.notEqual(kit('cuve', '#112233'), kit('cuve', '#445566'), 'une couleur, un modèle');
  assert.notEqual(kit('cuve', '#112233'), kit('silo', '#112233'), 'une sorte, un modèle');
});

test('placeCour : posée dans le socle, hors de la pièce, sans chevauchement, quelle que soit la parcelle', () => {
  let posees = 0;
  for (const s of [3, 5, 9]) {
    const { P, decalages } = reservation(s);
    for (const type of SORTES) {
      for (const cote of [1, -1]) for (const cx of decalages) {
        const r = seeded(`cour:${type}:${s}:${cx}:${cote}`), prises = [];
        for (let essai = 0; essai < 25; essai++) {
          const p = placeCour({ s, cx, P, H: 0.4, cote }, { type }, r, prises);
          if (!p) continue;
          posees++;
          verifierCour(p, TYPES[type], { s, cx, P, H: 0.4 }, prises);
          prises.push(p);
        }
      }
    }
  }
  assert.ok(posees > 1500, `${posees} poses contrôlées`);
});

test('placeCour : une cour trop étroite ne reçoit rien ; une petite parcelle reçoit quand même', () => {
  for (const type of SORTES) {
    for (const graine of ['a', 'b', 'c']) {
      assert.equal(placeCour({ s: 2, cx: 0, P: 1.9 }, { type }, seeded(graine)), null, type + ' : bande de 0,05');
      assert.equal(placeCour({ s: 3, cx: 0, P: 3 }, { type }, seeded(graine)), null, type + ' : pas de cour');
    }
    const r = seeded('petite:' + type), prises = [];
    let posees = 0;
    for (let essai = 0; essai < 50 && posees < 7; essai++) {
      const p = placeCour({ s: 3, cx: 0, P: 1.92 }, { type }, r, prises);
      if (!p) continue;
      posees++;
      verifierCour(p, TYPES[type], { s: 3, cx: 0, P: 1.92, H: 0 }, prises);
      prises.push(p);
    }
    assert.ok(posees >= 3, `${type} : au moins trois dans une cour de 0,54 (${posees})`);
  }
});

test('placeCour : sept cuves tiennent dans la cour d une grande parcelle, au centre comme en façade', () => {
  const { P, decalages } = reservation(9);
  for (const cx of decalages) for (const cote of [1, -1]) {
    const r = seeded('cuves:' + cx + ':' + cote), prises = [];
    for (let n = 0; n < 7; n++) {
      const p = placeCour({ s: 9, cx, P, cote }, { type: 'cuve' }, r, prises);
      assert.ok(p, `sept cuves posées (${prises.length})`);
      verifierCour(p, TYPES.cuve, { s: 9, cx, P, H: 0 }, prises);
      prises.push(p);
    }
  }
});

test('placeCour : les annexes se posent plutôt devant, côté rue', () => {
  for (const avant of [false, true]) {
    const r = seeded('devant:' + avant), lieu = { devant: 0, derriere: 0, cote: 0 };
    for (let essai = 0; essai < 400; essai++) {
      const p = placeCour({ s: 9, cx: 0, P: 7, cote: 1 }, { type: 'cuve', avant }, r);
      assert.ok(p, 'posée');
      lieu[p.x > 3.5 ? 'devant' : p.x < -3.5 ? 'derriere' : 'cote']++;
    }
    assert.ok(lieu.devant >= 160, `${avant ? 'avant' : 'courante'} : ${lieu.devant} devant sur 400`);
    assert.ok(lieu.derriere <= 100, `${avant ? 'avant' : 'courante'} : ${lieu.derriere} derrière sur 400`);
  }
});

// ---- Bâtiments --------------------------------------------------------------------------------------

// [légende, genre et mesures, annexes attendues (des toits vers la cour), nombre d'entre elles sur un toit]
const PARCELLES = [
  ['une table à gros volume et quatre clés', { kind: 'table', features: { rows: 1e6, foreignKeys: 4 } }, ['cuve', 'cuve', 'cuve', 'borne', 'borne', 'borne', 'borne']],
  ['un fichier de 500 routes', { kind: 'routes', features: { routes: 500 } }, ['borne', 'borne', 'borne', 'borne']],
  ['un modèle qui parle SQL et cite trois tables', { kind: 'model', features: { sql: 1, tables: 3 } }, ['cuve', 'silo', 'silo', 'silo']],
  ['un fichier de 80 tests', { kind: 'test', features: { tests: 80 } }, ['balise', 'balise']],
  ['une feuille de style de 800 lignes', { kind: 'style', lines: 800 }, ['panneau', 'panneau']],
  // La page est une puce à capot : rien sur le capot, ses paraboles rejoignent ses capteurs en cour.
  ['une page qui requête et touche au DOM', { kind: 'page', features: { fetch: 4, dom: 30 } }, ['capteur', 'capteur', 'capteur', 'parabole', 'parabole']],
];

test('bâtiment procédural : les annexes de cour se posent autour du bâtiment, quelle que soit la parcelle', () => {
  for (const [legende, champs, attendu, surToit = 0] of PARCELLES) for (const taille of [5, 9]) for (const cote of [1, -1]) {
    const e = element(champs);
    const groupe = buildElement(matieres(), e, taille, cote);
    verifierGeometrie(groupe);
    assert.deepEqual(poses(groupe).map((p) => p.type), attendu, `${legende} : toutes posées (taille ${taille}, cote ${cote})`);
    verifierPoses(groupe, e, taille, cote, surToit);
    assert.deepEqual(poses(buildElement(matieres(), e, taille, cote)), poses(groupe), 'deux montages, mêmes poses');
  }
});

test('bâtiment procédural : un composant porte en cour les paraboles de ses requêtes et les capteurs de son DOM', () => {
  const e = element({ kind: 'component', features: { fetch: 4, dom: 12, events: 5 } });
  for (const cote of [1, -1]) {
    // Le banc de mémoire n'a pas de toit libre : tout se pose en cour, les capteurs puis les paraboles.
    const groupe = buildElement(matieres(), e, 6, cote);
    verifierGeometrie(groupe);
    verifierPoses(groupe, e, 6, cote);
    assert.deepEqual(poses(groupe).map((p) => p.type), ['capteur', 'capteur', 'capteur', 'parabole', 'parabole'], 'les capteurs, puis les paraboles repoussées');
  }
});

test('bâtiment procédural : les cheminées et climatiseuses d un fichier de fonctions se posent sur son rack, en instances', () => {
  // [complexité, annexes attendues sur le toit]. Elles ne sont plus fondues dans la géométrie du rack :
  // chacune restait un maillage de plus par matière dans son bâtiment.
  for (const [complexity, attendu] of [[0.1, ['cheminee', 'cheminee']], [0.3, ['cheminee', 'cheminee']], [0.9, ['cheminee', 'cheminee', 'clim', 'clim']]]) {
    const e = element({ kind: 'functions', complexity, features: { functions: 12 } }), H = SOCLE(complexity);
    for (const cote of [1, -1]) {
      const groupe = buildElement(matieres(), e, 6, cote);
      verifierGeometrie(groupe);
      const liste = poses(groupe);
      assert.deepEqual(liste.map((p) => p.type), attendu, `complexité ${complexity}`);
      // Sur les étagères du rack : au-dessus du socle, dans la parcelle, tournées vers la rue.
      for (const p of liste) {
        const t = TYPES[p.type];
        assert.ok(p.y > H, 'au-dessus du socle');
        assert.ok(Math.abs(p.x) + (t.w * p.k) / 2 <= 3 + 1e-9 && Math.abs(p.z) + (t.p * p.k) / 2 <= 3 + 1e-9, 'dans la parcelle');
        assert.equal(p.ry, cote < 0 ? Math.PI : 0, 'tournée vers la rue');
      }
    }
  }
});

test('pièce 3D : l annexe de toit se pose sur une surface plate de la pièce, hors de ce qui dépasse', () => {
  for (const cote of [1, -1]) {
    const { clone, liste, cour } = avecPiece(piecePlate(), element({ features: { externalCalls: 1 } }), 6, cote);
    assert.deepEqual(cour, [], 'pas de cour : la pièce prend la parcelle');
    assert.deepEqual(liste.map((p) => p.type), ['pylone']);
    const [p] = liste, rh = (Math.hypot(TYPES.pylone.w, TYPES.pylone.p) / 2) * (p.k / clone.scale.x);
    assert.equal(clone.scale.x, 6);
    assert.ok(Math.abs(p.y - (clone.position.y + 0.3 * clone.scale.y)) < 1e-5, 'sur le dessus de la dalle (hauteur lue dans la géométrie, en simple précision)');
    assert.ok(Math.abs(p.x - clone.position.x) <= clone.scale.x / 2 && Math.abs(p.z) <= clone.scale.x / 2, 'dans le carré de la pièce');
    assert.ok(Math.abs((p.x - clone.position.x) / clone.scale.x + 0.4) - rh > 0.045 || Math.abs(p.z / clone.scale.x - 0.4) - rh > 0.045, 'hors de la tour');
  }
});

test('pièce 3D sans toit plat : la cour se réserve et les annexes de toit descendent au sol', () => {
  const e = element({ complexity: 0.6, features: { externalCalls: 4 } });
  for (const cote of [1, -1]) {
    const { clone, liste, cour } = avecPiece(pieceMat(), e, 6, cote);
    assert.deepEqual(liste.map((p) => p.type), ['pylone', 'pylone', 'clim'], 'toutes descendues en cour');
    assert.equal(cour.length, 3);
    assert.equal(clone.scale.x, 4, 'la pièce rétrécit pour laisser la cour');
    assert.ok([0, 1, -1].includes(clone.position.x), 'au centre ou collée à l arrière');
  }
});

test('pièce 3D : une cour déjà réclamée laisse quand même au toit son annexe', () => {
  for (const cote of [1, -1]) {
    const { clone, liste, cour } = avecPiece(piecePlate(), element({ features: { externalCalls: 1, sql: 8 } }), 6, cote);
    assert.equal(clone.scale.x, 4, 'la pièce rétrécit pour laisser la cour');
    assert.deepEqual(cour.map((p) => p.type), ['cuve', 'cuve', 'conduit']);
    assert.deepEqual(liste.filter((p) => p.y > clone.position.y).map((p) => p.type), ['pylone']);
    assert.ok(Math.abs(liste[0].y - (clone.position.y + 0.3 * clone.scale.y)) < 1e-5, 'le pylône reste en haut');
  }
});

test('pièce 3D : une page garde sa puce à découvert, tout son équipement va en cour', () => {
  // La pièce d'une page est une puce sur son cadre, et le cadre est au niveau du sol : la puce est le
  // seul plat en hauteur. La parabole s'y posait en plein milieu, sur chaque page qui appelle le réseau,
  // et une climatiseuse y allait aussi une fois sur deux (vérification du 17/12/2026).
  for (const cote of [1, -1]) {
    const { clone, liste, cour } = avecPiece(piecePlate(), element({ kind: 'page', features: { fetch: 4 }, complexity: 0.6 }), 6, cote);
    assert.equal(clone.scale.x, 4, 'la pièce rétrécit pour laisser la cour');
    assert.deepEqual(liste.filter((p) => p.y > clone.position.y), [], 'rien sur la pièce');
    assert.deepEqual(cour.map((p) => p.type), ['parabole', 'parabole', 'clim'], 'les deux paraboles et la climatiseuse en cour');
  }
});

test('les annexes restent sous leurs plafonds : quatre sur le toit, sept dans la cour', () => {
  const { clone, liste, cour } = avecPiece(piecePlate(), element({ complexity: 1, features: { externalCalls: 9, sql: 1e9, methods: 500 } }), 9);
  const toit = liste.filter((p) => p.y > clone.position.y);
  assert.equal(toit.length, 4, 'quatre sur le toit');
  assert.equal(cour.length, 7, 'sept en cour');
  assert.ok(toit.filter((p) => p.type === 'clim').length <= 2 && toit.filter((p) => p.type === 'pylone').length === 2);
  assert.deepEqual([...cour.map((p) => p.type)].sort(), ['conduit', 'conduit', 'conduit', 'cuve', 'cuve', 'cuve', 'cuve']);
});

test('pièce 3D : un toit qui ne reçoit qu une partie de son équipement ne double aucune annexe au second essai', () => {
  // Une dalle plus ou moins petite : selon sa taille, le toit reçoit tout, une partie ou rien de son
  // équipement. Quand il en manque, le bâtiment est remonté avec une cour réservée et tout est reposé,
  // sans garder les poses du premier essai (le 17/12/2026, une cheminée posée deux fois pour une).
  const elements = [
    element({ id: 't1', kind: 'class', features: { externalCalls: 4 } }), // deux pylônes
    element({ id: 't2', kind: 'functions', features: { functions: 10 }, complexity: 0.9 }), // deux cheminées, deux climatiseuses
    element({ id: 't3', kind: 'test', complexity: 0.95 }), // trois climatiseuses
    element({ id: 't4', kind: 'functions', features: { functions: 10 } }), // deux cheminées
  ];
  let repris = 0; // montages remontés avec une cour réservée faute de toit (sinon le test ne prouve rien)
  for (const cote of [1, -1]) for (const size of [3, 5, 9]) for (const dalle of [1, 0.6, 0.45, 0.3, 0]) {
    const piece = dalle ? new THREE.Mesh(mergeGeometries([new THREE.BoxGeometry(dalle, 0.3, dalle).translate(0, 0.15, 0)])) : pieceMat();
    piece.name = 'piece';
    for (const e of elements) {
      assert.ok(!annexesDe(e).some((a) => a.lieu === 'cour'), 'ces éléments ne réclament pas de cour');
      const { clone, liste } = avecPiece(piece, e, size, cote), demande = comptes(e), posees = {};
      if (clone.scale.x < size - 1e-9) repris++;
      for (const p of liste) posees[p.type] = (posees[p.type] || 0) + 1;
      for (const [type, n] of Object.entries(demande)) assert.ok((posees[type] || 0) <= n, `${e.id}, dalle ${dalle}, côté ${size}, cote ${cote} : ${type} posé ${posees[type] || 0} fois pour ${n} demandées`);
      assert.ok(liste.every((p) => demande[p.type]), 'aucune annexe d une autre sorte que demandée');
    }
  }
  assert.ok(repris > 5, `${repris} montages ont été remontés avec une cour réservée`);
});

// ---- Instances --------------------------------------------------------------------------------------

// Instances posées, en lecteur : pour chaque maillage et chaque numéro, sa sorte, son bâtiment, sa
// position, son tour et son échelle dans le repère du monde.
function instances(A) {
  const m4 = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), k = new THREE.Vector3(), liste = [];
  for (const mesh of A.maillages) {
    const { type, proprietaires } = mesh.userData.annexes;
    for (let n = 0; n < mesh.count; n++) {
      // Tour lu dans la matrice (rotation autour de Y seul) : au-delà de π, la décomposition en angles
      // d'Euler rend un autre triplet équivalent.
      mesh.getMatrixAt(n, m4); m4.decompose(p, q, k);
      liste.push({ type, proprietaire: proprietaires[n], p: p.clone(), ry: Math.atan2(m4.elements[8], m4.elements[0]), k: k.x, mesh, n });
    }
  }
  return liste;
}
// Chaque annexe en attente d'un bâtiment placé a ses instances à sa place dans le monde (même sorte,
// même bâtiment, même position, même tour, même échelle) : autant d'instances que de matières pour sa
// sorte, et rien d'autre.
function verifierInstances(A, couples) {
  const posees = instances(A), lot = new Map();
  // Les maillages d'un même lot (une sorte, une couleur) portent les mêmes matrices, dans le même ordre :
  // une sorte en deux couleurs (des bornes de routes et des bornes de clés) fait deux lots.
  for (const mesh of A.maillages) lot.set(mesh, mesh.userData.annexes.type + '|' + [...mesh.instanceMatrix.array].map((v) => v.toFixed(4)).join(','));
  assert.equal(A.nombre, couples.reduce((somme, [, g]) => somme + poses(g).length, 0), 'une annexe comptée par pose');
  for (const [proprietaire, g] of couples) {
    const inverse = g.matrix.clone().invert();
    for (const a of poses(g)) {
      // Les matrices d'instances sont gardées en float32 (InstancedMesh) : un bâtiment tourné et placé
      // loin de l'origine y perd la dernière décimale. On compare au cent-millième près.
      const pres = (u, v) => Math.abs(u - v) < 1e-4;
      const memes = posees.filter((i) => {
        if (i.type !== a.type || i.proprietaire !== proprietaire || !pres(i.k, a.k)) return false;
        // Le tour d'une instance est lu replié entre −π et π : on compare les sinus et cosinus.
        const local = i.p.clone().applyMatrix4(inverse), tour = g.rotation.y + a.ry;
        return pres(local.x, a.x) && pres(local.y, a.y * g.scale.y) && pres(local.z, a.z) && pres(Math.sin(i.ry), Math.sin(tour)) && pres(Math.cos(i.ry), Math.cos(tour));
      });
      const matieres = memes.length ? A.maillages.filter((mesh) => lot.get(mesh) === lot.get(memes[0].mesh)).length : 0;
      assert.equal(memes.length, matieres, `${a.type} de ${proprietaire.id} : une instance par matière de son lot, à sa place`);
      memes.forEach((i) => posees.splice(posees.indexOf(i), 1));
    }
  }
  // (Projection : une instance porte son maillage, trop lourd à décrire en cas d'écart.)
  assert.deepEqual(posees.map((i) => [i.type, i.proprietaire.id, i.n, i.p.x, i.p.y, i.p.z, i.ry, i.k]), [], 'aucune instance d ailleurs');
}

test('creerPoseur : une instance par annexe et par matière, un maillage par sorte, visable à la souris et embrasable', () => {
  const proprietaire = element({ id: 'a' }), g = new THREE.Group();
  g.userData.annexes = SORTES.map((type, n) => ({ type, coul: '#112233', x: n * 3, y: 0, z: 0, ry: 0, k: 1 }));
  const poseur = creerPoseur(matieres());
  poseur.ajouter(g, proprietaire);
  const A = poseur.finir();
  verifierInstances(A, [[proprietaire, g]]);
  assert.equal(new Set(A.maillages.map((mesh) => mesh.userData.annexes.type)).size, SORTES.length, 'un lot par sorte (la ville le dessine en un maillage par matière)');
  for (const mesh of A.maillages) {
    const { proprietaires } = mesh.userData.annexes;
    assert.ok(A.groupe.children.includes(mesh) && mesh.isInstancedMesh && mesh.count === 1, 'instancié dans le groupe des annexes');
    assert.deepEqual(proprietaires, [proprietaire], 'rendu au bâtiment qui le porte');
    assert.equal(mesh.geometry.attributes.embrasement.count, mesh.count, 'un embrasement par instance');
    assert.ok(mesh.castShadow && mesh.receiveShadow, 'ombre et ombre reçue');
  }
  // Visée (main.js) : un rayon qui touche l'annexe, depuis le dessus ou de côté, rend son instance.
  const centre = new THREE.Vector3();
  for (const [n, type] of SORTES.entries()) {
    centre.set(n * 3, TYPES[type].h / 2, 0);
    let visees = 0;
    for (const axe of [[0, 1, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1]]) {
      const d = new THREE.Vector3(...axe), rayon = new THREE.Raycaster(centre.clone().addScaledVector(d, 10), d.negate());
      for (const mesh of A.maillages.filter((m) => m.userData.annexes.type === type)) for (const impact of rayon.intersectObject(mesh, false)) {
        assert.equal(impact.instanceId, 0);
        assert.equal(mesh.userData.annexes.proprietaires[impact.instanceId], proprietaire);
        visees++;
      }
    }
    assert.ok(visees >= 1, `${type} : visable`);
  }
  const embrasement = (v) => A.maillages.every((mesh) => mesh.geometry.attributes.embrasement.array.every((x) => x === v));
  assert.ok(embrasement(0), 'éteintes');
  A.surligner('a', true);
  assert.ok(embrasement(1), 'embrasées avec leur bâtiment');
  A.surligner('a', false);
  assert.ok(embrasement(0));
  assert.doesNotThrow(() => A.surligner('zzz', true), 'un bâtiment sans annexe');
});

test('creerPoseur : les instances suivent le bâtiment placé, même tourné ou étiré en hauteur', () => {
  const a = element({ id: 'a', kind: 'table', features: { rows: 1e6, foreignKeys: 2 } }), b = element({ id: 'b', kind: 'routes', features: { routes: 4 } });
  const g1 = buildElement(matieres(), a, 6), g2 = buildElement(matieres(), b, 6);
  assert.ok(poses(g1).length >= 4 && poses(g2).length >= 2, 'deux bâtiments à annexes');
  g1.position.set(10, 0, 5); g1.rotation.y = 0.7; g1.scale.y = 2; g1.updateMatrix(); // bâtiment regroupé (city.js)
  g2.position.set(-10, 0, 5); g2.updateMatrix();
  const poseur = creerPoseur(matieres());
  poseur.ajouter(g1, a); poseur.ajouter(g2, b);
  const A = poseur.finir();
  verifierInstances(A, [[a, g1], [b, g2]]);
  assert.ok(A.maillages.every((mesh) => mesh.userData.annexes.proprietaires.every((o) => o === a || o === b)));
  A.surligner('a', true);
  for (const i of instances(A)) assert.equal(i.mesh.geometry.attributes.embrasement.getX(i.n), i.proprietaire === a ? 1 : 0, 'seules celles de a');
});

test('creerPoseur : masquer retire les annexes des seuls bâtiments visés, puis les rend à leur place exacte', () => {
  const a = element({ id: 'a', kind: 'table', features: { rows: 1e6, foreignKeys: 2 } }), b = element({ id: 'b', kind: 'routes', features: { routes: 4 } });
  const poseur = creerPoseur(matieres());
  for (const [e, x] of [[a, 10], [b, -10]]) { const g = buildElement(matieres(), e, 6); g.position.set(x, 0, 5); g.updateMatrix(); poseur.ajouter(g, e); }
  const A = poseur.finir(), lire = () => A.maillages.map((mesh) => [...mesh.instanceMatrix.array]), depart = lire();
  A.masquer((e) => e.id === 'a');
  A.maillages.forEach((mesh, m) => mesh.userData.annexes.proprietaires.forEach((o, n) => {
    const matrice = [...mesh.instanceMatrix.array].slice(n * 16, n * 16 + 16);
    if (o === a) assert.ok([0, 1, 2, 4, 5, 6, 8, 9, 10].every((i) => matrice[i] === 0), 'réduite à un point');
    else assert.deepEqual(matrice, depart[m].slice(n * 16, n * 16 + 16), 'intacte');
  }));
  A.masquer(() => false);
  assert.deepEqual(lire(), depart);
});

test('la ville pose les annexes de tous les bâtiments en instances, pareil d un montage à l autre', () => {
  const modele = regrouper(generateDemo({ seed: 0 }));
  const [a, b] = [buildCity(modele, matieres()), buildCity(modele, matieres())];
  verifierGeometrie(a.city);
  assert.ok(a.annexes.nombre > 100, `la démo a des annexes (${a.annexes.nombre})`);
  assert.equal(a.annexes.nombre, b.annexes.nombre);
  assert.equal(a.annexes.maillages.length, b.annexes.maillages.length);
  assert.ok(a.annexes.maillages.every((m, n) => {
    const autre = b.annexes.maillages[n];
    return a.pickables.includes(m) && m.count === autre.count && m.userData.annexes.type === autre.userData.annexes.type && [...m.instanceMatrix.array].every((v, i) => v === autre.instanceMatrix.array[i]);
  }), 'mêmes maillages, mêmes instances, tous visables');
  const ids = new Set(modele.elements.map((e) => e.id));
  for (const mesh of a.annexes.maillages) for (const o of mesh.userData.annexes.proprietaires) assert.ok(ids.has(o.id), 'chaque annexe rendue à un bâtiment de la ville');
});

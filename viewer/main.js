// Visionneuse Waferscape : scène, lumière, post-traitement (occlusion ambiante, lueur) et caméra.
// Paramètres d'adresse : ?q=low (sans occlusion ni ombres douces, pour les machines modestes).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { createMaterials, ACCENT } from './materials.js';
import { buildCity } from './city.js';
import { loadParts } from './parts.js';
import { profile } from './variants.js';

const params = new URLSearchParams(location.search);
const LOW = params.get('q') === 'low';
const host = document.getElementById('scene');

// Un démarrage impossible dit sa cause : ce message s'affiche dans l'écran de chargement
// (la garde de index.html), au lieu de laisser « WAFERSCAPE » figé avec l'erreur en console.
// Le nom se pose à la main : une sous-classe d'Error hérite du nom « Error » de son prototype.
class DemarrageImpossible extends Error {
  constructor(message) { super(message); this.name = 'DemarrageImpossible'; }
}
// Sans WebGL 2 (bureau distant, vieux portable), three.js lève une erreur opaque : on la nomme.
const sonde = document.createElement('canvas');
if (!sonde.getContext('webgl2')) throw new DemarrageImpossible('WAFERSCAPE : WebGL 2 indisponible dans ce navigateur');

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 0.78;
renderer.shadowMap.enabled = params.get('ombres') !== '0';
renderer.shadowMap.type = THREE.PCFShadowMap;
host.appendChild(renderer.domElement);
const labels = new CSS2DRenderer();
labels.setSize(innerWidth, innerHeight);
Object.assign(labels.domElement.style, { position: 'fixed', inset: '0', pointerEvents: 'none' });
host.appendChild(labels.domElement);

const scene = new THREE.Scene();
const FOND = new THREE.Color('#2b3037');
scene.background = FOND;
const pmrem = new THREE.PMREMGenerator(renderer);
// Reflets : HDRI de studio photographié (CC0, docs/CREDITS.md) ; le fond reste l'anthracite uni.
// Si le fichier manque, on retombe sur la pièce synthétique de three.js.
try {
  const hdr = await new HDRLoader().loadAsync('/viewer/textures/studio.hdr');
  scene.environment = pmrem.fromEquirectangular(hdr).texture; hdr.dispose();
} catch { scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; }
scene.environmentIntensity = Number(params.get('env') || 0.42);

const M = createMaterials(renderer);
// Page ouverte hors de bin/waferscape.js, ou analyse refusée par lui (dossier disparu, .waferscape.json
// cassé) : la cause du serveur est montrée au lieu d'un « fetch » muet.
const reponseModele = await fetch('/api/model');
if (!reponseModele.ok) {
  // Un 404 vient d'un autre serveur (son corps, « not found », ne parle pas de ce projet) ; son serveur à lui
  // ne répond jamais 404 ici. « erreur interne du serveur » ne dit rien non plus à qui lit l'écran.
  const cause = (reponseModele.status === 404 ? '' : await reponseModele.text()).trim();
  const nommee = cause && cause !== 'erreur interne du serveur';
  throw new DemarrageImpossible(nommee ? cause.replace(/^analyse impossible : /, 'Le projet n’a pas pu être analysé : ') : `Le serveur n’a pas donné de modèle (/api/model, réponse ${reponseModele.status}). Ouvre la page par son serveur : npm run demo, ou node bin/waferscape.js <dossier>.`);
}
const model = await reponseModele.json();
// Lancé par le lanceur Windows (scripts/demo-windows.vbs) : le serveur caché s'arrête quand cette connexion se ferme.
if (model.arretSeul) new EventSource('/api/flux');
M.parts = await loadParts(params.get('modeles') === '0' ? [] : model.models);
document.getElementById('projet').textContent = model.project?.name || 'Projet sans nom';
const { city, pickables, radius, flux, rotors, layout, etiquettes } = buildCity(model, M);
// Ce que la disposition n'a pas pu placer ne disparaît pas en silence.
if (layout.ignores.length) console.warn(`Waferscape : ${layout.ignores.length} élément(s) non placé(s) — ${layout.ignores.join(' ; ')}`);
scene.add(city);
// Ombre de contact sur le fond du studio, sans masquer le dessous du disque.
const sol = new THREE.Mesh(new THREE.PlaneGeometry(radius * 8, radius * 8),
  new THREE.ShadowMaterial({ opacity: 0.62, side: THREE.FrontSide }));
sol.rotation.x = -Math.PI / 2;
sol.position.y = -3.25;
sol.receiveShadow = true;
scene.add(sol);

// Impulsions SIMULÉES : de petites lumières filent le long des bus, de l'appelant vers l'appelé.
// Leur couleur dit le genre d'opération, leur cadence suit une « tendance » tirée au sort par bus
// (vagues d'activité). Rien n'est mesuré : la démo n'a aucune télémétrie.
const OPERATIONS = {
  lecture: { coul: '#3fa9ff', nom: 'Lecture (SELECT, GET)', v: 7, t: 0.17 },
  ecriture: { coul: '#ffb347', nom: 'Écriture (INSERT, UPDATE, POST)', v: 4.5, t: 0.24 },
  suppression: { coul: '#ff3d5a', nom: 'Suppression (DELETE)', v: 9, t: 0.2 },
  appel: { coul: '#b18cff', nom: 'Appel de méthode', v: 6, t: 0.17 },
  rendu: { coul: '#41f0ff', nom: 'Chargement / rendu', v: 8, t: 0.15 },
};
const PROFIL = { sql: [['lecture', 0.62], ['ecriture', 0.3], ['suppression', 0.08]], http: [['lecture', 0.55], ['ecriture', 0.38], ['suppression', 0.07]], call: [['appel', 0.85], ['lecture', 0.15]], import: [['rendu', 1]], include: [['rendu', 1]], fk: [['lecture', 0.8], ['suppression', 0.2]] };
const PAR_BUS = 4, _alea = (() => { let s = 99; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
const tirer = (kind) => { const p = PROFIL[kind] || PROFIL.call; let x = _alea(); for (const [op, w] of p) { if ((x -= w) <= 0) return op; } return p[0][0]; };
const impulsions = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' }), flux.length * PAR_BUS);
const etat = [], _c = new THREE.Color(), _mat = new THREE.Matrix4(), _pt = new THREE.Vector3(), _q = new THREE.Quaternion(), _sc = new THREE.Vector3();
flux.forEach((f, i) => { f.activite = 0.25 + _alea() * 0.75; f.periode = 4 + _alea() * 10; f.decal = _alea() * 10; for (let k = 0; k < PAR_BUS; k++) etat.push({ f, phase: _alea(), op: tirer(f.kind) }); });
const teindre = (n) => impulsions.setColorAt(n, _c.set(OPERATIONS[etat[n].op].coul).multiplyScalar(9));
etat.forEach((_, n) => teindre(n));
impulsions.frustumCulled = false;
scene.add(impulsions);
function animerImpulsions(dt, temps) {
  etat.forEach((e, n) => {
    const op = OPERATIONS[e.op];
    e.phase += (op.v * dt) / Math.max(1, e.f.len);
    if (e.phase >= 1) { e.phase -= 1; e.op = tirer(e.f.kind); teindre(n); impulsions.instanceColor.needsUpdate = true; }
    // Vague d'activité : une impulsion n'est visible que si la tendance du bus l'autorise.
    const vague = 0.5 + 0.5 * Math.sin((temps + e.f.decal) * (2 * Math.PI / e.f.periode));
    const actif = (n % PAR_BUS) / PAR_BUS < e.f.activite * (0.35 + 0.65 * vague);
    e.f.curve.getPointAt(Math.min(0.999, e.phase), _pt); _pt.y += 0.1;
    const t = actif ? op.t : 0; _sc.set(t, t, t);
    _mat.compose(_pt, _q, _sc); impulsions.setMatrixAt(n, _mat);
  });
  impulsions.instanceMatrix.needsUpdate = true;
}

// Lumière : ciel doux + soleil rasant chaud, ombres sur toute l'emprise du wafer.
scene.add(new THREE.HemisphereLight('#dfe9ff', '#1c2026', 0.35));
const sun = new THREE.DirectionalLight('#fff4e6', 3.0);
sun.position.set(radius * 0.95, radius * 0.85, radius * 0.35);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -radius * 1.1, right: radius * 1.1, top: radius * 1.1, bottom: -radius * 1.1, near: 1, far: radius * 4 });
sun.shadow.radius = LOW ? 1 : 3; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
scene.add(sun);
const coeur = new THREE.PointLight('#bfe6ff', 14, 30, 1.6); coeur.position.set(0, 3, 0); scene.add(coeur);
scene.fog = new THREE.Fog(FOND, radius * 3.2, radius * 6);

const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.5, radius * 12);
// Inscrire la tranche entière dans le champ, même sur écran vertical.
const recul = radius * Math.max(2.62, 4.25 / camera.aspect);
camera.position.set(0.12, 0.45, 0.89).setLength(recul);
camera.far = Math.max(camera.far, recul + radius * 2);
camera.updateProjectionMatrix();
scene.fog.near = Math.max(scene.fog.near, recul + radius * 0.85);
scene.fog.far = scene.fog.near + radius * 3;
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.maxPolarAngle = 1.32; controls.minDistance = 6; controls.maxDistance = Math.max(radius * 5, recul);
controls.target.set(0, -0.15 * radius, 0);
if (params.get('vue') === 'proche') { camera.position.set(radius * 0.42, radius * 0.38, radius * 0.5); controls.target.set(radius * 0.08, 0, -radius * 0.05); }
controls.update();

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
if (!LOW) {
  const ao = new GTAOPass(scene, camera, innerWidth, innerHeight);
  ao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.4, thickness: 1.5, scale: 1.2, samples: 16 });
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
  ao.blendIntensity = 1.1;
  composer.addPass(ao);
}
// Seuil haut : seules les lumières émissives (bien au-delà du blanc de la céramique) diffusent un halo.
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.27, 0.12, 2.45);
if (params.get('bloom') !== '0') composer.addPass(bloom);
composer.addPass(new OutputPass());

// Légende : la lumière dit le genre. Libellés communs à toutes les langues de l’analyseur (PHP,
// JS/TS, Python, SQL, HTML, CSS) : le genre dit le rôle du fichier, jamais sa langue.
const NOMS = { entry: 'Interface (cœur)', page: 'Page / vue', component: 'Composant', style: 'Feuille de style', class: 'Classe', functions: 'Fonctions', routes: 'Routes / API', test: 'Tests', model: 'Accès aux données', table: 'Table de base' };
// Deux genres de la même lumière (page et composant, tous deux côté navigateur) ne se distinguent
// pas à l’œil : une seule ligne de légende les nomme l’un et l’autre.
const lumieres = [];
for (const [k, n] of Object.entries(NOMS)) {
  const l = lumieres.find((x) => x.coul === ACCENT[k]);
  if (l) l.noms.push(n); else lumieres.push({ coul: ACCENT[k], noms: [n] });
}
document.getElementById('symboles').innerHTML = lumieres.map(({ coul, noms }) => `<div><i style="background:${coul};color:${coul}"></i>${noms.join(' · ')}</div>`).join('')
  + '<div style="margin-top:8px;font-weight:600">Liens entre modules (8 barres max.)</div><div><i style="background:#39bcff"></i>Entrants</div><div><i style="background:#ff9c34"></i>Sortants</div>'
  + '<div style="margin-top:8px;font-weight:600">Impulsions (simulées)</div>' + Object.values(OPERATIONS).map((o) => `<div><i style="background:${o.coul};color:${o.coul};width:8px;height:8px;border-radius:50%"></i>${o.nom}</div>`).join('');

// Survol : nom et genre de l'élément sous le curseur.
// L'infobulle se place côté curseur + 14 px, passe de l'autre côté du curseur si elle sortirait
// de la fenêtre, et reste collée à la marge si elle est plus large que l'espace disponible.
const ray = new THREE.Raycaster(), souris = new THREE.Vector2(), info = document.getElementById('info');
const masquerInfo = () => { info.style.display = 'none'; };
const placerInfo = (clientX, clientY) => {
  const MARGE = 8, largeur = info.offsetWidth, hauteur = info.offsetHeight;
  const x = clientX + 14 + largeur > innerWidth - MARGE ? clientX - 14 - largeur : clientX + 14;
  const y = clientY + 14 + hauteur > innerHeight - MARGE ? clientY - 14 - hauteur : clientY + 14;
  Object.assign(info.style, { left: Math.max(MARGE, x) + 'px', top: Math.max(MARGE, y) + 'px' });
};
renderer.domElement.addEventListener('pointermove', (ev) => {
  souris.set((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(souris, camera);
  const hit = ray.intersectObjects(pickables, false).find((h) => h.object.userData.owner);
  if (!hit) { masquerInfo(); return; }
  const e = hit.object.userData.owner;
  // Construite nœud par nœud : le nom vient du projet analysé et ne doit jamais être lu comme du HTML.
  const nom = document.createElement('b'); nom.textContent = e.name || e.id || e.kind;
  info.replaceChildren(nom, `${NOMS[e.kind] || e.kind} · ${e.lines} ${e.kind === 'table' ? 'colonnes' : 'lignes'} · complexité ${Math.round(e.complexity * 100)} %`);
  const { detail } = profile(e);
  if (detail) info.append(document.createElement('br'), detail);
  // Affichée d'abord : sa taille ne se mesure qu'une fois rendue.
  info.style.display = 'block';
  placerInfo(ev.clientX, ev.clientY);
});
// La légende recouvre le canevas : le curseur y entre sans qu'aucun événement n'atteigne le canevas.
// Le masquage se fait donc aussi à la sortie du canevas (légende, bord de la fenêtre).
renderer.domElement.addEventListener('pointerleave', masquerInfo);
document.getElementById('legende').addEventListener('pointerenter', masquerInfo);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); labels.setSize(innerWidth, innerHeight);
});

// Ville statique : la carte d'ombre est calculée une seule fois. Sans cela three.js la redessine
// à chaque renderer.render, soit deux fois par image (passe principale + occlusion ambiante).
// needsUpdate se pose ici, scène construite : plus tôt, un rendu intermédiaire (PMREM) le consommerait.
// Tout ce qui bouge (anneaux du gyroscope, impulsions) ne projette pas d'ombre.
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;

let images = 0, avant = performance.now();
renderer.setAnimationLoop(() => {
  const maintenant = performance.now(), dt = Math.min(0.1, (maintenant - avant) / 1000); avant = maintenant;
  controls.update();
  animerImpulsions(dt, maintenant / 1000);
  for (const ro of rotors) ro.obj.rotation[ro.ax] += ro.v * dt;
  coeur.intensity = 13 + Math.sin(performance.now() / 700) * 3;
  composer.render();
  etiquettes.mettreAJour(camera);
  labels.render(scene, camera);
  if (++images === 3) { document.getElementById('chargement').remove(); window.__waferscape = { pret: true, elements: model.elements.length, modeles: [...M.parts.keys()] }; }
});

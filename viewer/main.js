// Visionneuse Waferscape : scène, lumière, post-traitement (occlusion ambiante, lueur) et caméra.
// Paramètres d'adresse : ?q=low (sans occlusion ni ombres douces, pour les machines modestes).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { createMaterials, ACCENT } from './materials.js';
import { buildCity } from './city.js';

const params = new URLSearchParams(location.search);
const LOW = params.get('q') === 'low';
const host = document.getElementById('scene');

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
host.appendChild(renderer.domElement);
const labels = new CSS2DRenderer();
labels.setSize(innerWidth, innerHeight);
Object.assign(labels.domElement.style, { position: 'fixed', inset: '0', pointerEvents: 'none' });
host.appendChild(labels.domElement);

const scene = new THREE.Scene();
const FOND = new THREE.Color('#e6e9ed');
scene.background = FOND;
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.38;

const M = createMaterials(renderer);
const model = await (await fetch('/api/model')).json();
document.getElementById('projet').textContent = model.project.name;
const { city, pickables, radius, flux } = buildCity(model, M);
scene.add(city);

// Impulsions : de petites lumières filent le long de chaque bus, de l'appelant vers l'appelé.
// Elles disent le SENS d'une dépendance, pas un trafic mesuré (aucune télémétrie dans la démo).
const PAR_BUS = 3, impulsions = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' }), flux.length * PAR_BUS);
const phases = [], _c = new THREE.Color(), _mat = new THREE.Matrix4(), _pt = new THREE.Vector3();
flux.forEach((f, i) => { for (let k = 0; k < PAR_BUS; k++) { const n = i * PAR_BUS + k; phases.push(((i * 0.37) + k / PAR_BUS) % 1); impulsions.setColorAt(n, _c.set(f.coul).multiplyScalar(9)); } });
impulsions.frustumCulled = false;
scene.add(impulsions);
const VITESSE = 6; // unités du plateau par seconde
function animerImpulsions(dt) {
  flux.forEach((f, i) => {
    for (let k = 0; k < PAR_BUS; k++) {
      const n = i * PAR_BUS + k;
      phases[n] = (phases[n] + (VITESSE * dt) / Math.max(1, f.len)) % 1;
      f.curve.getPointAt(phases[n], _pt); _pt.y += 0.1;
      _mat.makeTranslation(_pt.x, _pt.y, _pt.z); impulsions.setMatrixAt(n, _mat);
    }
  });
  impulsions.instanceMatrix.needsUpdate = true;
}

// Lumière : ciel doux + soleil rasant chaud, ombres sur toute l'emprise du wafer.
scene.add(new THREE.HemisphereLight('#ffffff', '#9aa4b2', 0.22));
const sun = new THREE.DirectionalLight('#fff4e6', 2.6);
sun.position.set(radius * 0.95, radius * 0.85, radius * 0.35);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -radius * 1.1, right: radius * 1.1, top: radius * 1.1, bottom: -radius * 1.1, near: 1, far: radius * 4 });
sun.shadow.radius = LOW ? 1 : 3; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
scene.add(sun);
const coeur = new THREE.PointLight('#ffcf8a', 14, 30, 1.6); coeur.position.set(0, 3, 0); scene.add(coeur);
scene.fog = new THREE.Fog(FOND, radius * 3.2, radius * 6);

const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.5, radius * 12);
camera.position.set(radius * 1.25, radius * 1.35, radius * 1.25);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.maxPolarAngle = 1.32; controls.minDistance = 6; controls.maxDistance = radius * 5;
controls.target.set(0, 0, 0);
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
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.6, 0.35, 2.4);
if (params.get('bloom') !== '0') composer.addPass(bloom);
composer.addPass(new OutputPass());

// Légende : la lumière dit le genre.
const NOMS = { entry: 'Interface (cœur)', component: 'Composant JS', style: 'Style / gabarit', class: 'Classe PHP', functions: 'Fonctions PHP', routes: 'Routes / API', test: 'Tests', model: 'Accès aux données', table: 'Table de base' };
document.getElementById('legende').innerHTML = Object.entries(NOMS).map(([k, n]) => `<div><i style="background:${ACCENT[k]};color:${ACCENT[k]}"></i>${n}</div>`).join('');

// Survol : nom et genre de l'élément sous le curseur.
const ray = new THREE.Raycaster(), souris = new THREE.Vector2(), info = document.getElementById('info');
renderer.domElement.addEventListener('pointermove', (ev) => {
  souris.set((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(souris, camera);
  const hit = ray.intersectObjects(pickables, false).find((h) => h.object.userData.owner);
  if (!hit) { info.style.display = 'none'; return; }
  const e = hit.object.userData.owner;
  info.innerHTML = `<b>${e.name}</b>${NOMS[e.kind] || e.kind} · ${e.lines} ${e.kind === 'table' ? 'colonnes' : 'lignes'} · complexité ${Math.round(e.complexity * 100)} %`;
  Object.assign(info.style, { display: 'block', left: ev.clientX + 14 + 'px', top: ev.clientY + 14 + 'px' });
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); labels.setSize(innerWidth, innerHeight);
});

let images = 0, avant = performance.now();
renderer.setAnimationLoop(() => {
  const maintenant = performance.now(), dt = Math.min(0.1, (maintenant - avant) / 1000); avant = maintenant;
  controls.update();
  animerImpulsions(dt);
  coeur.intensity = 12 + Math.sin(performance.now() / 700) * 3;
  composer.render();
  labels.render(scene, camera);
  if (++images === 3) { document.getElementById('chargement').remove(); window.__waferscape = { pret: true, elements: model.elements.length }; }
});

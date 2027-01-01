// Visionneuse Waferscape : scène, lumière, post-traitement (occlusion ambiante, lueur) et caméra.
// Paramètres d'adresse : ?q=low (sans occlusion ni ombres douces, pour les machines modestes).
// Rendu par WebGPURenderer (three 0.188 a retiré GTAOPass et tout le post-traitement d'occlusion
// WebGL ; décision de Steeve du 21/12/2026) : WebGPU quand le navigateur l'offre, sinon WebGL 2.
// Les autres modules importent 'three' : les deux points d'entrée partagent three.core.js, donc les mêmes classes.
import { langue, texte, pourcentage } from './langue.js';
import * as THREE from 'three/webgpu';
import { pass, mrt, output, emissive, normalView, attribute, mix, vec2, vec3, vec4, float, materialColor, materialEmissive, screenUV, screenSize, screenCoordinate, positionLocal, positionGeometry, positionViewDirection, uniform, abs, length, max, min, fwidth, renderOutput, saturation, interleavedGradientNoise } from 'three/tsl';
import { ao as occlusion } from 'three/addons/tsl/display/GTAONode.js';
import { denoise as debruiter } from 'three/addons/tsl/display/DenoiseNode.js';
import { bloom as lueur } from 'three/addons/tsl/display/BloomNode.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { createMaterials, ACCENT, LINK_COLOR } from './materials.js';
import { COUCHES, LIENS_A_PLAT, NOMS, NOMS_LIEN, adressesDe, batimentDe, boucleDe, compteDependants, fichierDe, genreDe, lignesDe, membresDe, rangerLiens, tailleDe, traitsDe, vueDe } from './fiche.js';
import { dependants } from './dependants.js';
import { regrouper } from './regroupement.js';
import { chercher, indexer } from './recherche.js';
import { departs } from './departs.js';
import { choisirDirection, coupe, partVue, pointsDuCadre, releverRelief } from './degagement.js';
import { boucles } from './boucles.js';
import { accorder, appliquer, memeFiltre, modifies, sansLien } from './filtre.js';
import { sansTest } from './sans-test.js';
import { prioritesDe } from './etiquettes.js';
import { langagesDuProjet } from './langages.js';
import { ecrireEtat, lireEtat, repereDe, titreOnglet, trouver } from './etat.js';
import { buildCity, garderBus } from './city.js';
import { cadrageDepart, cadrageProche, cadrageZone, couchesDe, dansZone } from './layout.js';
import { REPERES } from './silhouettes.js';
import { loadParts } from './parts.js';
import { profile } from './variants.js';
import { fautDessiner } from './cadence.js';
import { creerControle } from './changement.js';
import { NOMS_MAX, TAILLE, assezPres, choisirNoms, nomCourt, nommerHomonymes, nommerLots } from './noms.js';
import { dessinerNoms, finesse, nomImage, signer } from './image.js';

const params = new URLSearchParams(location.search);
// La ville ne se redessine que si quelque chose bouge (cadence.js). Tout ce qui change l'image sans passer
// par la caméra doit appeler redessiner(), sinon la ville reste figée quand les animations sont réduites.
// Les textures arrivent après les premières images : le gestionnaire de chargement de three le signale.
let demande = true, dernierGeste = performance.now();
const redessiner = () => { demande = true; };
const CALME = matchMedia('(prefers-reduced-motion: reduce)');
CALME.addEventListener('change', redessiner);
THREE.DefaultLoadingManager.onLoad = redessiner;
document.addEventListener('visibilitychange', redessiner);
// En capture : un geste compte même si un panneau arrête sa propagation.
for (const type of ['pointermove', 'pointerdown', 'wheel', 'keydown']) addEventListener(type, () => { dernierGeste = performance.now(); }, { capture: true, passive: true });
const LOW = params.get('q') === 'low';
const host = document.getElementById('scene');
// Pointeur principal au doigt, et téléphone tenu droit (même seuil que index.html : la fiche est alors en bas).
const TACTILE = matchMedia('(pointer: coarse)').matches, ETROIT = matchMedia('(max-width: 760px)');

// Un démarrage impossible dit sa cause : ce message s'affiche dans l'écran de chargement
// (la garde de index.html), au lieu de laisser « WAFERSCAPE » figé avec l'erreur en console.
// Le nom se pose à la main : une sous-classe d'Error hérite du nom « Error » de son prototype.
class DemarrageImpossible extends Error {
  constructor(message) { super(message); this.name = 'DemarrageImpossible'; }
}
// Sans WebGL 2 (bureau distant, vieux portable), three.js lève une erreur opaque : on la nomme.
const sonde = document.createElement('canvas');
if (!sonde.getContext('webgl2')) throw new DemarrageImpossible(texte('WAFERSCAPE: WebGL 2 is unavailable in this browser', 'WAFERSCAPE : WebGL 2 indisponible dans ce navigateur'));

const renderer = new THREE.WebGPURenderer({ antialias: true });
await renderer.init();
// Périphérique perdu (veille, pilote mis à jour, carte saturée) : sans message, la ville resterait figée
// ou noire. Même point d'entrée en WebGPU et en repli WebGL 2. Le gestionnaire de three est gardé : il
// journalise et cesse de dessiner. three ignore la raison « destroyed » : device.destroy() ne simule rien.
let perdu = false;
const noterPerte = renderer.onDeviceLost.bind(renderer);
renderer.onDeviceLost = (info) => {
  noterPerte(info);
  perdu = true;
  renderer.setAnimationLoop(null);
  window.__waferscapePerte(`${info.api} : ${info.message}${info.reason ? ` (${info.reason})` : ''}`);
};
const FINESSE = Math.min(2, window.devicePixelRatio);
renderer.setPixelRatio(FINESSE);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 0.98;
renderer.shadowMap.enabled = params.get('ombres') !== '0';
renderer.shadowMap.type = THREE.PCFShadowMap;
host.appendChild(renderer.domElement);
const labels = new CSS2DRenderer();
labels.setSize(innerWidth, innerHeight);
Object.assign(labels.domElement.style, { position: 'fixed', inset: '0', pointerEvents: 'none' });
host.appendChild(labels.domElement);

const scene = new THREE.Scene();
// Fond : dégradé sombre, un peu plus clair derrière la ville, pour que ses bords se détachent.
// screenUV compte de haut en bas : 0 en haut de l'image.
const FOND_CLAIR = new THREE.Color('#62676d'), FOND_SOMBRE = new THREE.Color('#24272b');
scene.backgroundNode = mix(vec3(...FOND_CLAIR.toArray()), vec3(...FOND_SOMBRE.toArray()),
  screenUV.sub(vec2(0.5, 0.36)).mul(vec2(1, 1.25)).length().smoothstep(0.05, 0.78));
const pmrem = new THREE.PMREMGenerator(renderer);
// Reflets : HDRI de studio photographié (CC0, docs/CREDITS.md) ; ils n'apparaissent pas en fond.
// Si le fichier manque, on retombe sur la pièce synthétique de three.js.
try {
  const hdr = await new HDRLoader().loadAsync('./viewer/textures/studio.hdr');
  scene.environment = pmrem.fromEquirectangular(hdr).texture; hdr.dispose();
} catch { scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; }
scene.environmentIntensity = Number(params.get('env') || 0.42);

const M = createMaterials(renderer);
// Page ouverte hors de bin/waferscape.js, ou analyse refusée par lui (dossier disparu, .waferscape.json
// cassé) : la cause du serveur est montrée au lieu d'un « fetch » muet.
// Les paramètres de la page suivent : un serveur qui héberge plusieurs villes y lit laquelle est demandée.
// Ville exportée (bin/exporter.js) : la page nomme son modèle, un fichier posé à côté d'elle, et n'a pas de serveur à elle.
const exporte = document.querySelector('meta[name="waferscape-model"]')?.content;
const reponseModele = await fetch(exporte || './api/model' + location.search, { headers: { 'Accept-Language': langue } });
if (!reponseModele.ok) {
  // Un 404 vient d'un autre serveur (son corps, « not found », ne parle pas de ce projet) ; son serveur à lui
  // ne répond jamais 404 ici. « erreur interne du serveur » ne dit rien non plus à qui lit l'écran.
  const cause = (reponseModele.status === 404 ? '' : await reponseModele.text()).trim();
  const nommee = cause && cause !== texte('Internal server error', 'erreur interne du serveur');
  if (exporte) throw new DemarrageImpossible(texte(`The exported city is incomplete: ${exporte} is missing (HTTP ${reponseModele.status}). Upload the whole folder again.`, `La ville exportée est incomplète : ${exporte} manque (réponse ${reponseModele.status}). Dépose à nouveau le dossier entier.`));
  throw new DemarrageImpossible(nommee ? cause.replace(/^analyse impossible : /, 'Le projet n’a pas pu être analysé : ') : texte(`No model returned by /api/model (HTTP ${reponseModele.status}). Start the server with npm run demo or node bin/waferscape.js <folder> and open its URL.`, `Le serveur n’a pas donné de modèle (/api/model, réponse ${reponseModele.status}). Ouvre la page par son serveur : npm run demo, ou node bin/waferscape.js <dossier>.`));
}
// Gros projet : plusieurs fichiers par bâtiment et au plus 30 secteurs (regroupement.js).
const model = regrouper(await reponseModele.json());
// Lancé par le lanceur Windows (scripts/demo-windows.vbs) : le serveur caché s'arrête quand cette connexion se ferme.
if (model.arretSeul) new EventSource('./api/flux');
M.parts = await loadParts(params.get('modeles') === '0' ? [] : model.models);
const rg = model.regroupement;
const nomProjet = model.project?.name || texte('Unnamed project', 'Projet sans nom');
document.title = titreOnglet(nomProjet);
document.getElementById('projet').textContent = nomProjet
  + (rg ? ` · ${rg.elements.toLocaleString(langue)} ${texte('items grouped into', 'éléments regroupés en')} ${rg.batiments.toLocaleString(langue)} ${texte('buildings', 'bâtiments')}` : '');
// Ce que la ville ne montre pas (textes du serveur, posés en textContent) : au centre quand elle est vide,
// sinon dans un bloc replié. La démonstration n'a ni l'un ni l'autre.
// Une ville exportée porte les deux langues.
const { empty, limits = [], mostlyUnread } = model.analyses?.[langue] || model.analysis || {};
if (empty || limits.length) {
  const bloc = document.getElementById(empty ? 'vide' : 'limites');
  const liste = document.createElement('ul');
  liste.append(...limits.map((texte) => { const li = document.createElement('li'); li.textContent = texte; return li; }));
  if (empty) {
    const message = document.createElement('p'), suite = document.createElement('p');
    message.textContent = empty;
    suite.textContent = texte('Add code or choose another folder, then reload the page.', 'Ajoute du code ou vise un autre dossier, puis recharge la page.');
    bloc.append(message, ...(limits.length ? [liste] : []), ...(exporte ? [] : [suite]));
  } else {
    bloc.append(liste);
    // Le gros du projet n'est pas lu : la première limite, qui le dit, se voit bloc replié.
    if (mostlyUnread && limits.length) {
      const alerte = document.createElement('span');
      alerte.className = 'alerte';
      alerte.textContent = limits[0];
      bloc.querySelector('summary').append(alerte);
    }
  }
  bloc.hidden = false;
}
const { city, pickables, radius, rempart, flux, bus, layout, etiquettes, annexes, decor } = buildCity(model, M);
// Ce que la disposition n'a pas pu placer ne disparaît pas en silence.
if (layout.ignores.length) console.warn(`Waferscape : ${layout.ignores.length} ${texte('unplaced item(s)', 'élément(s) non placé(s)')} — ${layout.ignores.join(' ; ')}`);
scene.add(city);
// Ombre de contact sur le fond du studio, sans masquer le dessous du disque.
const sol = new THREE.Mesh(new THREE.PlaneGeometry(radius * 8, radius * 8),
  new THREE.ShadowMaterial({ opacity: 0.62, side: THREE.FrontSide }));
sol.rotation.x = -Math.PI / 2;
sol.position.y = -3.25;
sol.receiveShadow = true;
scene.add(sol);
// Halo bleuté posé sous le disque : il décolle la ville du fond. Dessiné avant l'ombre, qui le creuse.
const matiereHalo = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
matiereHalo.colorNode = vec3(...new THREE.Color('#6d7a86').toArray());
matiereHalo.opacityNode = positionLocal.xy.length().div(radius).smoothstep(0.95, 1.7).oneMinus().pow(2).mul(0.2);
const halo = new THREE.Mesh(new THREE.PlaneGeometry(radius * 4, radius * 4), matiereHalo);
halo.rotation.x = -Math.PI / 2; halo.position.y = -3.3; halo.renderOrder = -1;
scene.add(halo);

// Seule la lumière émise diffuse un halo (post-traitement, plus bas). Une matière sans éclairage n'a pas
// d'émission aux yeux de three : celles qui figurent une lumière déclarent ici leur couleur comme telle.
const LUEUR = params.get('bloom') !== '0';
const toutEmis = LUEUR ? mrt({ emissive: output }) : null;
// Impulsions : de petites lumières filent le long des bus, de l'appelant vers l'appelé.
// Leur CADENCE suit `refs`, le nombre de références relevées dans le code pour ce lien (analyzer/liens.js),
// sur une échelle logarithmique rapportée au bus le plus chargé : déduite du code, pas mesurée à
// l'exécution (décision de Steeve du 16/12/2026, option A). Leur COULEUR reste tirée au sort selon un
// profil par nature de lien : elle dit le genre d'opération typique, pas l'opération réelle.
const OPERATIONS = {
  lecture: { coul: '#3fa9ff', nom: texte('Read (SELECT, GET)', 'Lecture (SELECT, GET)'), v: 7, t: 0.17 },
  ecriture: { coul: '#ffb347', nom: texte('Write (INSERT, UPDATE, POST)', 'Écriture (INSERT, UPDATE, POST)'), v: 4.5, t: 0.24 },
  suppression: { coul: '#ff3d5a', nom: texte('Delete (DELETE)', 'Suppression (DELETE)'), v: 9, t: 0.2 },
  appel: { coul: '#8fb4ff', nom: texte('Method call', 'Appel de méthode'), v: 6, t: 0.17 },
  rendu: { coul: '#a2e2ff', nom: texte('Loading / rendering', 'Chargement / rendu'), v: 8, t: 0.15 },
};
const PROFIL = { sql: [['lecture', 0.62], ['ecriture', 0.3], ['suppression', 0.08]], http: [['lecture', 0.55], ['ecriture', 0.38], ['suppression', 0.07]], call: [['appel', 0.85], ['lecture', 0.15]], import: [['rendu', 1]], include: [['rendu', 1]], path: [['rendu', 1]], fk: [['lecture', 0.8], ['suppression', 0.2]] };
const PAR_BUS = 4, _alea = (() => { let s = 99; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
const tirer = (kind) => { const p = PROFIL[kind] || PROFIL.call; let x = _alea(); for (const [op, w] of p) { if ((x -= w) <= 0) return op; } return p[0][0]; };
const impulsions = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicNodeMaterial({ color: '#ffffff' }), flux.length * PAR_BUS);
impulsions.material.mrtNode = toutEmis;
const etat = [], _c = new THREE.Color(), _mat = new THREE.Matrix4(), _pt = new THREE.Vector3(), _q = new THREE.Quaternion(), _sc = new THREE.Vector3();
flux.forEach((f) => { for (let k = 0; k < PAR_BUS; k++) etat.push({ f, phase: _alea(), op: tirer(f.kind) }); });
// Une impulsion suit l'éclat de son bus (eclat.js), et sa pleine lumière quand un filtre isole des liens.
let pleinEclat = false;
const teindre = (n) => impulsions.setColorAt(n, _c.set(OPERATIONS[etat[n].op].coul).multiplyScalar(9 * (pleinEclat ? 1 : etat[n].f.eclat)));
etat.forEach((_, n) => teindre(n));
impulsions.frustumCulled = false;
scene.add(impulsions);
function animerImpulsions(dt) {
  etat.forEach((e, n) => {
    const op = OPERATIONS[e.op];
    // Cadence = impulsions visibles × vitesse : de 1 lente (une référence) à 4 rapides (bus le plus chargé).
    e.phase += (op.v * (0.6 + 0.8 * e.f.activite) * dt) / Math.max(1, e.f.len);
    if (e.phase >= 1) { e.phase -= 1; e.op = tirer(e.f.kind); teindre(n); impulsions.instanceColor.needsUpdate = true; }
    const actif = n % PAR_BUS < 1 + Math.round(e.f.activite * (PAR_BUS - 1));
    e.f.curve.getPointAt(Math.min(0.999, e.phase), _pt); _pt.y += 0.1;
    const t = actif && !e.f.eteint ? op.t : 0; _sc.set(t, t, t);
    _mat.compose(_pt, _q, _sc); impulsions.setMatrixAt(n, _mat);
  });
  impulsions.instanceMatrix.needsUpdate = true;
}

// Lumière : ciel doux + soleil rasant chaud, ombres sur toute l'emprise du wafer.
scene.add(new THREE.HemisphereLight('#dfe9ff', '#30343a', 0.4));
const sun = new THREE.DirectionalLight('#fffaf4', 3.2);
sun.position.set(radius * 0.95, radius * 0.85, radius * 0.35);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -radius * 1.1, right: radius * 1.1, top: radius * 1.1, bottom: -radius * 1.1, near: 1, far: radius * 4 });
sun.shadow.radius = LOW ? 1 : 3; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
scene.add(sun);
const coeur = new THREE.PointLight('#cfe4ff', 60, 34, 1.6); coeur.position.set(0, 9, 0); scene.add(coeur);
// Brume du lointain : la teinte moyenne du fond, pour que la ville s'y fonde au plus loin du zoom.
scene.fog = new THREE.Fog('#33373c', radius * 3.2, radius * 6);

const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.5, radius * 12);
// Inscrire la tranche entière et le sommet des bâtiments dans le champ, même sur écran vertical (layout.js).
// Une boîte par maillage : celle du bâtiment entier prêterait à toute son emprise la hauteur de son antenne.
const sommets = [];
for (const m of pickables) {
  const { min, max } = new THREE.Box3().setFromObject(m);
  for (const x of [min.x, max.x]) for (const z of [min.z, max.z]) sommets.push([x, max.y, z]);
}
sommets.sort((p, q) => q[1] - p[1]); // les plus hauts d'abord : un cadrage trop serré est écarté tout de suite
// Bord droit de la légende ouverte, en pixels ; 0 repliée, ou sur téléphone, où elle s'ouvre par-dessus la ville.
const bordLegende = () => { const l = document.getElementById('legende'); return l.open && !ETROIT.matches ? l.getBoundingClientRect().right : 0; };
const vueDepart = () => cadrageDepart({ points: sommets, rayon: radius, rempart, aspect: camera.aspect, fov: camera.fov,
  haut: (document.getElementById('champ').getBoundingClientRect().bottom + 16) / innerHeight, gauche: bordLegende() / innerWidth });
const { position, cible, recul } = vueDepart();
camera.position.set(...position);
camera.far = Math.max(camera.far, recul + radius * 2);
camera.updateProjectionMatrix();
scene.fog.near = Math.max(scene.fog.near, recul + radius * 0.85);
scene.fog.far = scene.fog.near + radius * 3;
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.maxPolarAngle = 1.32; controls.minDistance = 6; controls.maxDistance = Math.max(radius * 5, recul);
controls.target.set(...cible);
if (params.get('vue') === 'proche') { const c = cadrageProche(layout); camera.position.set(...c.position); controls.target.set(...c.cible); }
controls.update();

// Post-traitement : une seule passe de la scène écrit la couleur, les normales et l'émission (MRT) ;
// l'occlusion lit les normales avec la profondeur, puis le débruitage, la lueur, puis le rendu de sortie (AgX, sRGB) du pipeline.
// L'occlusion assombrit l'image entière comme le faisait GTAOPass (mélange à 1,1), au lieu de
// n'agir que sur la lumière indirecte : la ville garde le relief de ses cours et de ses socles.
const pipeline = new THREE.RenderPipeline(renderer);
const scenePass = pass(scene, camera);
if (!LOW || LUEUR) {
  const sorties = mrt({ output, ...(!LOW && { normal: normalView }), ...(LUEUR && { emissive: vec4(emissive.mul(output.a), output.a) }) });
  // Mélangée comme la couleur : sinon un vitrage effacerait l'émission des lumières qu'il recouvre.
  if (LUEUR) sorties.setBlendMode('emissive', new THREE.BlendMode(THREE.MaterialBlending));
  scenePass.setMRT(sorties);
}
let image = scenePass.getTextureNode('output');
if (!LOW) {
  const depth = scenePass.getTextureNode('depth'), normal = scenePass.getTextureNode('normal');
  const ao = occlusion(depth, normal, camera);
  ao.radius.value = 1.6; ao.distanceExponent.value = 1.4; ao.thickness.value = 1.5; ao.scale.value = 1.2; ao.samples.value = 16;
  // L'occlusion brute est tramée : sans débruitage, sa trame se lit en points noirs le long des routes
  // et des socles. Elle n'a qu'une valeur par pixel alors que la couleur est anticrénelée : la moyenne
  // des quatre coins du pixel adoucit ses bords, sinon des tirets noirs restent sur les arêtes.
  const nette = debruiter(ao.getTextureNode(), { depth, normal, camera }).getTextureNode();
  const coin = (x, y) => nette.sample(screenUV.add(vec2(x, y).div(screenSize))).r;
  const ouverture = coin(0.5, 0.5).add(coin(-0.5, 0.5)).add(coin(0.5, -0.5)).add(coin(-0.5, -0.5)).div(4);
  // Une lumière n'est pas assombrie par son voisinage : au-delà du blanc de la céramique, l'occlusion
  // s'efface. Sinon un bandeau encastré passe sous le seuil de la lueur et perd son halo.
  const lumiere = image.r.max(image.g).max(image.b).smoothstep(1.5, 3);
  image = vec4(image.rgb.mul(mix(mix(float(1), ouverture, 1.1), 1, lumiere)), image.a);
}
// Seule l'émission diffuse un halo. Calculé sur l'image entière jusqu'au 24/12/2026, il prenait aussi les toits
// clairs en plein reflet du soleil : la vue rapprochée se noyait dans le blanc, et même un seuil de 6 n'y
// changeait rien. Bornée par l'image, une lumière prise dans la brume du lointain perd son halo avec son éclat.
const noeudLueur = LUEUR && lueur(min(image, scenePass.getTextureNode('emissive')), 0.5, 0.3, 2.2);
if (noeudLueur) image = image.add(noeudLueur);
// Étalonnage : AgX seul rend une image douce, aux couleurs de genre délavées. Après lui, on resserre
// les ombres et on ravive les teintes ; un grain d'un niveau évite les paliers dans le dégradé du fond.
pipeline.outputColorTransform = false;
const rendue = renderOutput(image, renderer.toneMapping, renderer.outputColorSpace);
const etalonnee = saturation(rendue.rgb.clamp(0, 1).pow(1.1), 1.2).clamp(0, 1);
pipeline.outputNode = vec4(etalonnee.add(interleavedGradientNoise(screenCoordinate.xy).sub(0.5).div(255)), 1);

// Légende : la lumière dit le genre (noms dans fiche.js, partagés avec la fiche). Seuls les genres
// présents y figurent, avec leur nombre ; un clic isole les bâtiments de ce genre (filtrer), l'œil au bout de la
// ligne les masque (masquer).
const effectifs = new Map();
for (const e of model.elements) effectifs.set(e.kind, (effectifs.get(e.kind) || 0) + (e.membres?.length || 1));
const legende = document.getElementById('legende'), genres = document.getElementById('genres');
for (const [genre, nom] of Object.entries(NOMS)) {
  if (genre === 'entry' || !effectifs.has(genre)) continue;
  const b = document.createElement('button'), trait = document.createElement('i'), libelle = document.createElement('span'), nombre = document.createElement('small');
  b.type = 'button'; b.className = 'genre'; b.dataset.genre = genre; b.setAttribute('aria-pressed', 'false');
  trait.style.background = trait.style.color = ACCENT[genre];
  libelle.textContent = nom; nombre.textContent = effectifs.get(genre).toLocaleString(langue);
  if (REPERES[genre]) {
    const [, seuil, , description] = REPERES[genre];
    b.title = description + ' ≥ ' + seuil + (model.elements.some((e) => e.kind === genre && e.membres) ? texte(' (average per file)', ' (moyenne par fichier)') : '');
  }
  const oeil = document.createElement('button'), ligne = document.createElement('div');
  oeil.type = 'button'; oeil.className = 'oeil'; oeil.dataset.genre = genre; oeil.setAttribute('aria-pressed', 'false');
  oeil.setAttribute('aria-label', texte('Hide: ', 'Masquer\u00a0: ') + nom);
  oeil.title = texte('Hide this kind', 'Masquer ce genre');
  oeil.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8Z"/><circle cx="8" cy="8" r="2"/><path class="barre" d="M3 13 13 3"/></svg>';
  ligne.className = 'ligne';
  b.append(trait, libelle, nombre); ligne.append(b, oeil); genres.append(ligne);
}
// Posé en face du titre : son apparition ne décale aucune ligne sous le curseur.
const toutRevoir = document.createElement('button');
toutRevoir.type = 'button'; toutRevoir.className = 'reafficher'; toutRevoir.hidden = true;
toutRevoir.textContent = texte('Show all', 'Tout réafficher');
genres.append(toutRevoir);
// Dernières entrées : ce qui a changé selon git, ce qui dépend en boucle, ce qu'aucun test n'importe, puis ce qui n'est relié à rien. Absentes quand leur liste est vide.
const isoles = sansLien(model), changes = modifies(model), enBoucle = boucles(model), auChargement = boucles(model, true), nonTestes = sansTest(model);
function ajouterListe(type, ids, nom, aide) {
  if (!ids.size) return;
  const b = document.createElement('button'), trait = document.createElement('i'), libelle = document.createElement('span'), nombre = document.createElement('small');
  b.type = 'button'; b.className = 'genre liste'; b.dataset.liste = type; b.setAttribute('aria-pressed', 'false');
  libelle.textContent = nom; nombre.textContent = ids.size.toLocaleString(langue);
  b.title = aide + (model.regroupement ? texte(' A grouped building lights up if it holds at least one; its card marks which.', ' Un bâtiment regroupé s’éclaire s’il en contient au moins un ; sa fiche dit lesquels.') : '');
  b.append(trait, libelle, nombre); genres.append(b);
}
ajouterListe('modifies', changes, texte('Modified', 'Modifiés'),
  texte('Files modified or added since the last commit, according to git when the page was loaded.', 'Fichiers modifiés ou ajoutés depuis le dernier commit, selon git au chargement de la page.'));
// Le ton reste neutre : un import différé coupe la boucle au chargement, et tous les langages ne le disent pas (boucles.js).
// Aucun texte ne parle de chargement : C# n'en a pas entre fichiers.
const AIDE_BOUCLE = texte('Often harmless when an import is made only when needed, or is of types alone: the card says so for JavaScript, TypeScript, Python and C#.', 'Souvent sans conséquence quand un import n’est fait qu’au besoin, ou ne porte que des types : la fiche le dit pour JavaScript, TypeScript, Python et C#.');
ajouterListe('boucles', enBoucle, texte('In a loop', 'En boucle'),
  texte('Files that lead back to themselves through their imports: a imports b, which imports a. Lights them up with the links of their loop. ', 'Fichiers qui reviennent à eux-mêmes par leurs imports : a importe b, qui importe a. Les éclaire avec les liens de leur boucle. ') + AIDE_BOUCLE
  + (auChargement.size === enBoucle.size ? '' : texte(` Still in a loop without those: ${auChargement.size.toLocaleString(langue)}.`, ` Encore en boucle sans ceux-là : ${auChargement.size.toLocaleString(langue)}.`)));
// Dire « importe », pas « couvert » : rien n'est exécuté (sans-test.js).
ajouterListe('sans-test', nonTestes, texte('No test', 'Sans test'),
  texte('Code files that no test imports, even through other files. Read from the links, not a coverage measure: a test that goes through the network, a browser or a dynamic load leaves no link. Stylesheets, the interface layer, SQL files and tables are left out.', 'Fichiers de code qu’aucun test n’importe, même en passant par d’autres fichiers. Lu dans les liens, ce n’est pas une mesure de couverture : un test qui passe par le réseau, un navigateur ou un chargement dynamique ne laisse pas de lien. Feuilles de style, couche interface, fichiers SQL et tables sont laissés de côté.'));
ajouterListe('sans-lien', isoles, texte('No link detected', 'Sans lien détecté'),
  texte('Files and tables with no detected link to another one. They may still be in use: a script run by hand, an entry page or a dynamic load leaves no link.', 'Fichiers et tables sans aucun lien détecté avec un autre. Ils peuvent servir quand même : un script lancé à la main, une page d’entrée ou un chargement dynamique ne laisse pas de lien.'));
// Les anneaux de la ville, dans leur ordre : le petit dessin de chaque ligne montre où est la sienne. Une seule couche
// n'a rien à raconter.
const couches = couchesDe(layout, model.elements), blocCouches = document.getElementById('couches');
if (couches.length > 1) {
  const cible = (n) => couches.map((_, i) => `<circle cx="9" cy="9" r="${(1.5 + i * 6.5 / (couches.length - 1)).toFixed(1)}"${i === n ? ' class="ici"' : ''}/>`).join('');
  couches.forEach((c, n) => {
    const b = document.createElement('button'), libelle = document.createElement('span'), nombre = document.createElement('small');
    b.type = 'button'; b.className = 'genre'; b.dataset.couche = c.layer; b.setAttribute('aria-pressed', 'false');
    b.title = c.entree ? texte('The file everything starts from, at the core', 'Le fichier d’où tout part, au cœur') : texte('Isolate this layer', 'Isoler cette couche');
    b.innerHTML = `<svg viewBox="0 0 18 18" aria-hidden="true">${cible(n)}</svg>`;
    libelle.textContent = c.entree ? texte('Entry point', 'Point d’entrée') : COUCHES[c.layer] || c.layer; nombre.textContent = c.nombre.toLocaleString(langue);
    b.append(libelle, nombre); blocCouches.querySelector('section').append(b);
    // Au survol ou au clavier, l'anneau s'éclaire dans la ville, comme le secteur d'un module sous son nom.
    b.addEventListener('pointerenter', (ev) => { if (ev.pointerType !== 'touch') etiquettes.eclairerAnneau(c); });
    b.addEventListener('pointerleave', () => etiquettes.eclairerAnneau(null));
    b.addEventListener('focus', () => { if (b.matches(':focus-visible')) etiquettes.eclairerAnneau(c); });
    b.addEventListener('blur', () => etiquettes.eclairerAnneau(null));
  });
  blocCouches.hidden = false;
}
// Les langues du projet, repliées : la lumière dit déjà le genre, la langue ne se lit qu'en texte et par l'éclairage.
// Une seule langue n'a rien à raconter.
const langages = langagesDuProjet(model), blocLangages = document.getElementById('langages');
if (langages.size > 1) {
  for (const [nom, n] of langages) {
    const b = document.createElement('button'), libelle = document.createElement('span'), nombre = document.createElement('small');
    b.type = 'button'; b.className = 'genre'; b.dataset.langue = nom; b.setAttribute('aria-pressed', 'false');
    b.title = texte('Light up the files in this language.', 'Éclairer les fichiers de cette langue.') + (model.regroupement ? texte(' A grouped building lights up if it holds at least one.', ' Un bâtiment regroupé s’éclaire s’il en contient au moins un.') : '');
    libelle.textContent = nom; nombre.textContent = n.toLocaleString(langue);
    b.append(libelle, nombre); blocLangages.querySelector('section').append(b);
  }
  blocLangages.hidden = false;
}
// Le filtre que pose un bouton de la légende.
const filtreDe = (b) => (b.dataset.langue ? { type: 'langue', valeur: b.dataset.langue } : b.dataset.couche ? { type: 'couche', valeur: b.dataset.couche } : b.dataset.genre ? { type: 'genre', valeur: b.dataset.genre } : { type: b.dataset.liste, valeur: null });
const aideLegende = document.createElement('p'); aideLegende.className = 'aide';
aideLegende.textContent = TACTILE
  ? texte('Tap a layer, a kind or a module name to isolate it, the eye to hide a kind. Drag to rotate, drag with two fingers to pan, pinch to zoom, tap a building for details.', 'Touche une couche, un genre ou un nom de module pour l’isoler, l’œil pour masquer un genre. Glisser : tourner ; glisser à deux doigts : déplacer ; pincer : zoomer ; toucher un bâtiment : sa fiche.')
  : texte('Click a layer, a kind or a module name to isolate it, the eye to hide a kind. Drag to rotate, right-drag to pan, scroll to zoom, click a building for details.', 'Clique sur une couche, un genre ou un nom de module pour l’isoler, sur l’œil pour masquer un genre. Glisser : tourner ; clic droit : déplacer ; molette : zoomer ; clic sur un bâtiment : sa fiche.');
genres.append(aideLegende);
// Le titre principal s'active aussi au clavier. Déplier une sous-rubrique ne fixe pas le choix.
let legendeAutomatique = true;
legende.querySelector('summary').addEventListener('click', () => { legendeAutomatique = false; }, { once: true });
function ajusterLegende() {
  if (legendeAutomatique) legende.open = innerWidth >= 1100 && innerHeight >= 640;
}
ajusterLegende();
document.getElementById('symboles').innerHTML = `<div style="margin-top:8px;font-weight:600">${texte('Links between modules (up to 8 bars)', 'Liens entre modules (8 barres max.)')}</div><div><i style="background:#39bcff"></i>${texte('Incoming', 'Entrants')}</div><div><i style="background:#ff9c34"></i>${texte('Outgoing', 'Sortants')}</div>`
  + `<div style="margin-top:8px;font-weight:600">${texte('Pulses', 'Impulsions')}</div><div style="opacity:.8;max-width:240px">${texte('Frequency reflects code references, not runtime activity. Color indicates a typical operation for this link type. Import links dim when they make up most of the project.', 'Cadence : nombre de références relevées dans le code, pas une mesure d’exécution. Couleur : opération typique de ce genre de lien. Les liens d’import baissent quand ils dominent le projet.')}</div>` + Object.values(OPERATIONS).map((o) => `<div><i style="background:${o.coul};color:${o.coul};width:8px;height:8px;border-radius:50%"></i>${o.nom}</div>`).join('');
// Couches dépliées si toute la légende tient dans l'écran avec elles ; sinon une ligne, à déplier.
blocCouches.open = true;
const rubriques = document.getElementById('rubriques');
blocCouches.open = legende.open && rubriques.scrollHeight <= rubriques.clientHeight;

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
// Élément sous un point de l'écran, ou null (fond, décor du wafer). Une annexe (maillage instancié,
// city.js) vise le bâtiment qui la porte : l'impact dit quelle instance est touchée.
const viseur = (h) => h.object.userData.owner || h.object.userData.annexes?.proprietaires[h.instanceId];
function vise(clientX, clientY) {
  souris.set((clientX / innerWidth) * 2 - 1, -(clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(souris, camera);
  const h = ray.intersectObjects(pickables, false).find((h) => viseur(h));
  return h ? viseur(h) : null;
}
renderer.domElement.addEventListener('pointermove', (ev) => {
  if (ev.pointerType === 'touch') return; // le doigt ne survole pas : il tourne la vue
  const e = vise(ev.clientX, ev.clientY);
  if (!e) { masquerInfo(); return; }
  // Construite nœud par nœud : le nom vient du projet analysé et ne doit jamais être lu comme du HTML.
  const nom = document.createElement('b'); nom.textContent = e.name || e.id || e.kind;
  const aide = document.createElement('small'); aide.textContent = texte('Click for details', 'Clic : sa fiche');
  info.replaceChildren(nom, `${e.membres ? e.membres.length + (e.kind === 'table' ? ' tables · ' : texte(' files · ', ' fichiers · ')) : ''}${genreDe(e)} · ${Number.isFinite(e.lines) ? tailleDe(e.lines, e.kind) : e.lines} · ${texte('complexity', 'complexité')} ${pourcentage(e.complexity)}`);
  const detail = profile(e).detail;
  info.append(document.createElement('br'), detail || aide);
  if (detail) info.append(document.createElement('br'), aide);
  // Affichée d'abord : sa taille ne se mesure qu'une fois rendue.
  info.style.display = 'block';
  placerInfo(ev.clientX, ev.clientY);
});
// La légende recouvre le canevas : le curseur y entre sans qu'aucun événement n'atteigne le canevas.
// Le masquage se fait donc aussi à la sortie du canevas (légende, bord de la fenêtre).
renderer.domElement.addEventListener('pointerleave', masquerInfo);
legende.addEventListener('pointerenter', masquerInfo);
document.getElementById('limites').addEventListener('pointerenter', masquerInfo);

// Sélection : un clic (gauche, sans glisser) sur un bâtiment le met en surbrillance et ouvre sa
// fiche. Échap ou un clic à vide referment. Le clic droit reste au déplacement de la vue.
// Maillages de chaque élément : la surbrillance les parcourt, elle ne relance aucun rayon.
const maillages = new Map();
for (const m of pickables) { if (!m.userData.owner) continue; if (!maillages.has(m.userData.owner.id)) maillages.set(m.userData.owner.id, []); maillages.get(m.userData.owner.id).push(m); }

// Surbrillance : le bâtiment choisi garde ses matières (couleur, cartes, reflets) et reçoit un voile
// ambre, plus marqué sur les bords fuyants ; c'est le cadre au sol (plus bas) qui le désigne. Peint en
// ambre plein à toute distance, comme avant le 24/12/2026, il devenait un bloc uni où l'on ne lisait
// plus rien. De loin, quand il ne fait plus que quelques dizaines de pixels et qu'aucun détail ne se lit
// de toute façon, il repasse à cet ambre plein (uniforme « loin », de 0 à 1) : on le repère d'un coup
// d'œil. Émission pleine tenue à 0,9 : à 1,2 une céramique au soleil dépasse le seuil de la lueur. Les
// matières de la ville sont partagées (materials.js) : modifier l'une allumerait tous les bâtiments de
// même teinte. Une copie en matière à nœuds par matière d'origine, gardée d'une sélection à l'autre.
// Les matières lumineuses restent telles quelles : leurs voyants disent le genre.
const SURBRILLANCE = new THREE.Color('#ffb347');
const AMBRE = vec3(...SURBRILLANCE.toArray());
const bord = normalView.dot(positionViewDirection).clamp(0, 1).oneMinus().pow(3);
const loin = uniform(0);
const voilee = (mat, dose) => {
  const s = renderer.library.fromMaterial(mat.clone());
  s.colorNode = mix(materialColor.rgb, AMBRE, loin.mul(dose));
  s.emissiveNode = materialEmissive.add(AMBRE.mul(mix(bord.mul(0.5).add(0.04), 0.9, loin)).mul(dose));
  return s;
};
const surlignantes = new WeakMap();
const surlignante = (mat) => {
  let s = surlignantes.get(mat);
  if (!s) surlignantes.set(mat, s = voilee(mat, float(1)));
  return s;
};
// Lumière : émission forte sans carte d'émission. Les coques des bâtiments complexes portent une
// carte d'émission avec une intensité de 3,5 à 5 : ce ne sont pas des lumières, elles se surlignent.
const estLumiere = (mat) => mat.emissiveIntensity > 2 && !mat.emissiveMap;
const aSurligner = (mat) => !Array.isArray(mat) && mat.emissive && !estLumiere(mat);
// Annexes (annexes.js, city.js) : un dessin par sorte sert tous les bâtiments et prend les matières
// de la ville, partagées. Leur surbrillance ne peut donc pas les échanger. Chaque matière reçoit une
// copie dont le même voile est dosé par l'attribut d'instance « embrasement » (annexes.surligner) : seules
// les instances du bâtiment choisi s'éclairent, et le nombre d'appels de dessin ne bouge pas.
const embrasantes = new WeakMap();
const embrasante = (mat) => {
  let e = embrasantes.get(mat);
  if (!e) embrasantes.set(mat, e = voilee(mat, attribute('embrasement', 'float')));
  return e;
};
for (const m of annexes.maillages) if (aSurligner(m.material)) m.material = embrasante(m.material);
// Matière d'un maillage : celle d'origine, l'ambre du bâtiment choisi, ou l'anthracite de ce que le
// filtre écarte (filtre.js). Une seule fonction décide, pour que choix et filtre se croisent sans se défaire.
const ETEINTE = new THREE.MeshStandardMaterial({ color: '#2b3037', roughness: 0.9, metalness: 0 });
// Décor pendant un filtre : des copies assombries, car ses matières servent aussi aux bâtiments. Il reste
// lisible (on sait où l'on est), mais passe derrière ce qu'on isole.
const assombries = new Map();
const assombrie = (mat) => {
  let s = assombries.get(mat);
  if (!s) { s = mat.clone(); s.color.multiplyScalar(0.05); s.emissiveIntensity *= 0.02; assombries.set(mat, s); }
  return s;
};
function assombrirDecor(oui) {
  for (const m of decor) { const origine = (m.userData.matiere ??= m.material); m.material = oui ? assombrie(origine) : origine; }
}
let filtre = null, masques = new Set(), masquesPoses = masques, tri = null, idSurligne = null, nomsPerimes = false;
// Les dépendants indirects gardent leur couleur, avec un éclat plus faible que les directs.
const attenuees = new Map();
function attenuer(mat) {
  if (!mat.color) return mat;
  if (!attenuees.has(mat)) {
    const copie = mat.clone();
    copie.color.multiplyScalar(0.55);
    if (copie.emissive) copie.emissiveIntensity *= 0.4;
    attenuees.set(mat, copie);
  }
  return attenuees.get(mat);
}
function habiller(m) {
  const origine = (m.userData.matiere ??= m.material), e = m.userData.owner;
  if (e.id === idSurligne) m.material = aSurligner(origine) ? surlignante(origine) : origine;
  else m.material = tri && !tri.allume(e) ? ETEINTE : tri?.indirect?.(e) ? attenuer(origine) : origine;
}
// Cadre de sélection : un trait ambre posé au sol autour du socle, et sa lueur. Un seul plan, déplacé et
// retaillé d'un bâtiment à l'autre ; le trait se calcule au pixel (distance à un rectangle arrondi, un
// cercle pour le cœur) et ne descend pas sous deux pixels, pour se voir encore de très loin.
const MARGE = 2.2;
const demiCadre = uniform(new THREE.Vector2(1, 1)), rayonCadre = uniform(0);
const matiereCadre = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
let traitTravers, lisereTravers;
{
  const q = abs(positionGeometry.xy.mul(demiCadre.add(MARGE)).mul(2)).sub(demiCadre).add(rayonCadre);
  const d = length(max(q, 0)).add(min(max(q.x, q.y), 0)).sub(rayonCadre); // 0 au bord du socle, positif dehors
  const pixel = fwidth(d), demi = max(float(0.11), pixel.mul(1.2)), ecart = abs(d.sub(0.3));
  const trait = ecart.smoothstep(demi, demi.add(pixel)).oneMinus();
  traitTravers = ecart.smoothstep(demi.mul(1.5), demi.mul(1.5).add(pixel)).oneMinus();
  lisereTravers = ecart.smoothstep(demi.mul(2), demi.mul(3.2)).oneMinus();
  const nappe = d.div(MARGE).clamp(0, 1).oneMinus().pow(2).mul(0.45);
  matiereCadre.colorNode = AMBRE.mul(mix(float(1), 3.2, trait));
  matiereCadre.opacityNode = max(trait, nappe);
  matiereCadre.mrtNode = toutEmis;
}
const cadre = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), matiereCadre);
// Dans un quartier dense, voisins et avenues recouvrent le trait : il se devine à travers eux. Même plan, dessiné
// seulement là où quelque chose passe devant, sans lueur ; un liseré sombre le détache des toits clairs. Le bâtiment choisi, lui, cache
// toujours son propre trait : on écarte les pixels dont le rayon vers la caméra traverse sa boîte.
const oeil = uniform(new THREE.Vector3()), hautCadre = uniform(1);
const matiereTravers = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, depthFunc: THREE.GreaterDepth });
{
  const p = positionGeometry.xy, vers = oeil.xy.sub(p), socle = demiCadre.div(demiCadre.add(MARGE).mul(2));
  const t1 = socle.negate().sub(p).div(vers), t2 = socle.sub(p).div(vers), entree = min(t1, t2), sortie = max(t1, t2);
  const dehors = max(max(entree.x, entree.y), 0).lessThan(min(min(sortie.x, sortie.y), hautCadre.div(oeil.z))).select(0, 1);
  matiereTravers.colorNode = AMBRE.mul(mix(float(0.05), 1.5, traitTravers));
  matiereTravers.opacityNode = max(traitTravers.mul(0.95), lisereTravers.mul(0.6)).mul(dehors);
}
cadre.add(new THREE.Mesh(cadre.geometry, matiereTravers));
cadre.rotation.order = 'YXZ'; cadre.rotation.x = -Math.PI / 2; cadre.visible = false;
scene.add(cadre);
// Un modèle 3D est mis à l'échelle et posé par son maillage. Lues telles quelles jusqu'au 24/12/2026, ses positions
// donnaient des tours hautes de 0,5, qui ne cachaient jamais rien : emprise et relief passent donc par sa matrice.
function empriseDe(liste) {
  const emprise = new THREE.Box3(), boite = new THREE.Box3();
  for (const m of liste) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); emprise.union(boite.copy(m.geometry.boundingBox).applyMatrix4(m.matrix)); }
  return emprise;
}
function dansLeBatiment(m) {
  const { index, attributes: { position: p } } = m.geometry, place = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrix); place.setXYZ(i, v.x, v.y, v.z); }
  return { index, attributes: { position: place } };
}
function poserCadre(id) {
  const liste = maillages.get(id);
  cadre.visible = !!liste;
  if (!liste) return;
  const groupe = liste[0].parent, { min: a, max: b } = empriseDe(liste), coeurChoisi = id === layout.core?.id;
  demiCadre.value.set((b.x - a.x) / 2, (b.z - a.z) / 2);
  hautCadre.value = b.y;
  rayonCadre.value = coeurChoisi ? demiCadre.value.x : 0.12;
  cadre.position.set((a.x + b.x) / 2, coeurChoisi ? 0.6 : 0.05, (a.z + b.z) / 2).applyMatrix4(groupe.matrixWorld);
  cadre.rotation.y = groupe.rotation.y;
  cadre.scale.set(b.x - a.x + 2 * MARGE, b.z - a.z + 2 * MARGE, 1);
}
// Taille du bâtiment choisi à l'écran, en pixels CSS : détails gardés au-delà de 130, ambre plein sous 50.
function doserVoile() {
  if (!cadre.visible) return;
  cadre.worldToLocal(oeil.value.copy(camera.position));
  const pixels = (demiCadre.value.length() * innerHeight) / (camera.position.distanceTo(cadre.position) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  loin.value = 1 - THREE.MathUtils.smoothstep(pixels, 50, 130);
}
function surligner(id, oui) {
  idSurligne = oui ? id : null;
  for (const m of maillages.get(id) || []) habiller(m);
  annexes.surligner(id, oui);
  redessiner();
  poserCadre(idSurligne);
}
// Isole une couche, un genre, un module, les liens d'un bâtiment ou une liste de la légende (filtre.js) ; le même filtre une seconde fois, ou null, rallume
// la ville. Les annexes, dessinées en instances pour tous les bâtiments à la fois, se retirent le temps du
// filtre. Les bus de la ville cèdent la place aux seuls bus gardés, recopiés au geste.
let busGardes = null;
function filtrer(voulu) {
  filtre = memeFiltre(voulu, filtre) ? null : voulu;
  masques = accorder(model, filtre, masques);
  eclairer();
}
// Masque un genre, ou le réaffiche. Le filtre en cours reste, sauf s'il ne montrait plus rien.
function masquer(genre) {
  masques = new Set(masques);
  if (!masques.delete(genre)) masques.add(genre);
  if (accorder(model, filtre, masques) !== masques) filtre = null;
  eclairer();
}
function toutReafficher() { masques = new Set(); filtrer(null); }
// Met la ville d'accord avec le filtre et les genres masqués. Un genre masqué ne retire que ses propres annexes et
// n'assombrit pas le décor : le reste de la ville se lit comme d'habitude. Aucun bâtiment ne change de place.
function eclairer() {
  tri = appliquer(model, filtre, masques);
  for (const liste of maillages.values()) for (const m of liste) habiller(m);
  annexes.groupe.visible = !filtre;
  if (masques !== masquesPoses) { annexes.masquer((e) => masques.has(e.kind) && e.id !== layout.core?.id); masquesPoses = masques; }
  nomsPerimes = true;
  prioriser();
  redessiner();
  assombrirDecor(!!filtre);
  if (busGardes) { scene.remove(busGardes); busGardes.traverse((o) => o.geometry?.dispose()); busGardes = null; }
  for (const f of flux) f.eteint = !!tri && !tri.garde(f.lien);
  bus.groupe.visible = !flux.some((f) => f.eteint);
  // Masquer un genre retire aussi des bus, mais laisse la ville entière : ceux qui restent gardent leur éclat.
  const pleins = !!filtre && !bus.groupe.visible;
  if (!bus.groupe.visible) scene.add(busGardes = garderBus(bus, (f) => !f.eteint, pleins));
  if (pleinEclat !== pleins) { pleinEclat = pleins; etat.forEach((_, n) => teindre(n)); impulsions.instanceColor.needsUpdate = true; }
  legende.classList.toggle('filtre', !!filtre && !['module', 'liens', 'dependants'].includes(filtre.type));
  marquerFiltre();
  noterEtat();
}
// Noms de modules à garder d'abord quand la place manque (etiquettes.js).
function prioriser() { etiquettes.prioriser(prioritesDe(model, filtre, selection)); }
// État des boutons qui filtrent : légende, noms des modules, fiche ouverte.
const presser = (b, type, valeur) => b.setAttribute('aria-pressed', String(memeFiltre(filtre, { type, valeur })));
function marquerFiltre() {
  for (const b of legende.querySelectorAll('.genre')) { const f = filtreDe(b); presser(b, f.type, f.valeur); }
  for (const b of genres.querySelectorAll('.oeil')) {
    const masque = masques.has(b.dataset.genre);
    b.setAttribute('aria-pressed', String(masque)); b.title = masque ? texte('Show this kind again', 'Réafficher ce genre') : texte('Hide this kind', 'Masquer ce genre');
  }
  toutRevoir.hidden = !masques.size;
  for (const { div } of etiquettes.items) presser(div, 'module', div.textContent);
  const isoler = fiche.querySelector('.isoler');
  if (isoler) presser(isoler, 'liens', ouvert);
  const impact = fiche.querySelector('.dependants');
  if (impact) presser(impact, 'dependants', ouvert);
  const module = fiche.querySelector('.module');
  if (module) presser(module, 'module', module.textContent);
}
legende.addEventListener('click', (ev) => {
  const b = ev.target.closest('button');
  if (!b) return;
  if (b.classList.contains('oeil')) masquer(b.dataset.genre);
  // Le bouton pressé disparaît : le clavier reprend au titre de la légende.
  else if (b === toutRevoir) { toutReafficher(); legende.querySelector('summary').focus({ preventScroll: true }); }
  else filtrer(filtreDe(b));
});
// Au doigt, un geste peut commencer sur un nom, qui couvre une bonne part d'un petit écran : l'appui passe
// au canevas, qui tourne ou zoome ; un simple toucher revient au nom (nomTouche, lu au relâchement).
let nomTouche = null, relais = -Infinity;
// Noms des modules (city.js) : un clic, ou Entrée au clavier, isole le module et cadre son secteur ;
// au survol ou au clavier, le secteur du nom s'éclaire.
etiquettes.brancher(labels.domElement);
for (const { div } of etiquettes.items) {
  div.title = texte('Isolate this module', 'Isoler ce module'); div.setAttribute('aria-pressed', 'false');
  div.addEventListener('click', (ev) => {
    if (ev.isTrusted && performance.now() - relais < 500) return; // toucher déjà traité ci-dessous
    filtrer({ type: 'module', valeur: div.textContent });
    if (filtre) cadrerModule(div.textContent);
  });
  div.addEventListener('pointerenter', (ev) => { if (ev.pointerType !== 'touch') etiquettes.eclairer(div); });
  div.addEventListener('pointerleave', () => etiquettes.eclairer(null));
  div.addEventListener('focus', () => { if (div.matches(':focus-visible')) etiquettes.eclairer(div); });
  div.addEventListener('blur', () => etiquettes.eclairer(null));
  // La molette continue de zoomer quand le curseur passe sur un nom.
  div.addEventListener('wheel', (ev) => { ev.preventDefault(); renderer.domElement.dispatchEvent(new WheelEvent('wheel', ev)); }, { passive: false });
  div.addEventListener('pointerdown', (ev) => {
    if (ev.pointerType !== 'touch') return;
    nomTouche = div;
    renderer.domElement.dispatchEvent(new PointerEvent('pointerdown', ev));
    nomTouche = null;
  });
}

// Fiche de l'élément sélectionné (contenu calculé dans fiche.js). Tout est posé nœud par nœud :
// le nom et le chemin viennent du projet analysé et ne sont jamais lus comme du HTML.
const fiche = document.getElementById('fiche');
const corpsFiche = document.createElement('div');
corpsFiche.className = 'corps';
// noeud(balise, { propriétés…}, enfants…) : une classe ou un attribut se posent par leur nom de propriété du DOM.
const noeud = (balise, ...enfants) => {
  const n = document.createElement(balise), premier = enfants[0];
  if (premier && typeof premier === 'object' && !premier.nodeType) { Object.assign(n, premier); enfants.shift(); }
  for (const x of enfants.flat()) if (x != null && x !== false) n.append(x);
  return n;
};
const bouton = (action, ...enfants) => { const b = noeud('button', ...enfants); b.type = 'button'; b.className = b.dataset.action = action; return b; };
// Deux sens, deux sections : [titre, sens de liensDe]. Leurs totaux se lisent aussi en tête de fiche (totauxLiens).
const SENS = [[texte('Uses', 'Il utilise'), 'sortants'], [texte('Used by', 'Utilisé par'), 'entrants']];
const genreLien = (kind, sens) => (NOMS_LIEN[kind] || [kind, kind])[sens === 'entrants' ? 1 : 0];
// Une longue liste se range en groupes repliés (rangerLiens), rouverts si `ouverts` porte leur clé.
function listeLiens([titre, sens], liens, parId, vide, ouverts) {
  const liste = liens[sens], h3 = noeud('h3', { tabIndex: -1 }, titre, liste.length ? noeud('span', liste.length.toLocaleString(langue)) : '');
  const section = (...contenu) => { const s = noeud('section', h3, ...contenu); s.dataset.sens = sens; return s; };
  if (!liste.length) return section(noeud('p', { className: 'aucun' }, vide));
  const lignes = (choisis, genreDit) => noeud('ul', {}, choisis.map((g) => {
    const autre = parId.get(g.autre);
    const pastille = document.createElement('i'); pastille.style.background = pastille.style.color = LINK_COLOR[g.kind] || '#ffffff';
    const detail = [genreDit ? '' : genreLien(g.kind, sens), g.n > 1 ? '× ' + g.n.toLocaleString(langue) : ''].filter(Boolean).join(' ');
    const b = bouton('lien', pastille, noeud('b', autre.name || autre.id), detail ? noeud('small', detail) : null);
    b.dataset.id = g.autre; b.title = autre.path || '';
    return noeud('li', b);
  }));
  const range = rangerLiens(liste, parId);
  if (!range) return section(lignes(liste));
  return section(range.groupes.map((g) => {
    const cle = sens + ' ' + g.nom;
    const d = noeud('details', { className: 'groupe', open: !!ouverts?.has(cle) },
      noeud('summary', noeud('b', g.nom), g.kind ? noeud('small', genreLien(g.kind, sens)) : null, noeud('span', g.liens.length.toLocaleString(langue))), lignes(g.liens, !!g.kind));
    d.dataset.cle = cle;
    return d;
  }));
}
// Les deux totaux, visibles dès l'ouverture : chacun mène à sa section.
function totauxLiens(liens) {
  if (!SENS.some(([, sens]) => liens[sens].length)) return null;
  return noeud('div', { className: 'totaux' }, SENS.map(([titre, sens]) => {
    const b = bouton('aller', titre + ' ', noeud('b', liens[sens].length.toLocaleString(langue)));
    b.dataset.sens = sens; b.disabled = !liens[sens].length;
    return b;
  }));
}
// Groupes ouverts et défilement de chaque fiche quittée : les groupes se retrouvent à chaque réouverture, le
// défilement par Précédent et Suivant seulement (appliquerAdresse).
const fichesQuittees = new Map();
const noterFiche = () => fichesQuittees.set(ouvert, { haut: corpsFiche.scrollTop, ouverts: new Set([...fiche.querySelectorAll('.groupe[open]')].map((d) => d.dataset.cle)) });
// Contenu d'un bâtiment regroupé : ses fichiers. Ils n'ont pas de bâtiment à eux, chacun ouvre sa propre fiche.
// `cherche` : fichier dont on revient, teinté (classe « cherche ») et ramené à l'écran.
function listeMembres(e, cherche) {
  const { liste, reste, sansLien: seuls, modifies: touches, enBoucle: pris, sansTest: oublies } = membresDe(e, 200, cherche, isoles, changes, enBoucle, nonTestes);
  if (!liste.length) return null;
  const ul = noeud('ul', {}, liste.map((m) => {
    const b = bouton('membre', noeud('b', m.nom), m.detail ? noeud('small', m.detail) : null);
    b.classList.toggle('cherche', m.cherche); b.dataset.id = m.id; b.title = m.chemin;
    return noeud('li', b);
  }));
  return noeud('section', noeud('h3', texte('Contents', 'Contenu'), noeud('span', e.membres.length.toLocaleString(langue))),
    touches ? noeud('p', { className: 'aucun' }, texte(`${touches.toLocaleString(langue)} modified since the last commit`, `${touches.toLocaleString(langue)} ${touches > 1 ? 'modifiés' : 'modifié'} depuis le dernier commit`)) : null,
    pris ? noeud('p', { className: 'aucun' }, texte(`${pris.toLocaleString(langue)} in an import loop`, `${pris.toLocaleString(langue)} dans une boucle d’imports`)) : null,
    oublies ? noeud('p', { className: 'aucun' }, texte(`${oublies.toLocaleString(langue)} that no test imports`, `${oublies.toLocaleString(langue)} qu’aucun test n’importe`)) : null,
    seuls ? noeud('p', { className: 'aucun' }, texte(`${seuls.toLocaleString(langue)} with no link detected`, `${seuls.toLocaleString(langue)} sans lien détecté`)) : null, ul,
    reste ? noeud('p', { className: 'aucun' }, texte(`… and ${reste.toLocaleString(langue)} more.`, `… et ${reste.toLocaleString(langue)} de plus.`)) : null);
}
// Les adresses que sert ce fichier, repliées quand elles sont nombreuses : du texte, rien à ouvrir.
function listeAdresses(e, ouverts) {
  const adresses = adressesDe(e), n = adresses.length.toLocaleString(langue);
  if (!adresses.length) return null;
  let liste = noeud('ul', { className: 'adresses' }, adresses.map((a) => noeud('li', a)));
  if (adresses.length > LIENS_A_PLAT) {
    liste = noeud('details', { className: 'groupe', open: !!ouverts?.has('adresses') }, noeud('summary', noeud('b', texte('Show the addresses', 'Voir les adresses')), noeud('span', n)), liste);
    liste.dataset.cle = 'adresses';
  }
  return noeud('section', noeud('h3', texte('Addresses served', 'Adresses servies'), noeud('span', n)), liste);
}
// La boucle d'imports dont ce fichier fait partie : les autres, chacun ouvre sa fiche. Repliée quand elle est longue.
function listeBoucle(e, parId, ouverts) {
  const boucle = boucleDe(enBoucle, e.id, parId);
  if (!boucle) return null;
  const { total, autres, reste } = boucle, n = (total - 1).toLocaleString(langue);
  const ul = noeud('ul', {}, autres.map((a) => {
    const b = bouton('membre', noeud('b', a.nom)); b.dataset.id = a.id; b.title = a.chemin;
    return noeud('li', b);
  }));
  const suite = reste ? noeud('p', { className: 'aucun' }, texte(`… and ${reste.toLocaleString(langue)} more.`, `… et ${reste.toLocaleString(langue)} de plus.`)) : null;
  const dire = noeud('p', { className: 'aucun' }, total === 2 ? texte('This file and another one lead to each other through their imports.', 'Ce fichier et un autre mènent l’un à l’autre par leurs imports.')
    : texte(`This file and ${n} others all lead to one another through their imports.`, `Ce fichier et ${n} autres mènent tous les uns aux autres par leurs imports.`));
  dire.title = AIDE_BOUCLE;
  // Sans les imports différés, la boucle disparaît, se réduit, ou reste entière : rien à dire alors.
  const restants = auChargement.get(e.id)?.length ?? 0, combien = restants === 2 ? texte('one', 'l’un') : (restants - 1).toLocaleString(langue);
  const nuance = restants === total ? null : noeud('p', { className: 'aucun' }, restants
    ? texte(`Without imports made only when needed, or of types alone, it still loops with ${combien} of them.`, `Sans les imports faits au besoin ou de simples types, il boucle encore avec ${combien} d’entre eux.`)
    : texte('This loop only holds through imports made only when needed, or of types alone: without them, this file is in no loop.', 'Cette boucle ne tient qu’à des imports faits au besoin, ou de simples types : sans eux, ce fichier n’est dans aucune boucle.'));
  let liste = [ul, suite];
  if (total - 1 > LIENS_A_PLAT) {
    const d = noeud('details', { className: 'groupe', open: !!ouverts?.has('boucle') }, noeud('summary', noeud('b', texte('The others', 'Les autres')), noeud('span', n)), ul, suite);
    d.dataset.cle = 'boucle'; liste = [d];
  }
  return noeud('section', noeud('h3', texte('In a loop', 'En boucle'), noeud('span', total.toLocaleString(langue))), dire, nuance, ...liste);
}
// Du bâtiment à son code : copier le chemin, ouvrir le fichier dans VS Code. Rien sans fichier réel (fichierDe).
const COPIER = texte('Copy path', 'Copier le chemin');
function gestesFichier(fichier) {
  if (!fichier) return null;
  const copier = bouton('copier', COPIER); copier.title = texte('Copy the path, relative to the project folder', 'Copie le chemin, relatif au dossier du projet'); copier.ariaLive = 'polite';
  const ouvrir = fichier.editeur && noeud('a', { className: 'ouvrir', href: fichier.editeur, title: texte('Open this file in VS Code', 'Ouvre ce fichier dans VS Code') }, texte('Open in VS Code', 'Ouvrir dans VS Code'));
  return noeud('div', { className: 'gestes' }, copier, ouvrir);
}
// Le bouton dit le résultat deux secondes. Presse-papiers refusé ou absent (page servie en http par un autre
// hôte) : le chemin est sélectionné dans la fiche, prêt pour une copie au clavier.
let minuteurCopie = 0;
async function copierChemin(b) {
  const p = fiche.querySelector('.chemin');
  let dit = texte('Copied', 'Copié');
  try { await navigator.clipboard.writeText(p.textContent); }
  catch { getSelection().selectAllChildren(p); dit = texte('Path selected', 'Chemin sélectionné'); }
  b.textContent = dit;
  clearTimeout(minuteurCopie); minuteurCopie = setTimeout(() => { b.textContent = COPIER; }, 2000);
}
// Le module s'isole aussi d'ici : au bord du wafer, son nom peut manquer faute de place.
const boutonModule = (nom) => { const b = bouton('module', nom); b.title = texte('Isolate this module', 'Isoler ce module'); return b; };
// La section appartient à une seule ouverture de fiche. Une réponse tardive ne peut
// donc pas remplir la fiche suivante, même si on revient au même fichier.
async function chargerDeclarations(section, fichier, ouverts) {
  let noms;
  try {
    const reponse = await fetch('./api/declarations?' + new URLSearchParams({ fichier: fichier.chemin }));
    if (!reponse.ok) return;
    noms = await reponse.json();
  } catch { return; } // Serveur arrêté : les compteurs restent dans la fiche.
  if (!section.isConnected || !Array.isArray(noms) || !noms.length) return;
  const genres = { type: 'Type', methode: texte('Method', 'Méthode'), fonction: texte('Function', 'Fonction') };
  const liste = () => noeud('ul', {}, noms.map(({ nom, genre, ligne }) => {
    const titre = texte(`Open at line ${ligne} in VS Code`, `Ouvrir à la ligne ${ligne} dans VS Code`);
    return noeud('li', noeud('a', { className: 'lien', href: fichier.editeur + ':' + ligne, title: titre },
      noeud('b', nom), noeud('small', genres[genre] + ' · L' + ligne)));
  }));
  section.append(noeud('h3', texte('Functions and classes', 'Fonctions et classes'), noeud('span', noms.length.toLocaleString(langue))));
  if (noms.length <= 10) section.append(liste());
  else {
    const d = noeud('details', { className: 'groupe' }, noeud('summary', noeud('b', texte('Show names', 'Voir les noms'))));
    d.dataset.cle = 'declarations';
    // Un gros fichier peut compter des milliers de noms. Ne créer ses liens qu'au premier dépliage.
    d.addEventListener('toggle', () => d.append(liste()), { once: true });
    d.open = !!ouverts?.has('declarations');
    section.append(d);
  }
  section.hidden = false;
}

function remplirFiche({ element: e, batiment, groupe, liens }, cherche) {
  const fermer = bouton('fermer', '×'); fermer.title = texte('Close (Esc)', 'Fermer (Échap)'); fermer.setAttribute('aria-label', texte('Close details', 'Fermer la fiche'));
  const dl = document.createElement('dl');
  for (const [libelle, valeur] of lignesDe(e, nonTestes)) dl.append(noeud('dt', libelle), noeud('dd', libelle === 'Module' && valeur === batiment.module ? boutonModule(valeur) : valeur));
  const voir = bouton('voir', texte('View on wafer', 'Voir sur le wafer')); voir.title = texte('Center the building in view', 'Cadre le bâtiment dans la vue');
  // Rien à isoler dans la ville quand tous les liens d'un fichier restent dans son bâtiment.
  const isoler = [...liens.sortants, ...liens.entrants].some((g) => batimentDe(model, g.autre) !== batiment.id) ? bouton('isoler', texte('Isolate its links', 'Isoler ses liens')) : null;
  if (isoler) isoler.title = groupe ? texte('Keep only this file’s building and those directly linked to this file lit', 'Ne garde allumés que le bâtiment de ce fichier et ceux qui sont directement liés à ce fichier')
    : texte('Keep only this building and those directly linked to it lit', 'Ne garde allumés que ce bâtiment et ceux qui lui sont directement liés');
  // Certains noms de groupe portent déjà leur nombre de fichiers (regroupement.js) : pas deux fois.
  const compte = groupe && `${groupe.membres.length} ${groupe.kind === 'table' ? 'tables' : texte('files', 'fichiers')}`;
  const retour = groupe && bouton('retour', noeud('span', '←'), noeud('b', groupe.name), groupe.name.endsWith(` · ${compte}`) ? '' : noeud('small', compte));
  if (retour) { retour.dataset.id = groupe.id; retour.title = texte('Back to the whole building', 'Revenir au bâtiment entier'); }
  // Un gros projet dessine un bâtiment par groupe, mais ces liens-ci vont de fichier à fichier.
  const parFichier = model.origine?.vers.has(e.id), noms = parFichier ? parIdOrigine : parId;
  const vide = parFichier ? texte('No links to other files.', 'Aucun lien avec un autre fichier.') : texte('No links to other buildings.', 'Aucun lien avec un autre bâtiment.');
  const fichier = fichierDe(model, e);
  const portee = !e.membres && e.kind !== 'table' && dependants(model, e.id);
  const impact = portee && portee.distances.size > 1;
  const declarations = fichier?.editeur && noeud('section', { className: 'declarations', hidden: true });
  const nom = e.name || e.id || e.kind;
  fiche.replaceChildren(noeud('header', noeud('h2', { title: nom }, nom), fermer), corpsFiche);
  // replaceChildren écrirait « null » pour une partie absente (chemin vide, aucun contenu) : filtrée.
  corpsFiche.replaceChildren(...[
    retour,
    e.path ? noeud('p', { className: 'chemin' }, e.path) : null,
    gestesFichier(fichier),
    totauxLiens(liens),
    dl,
    noeud('p', { className: 'traits' }, traitsDe(e).map((t) => noeud('span', t))),
    voir,
    isoler,
    impact && bouton('dependants', texte('What depends on this', 'Ce qui en dépend'), ' · ', compteDependants(portee)),
    impact && noeud('p', { className: 'portee' }, texte('Only detected links are followed, directly and indirectly. Other files may be affected.', 'Seuls les liens détectés sont suivis, même indirectement. D’autres fichiers peuvent être touchés.')),
    declarations,
    listeMembres(e, cherche),
    listeAdresses(e, fichesQuittees.get(e.id)?.ouverts),
    listeBoucle(e, model.origine ? parIdOrigine : parId, fichesQuittees.get(e.id)?.ouverts),
    ...SENS.map((s) => listeLiens(s, liens, noms, vide, fichesQuittees.get(e.id)?.ouverts)),
  ].filter(Boolean));
  if (declarations) chargerDeclarations(declarations, fichier, fichesQuittees.get(e.id)?.ouverts);
}

const parId = new Map(model.elements.map((e) => [e.id, e])), parIdOrigine = new Map(model.origine?.elements.map((e) => [e.id, e]));
// selection : bâtiment surligné ; ouvert : id de ce que décrit la fiche, lui ou un seul de ses fichiers.
let selection = null, ouvert = null, cadrageSuivi = false;
function deselectionner() {
  if (!selection) return;
  noterVueQuittee(); noterFiche();
  surligner(selection.id, false); selection = ouvert = null; prioriser();
  cadrageSuivi = false;
  fiche.hidden = true; fiche.replaceChildren(); corpsFiche.replaceChildren();
  noterEtat();
}
// Ouvre la fiche d'un bâtiment, ou d'un fichier d'un bâtiment regroupé (la ville surligne alors son bâtiment).
// `cherche` : fichier à faire ressortir dans « Contenu ». Rend le bâtiment, ou null si l'id est inconnu.
function selectionner(id, cherche = null) {
  const vue = vueDe(model, id);
  if (!vue) return null;
  if (ouvert === id) return vue.batiment;
  noterVueQuittee();
  deselectionner();
  selection = vue.batiment; ouvert = id; surligner(selection.id, true); prioriser();
  remplirFiche(vue, cherche);
  marquerFiltre();
  fiche.hidden = false;
  masquerInfo();
  corpsFiche.scrollTop = 0;
  fiche.querySelector('.membre.cherche')?.scrollIntoView({ block: 'nearest' });
  noterEtat();
  return selection;
}

// « Voir » : cadre le bâtiment sélectionné (ou celui qu'on nomme) en gardant la direction de la vue, sauf si ses
// voisins le cachent : la vue tourne alors, ou se relève, juste assez (degagement.js). La recherche par nom s'en
// sert. Coût payé au geste seulement, jamais par image.
const boite = new THREE.Box3(), direction = new THREE.Vector3(), centre = new THREE.Vector3();
function cadrer(e = selection) {
  const groupe = maillages.get(e?.id)?.[0]?.parent;
  if (!groupe) return;
  const mesurer = mesureur(e);
  const poser = (d) => { boite.setFromObject(groupe); cadrerBoite(4.1, controls.maxDistance, d); degager(e); };
  const vue = choisirDirection(camera.position.clone().sub(controls.target).toArray(), (d) => { poser(d); return mesurer(); });
  poser(vue.direction);
  cadrageSuivi = e === selection;
}
// Ce que la caméra voit du bâtiment, là où elle est : des segments partent de ses toits et de son cadre au sol
// vers elle, et le relief des bâtiments traversés dit qui cache quoi. Les annexes, petites, ne comptent pas.
const volumes = new Map();
function volumeDe(id) {
  let v = volumes.get(id);
  if (!v) {
    const liste = maillages.get(id), emprise = empriseDe(liste);
    const versLui = liste[0].parent.matrixWorld.clone().invert(), min = emprise.min.toArray(), max = emprise.max.toArray();
    let releve = null; // au premier segment qui entre dans sa boîte, puis gardé : la ville ne bouge pas
    v = { min, max, versLui, matrice: liste[0].parent.matrixWorld, get relief() { return (releve ??= releverRelief(liste.map(dansLeBatiment), min, max)); } };
    volumes.set(id, v);
  }
  return v;
}
function mesureur(e) {
  const lui = volumeDe(e.id), { min: a, max: b } = lui;
  const cx = (a[0] + b[0]) / 2, cz = (a[2] + b[2]) / 2, dx = (b[0] - a[0]) / 2, dz = (b[2] - a[2]) / 2;
  const toits = [], sol = pointsDuCadre(dx, dz, 0.3).map(([x, z]) => [cx + x, 0.1, cz + z]);
  for (const i of [-0.8, -0.4, 0, 0.4, 0.8]) for (const j of [-0.8, -0.4, 0, 0.4, 0.8]) {
    const x = cx + i * dx, z = cz + j * dz, y = lui.relief.hauteur(x, z);
    if (y > a[1]) toits.push([x, y + 0.05, z]);
  }
  const points = [...toits, ...sol], p = new THREE.Vector3();
  // Points et caméra passent dans le repère de chaque voisin : les points une fois, la caméra à chaque mesure.
  const voisins = [...maillages.keys()].filter((id) => id !== e.id).map((id) => {
    const v = volumeDe(id), passage = v.versLui.clone().multiply(lui.matrice);
    return { v, points: points.map((q) => p.set(...q).applyMatrix4(passage).toArray()) };
  });
  const locale = (v) => p.copy(camera.position).applyMatrix4(v.versLui).toArray();
  return () => {
    const oeilLui = locale(lui), yeux = voisins.map(({ v }) => locale(v));
    const etats = points.map((q, n) => (coupe(lui, q, oeilLui) ? 'soi' : voisins.some((w, i) => coupe(w.v, w.points[n], yeux[i])) ? 'voisin' : 'libre'));
    return { corps: partVue(etats.slice(0, toits.length)), trait: partVue(etats.slice(toits.length)) };
  };
}
// Noms des bâtiments proches (choix dans noms.js), posés sur les toits : le clic traverse le nom et ouvre bien ce
// bâtiment-là. Recalculés quand la vue, un panneau ou le filtre change, jamais sur une vue immobile. Un petit lot
// d'éléments sert tour à tour à tous les bâtiments ; les largeurs se mesurent hors de la page, une fois par nom.
const calqueNoms = document.createElement('div');
Object.assign(calqueNoms.style, { position: 'fixed', inset: '0', overflow: 'hidden', pointerEvents: 'none' });
calqueNoms.setAttribute('aria-hidden', 'true');
labels.domElement.before(calqueNoms);
const lotNoms = Array.from({ length: NOMS_MAX }, () => { const div = document.createElement('div'); div.className = 'nom-batiment'; div.hidden = true; calqueNoms.append(div); return { div, id: null }; });
const regle = document.createElement('canvas').getContext('2d');
regle.font = '11px ' + getComputedStyle(document.body).fontFamily;
const nomsChoisis = new Map([...nommerLots(model.elements), ...nommerHomonymes(model.elements)]);
const nommables = model.elements.filter((e) => maillages.has(e.id)).map((e) => {
  const sphere = new THREE.Box3().setFromObject(maillages.get(e.id)[0].parent).getBoundingSphere(new THREE.Sphere());
  return { id: e.id, e, sphere, toit: null, nom: null, l: 0 };
});
const nommable = new Map(nommables.map((n) => [n.id, n]));
// Cinq points du toit, dans la ville ; le premier, au milieu, porte le nom. Le toit est la cinquième hauteur de 25 relevées :
// les plus hautes sont des antennes, la médiane tombait au pied des tours, plus étroites que leur dalle.
function toitDe(n) {
  if (n.toit) return n.toit;
  const { min: a, max: b, relief, matrice } = volumeDe(n.id), sur = (v, k) => (a[k] + b[k]) / 2 + v * (b[k] - a[k]) / 2;
  const points = [[0, 0], [-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]].map(([x, z]) => [sur(x, 0), sur(z, 2)]), pas = [-0.6, -0.3, 0, 0.3, 0.6];
  const haut = pas.flatMap((x) => pas.map((z) => relief.hauteur(sur(x, 0), sur(z, 2)))).sort((p, q) => q - p)[4] + 0.05;
  return (n.toit = points.map(([x, z]) => new THREE.Vector3(x, haut, z).applyMatrix4(matrice)));
}
// Part du toit que les autres bâtiments laissent voir. Les sphères écartent d'abord presque tous les voisins.
const segment = new THREE.Line3(), procheDuTrait = new THREE.Vector3(), oeilLocal = new THREE.Vector3(), pointLocal = new THREE.Vector3();
function partDuToit(id) {
  const toit = toitDe(nommable.get(id));
  segment.set(toit[0], camera.position);
  const large = toit[0].distanceTo(toit[1]);
  const genants = nommables.filter((n) => n.id !== id && segment.closestPointToPoint(n.sphere.center, true, procheDuTrait).distanceTo(n.sphere.center) < n.sphere.radius + large).map((n) => {
    const v = volumeDe(n.id);
    return { v, oeil: oeilLocal.copy(camera.position).applyMatrix4(v.versLui).toArray() };
  });
  return toit.filter((p) => !genants.some(({ v, oeil }) => coupe(v, pointLocal.copy(p).applyMatrix4(v.versLui).toArray(), oeil))).length / toit.length;
}
// Relever un toit coûte : 215 ms d'un coup sur un gros projet (24/12/2026). Au-delà de RELEVE_MS, la suite attend l'image suivante.
const RELEVE_MS = 6;
let reculEnsemble = recul, nomsMontres = false;
function nommerProches() {
  nomsPerimes = false;
  nomsMontres = assezPres(camera.position.distanceTo(controls.target) / reculEnsemble, nomsMontres);
  const fin = performance.now() + RELEVE_MS, candidats = [], pente = innerHeight / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  if (nomsMontres) for (const n of nommables) {
    if (tri && !tri.allume(n.e)) continue;
    const taille = (n.sphere.radius * pente) / camera.position.distanceTo(n.sphere.center);
    if (taille < TAILLE.rester) continue;
    pointecran.copy(n.sphere.center).project(camera);
    if (pointecran.z > 1 || Math.abs(pointecran.x) > 1.3 || Math.abs(pointecran.y) > 1.3) continue;
    if (!n.toit && performance.now() > fin) { nomsPerimes = true; return; }
    pointecran.copy(toitDe(n)[0]).project(camera);
    if (n.nom === null) { n.nom = nomsChoisis.get(n.id) ?? nomCourt(n.e); n.l = Math.ceil(regle.measureText(n.nom).width) + 12; }
    candidats.push({ id: n.id, x: (pointecran.x + 1) / 2 * innerWidth, y: (1 - pointecran.y) / 2 * innerHeight, l: n.l, taille });
  }
  const affiches = new Set(lotNoms.map((p) => p.id).filter((id) => id !== null));
  const poses = new Map(choisirNoms({ candidats, largeur: innerWidth, hauteur: innerHeight, obstacles: etiquettes.occupees, affiches, partVisible: partDuToit }).map((p) => [p.id, p]));
  // Un nom qui reste garde son élément ; les autres prennent ceux qui se libèrent.
  for (const place of lotNoms) if (place.id !== null && !poses.has(place.id)) { place.id = null; place.div.hidden = true; }
  for (const p of poses.values()) {
    let place = lotNoms.find((q) => q.id === p.id);
    if (!place) { place = lotNoms.find((q) => q.id === null); place.id = p.id; place.div.textContent = nommable.get(p.id).nom; place.div.hidden = false; }
    place.div.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
  }
}
// La vue glisse au milieu de la place libre, sans changer l'angle ni le zoom.
// L'axe optique peut déjà être décalé à droite de la légende.
const BARRE = 106;
function degager(e) {
  const groupe = maillages.get(e.id)?.[0]?.parent;
  if (!groupe || fiche.hidden) return;
  camera.updateMatrixWorld();
  boite.setFromObject(groupe).getCenter(centre).applyMatrix4(camera.matrixWorldInverse);
  const demi = -centre.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const bord = fiche.getBoundingClientRect();
  const x = ETROIT.matches ? innerWidth / 2 : (bordLegende() + bord.left) / 2;
  const y = ETROIT.matches ? (BARRE + bord.top) / 2 : innerHeight / 2;
  const axe = innerWidth / 2 - (camera.view?.offsetX ?? 0);
  const pas = 2 * demi / innerHeight;
  direction.set(centre.x - (x - axe) * pas, centre.y + (y - innerHeight / 2) * pas, 0).applyQuaternion(camera.quaternion);
  camera.position.add(direction); controls.target.add(direction);
  controls.update();
}
function cadrerModule(module) {
  boite.makeEmpty();
  for (const e of model.elements) { const groupe = e.module === module && maillages.get(e.id)?.[0]?.parent; if (groupe) boite.expandByObject(groupe); }
  // Un secteur remplit la vue, là où un bâtiment seul garde ses voisins autour de lui ; plus de recul si l'écran
  // est étroit. Jamais plus loin que la vue du départ : un module qui fait presque tout le wafer y tient déjà.
  if (!boite.isEmpty()) cadrerBoite(2.1 / Math.min(1, camera.aspect), depart.position.distanceTo(depart.cible));
}
// « Isoler ses liens » : le bâtiment et ses voisins directs, dans la part de l'écran que la fiche, la légende
// et la recherche laissent libre. Rien ne bouge si tout y est déjà ; jamais plus loin que la vue du départ.
const reperes = new THREE.Matrix4();
function cadrerLiens(id) {
  const groupes = model.elements.filter((e) => tri.allume(e)).map((e) => maillages.get(e.id)?.[0]?.parent).filter(Boolean);
  const coins = groupes.flatMap((g) => {
    const { min, max } = boite.setFromObject(g);
    return [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => new THREE.Vector3(x, y, z))));
  });
  const AIR = 24, bas = ETROIT.matches && !fiche.hidden;
  const x0 = bordLegende() + AIR;
  const x1 = innerWidth - AIR - (bas || fiche.hidden ? 0 : fiche.offsetWidth + AIR);
  const y0 = ETROIT.matches ? BARRE : document.getElementById('champ').getBoundingClientRect().bottom + 16, y1 = (bas ? fiche.offsetTop : innerHeight) - AIR;
  if (!coins.length || x1 - x0 < 80 || y1 - y0 < 80) return cadrer();
  const pente = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / (innerHeight / 2);
  const axe = innerWidth / 2 - (camera.view?.offsetX ?? 0); // l'image peut être décalée à côté de la légende
  const zone = { gauche: (x0 - axe) * pente, droite: (x1 - axe) * pente, bas: (innerHeight / 2 - y1) * pente, haut: (innerHeight / 2 - y0) * pente };
  camera.updateMatrixWorld();
  const points = coins.map((p) => p.applyMatrix4(camera.matrixWorldInverse).toArray());
  if (dansZone(points, zone)) return;
  const { recul, position } = cadrageZone(points, zone);
  // Recul compté depuis le milieu du groupe, où se pose la cible. Plancher : le cadrage de « Voir ».
  const z = points.map((p) => p[2]), milieu = (Math.min(...z) + Math.max(...z)) / 2;
  const plancher = Math.max(8, boite.setFromObject(maillages.get(id)[0].parent).getSize(centre).length() * 4.1);
  const distance = Math.min(Math.max(recul - milieu, plancher), depart.position.distanceTo(depart.cible));
  const vers = position(milieu + distance);
  camera.position.set(...vers).applyMatrix4(reperes.copy(camera.matrixWorld));
  controls.target.set(vers[0], vers[1], milieu).applyMatrix4(reperes);
  controls.update();
}
function cadrerBoite(recul, max = controls.maxDistance, vers = null) {
  boite.getCenter(centre);
  if (vers) direction.set(...vers); else direction.copy(camera.position).sub(controls.target).normalize();
  const distance = Math.min(max, Math.max(8, boite.getSize(new THREE.Vector3()).length() * recul));
  controls.target.copy(centre);
  camera.position.copy(centre).addScaledVector(direction, distance);
  controls.update();
}

// Retour à la vue du départ : le bouton « Vue d'ensemble », ou la touche Origine.
const depart = { position: camera.position.clone(), cible: controls.target.clone(), decalage: 0 };
function vueEnsemble() { decaler(depart.decalage); camera.position.copy(depart.position); controls.target.copy(depart.cible); controls.update(); }
document.getElementById('ensemble').addEventListener('click', vueEnsemble);
// La vue du départ suit la place libre : au chargement, à chaque taille de fenêtre, et quand la légende s'ouvre ou
// se replie. La caméra ne suit que si elle y était encore. L'image glisse (setViewOffset) au lieu de la cible : la
// ville tourne toujours autour de son cœur. Le décalage vaut pour toutes les vues, il ne change qu'ici.
let decalage = 0;
function decaler(part) { decalage = part; camera.setViewOffset(innerWidth, innerHeight, -Math.round(part * innerWidth), 0, innerWidth, innerHeight); }
function suivreDepart() {
  if (params.get('vue') === 'proche') return;
  const { position, cible, recul, decalage: part } = vueDepart(), auDepart = camera.position.distanceTo(depart.position) < radius * 0.01;
  depart.position.set(...position); depart.cible.set(...cible); depart.decalage = part;
  // En portrait, la cible peut être sous le centre. OrbitControls mesure depuis cette cible :
  // un plafond trop court déplace la caméra et la vue de départ n'est plus reconnue au retour.
  controls.maxDistance = Math.max(radius * 5, recul, depart.position.distanceTo(depart.cible)); reculEnsemble = recul;
  camera.far = Math.max(camera.far, recul + radius * 2);
  scene.fog.near = Math.max(scene.fog.near, recul + radius * 0.85);
  scene.fog.far = scene.fog.near + radius * 3;
  if (auDepart) vueEnsemble(); else decaler(decalage);
  redessiner();
}
function suivreCadrage() {
  suivreDepart();
  if (cadrageSuivi) cadrer();
}

// « Enregistrer l'image » (image.js) : la boucle dessine une image plus fine que l'écran, la copie avec les noms et
// la signature, puis redessine la vue ordinaire à l'image suivante. Jamais les deux dans la même : l'occlusion et la
// lueur de three ne se calculent qu'une fois par image d'animation. Rien ne saute à l'écran, le canevas garde sa taille.
const boutonImage = document.getElementById('image'), motImage = boutonImage.querySelector('span'), ENREGISTRER = motImage.textContent;
const coteCarte = renderer.backend.isWebGPUBackend ? renderer.backend.device.limits.maxTextureDimension2D : (() => { const gl = sonde.getContext('webgl2'); return gl.getParameter(gl.MAX_TEXTURE_SIZE); })();
let photo = false, minuteurImage = 0;
// La largeur de la lueur se compte en pixels : son calcul garde la définition de l'écran, sinon le halo maigrit.
function affiner(f) { renderer.setPixelRatio(f); noeudLueur?.setResolutionScale(0.5 * FINESSE / f); }
function direImage(mot) {
  motImage.textContent = mot; boutonImage.removeAttribute('aria-disabled');
  clearTimeout(minuteurImage); minuteurImage = setTimeout(() => { motImage.textContent = ENREGISTRER; }, 2000);
}
// À appeler juste après le rendu : le navigateur vide le canevas dès que la main lui est rendue.
function photographier() {
  const toile = document.createElement('canvas'), ctx = toile.getContext('2d'), vue = renderer.domElement;
  toile.width = vue.width; toile.height = vue.height;
  ctx.drawImage(vue, 0, 0);
  ctx.scale(toile.width / innerWidth, toile.height / innerHeight);
  dessinerNoms(ctx);
  signer(ctx, document.getElementById('titre'), nomProjet);
  toile.toBlob((blob) => {
    if (!blob) return direImage(texte('Image failed', 'Image impossible'));
    const lien = document.createElement('a');
    lien.href = URL.createObjectURL(blob); lien.download = nomImage(nomProjet);
    lien.click();
    setTimeout(() => URL.revokeObjectURL(lien.href), 60000);
    direImage(texte('Image saved', 'Image enregistrée'));
  }, 'image/png');
}
// aria-disabled et non disabled : le bouton garde le focus au clavier.
boutonImage.addEventListener('click', () => {
  if (boutonImage.getAttribute('aria-disabled')) return;
  boutonImage.setAttribute('aria-disabled', 'true');
  photo = true; redessiner();
});

// L'autre bout d'un lien est hors du cadre, ou passe sous la fiche : on le cadre pour qu'on le voie.
const pointecran = new THREE.Vector3();
function aLEcran(e) {
  const groupe = maillages.get(e.id)?.[0]?.parent;
  if (!groupe) return true;
  groupe.getWorldPosition(pointecran).project(camera);
  if (pointecran.z > 1 || Math.abs(pointecran.x) > 0.9 || Math.abs(pointecran.y) > 0.9) return false;
  if (!fiche.hidden && ETROIT.matches) return (1 - pointecran.y) / 2 * innerHeight < fiche.offsetTop - 24;
  return fiche.hidden || (pointecran.x + 1) / 2 * innerWidth < innerWidth - fiche.offsetWidth - 48;
}
fiche.addEventListener('click', (ev) => {
  const b = ev.target.closest('button[data-action]');
  if (!b) return;
  if (b.dataset.action === 'fermer') return deselectionner();
  if (b.dataset.action === 'voir') return cadrer();
  if (b.dataset.action === 'module') { filtrer({ type: 'module', valeur: b.textContent }); if (filtre) cadrerModule(b.textContent); return; }
  if (b.dataset.action === 'aller') {
    const section = fiche.querySelector(`section[data-sens="${b.dataset.sens}"]`);
    section.scrollIntoView({ block: 'start' });
    return section.querySelector('h3').focus({ preventScroll: true });
  }
  if (b.dataset.action === 'copier') return copierChemin(b);
  if (b.dataset.action === 'isoler' || b.dataset.action === 'dependants') {
    filtrer({ type: b.dataset.action === 'isoler' ? 'liens' : 'dependants', valeur: ouvert });
    if (filtre) cadrerLiens(selection.id);
    return;
  }
  const quitte = ouvert, avant = selection, autre = selectionner(b.dataset.id, b.dataset.action === 'retour' ? quitte : null);
  if (!autre) return;
  // Le bouton pressé a disparu avec l'ancienne fiche : le clavier reprend au retour, ou au fichier que l'on quitte.
  (fiche.querySelector('.membre.cherche') || fiche.querySelector('.retour') || fiche.querySelector('.fermer')).focus({ preventScroll: true });
  if (autre !== avant && !aLEcran(autre)) cadrer(autre);
});
fiche.addEventListener('pointerenter', masquerInfo);

// Recherche par nom ou par adresse servie (Ctrl+K ou /) : le rangement est dans recherche.js, calculé à chaque frappe
// (moins d'une milliseconde sur 2 800 fichiers, mesuré : pas d'attente de pause). Rien ne se calcule
// par image. Entrée ou clic : ouvre la fiche du fichier et cadre le bâtiment qui le porte. Les noms
// viennent du projet analysé : posés en texte, jamais lus comme du HTML.
const entrees = indexer(model);
const champ = document.getElementById('champ'), listeResultats = document.getElementById('resultats');
let trouves = [], actif = -1;
function fermerResultats() {
  listeResultats.hidden = true; listeResultats.replaceChildren();
  champ.setAttribute('aria-expanded', 'false'); champ.removeAttribute('aria-activedescendant');
  trouves = []; actif = -1;
}
function marquerActif(n) {
  const boutons = listeResultats.querySelectorAll('button');
  if (!boutons.length) {
    actif = -1;
    champ.removeAttribute('aria-activedescendant');
    return;
  }
  actif = (n + boutons.length) % boutons.length;
  boutons.forEach((b, i) => { b.classList.toggle('actif', i === actif); b.setAttribute('aria-selected', String(i === actif)); });
  boutons[actif].scrollIntoView({ block: 'nearest' });
  champ.setAttribute('aria-activedescendant', boutons[actif].id);
}
// Les flèches pilotent la liste depuis le champ. Tab doit sauter les boutons et leur conteneur
// défilant (lui aussi accessible par Tab dans Chrome), car le blur du champ les fait disparaître.
// Champ vide : « Par où commencer » (departs.js), calculé à la première ouverture. Rien n'est choisi d'avance :
// Entrée ne part pas vers un fichier que personne n'a désigné.
let pistes = null;
function afficherDeparts() {
  fermerResultats();
  pistes ??= departs(model);
  const listes = [
    [texte('Most used', 'Les plus utilisés'), pistes.utilises, (n) => texte(`by ${n.toLocaleString(langue)} ${n > 1 ? 'files' : 'file'}`, `par ${n.toLocaleString(langue)} ${n > 1 ? 'fichiers' : 'fichier'}`)],
    [texte('Most often modified (12 months)', 'Les plus souvent modifiés (12 mois)'), pistes.modifies, (n) => texte(n === 1 ? 'once' : `${n.toLocaleString(langue)} times`, `${n.toLocaleString(langue)} fois`)],
    [texte('Most complex', 'Les plus complexes'), pistes.complexes, pourcentage],
    [texte('Longest', 'Les plus longs'), pistes.longs, (n) => tailleDe(n)],
  ].filter(([, liste]) => liste.length);
  if (!listes.length) return;
  trouves = listes.flatMap(([, liste]) => liste);
  let n = 0;
  listeResultats.replaceChildren(noeud('p', { className: 'bilan' }, texte('Where to start (tests and tables left out)', 'Par où commencer (hors tests et tables)')),
    ...listes.flatMap(([titre, liste, dire], i) => {
      const h3 = noeud('h3', { id: 'depart-' + i }, titre);
      const ul = noeud('ul', {}, liste.map((f) => {
        const b = noeud('button', { type: 'button', tabIndex: -1, id: 'resultat-' + n, className: 'depart', title: f.chemin }, noeud('b', f.nom), noeud('span', dire(f.valeur)), f.chemin ? noeud('small', { className: 'chemin' }, f.chemin) : null);
        b.setAttribute('role', 'option'); b.setAttribute('aria-selected', 'false'); b.dataset.n = n++;
        const li = noeud('li', b); li.setAttribute('role', 'presentation');
        return li;
      }));
      ul.setAttribute('role', 'group'); ul.setAttribute('aria-labelledby', h3.id);
      return [h3, ul];
    }));
  listeResultats.hidden = false; listeResultats.scrollTop = 0; champ.setAttribute('aria-expanded', 'true');
}
function afficherResultats() {
  if (!champ.value.trim()) return afficherDeparts();
  const { resultats, total } = chercher(entrees, champ.value);
  trouves = resultats;
  const ul = noeud('ul', {}, resultats.map((r, i) => {
    const b = noeud('button', { type: 'button', tabIndex: -1, id: 'resultat-' + i, title: r.chemin }, noeud('b', r.nom),
      noeud('small', [NOMS[r.genre] || r.genre, r.module && r.module !== '*' ? r.module : ''].filter(Boolean).join(' · ')),
      r.adresse ? noeud('small', { className: 'adresse' }, r.adresse) : null,
      // Le chemin départage deux fichiers de même nom ; « dans » dit sur quel bâtiment regroupé on atterrit.
      r.chemin || r.dans ? noeud('small', { className: 'chemin' }, [r.chemin, r.dans ? texte(`in “${r.dans}”`, `dans «\u00a0${r.dans}\u00a0»`) : ''].filter(Boolean).join(' · ')) : null);
    b.setAttribute('role', 'option'); b.dataset.n = i;
    return noeud('li', b);
  }));
  const bilan = !total ? texte('No matching file, table or route.', 'Aucun fichier, aucune table ni adresse ne correspond.') : total > resultats.length ? texte(`First ${resultats.length} of ${total.toLocaleString(langue)}`, `${resultats.length} premiers sur ${total.toLocaleString(langue)}`) : `${total.toLocaleString(langue)} ${texte('result', 'résultat')}${total > 1 ? 's' : ''}`;
  listeResultats.replaceChildren(noeud('p', { className: 'bilan' }, bilan));
  if (resultats.length) listeResultats.append(ul);
  listeResultats.hidden = false; listeResultats.scrollTop = 0; champ.setAttribute('aria-expanded', 'true');
  marquerActif(0);
}
function choisir(n) {
  const r = trouves[n];
  if (!r) return;
  fermerResultats(); champ.blur();
  cadrer(selectionner(r.id));
}
champ.addEventListener('input', afficherResultats);
champ.addEventListener('focus', afficherResultats);
// Un clic ailleurs referme la liste ; un clic dans la liste ne fait pas perdre le focus au champ.
champ.addEventListener('blur', fermerResultats);
listeResultats.addEventListener('pointerdown', (ev) => ev.preventDefault());
listeResultats.addEventListener('click', (ev) => { const b = ev.target.closest('button[data-n]'); if (b) choisir(Number(b.dataset.n)); });
document.getElementById('recherche').addEventListener('pointerenter', masquerInfo);
champ.addEventListener('keydown', (ev) => {
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); marquerActif(ev.key === 'ArrowDown' ? actif + 1 : actif < 0 ? -1 : actif - 1); }
  else if (ev.key === 'Enter') { ev.preventDefault(); choisir(actif); }
  // Échap vide le champ, puis le quitte ; il ne touche pas à la sélection.
  else if (ev.key === 'Escape') { ev.stopPropagation(); if (champ.value) { champ.value = ''; afficherResultats(); } else champ.blur(); }
});
addEventListener('keydown', (ev) => {
  if (ev.target === champ || ev.altKey) return;
  const dansUnChamp = ev.target instanceof HTMLElement && (ev.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName));
  if (ev.key === 'Home' && !dansUnChamp) { ev.preventDefault(); vueEnsemble(); return; }
  if (((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') || (ev.key === '/' && !ev.ctrlKey && !ev.metaKey && !dansUnChamp)) {
    ev.preventDefault(); champ.focus(); champ.select();
  }
});

// Un clic, c'est un appui et un relâchement gauche à moins de 5 px : au-delà c'est une rotation de
// la vue (OrbitControls), qui garde la sélection en place. Un doigt tremble plus : 12 px. Un second doigt
// posé (pincer, déplacer) annule l'appui : le relâcher sans bouger n'est pas un clic.
const SEUIL_CLIC = 5, SEUIL_TOUCHER = 12;
let appui = null;
renderer.domElement.addEventListener('pointerdown', (ev) => { appui = ev.button === 0 && ev.isPrimary ? { x: ev.clientX, y: ev.clientY, pointerId: ev.pointerId, nom: nomTouche } : null; });
renderer.domElement.addEventListener('pointercancel', () => { appui = null; });
renderer.domElement.addEventListener('pointerup', (ev) => {
  if (!appui || appui.pointerId !== ev.pointerId || ev.button !== 0) return;
  const a = appui; appui = null;
  if (Math.hypot(ev.clientX - a.x, ev.clientY - a.y) > (ev.pointerType === 'touch' ? SEUIL_TOUCHER : SEUIL_CLIC)) return;
  if (a.nom) { a.nom.click(); relais = performance.now(); return; }
  const e = vise(ev.clientX, ev.clientY);
  if (!e) return deselectionner();
  selectionner(e.id);
  if (ETROIT.matches && !aLEcran(e)) degager(e);
});
addEventListener('keydown', (ev) => { if (ev.key !== 'Escape') return; if (selection) deselectionner(); else toutReafficher(); });

// Adresse partageable (etat.js) : bâtiment ouvert, filtre, genres masqués et caméra suivent dans le fragment. Seul un
// changement de bâtiment (fermeture comprise) ajoute une entrée à l'historique : Précédent y ramène ; filtre et
// caméra remplacent l'entrée en cours, sans le remplir. Jamais à chaque image : un choix ou un filtre s'écrit
// peu après le geste, la vue une fois posée. La fin de l'amorti (OrbitControls), imperceptible mais longue à
// basse cadence, ne repousse plus rien. La vue du départ ne s'écrit pas : elle dépend de l'écran.
const marge = radius * 0.001, vueNotee = { position: camera.position.clone(), cible: controls.target.clone() };
let minuteurGeste = 0, minuteurVue = 0, choixNote = null; // choixNote : id ouvert dans l'entrée d'historique en cours
function noterEtat() { clearTimeout(minuteurGeste); minuteurGeste = setTimeout(ecrireAdresse, 150); }
function noterVue() {
  if (camera.position.distanceTo(vueNotee.position) < marge && controls.target.distanceTo(vueNotee.cible) < marge) return;
  vueNotee.position.copy(camera.position); vueNotee.cible.copy(controls.target);
  clearTimeout(minuteurVue); minuteurVue = setTimeout(ecrireAdresse, 250);
}
// Un bâtiment choisi pendant que la vue glisse encore : l'entrée que l'on quitte garde la vue de cet instant.
function noterVueQuittee() { if (minuteurVue) ecrireAdresse(); }
function oublierAttente() { clearTimeout(minuteurGeste); clearTimeout(minuteurVue); minuteurVue = 0; }
function ecrireAdresse() {
  oublierAttente();
  const { position: p } = camera, { target: c } = controls;
  const auDepart = p.distanceTo(depart.position) < marge && c.distanceTo(depart.cible) < marge;
  const fragment = ecrireEtat({
    choix: selection && repereDe(entrees, ouvert),
    filtre: filtre?.type === 'liens' || filtre?.type === 'dependants' ? { type: filtre.type, valeur: repereDe(entrees, filtre.valeur) } : filtre,
    masques: [...masques],
    camera: auDepart ? null : [...p.toArray(), ...c.toArray()],
  });
  if (location.hash.slice(1) !== fragment) history[ouvert === choixNote ? 'replaceState' : 'pushState'](history.state, '', location.pathname + location.search + (fragment ? '#' + fragment : ''));
  choixNote = ouvert;
  // Après l'entrée d'historique, pas au clic : sinon celle que l'on quitte prendrait le nom du nouveau bâtiment.
  document.title = titreOnglet(nomProjet, entrees.find((e) => e.id === ouvert)?.nom ?? selection?.name);
}
// Ce que l'adresse désigne et que ce projet n'a pas (fichier supprimé, module renommé) est ignoré.
function appliquerAdresse() {
  oublierAttente();
  const { choix, filtre: voulu, masques: caches, camera: vue } = lireEtat(location.hash);
  const designe = (repere) => { const entree = trouver(entrees, repere); return entree && (repere.groupe ? entree.batiment : entree.id); };
  deselectionner();
  masques = new Set(caches.filter((g) => g !== 'entry' && NOMS[g] && effectifs.has(g)));
  filtrer(null);
  if (selectionner(designe(choix))) corpsFiche.scrollTop = fichesQuittees.get(ouvert)?.haut ?? 0;
  if (voulu?.type === 'liens' || voulu?.type === 'dependants') {
    const f = { type: voulu.type, valeur: designe(voulu.valeur) };
    if (f.valeur != null && (f.type === 'dependants' ? dependants(model, f.valeur).distances.size > 1 : model.links?.some(appliquer(model, f).garde))) filtrer(f);
  } else if (voulu && (voulu.type !== 'module' ? [...legende.querySelectorAll('.genre')].some((b) => memeFiltre(filtreDe(b), voulu))
    : etiquettes.items.some(({ div }) => div.textContent === voulu.valeur))) {
    filtrer(voulu);
    if (voulu.type === 'langue') blocLangages.open = true; // le bouton à relâcher se voit
  }
  // Une caméra hors de la scène (adresse retouchée, projet bien plus petit qu'avant) laisserait un écran vide.
  if (vue && Math.hypot(...vue.slice(3)) < radius * 2 && Math.hypot(...vue.slice(0, 3)) < controls.maxDistance + radius * 2) {
    camera.position.set(...vue.slice(0, 3)); controls.target.set(...vue.slice(3)); controls.update();
  } else vueEnsemble();
  choixNote = ouvert; // l'entrée existe déjà : la réécrire, ne pas en ajouter une
}
// Gestes, amorti et cadrages passent tous par controls.update(), qui émet « change » tant que la vue bouge.
// Tout déplacement ultérieur (geste, vue d'ensemble, autre cadrage) arrête le suivi.
controls.addEventListener('change', () => { cadrageSuivi = false; redessiner(); dernierGeste = performance.now(); });
// Une autre adresse collée dans le même onglet ne recharge pas la page, Précédent et Suivant non plus ;
// replaceState et pushState n'émettent pas cet événement. « popstate » passe avant lui : une écriture encore en
// attente mettrait l'état que l'on quitte dans l'entrée où l'on arrive.
addEventListener('popstate', oublierAttente);
addEventListener('hashchange', appliquerAdresse);

// Au retour sur la page, un bouton dit que le code a changé ; la ville, elle, ne bouge pas toute seule. « focus »
// en plus de « visibilitychange » : un éditeur posé à côté du navigateur ne cache pas l'onglet.
const verifierCode = creerControle({
  reference: model.analysis?.fingerprint,
  demander: async () => { const r = await fetch('./api/empreinte' + location.search); return r.ok ? (await r.json()).fingerprint : null; },
  signaler: () => {
    const bouton = document.createElement('button');
    bouton.type = 'button';
    bouton.textContent = texte('The code has changed · Refresh', 'Le code a changé · Actualiser');
    // L'adresse porte choix, filtre et vue : un geste tout juste fini y est écrit avant de partir.
    bouton.addEventListener('click', () => { ecrireAdresse(); location.reload(); });
    document.getElementById('changement').append(bouton);
  },
});
addEventListener('focus', verifierCode);
document.addEventListener('visibilitychange', () => { if (!document.hidden) verifierCode(); });

addEventListener('resize', () => {
  redessiner(); dernierGeste = performance.now();
  camera.aspect = innerWidth / innerHeight;
  renderer.setSize(innerWidth, innerHeight); labels.setSize(innerWidth, innerHeight);
  ajusterLegende();
  camera.updateProjectionMatrix();
  suivreCadrage();
});

legende.addEventListener('toggle', suivreCadrage);
suivreDepart(); // la légende est remplie : sa largeur est connue

// Ville statique : la carte d'ombre du soleil est calculée une seule fois, au premier rendu.
// needsUpdate se pose ici, scène construite : plus tôt, un rendu intermédiaire (PMREM) le consommerait.
// Tout ce qui bouge (anneaux du gyroscope, impulsions) ne projette pas d'ombre.
sun.shadow.autoUpdate = false;
// Matières de surbrillance compilées au démarrage : sans cela le premier clic paierait la
// compilation de leurs shaders (un à-coup d'une image ou deux). Rien n'est dessiné ici. La
// compilation passe par la passe de la scène : ses cibles (MRT) font partie de la clé des shaders.
for (const id of maillages.keys()) for (const m of maillages.get(id)) { m.userData.matiere = m.material; if (aSurligner(m.material)) m.material = surlignante(m.material); }
assombrirDecor(true); cadre.visible = true;
await scenePass.compileAsync(renderer);
for (const liste of maillages.values()) for (const m of liste) habiller(m);
assombrirDecor(false); cadre.visible = false;
sun.shadow.needsUpdate = true;

let images = 0, avant = performance.now(), cout = null;
// Perte survenue pendant la construction : la boucle ne part pas, le message reste à l'écran.
if (!perdu) renderer.setAnimationLoop(() => {
  controls.update(); // d'abord : il dit si la vue a bougé
  const maintenant = performance.now(), dessiner = images < 3 || photo || fautDessiner({ maintenant, dernierGeste, derniereImage: avant, demande, calme: CALME.matches });
  // Les noms encore en calcul (nommerProches) sont attendus : l'image les porte tous.
  const pose = photo && !nomsPerimes;
  if (dessiner) {
    affiner(pose ? finesse(innerWidth, innerHeight, FINESSE, coteCarte) : FINESSE);
    const dt = Math.min(0.1, (maintenant - avant) / 1000); avant = maintenant; demande = false;
    animerImpulsions(CALME.matches ? 0 : dt); // figées, elles suivent quand même le filtre
    coeur.intensity = 13 + (CALME.matches ? 0 : Math.sin(maintenant / 700) * 3);
    doserVoile();
    pipeline.render();
    const r = renderer.info.render; // three le remet à zéro à l'image suivante, dessinée ou non
    cout = { appels: r.drawCalls, triangles: r.triangles };
  }
  // Les noms sont du HTML : un panneau ouvert ou refermé les déplace sans que la ville soit redessinée.
  const bouge = etiquettes.mettreAJour(camera);
  if (bouge || nomsPerimes) nommerProches();
  if (dessiner || bouge) labels.render(scene, camera);
  if (!dessiner) return;
  if (pose) {
    photo = false; demande = true;
    try { photographier(); } catch (err) { console.error(err); direImage(texte('Image failed', 'Image impossible')); }
  }
  // Après la première image seulement : la carte d'ombre, calculée une fois, doit voir la ville sans filtre.
  if (images === 0) {
    // Le cadrage initial peut finir avant la compilation des shaders. Ne pas le laisser
    // réécrire l'adresse partagée avant d'avoir lu le fichier et son filtre.
    if (location.hash) appliquerAdresse();
    controls.addEventListener('change', noterVue);
  }
  if (++images === 3) { document.getElementById('chargement').remove(); window.__waferscape = { pret: true, elements: model.elements.length, regroupement: model.regroupement || null, modeles: [...M.parts.keys()], annexes, camera,
  // Nombre d'images dessinées et coût de la dernière, toutes passes comprises, sous WebGPU comme sous WebGL 2 (lu par scripts/mesure-rendu.js).
  get rendu() { return { moteur: renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2', images, ...cout }; },
  // Ouverture et cadrage par identifiant (la recherche par nom fait de même depuis son champ).
  selection: { get id() { return selection?.id ?? null; }, get ouvert() { return ouvert; }, ouvrir: (id) => !!selectionner(id), fermer: () => deselectionner(), cadrer: (id) => { const e = parId.get(id); if (e) cadrer(e); } } }; }
});

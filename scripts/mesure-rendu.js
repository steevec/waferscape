// Mesure du coût de rendu de la visionneuse sur la démo, avec et sans les pièces 3D,
// et gros plan d'un exemplaire de chaque variante (écrit pour la tâche #20943 le 17/12/2026).
// Outil de poste, hors publication npm (scripts/ n'est pas dans le champ files du package.json).
//
// Usage : node scripts/mesure-rendu.js <racine du dépôt> <graine> <dossier de sortie> [gros-plans=1]
// SANS_VSYNC=1 lance Chrome sans la synchro à 60 i/s : sinon toute image est plafonnée à
// 16,7 ms et le coût réel se lit mal.
// REPOS=1 ajoute, par réglage, les images par seconde et l'occupation du fil principal dans trois états :
// actif (souris qui bouge), repos (sans geste depuis plus de dix secondes, viewer/cadence.js) et calme
// (« réduire les animations » demandé, sans geste). À lire avec la synchro, donc sans SANS_VSYNC.
// La racine est un argument pour pouvoir mesurer un état commité extrait à côté
// (git archive HEAD | tar -x) contre le dossier de travail.
//
// Écrit dans le dossier de sortie : vue-avec-g<graine>.png, vue-sans-g<graine>.png,
// plan-<variante>.png et mesures-g<graine>.json (ms par image, appels de dessin, triangles,
// durée de chargement, pièces chargées, erreurs de console).
// Les appels et les triangles sont stables d'une session à l'autre ; les millisecondes
// bougent de 20 à 30 % selon la charge du poste : ne comparer que des mesures prises
// dans la même session.
// Appels et triangles viennent de renderer.info, exposé par la visionneuse
// (window.__waferscape.rendu) : toutes les passes d'une image, sous WebGPU comme sous WebGL 2.
// Sur un état antérieur au 22/12/2026, qui ne l'expose pas, ils valent null.
// WEBGL=1 masque WebGPU pour mesurer le repli WebGL 2 ; le champ moteur dit lequel a servi.
//
// Playwright n'est pas une dépendance du dépôt : il est chargé depuis l'installation de Nexa.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [racine, graine = '0', sortie = '.', grosPlans = '1'] = process.argv.slice(2);
if (!racine) {
  console.error('Usage : node scripts/mesure-rendu.js <racine du dépôt> <graine> <dossier de sortie> [gros-plans=1]');
  process.exit(2);
}
if (!graine.trim() || !Number.isInteger(Number(graine))) {
  console.error(`Graine invalide : « ${graine} » (entier attendu).`);
  process.exit(2);
}
const port = 4391 + Number(graine);
if (port < 1 || port > 65535) {
  console.error(`Port invalide : ${port}. La somme 4391 + graine doit être comprise entre 1 et 65535.`);
  process.exit(2);
}
fs.mkdirSync(sortie, { recursive: true });
const { generateDemo } = await import(pathToFileURL(path.join(racine, 'demo/generate-demo.js')));
const { profile } = await import(pathToFileURL(path.join(racine, 'viewer/variants.js')));

function attendreDemo(serveur) {
  const { promise, resolve, reject } = Promise.withResolvers();
  const delai = setTimeout(() => reject(new Error(`Serveur de démo : aucune URL sur le port ${port} après 15 s.`)), 15000);
  const adresses = [`http://127.0.0.1:${port}/`, `http://localhost:${port}/`];
  // L’URL peut arriver en plusieurs morceaux. Le CLI écrit le diagnostic sur stderr.
  let tampon = '';
  function lire(texte) {
    tampon += texte;
    const url = adresses.find((adresse) => tampon.includes(adresse));
    if (url) resolve(url);
    tampon = tampon.slice(-64);
  }
  function arret(code, signal) {
    reject(new Error(`Serveur de démo arrêté avant l’annonce de l’URL sur le port ${port} (${signal ?? 'code ' + code}).`));
  }
  serveur.stdout.setEncoding('utf8').on('data', lire);
  serveur.once('error', reject);
  serveur.once('close', arret);
  return promise.finally(() => {
    clearTimeout(delai);
    serveur.stdout.off('data', lire);
    serveur.off('close', arret);
  });
}

// Relevé à chaque image dessinée, après le rendu. La visionneuse en saute au repos : rendu.images les compte
// depuis le 24/12/2026 ; un état antérieur ne l'expose pas, et dessine à chaque appel.
const compteur = (webgl) => {
  if (webgl) Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined });
  const st = (window.__cpt = { images: [] });
  const raf = window.requestAnimationFrame;
  window.requestAnimationFrame = (cb) => raf((t) => {
    const avant = window.__waferscape?.rendu?.images;
    cb(t);
    const rendu = window.__waferscape?.rendu;
    if (rendu?.images === undefined || rendu.images !== avant) st.images.push({ t, ...rendu });
  });
};

const resultats = {};
// Images dessinées par seconde et part du temps où le fil principal travaille, sur cinq secondes.
async function occupation(page, cdp, agir) {
  const lire = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  await page.evaluate(() => { window.__cpt.images = []; });
  const a = await lire(), fin = Date.now() + 5000;
  while (Date.now() < fin) { if (agir) await agir(); await page.waitForTimeout(agir ? 100 : 1000); }
  const b = await lire(), duree = b.Timestamp - a.Timestamp, n = await page.evaluate(() => window.__cpt.images.length);
  return { imagesParSeconde: +(n / duree).toFixed(1), filPrincipal: Math.round(100 * (b.TaskDuration - a.TaskDuration) / duree) + ' %' };
}
const serveur = spawn(process.execPath, [path.join(racine, 'bin/waferscape.js'), '--demo', '--seed', graine, '--port', String(port), '--no-open'], {
  windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'],
});
let navigateur;
try {
  const url = await attendreDemo(serveur);
  const { chromium } = createRequire('D:/IA-Nexa-stockage/Nexa/package.json')('playwright');
  navigateur = await chromium.launch({ headless: true, channel: 'chrome', args: process.env.SANS_VSYNC ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [] });
  for (const [nom, q] of [['avec', ''], ['sans', '?modeles=0']]) {
    const ctx = await navigateur.newContext({ viewport: { width: 1920, height: 1080 } });
    const page = await ctx.newPage();
    const erreurs = [];
    page.on('console', (m) => { if (['warning', 'error'].includes(m.type())) erreurs.push(m.text()); });
    page.on('pageerror', (e) => erreurs.push(String(e)));
    await page.addInitScript(compteur, !!process.env.WEBGL);
    const t0 = Date.now();
    await page.goto(url + q);
    await page.waitForFunction(() => window.__waferscape?.pret, null, { timeout: 180000 });
    const charge = Date.now() - t0;
    await page.waitForTimeout(1500);
    await page.evaluate(() => { window.__cpt.images = []; });
    await page.waitForTimeout(6000);
    const m = await page.evaluate(() => {
      const im = window.__cpt.images, d = im.slice(1).map((x, i) => x.t - im[i].t).sort((a, b) => a - b);
      const med = (a) => a[Math.floor(a.length / 2)];
      const medDe = (c) => med(im.map((x) => x[c]).sort((a, b) => a - b)) ?? null;
      return { images: im.length, moteur: window.__waferscape.rendu?.moteur ?? null, msImage: med(d), appels: medDe('appels'), triangles: medDe('triangles'), modeles: window.__waferscape.modeles };
    });
    await page.screenshot({ path: path.join(sortie, `vue-${nom}-g${graine}.png`) });
    resultats[nom] = { chargeMs: charge, ...m, erreurs };
    if (process.env.REPOS) {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Performance.enable');
      let x = 0;
      const actif = await occupation(page, cdp, () => page.mouse.move(900 + (x = (x + 7) % 100), 500));
      await page.waitForTimeout(11000);
      const repos = await occupation(page, cdp);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.waitForTimeout(500);
      resultats[nom].occupation = { actif, repos, calme: await occupation(page, cdp) };
      await page.emulateMedia({ reducedMotion: null });
    }
    // Gros plan d'un exemplaire de chaque variante (le plus grand trouvé), seulement avec les modèles.
    if (nom === 'avec' && grosPlans === '1') {
      const parCle = new Map();
      for (const e of generateDemo({ seed: Number(graine) }).elements) {
        const k = profile(e).key;
        if (k && (!parCle.has(k) || (e.lines || 0) > (parCle.get(k).lines || 0))) parCle.set(k, e);
      }
      for (const [k, e] of [...parCle].sort()) {
        await page.evaluate((id) => { window.__waferscape.selection.cadrer(id); }, e.id);
        await page.waitForTimeout(3000);
        await page.screenshot({ path: path.join(sortie, `plan-${k}.png`) });
      }
    }
    await ctx.close();
  }
} finally {
  try {
    await navigateur?.close();
  } finally {
    if (serveur.exitCode === null && serveur.signalCode === null) serveur.kill();
  }
}
fs.writeFileSync(path.join(sortie, `mesures-g${graine}.json`), JSON.stringify(resultats, null, 2));
console.log(JSON.stringify(resultats, (k, v) => (k === 'modeles' ? v.length + ' : ' + v.join(',') : v), 2));

// Mesure du coût de rendu de la visionneuse sur la démo, avec et sans les pièces 3D,
// et gros plan d'un exemplaire de chaque variante (écrit pour la tâche #20943 le 17/12/2026).
// Outil de poste, hors publication npm (scripts/ n'est pas dans le champ files du package.json).
//
// Usage : node scripts/mesure-rendu.js <racine du dépôt> <graine> <dossier de sortie> [gros-plans=1]
// SANS_VSYNC=1 lance Chrome sans la synchro à 60 i/s : sinon toute image est plafonnée à
// 16,7 ms et le coût réel se lit mal.
// La racine est un argument pour pouvoir mesurer un état commité extrait à côté
// (git archive HEAD | tar -x) contre le dossier de travail.
//
// Écrit dans le dossier de sortie : vue-avec-g<graine>.png, vue-sans-g<graine>.png,
// plan-<variante>.png et mesures-g<graine>.json (ms par image, appels de dessin, triangles,
// durée de chargement, pièces chargées, erreurs de console).
// Les appels et les triangles sont stables d'une session à l'autre ; les millisecondes
// bougent de 20 à 30 % selon la charge du poste : ne comparer que des mesures prises
// dans la même session.
// Depuis le passage au rendu WebGPU (21/12/2026), les appels et les triangles lisent 0 : ce
// compteur n'intercepte que WebGL 2 (il ne compte que si le navigateur retombe sur WebGL 2).
// Les millisecondes par image restent justes.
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
fs.mkdirSync(sortie, { recursive: true });
const { chromium } = createRequire('D:/IA-Nexa-stockage/Nexa/package.json')('playwright');
const { generateDemo } = await import(pathToFileURL(path.join(racine, 'demo/generate-demo.js')));
const { profile } = await import(pathToFileURL(path.join(racine, 'viewer/variants.js')));

const port = 4391 + Number(graine);
const serveur = spawn(process.execPath, [path.join(racine, 'bin/waferscape.js'), '--demo', '--seed', graine, '--port', String(port), '--no-open'], { windowsHide: true, stdio: 'pipe' });
await new Promise((ok) => serveur.stdout.on('data', (d) => { if (String(d).includes('http')) ok(); }));

// Compteur d'appels de dessin et de triangles, remis à zéro à chaque image.
const compteur = () => {
  const p = WebGL2RenderingContext.prototype, st = (window.__cpt = { appels: 0, tri: 0, images: [] });
  const tri = (mode, n) => (mode === 4 ? n / 3 : 0);
  for (const [nom, idx, inst] of [['drawElements', 1, -1], ['drawArrays', 2, -1], ['drawElementsInstanced', 1, 4], ['drawArraysInstanced', 2, 3]]) {
    const f = p[nom];
    p[nom] = function (...a) { st.appels++; st.tri += tri(a[0], a[idx]) * (inst >= 0 ? a[inst] : 1); return f.apply(this, a); };
  }
  const raf = window.requestAnimationFrame;
  window.requestAnimationFrame = (cb) => raf((t) => { st.images.push({ t, appels: st.appels, tri: st.tri }); st.appels = 0; st.tri = 0; cb(t); });
};

const navigateur = await chromium.launch({ headless: true, channel: 'chrome', args: process.env.SANS_VSYNC ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [] });
const resultats = {};
try {
  for (const [nom, q] of [['avec', ''], ['sans', '?modeles=0']]) {
    const ctx = await navigateur.newContext({ viewport: { width: 1920, height: 1080 } });
    const page = await ctx.newPage();
    const erreurs = [];
    page.on('console', (m) => { if (['warning', 'error'].includes(m.type())) erreurs.push(m.text()); });
    page.on('pageerror', (e) => erreurs.push(String(e)));
    await page.addInitScript(compteur);
    const t0 = Date.now();
    await page.goto(`http://localhost:${port}/${q}`);
    await page.waitForFunction(() => window.__waferscape?.pret, null, { timeout: 180000 });
    const charge = Date.now() - t0;
    await page.waitForTimeout(1500);
    await page.evaluate(() => { window.__cpt.images = []; });
    await page.waitForTimeout(6000);
    const m = await page.evaluate(() => {
      const im = window.__cpt.images, d = im.slice(1).map((x, i) => x.t - im[i].t).sort((a, b) => a - b);
      const med = (a) => a[Math.floor(a.length / 2)];
      return { images: im.length, msImage: med(d), appels: med(im.map((x) => x.appels).sort((a, b) => a - b)), triangles: med(im.map((x) => x.tri).sort((a, b) => a - b)), modeles: window.__waferscape.modeles };
    });
    await page.screenshot({ path: path.join(sortie, `vue-${nom}-g${graine}.png`) });
    resultats[nom] = { chargeMs: charge, ...m, erreurs };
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
  await navigateur.close();
  serveur.kill();
}
fs.writeFileSync(path.join(sortie, `mesures-g${graine}.json`), JSON.stringify(resultats, null, 2));
console.log(JSON.stringify(resultats, (k, v) => (k === 'modeles' ? v.length + ' : ' + v.join(',') : v), 2));

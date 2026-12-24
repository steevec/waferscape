// Waferscape — scripts Shell (sh, bash, zsh) et tests Bats.
//
// Un script en inclut un autre (« source x », « . x ») ou en lance un, dans n'importe quelle langue lue
// (« ./x.sh », « bash x.sh », « python x.py », « node x.js »). Le texte est lu commande par commande, pas par
// motifs : guillemets, substitutions et heredocs s'imbriquent, et un chemin cité dans un message n'est pas un appel.
//
// Un chemin n'est suivi que s'il est écrit en clair, ou s'il part du dossier du script sous une forme sûre :
// « $(dirname "$0") », « ${BASH_SOURCE[0]%/*} », « $(cd … && pwd) », et la variable qui en reçoit une.
// Les « cd » sont suivis ; sans eux, un chemin relatif est cherché depuis chaque dossier au-dessus du script,
// comme ceux qui partent de « $(pwd) », de « $PWD » ou de « $(git rev-parse --show-toplevel) ».
//
// Non suivis : toute autre variable, un chemin absolu, « python -m module », « bash -c "…" », le texte envoyé par ssh, les fichiers donnés par « < »,
// une fonction du projet qui reçoit une commande en argument, les scripts sans extension.

import path from 'node:path';
import { compterLignes, finChaine, sqlDesChaines } from '../texte.js';

const mots = (liste) => new Set(liste.split(' '));

// ---- Valeur d'un mot --------------------------------------------------------------

// Dans la valeur d'un mot, ICI tient lieu du dossier du script, DEPART de celui d'où il est lancé, et
// INCONNU de ce qu'on ne sait pas lire.
const INCONNU = '\0', ICI = '\x01', DEPART = '\x02';
const LONG_MAX = 300;   // au-delà, ce n'est plus un chemin (et une suite de « cd a » ne grossit pas sans fin)

const connu = (v) => v.length <= LONG_MAX && /^[\x01\x02](?:\/[^\0-\x02]*)?$/.test(v);
// Le dossier qui contient ce chemin.
const parent = (v) => (!connu(v) ? INCONNU : v.length === 1 || v.endsWith('/..') ? v + '/..' : v.slice(0, v.lastIndexOf('/')));

// ---- Commandes --------------------------------------------------------------------

const MOTS_CLES = mots('if then else elif fi do done while until ! time coproc');
const DECISIONS = mots('if elif while until');
const DECLARATIONS = mots('export local readonly declare typeset');
const RESEAU = mots('curl wget ssh scp sftp rsync ftp lftp nc ncat');
const CLIENT_SQL = /(?:^|\/)(?:mysql|mariadb|psql|sqlite3|sqlcmd)(?:\.exe)?$/;
const AFFECTATION = /^([A-Za-z_]\w*)(?:\[[^\]]*\])?\+?=/;
// Ce qui lance une autre commande : ses options à valeur.
const LANCEURS = new Map(Object.entries({
  exec: /^-a$/, command: null, builtin: null, nohup: null, setsid: null, env: /^-[uC]$/, sudo: /^-[ugUhpCD]$/, nice: /^-n$/, timeout: /^-[ks]$/,
  npx: /^-p$/, uv: null, poetry: null, pipenv: null, run: /^(?:-p|--python|--with|--extra|--group)$/,
}));
// Interprètes : leur nom, la variable qui le porte d'habitude, l'option qui remplace le fichier, celles à valeur.
const INTERPRETES = [
  [/^(?:ba|z|da|k)?sh$/, /^(?:BASH|SHELL)(?:_BIN)?$/i, /^-[a-z]*[cs]$/, /^[-+][a-z]*[oO]$|^--(?:rcfile|init-file)$/],
  [/^(?:python[\d.]*|pythonw|py|pypy\d?)$/, /^PY(?:THON)?\d*(?:_\w+)?$/i, /^-[A-Za-z]*[cm]$/, /^-[WX]$/],
  [/^(?:node|nodejs|tsx|ts-node|bun|deno)$/, /^NODE(?:_BIN)?$/i, /^(?:-e|-p|-pe|--eval|--print)$/, /^(?:-r|--require|--import|--loader|-C|--conditions)$/],
  [/^php[\d.]*$/, /^PHP\d*(?:_BIN)?$/i, /^-[rSBRE]$/, /^-[dczt]$/],
];
const PYTHON = INTERPRETES[1];

// ---- Lecture ----------------------------------------------------------------------

const ORDINAIRE = /[^\s"'\\$`;&|()<>]+/y, DANS_GUILLEMETS = /[^"\\$`]+/y, DANS_PARAMETRE = /[^"'\\$`}]+/y, DANS_CALCUL = /[^()$`\\]+/y;
const VARIABLE = /\$(?:\{(\w+)(?:\[0\])?(%\/\*|:[aA]:h|:?\?[^{}$"'`\\]*)?\}|([A-Za-z_]\w*|[0-9@*#?$!-]))/y;
const COMMENTAIRE = /[^\n]*/y, COMMENTAIRE_COURT = /[^\n`]*/y;   // entre « ` », il s'arrête au suivant
const PARENTHESES_VIDES = /\([ \t]*\)/y;
const HEREDOC = /<<(-?)[ \t]*(?:'([^'\n]*)'|"([^"\n]*)"|\\?([^\s;&|<>()'"`\\]+))/y;

const enTest = (nom) => /\.bats$/i.test(nom) || /(?:^tests?|[._-]tests?)(?:[._-].*)?\.\w+$/i.test(nom);

function extraire(t, chemin = '') {
  const nomDuFichier = chemin.slice(chemin.lastIndexOf('/') + 1), bats = /\.bats$/i.test(nomDuFichier), test = enTest(nomDuFichier);
  const variables = new Map([['0', `${ICI}/${nomDuFichier}`], ['BASH_SOURCE', `${ICI}/${nomDuFichier}`], ['BATS_TEST_DIRNAME', ICI]]);
  const chaines = [], refs = new Map(), attendus = [], pile = [];
  let fonctions = 0, tests = 0, branchements = 0, externes = 0, i = 0;

  // Une pile de contextes : « code » (le fichier, « ( … ) », « $( … ) », « `…` »), « guillemets »,
  // « parametre » (« ${…} ») et « calcul » (« $(( … )) », motif étendu). `cwd` : le dossier
  // courant, null quand un « cd » mène on ne sait où. Hors du genre « code », `code` est le contexte de code autour.
  const ouvrir = (genre, plus) => { const p = pile[pile.length - 1]; pile.push({ genre, code: p?.genre === 'code' ? p : p?.code, ...plus }); };
  const ouvrirCode = (fin, cwd, plus) => ouvrir('code', { fin, cwd, avant: null, mot: null, cmd: nouvelle(), cas: [], blocs: [], redirige: '', tube: { sql: false, textes: [] }, ...plus });
  function nouvelle() { const c = []; c.noms = []; return c; }

  // Deux valeurs différentes pour une même variable : on ne sait plus laquelle vaut.
  const affecter = (nom, v) => {
    const sure = connu(v) ? v : INCONNU;
    variables.set(nom, variables.has(nom) && variables.get(nom) !== sure ? INCONNU : sure);
  };

  // Un chemin écrit, rapporté au dossier du script ou à celui d'où il est lancé ; null s'il reste incertain.
  const situer = (v, cwd) => {
    if (/^(?:[/~]|[a-z]:)/i.test(v)) return null;
    const x = v[0] === ICI || v[0] === DEPART ? v : cwd === null ? '' : `${cwd}/${v}`;
    return connu(x) ? x : null;
  };

  const citer = (v, c, nature) => {
    if (!v || v.length > LONG_MAX) return;
    const x = situer(v, c.cwd);
    if (x === null || x.length < 3) return;
    const cle = JSON.stringify([x[0] === ICI ? 1 : 0, x.slice(2), nature]);
    refs.set(cle, (refs.get(cle) || 0) + 1);
  };

  const aller = (cmd, c) => {
    const ou = cmd.slice(1).find((v) => v === '-' || !/^-/.test(v));
    const avant = c.cwd;
    if (cmd[0] === 'popd' || ou === '-') c.cwd = c.avant;
    else c.cwd = ou === undefined || ou.length > LONG_MAX ? null : situer(ou, c.cwd);
    c.avant = avant;
  };

  // Une commande entière : ce qu'elle compte et ce qu'elle cite.
  const lire = (cmd, c) => {
    for (const v of cmd) { if (CLIENT_SQL.test(v)) c.tube.sql = true; else if (v.length >= 12) c.tube.textes.push(v); }
    if (cmd[0] === 'for' || cmd[0] === 'select') { branchements++; if (cmd[1]) variables.set(cmd[1], INCONNU); return; }
    if (cmd[0] === 'read' || cmd[0] === 'mapfile' || cmd[0] === 'readarray') { for (const v of cmd.slice(1)) if (/^[A-Za-z_]\w*$/.test(v)) variables.set(v, INCONNU); return; }
    if (cmd[0] === 'cd' || cmd[0] === 'pushd' || cmd[0] === 'popd') { aller(cmd, c); return; }
    if (bats && cmd[0] === '@test') { tests++; if (cmd[cmd.length - 1] === '{') c.blocs.push({ cwd: c.cwd }); return; }
    let k = 0;
    while (LANCEURS.has(cmd[k])) {
      const lanceur = cmd[k++], valeur = LANCEURS.get(lanceur);
      if (lanceur === 'command' && /^-[vV]$/.test(cmd[k])) return;   // demande si la commande existe
      while (k < cmd.length && (/^-/.test(cmd[k]) || AFFECTATION.test(cmd[k]))) k += valeur?.test(cmd[k]) ? 2 : 1;
      if (lanceur === 'timeout') k++;
    }
    if (k >= cmd.length) return;
    const nom = cmd[k].slice(cmd[k].lastIndexOf('/') + 1).replace(/\.exe$/i, '');
    if (RESEAU.has(nom)) externes++;
    if (cmd[k] === '.' || cmd[k] === 'source') { citer(cmd[k + 1], c, 'include'); return; }
    if (bats && cmd[k] === 'load') { const v = cmd[k + 1] || ''; citer(v.startsWith(ICI) ? v : `${ICI}/${v}`, c, 'load'); return; }
    const variable = cmd[k] === INCONNU ? cmd.noms[k] || '' : '';
    const interprete = INTERPRETES.find(([n, v]) => n.test(nom) || (variable && v.test(variable)));
    if (nom === 'pytest' || (interprete === PYTHON && cmd[k + 1] === '-m' && cmd[k + 2] === 'pytest')) {
      for (const v of cmd.slice(k + 1)) if (/^[^-].*\.py(?:::|$)/.test(v)) citer(v.split('::', 1)[0], c, 'call');
      return;
    }
    if (!interprete) {
      if (cmd[k].includes('/')) citer(cmd[k], c, 'call');
      const p = cmd.indexOf('--python', k) + 1;   // un script donné à Blender
      if (p && /\.py$/.test(cmd[p])) citer(cmd[p], c, 'call');
      return;
    }
    for (k++; k < cmd.length; k++) {
      if (interprete[2].test(cmd[k])) return;
      if (interprete[3].test(cmd[k])) k++;
      else if (!/^[-+]/.test(cmd[k]) && !(cmd[k] === 'run' && /^(?:bun|deno)$/.test(nom))) { citer(cmd[k], c, 'call'); return; }
    }
  };

  const fonction = (nom, c) => { fonctions++; if (test && /^test/i.test(nom)) tests++; c.fonction = true; };

  const finirMot = (c) => {
    const mot = c.mot;
    if (!mot) return;
    c.mot = null;
    const { v } = mot, { cmd } = c;
    if (c.tableau) return;
    if (c.redirige) { if (c.redirige === 'texte') c.tube.textes.push(v); c.redirige = ''; return; }
    if (c.cas[c.cas.length - 1]) { if (v === 'esac') c.cas.pop(); return; }   // un motif de « case »
    if (!cmd.length && !mot.cite) {
      if (v === '{') { c.blocs.push(c.fonction ? { cwd: c.cwd } : null); c.fonction = false; return; }
      if (v === '}') { const b = c.blocs.pop(); if (b) c.cwd = b.cwd; return; }   // le « cd » d'une fonction reste chez elle
      if (MOTS_CLES.has(v)) { if (DECISIONS.has(v)) branchements++; return; }
      if (v === 'esac') { c.cas.pop(); return; }
    }
    c.fonction = false;
    if (cmd.length === 1 && cmd[0] === 'function') { c.cmd = nouvelle(); fonction(v, c); return; }
    if (cmd.length === 2 && cmd[0] === 'case' && v === 'in') { c.cmd = nouvelle(); c.cas.push(true); return; }
    if (!cmd.length || DECLARATIONS.has(cmd[0])) {
      const a = AFFECTATION.exec(v);
      if (a) {
        const valeur = v.slice(a[0].length);
        affecter(a[1], /[\]+]=$/.test(a[0]) ? INCONNU : valeur);
        if (valeur.length >= 12) chaines.push(valeur);
        if (!cmd.length) return;
      }
    }
    cmd.push(v); cmd.noms.push(mot.nom);
  };

  const finirCommande = (c, tube = false) => {
    finirMot(c);
    const { cmd } = c;
    c.redirige = '';
    if (cmd.length) {
      c.cmd = nouvelle();
      lire(cmd, c);
      if (c.commandes) { if (c.commandes.length < 6) c.commandes.push(cmd); else c.trop = true; }
    }
    if (!tube) { if (c.tube.sql) for (const x of c.tube.textes) chaines.push(x); c.tube = { sql: false, textes: [] }; }
  };

  // Ce que rend « $( … ) », si c'est un chemin sûr.
  const rendu = (c) => {
    const l = c.commandes;
    if (c.trop || !l.length) return INCONNU;
    if (l.length === 1) {
      const dernier = l[0][l[0].length - 1];
      if (l[0][0] === 'dirname') return parent(dernier);
      if (/^g?(?:readlink|realpath)$/.test(l[0][0])) return connu(dernier) ? dernier : INCONNU;
      if (l[0].join(' ') === 'git rev-parse --show-toplevel') return DEPART;
    }
    const sur = l.every(([n]) => n === 'cd' || n === 'pwd' || n === 'exit' || n === 'return') && l.some(([n]) => n === 'pwd');
    return sur && c.cwd !== null ? c.cwd : INCONNU;
  };

  const fermer = (c) => {
    finirCommande(c);
    pile.pop();
    if (c.commandes) c.pour.v += rendu(c);
  };

  // « $… » et « `…` », dans tout contexte ; `mot` reçoit la valeur. Rend faux si ce « $ » n'est qu'un caractère.
  const developper = (mot, cwd) => {
    if (t[i] === '`') { i++; ouvrirCode('`', cwd, { commandes: [], pour: mot }); return true; }
    if (t[i + 1] === '(') {
      if (t[i + 2] === '(') { i += 3; mot.v += INCONNU; ouvrir('calcul', { prof: 2 }); return true; }
      i += 2; ouvrirCode(')', cwd, { commandes: [], pour: mot }); return true;
    }
    VARIABLE.lastIndex = i;
    const r = VARIABLE.exec(t);
    if (r) {
      const nom = r[1] ?? r[3], v = (nom === 'PWD' ? cwd : variables.get(nom)) ?? INCONNU;
      if (!mot.v) mot.nom = nom;
      mot.v += mot.v.length > LONG_MAX ? INCONNU : r[2] && !r[2].includes('?') ? parent(v) : v;
      i += r[0].length;
      return true;
    }
    if (t[i + 1] === '{') { i += 2; mot.v += INCONNU; ouvrir('parametre', { cite: pile[pile.length - 1].genre === 'guillemets' }); return true; }
    return false;
  };

  // Les heredocs annoncés sur la ligne qui vient de finir ; `i` est au début de la suivante.
  const lireHeredocs = () => {
    for (const h of attendus.splice(0)) {
      const debut = i;
      let fin = t.length;
      while (i < t.length) {
        let f = t.indexOf('\n', i);
        if (f < 0) f = t.length;
        const ligne = t.slice(i, f).replace(/\r$/, '');
        const ici = i;
        i = Math.min(t.length, f + 1);
        if ((h.tab ? ligne.replace(/^\t+/, '') : ligne) === h.delim) { fin = ici; break; }
      }
      if (h.tube.sql) chaines.push(t.slice(debut, fin));
    }
  };

  const suite = (re) => { re.lastIndex = i; const r = re.exec(t); if (r) i += r[0].length; return r; };

  ouvrirCode('', DEPART);
  while (i < t.length) {
    const c = pile[pile.length - 1], s = t[i];
    if (c.genre !== 'code') {
      const r = suite(c.genre === 'guillemets' ? DANS_GUILLEMETS : c.genre === 'parametre' ? DANS_PARAMETRE : DANS_CALCUL);
      const mot = c.mot || { v: '' };
      if (r) mot.v += r[0];
      else if (s === '\\') { mot.v += t[i + 1] === '\n' ? '' : t[i + 1] ?? ''; i += 2; }
      else if (s === '$' || s === '`') { if (!developper(mot, c.code.cwd)) { mot.v += s; i++; } }
      else if (c.genre === 'calcul') { i++; if (s === '(') c.prof++; else if (--c.prof <= 0) pile.pop(); }
      else if (c.genre === 'guillemets') { i++; pile.pop(); }
      else if (s === '}') { i++; pile.pop(); }
      else if (s === '"') { i++; ouvrir('guillemets', { mot: { v: '' } }); }
      else if (c.cite) i++;   // « "${x:-l'eau}" » : l'apostrophe n'ouvre rien
      else { const f = t.indexOf("'", i + 1); i = f < 0 ? t.length : f + 1; }
      continue;
    }
    const mot = () => (c.mot ||= { v: '', cite: false, nom: '' }), motif = c.cas[c.cas.length - 1];
    if (s === '\n') { i++; if (motif) finirMot(c); else finirCommande(c); if (attendus.length) lireHeredocs(); }
    else if (/\s/.test(s)) { finirMot(c); i++; }
    else if (s === '#' && !c.mot) {
      suite(c.fin === '`' ? COMMENTAIRE_COURT : COMMENTAIRE);
    } else if (s === '\\') {
      if (t[i + 1] === '\n') i += 2;
      else if (t[i + 1] === '\r' && t[i + 2] === '\n') i += 3;
      else { const m = mot(); m.v += t[i + 1] ?? ''; m.cite = true; i += 2; }
    } else if (s === "'") {
      let f = t.indexOf("'", i + 1);
      if (f < 0) f = t.length;
      const m = mot();
      m.v += t.slice(i + 1, f); m.cite = true; i = f + 1;
    } else if (s === '"') { const m = mot(); m.cite = true; i++; ouvrir('guillemets', { mot: m }); }
    else if (s === '`' && c.fin === '`') { i++; fermer(c); }
    else if (s === '$' && t[i + 1] === "'") { const f = finChaine(t, i + 1, "'", false), m = mot(); m.v += t.slice(i + 2, f - 1); m.cite = true; i = f; }
    else if (s === '$' && t[i + 1] === '"') i++;
    else if (s === '$' || s === '`') { if (!developper(mot(), c.cwd)) { c.mot.v += s; i++; } }
    else if (s === ';') {
      const double = t[i + 1] === ';' || t[i + 1] === '&';
      i += double ? (t[i + 2] === '&' ? 3 : 2) : 1;
      if (motif) finirMot(c); else finirCommande(c);
      if (double && c.cas.length) c.cas[c.cas.length - 1] = true;
    } else if (s === '&') {
      if (t[i + 1] === '>') { finirMot(c); i += t[i + 2] === '>' ? 3 : 2; c.redirige = 'fichier'; }
      else { finirCommande(c); if (t[i + 1] === '&') { branchements++; i++; } i++; }
    } else if (s === '|') {
      if (motif) { finirMot(c); i++; }
      else if (t[i + 1] === '|') { finirCommande(c); branchements++; i += 2; }
      else { finirCommande(c, true); i += t[i + 1] === '&' ? 2 : 1; }
    } else if (s === '<' || s === '>') {
      if (c.mot && !c.mot.cite && /^\d$/.test(c.mot.v)) c.mot = null; else finirMot(c);   // « 2> » : un numéro de flux
      if (t[i + 1] === '(') { mot().v += INCONNU; i += 2; ouvrirCode(')', c.cwd); }
      else if (s === '<' && t.startsWith('<<<', i)) { i += 3; c.redirige = 'texte'; }
      else if (s === '<' && t[i + 1] === '<') {
        const h = suite(HEREDOC);
        if (h) attendus.push({ delim: h[2] ?? h[3] ?? h[4], tab: !!h[1], tube: c.tube }); else i += 2;
      } else { i++; if (t[i] === s) i++; if (t[i] === '&' || t[i] === '|' || (s === '<' && t[i] === '>')) i++; c.redirige = 'fichier'; }
    } else if (s === '(') {
      if (c.mot && t[i - 1] === '=' && c.mot.v.length <= LONG_MAX && AFFECTATION.test(c.mot.v)) { i++; c.mot.v += INCONNU; ouvrirCode(')', c.cwd, { tableau: true }); }
      else if (motif && !c.mot) i++;
      else if (suite(PARENTHESES_VIDES)) {
        finirMot(c);
        if (!c.fonction && c.cmd.length === 1) { const [nom] = c.cmd; c.cmd = nouvelle(); fonction(nom, c); }
      } else if (c.mot) { i++; ouvrir('calcul', { prof: 1 }); }   // motif étendu, expression régulière
      else if (t[i + 1] === '(') { i += 2; ouvrir('calcul', { prof: 2 }); }
      else { i++; c.fonction = false; ouvrirCode(')', c.cwd); }
    } else if (s === ')') {
      i++;
      if (motif) { c.mot = null; c.cas[c.cas.length - 1] = false; branchements++; }
      else if (c.fin === ')') fermer(c);
      else finirCommande(c);
    } else { ORDINAIRE.lastIndex = i; const r = ORDINAIRE.exec(t); mot().v += r[0]; i += r[0].length; }
  }
  while (pile.length) { const c = pile[pile.length - 1]; if (c.genre === 'code') fermer(c); else pile.pop(); }

  const e = { lang: 'shell', lignes: compterLignes(t), fonctions, tests, branchements, externes };
  if (refs.size) e.appelle = [...refs].map(([cle, n]) => [...JSON.parse(cle), n]);
  Object.assign(e, sqlDesChaines(chaines));
  return e;
}

// ---- Classement -------------------------------------------------------------------

const DOSSIERS_TESTS = mots('test tests spec specs e2e bats');

function classer({ nom, dossiers }, e) {
  return { layer: 'server', kind: e.tests || enTest(nom) || dossiers.some((d) => DOSSIERS_TESTS.has(d)) ? 'test' : 'functions' };
}

// ---- Liens ------------------------------------------------------------------------

function relier(recs, ajouter, { tous }) {
  const parChemin = new Map(tous.map((r) => [r.chemin, r]));
  const fichier = (dossier, reste) => parChemin.get(path.posix.normalize(dossier + reste)) || null;
  for (const r of recs) {
    const dossier = r.chemin.slice(0, r.chemin.lastIndexOf('/') + 1);
    for (const [duScript, reste, nature, n] of r.e.appelle || []) {
      let cible = null;
      if (duScript) cible = fichier(dossier, reste) || (nature === 'load' ? fichier(dossier, reste + '.bash') : null);
      else {
        // D'où le script est lancé n'est pas écrit : la racine du projet, son dossier, ou un dossier entre
        // les deux. Deux fichiers possibles : pas de lien.
        const trouves = new Set();
        for (let d = dossier; ; d = d.slice(0, d.lastIndexOf('/', d.length - 2) + 1)) {
          const f = fichier(d, reste);
          if (f) trouves.add(f);
          if (!d) break;
        }
        if (trouves.size === 1) [cible] = trouves;
      }
      ajouter(r, cible, nature === 'call' ? 'call' : 'include', n);
    }
  }
}

export default {
  langue: 'shell',
  extensions: ['sh', 'bash', 'zsh', 'bats'],
  extraire,
  classer,
  relier,
  sansVoix: true,
};

// Waferscape — scripts et modules PowerShell (ps1, psm1), tests Pester compris.
//
// Un script en inclut un autre (« . .\x.ps1 »), importe un module (« Import-Module .\x.psm1 », « using module »)
// ou lance un fichier, dans n'importe quelle langue lue (« & "$PSScriptRoot\x.ps1" », « python x.py »,
// « Start-Process node -ArgumentList 'x.js' »). Comme pour le Shell, le texte est lu commande par commande :
// un chemin cité dans un message n'est pas un appel.
//
// Un chemin n'est suivi que si sa valeur est sûre : écrit en clair, ou parti du dossier du script
// (« $PSScriptRoot », « $PSCommandPath », « $MyInvocation.MyCommand.Path ») à travers Split-Path, Join-Path,
// Resolve-Path, [IO.Path]::Combine, « + », ou une variable qui n'a reçu qu'une valeur. Set-Location est suivi.
//
// Non suivis : un paramètre, même avec une valeur par défaut, une variable de boucle ou d'environnement,
// « powershell -Command "…" », Invoke-Expression, un module cité par son seul nom.

import { compterLignes, sqlDesChaines } from '../texte.js';
import { ABSOLU, CLIENT_SQL, DEPART, DU_DEPART, DU_SCRIPT, ICI, INCONNU, LONG_MAX, RESEAU, classer, enTest, mots, relierAppels, scriptsLances } from './commandes.js';

// ---- Valeur d'un mot --------------------------------------------------------------

const MOI = '\x03';    // $MyInvocation, tant qu'aucun membre n'en est lu
const LISTE_MAX = 64;  // au-delà, une liste n'est plus celle des arguments d'une commande

const barres = (v) => v.replaceAll('\\', '/');
const sure = (v) => v.length <= LONG_MAX && !/[\0\x03]/.test(v);
// Le dossier qui contient ce chemin, et son dernier morceau.
const parent = (v) => {
  if (!sure(v)) return INCONNU;
  const x = barres(v).replace(/(?<=[^/])\/$/, '');
  return /^[\x01\x02]$/.test(x) || x.endsWith('/..') ? x + '/..' : x.slice(0, Math.max(0, x.lastIndexOf('/')));
};
const feuille = (v) => { const x = barres(v); return sure(v) && x.includes('/') ? x.slice(x.lastIndexOf('/') + 1) : INCONNU; };
const joindre = (l) => l.map((v, i) => { const x = barres(v); return i ? x.replace(/^\//, '') : x.replace(/\/$/, ''); }).join('/');
const court = (v) => (v.length > LONG_MAX ? INCONNU : v);

// ---- Mots du langage --------------------------------------------------------------

const MOTS_CLES = mots('if elseif else while until do foreach for switch try catch finally function filter workflow class enum param begin process end return throw exit trap');
const DECISIONS = mots('if elseif while until foreach for catch');
const RESEAU_PS = mots('invoke-webrequest invoke-restmethod iwr irm start-bitstransfer');
const ALLER = mots('set-location cd chdir sl push-location pushd');
const LANCEURS = mots('npx uv poetry pipenv run conhost');
// Commandes qui prennent un script en paramètre, et celles qui en lancent un avec ses arguments.
const PRENEURS = mots('invoke-pester start-job start-threadjob invoke-command icm');
const DEMARREURS = mots('start-process saps start new-scheduledtaskaction');
const SANS_VALEUR = /^-(?:wait|passthru|nonewwindow|usenewenvironment|loaduserprofile|asjob|confirm|whatif)$/i;
const CHEMINS = /^-(?:path|literalpath|childpath|additionalchildpath|resolve|parent|force)$/i;
const PARAMETRE_SQL = /^-(?:query|sql|commandtext)$/i;
const VARIABLE = /\$(?:\{([^{}\n]{1,200})\}|((?:\w{1,40}:(?=[\p{L}_]))?[\p{L}\p{N}_]+)|[$?^])/uy;
const MEMBRE = /\??\.([A-Za-z_]\w*)/y;
const TYPE = /\[[A-Za-z][\w.,[\] ]{0,200}?\](?!\])/y;
const STATIQUE = /::(\w+)/y;
const OPERATION = /(?:[-+*/%]|\?\?)?=/y;
const TEXTE_LIBRE = /@(["'])[ \t]*\r?\n/y;
const ECLAT = /@([A-Za-z_]\w*)/y;   // « @options » : une variable donnée comme arguments
const ORDINAIRE = /[^\s"'`$;|&()[\]{}@#=,<>.+*/%?-]+/y, DANS_GUILLEMETS = /[^"`$]+/y, DANS_TEXTE = /[^\n`$]+/y;
const LOGIQUE = /-(?:and|or|xor)\b/iy;
const CHEMIN_IO = /^\[(?:system\.)?io\.path\]::(combine|join|getfullpath|getdirectoryname|getfilename)$/i;

function extraire(t, chemin = '') {
  const nomDuFichier = chemin.slice(chemin.lastIndexOf('/') + 1), test = enTest(nomDuFichier);
  const moi = `${ICI}/${nomDuFichier}`;
  const variables = new Map([['psscriptroot', ICI], ['pscommandpath', moi], ['myinvocation', MOI]]), listes = new Map();
  const chaines = [], refs = new Map(), pile = [], retours = [];
  let fonctions = 0, classes = 0, methodes = 0, essais = 0, decrit = false, branchements = 0, externes = 0, i = 0, cwd = DEPART;

  // Une pile de contextes : « code » (le fichier, « { … } », « ( … ) », « $( … ) », « @{ … } », « [ … ] ») et
  // « guillemets » ou « texte » (« @" … "@ »). Un contexte de code lit une commande à la fois : `cmd`, ses mots ; `cible`, les variables
  // qu'elle affecte ; `cle`, le mot-clé qui attend sa condition ou son bloc ; `pour`, le mot qui recevra la valeur.
  const ouvrir = (fin, plus) => pile.push({
    genre: 'code', fin, cmd: [], mot: null, cible: null, cle: '', appel: '', redirige: false, virgule: false, tube: false, nombre: 0, valeur: INCONNU,
    tous: [], sql: false, textes: [], client: false, ...plus,
  });
  const nouveauMot = () => ({ v: '', cite: false, expr: false, pur: false, nom: '', liste: null, membre: '', colle: false });

  // Deux valeurs différentes pour une même variable : on ne sait plus laquelle vaut.
  const affecter = (nom, v, liste) => {
    if (!nom) return;
    const x = sure(v) ? v : INCONNU;
    listes.set(nom, listes.has(nom) || variables.has(nom) ? null : liste);
    variables.set(nom, variables.has(nom) && variables.get(nom) !== x ? INCONNU : x);
  };
  const lireVariable = (nom) => (nom === 'pwd' ? cwd ?? INCONNU : variables.get(nom) ?? INCONNU);

  // Un chemin, rapporté au dossier du script, à celui d'où il est lancé, ou absolu ; null s'il reste incertain.
  const situer = (v, depuis = cwd) => {
    if (!v || !sure(v)) return null;
    const x = barres(v);
    if (/^[a-z]:\//i.test(x) || /^[\x01\x02](?:\/|$)/.test(x)) return /[\x01\x02]/.test(x.slice(1)) ? null : x;
    if (depuis === null || /^(?:[/~]|[a-z]+:)|[\x01\x02]/i.test(x)) return null;
    return court(`${depuis}/${x}`) === INCONNU ? null : `${depuis}/${x}`;
  };
  const citer = (v, nature, depuis = cwd) => {
    const x = situer(v, depuis);
    if (x === null || x.length < 3) return;
    const cle = JSON.stringify([x[0] === ICI ? DU_SCRIPT : x[0] === DEPART ? DU_DEPART : ABSOLU, x[0] < ' ' ? x.slice(2) : x, nature]);
    refs.set(cle, (refs.get(cle) || 0) + 1);
  };

  // Les valeurs d'une suite de mots, listes dépliées.
  const deplier = (l) => {
    const r = [];
    for (const m of l) { for (const v of m.liste || [m.v]) { if (r.length >= LISTE_MAX) return r; r.push(v); } }
    return r;
  };

  // Un programme et ses arguments, écrits en clair ou donnés à Start-Process.
  const lancer = (args, variable, depuis) => {
    const l = args.map(barres);
    let k = 0;
    const nomDe = () => (l[k] || '').slice((l[k] || '').lastIndexOf('/') + 1).replace(/\.exe$/i, '');
    while (LANCEURS.has(nomDe().toLowerCase())) { k++; while (/^-/.test(l[k] || '')) k++; }
    if (k >= l.length) return;
    const nom = nomDe();
    if (RESEAU.has(nom.toLowerCase())) externes++;
    // « $GitBash », « $pythonExe », « $NodePath » : le nom de la variable dit le programme.
    const porteur = k || sure(l[0]) ? '' : variable.replace(/^git(?=.)/, '').replace(/(?<=.)_?(?:exe|path|bin|cmd)$/, '');
    const scripts = scriptsLances(l, k, nom, porteur);
    if (scripts) for (const v of scripts) citer(v, 'call', depuis);
    else if (l[k].includes('/')) citer(l[k], 'call', depuis);
  };

  // « Start-Process x -ArgumentList a, b » et ses pareils.
  const demarrer = (cmd) => {
    let programme = null, args = null, depuis = cwd;
    for (let k = 1; k < cmd.length; k++) {
      const m = cmd[k], parametre = !m.cite && !m.expr && /^-[a-z]/i.test(m.v);
      if (!parametre) { if (!programme) programme = m; else (args ||= []).push(m); continue; }
      if (SANS_VALEUR.test(m.v)) continue;
      if (/^-(?:f|exe)/i.test(m.v)) programme = cmd[++k];
      else if (/^-arg/i.test(m.v)) { args = []; while (k + 1 < cmd.length && (args.length === 0 || cmd[k + 1].suite)) args.push(cmd[++k]); }
      else if (/^-work/i.test(m.v)) { k++; depuis = cmd[k] ? situer(cmd[k].v) : cwd; }
      else k++;
    }
    if (!programme) return;
    // Un argument peut en porter plusieurs : « '-File "x.ps1" -Force' ».
    const morceaux = [programme.v];
    for (const v of deplier(args || [])) {
      if (v.length > 4 * LONG_MAX || !/[\s"]/.test(v) || (/^[\x01\x02]/.test(v) && !/\s["-]/.test(v))) morceaux.push(v);
      else for (const r of v.matchAll(/"([^"]*)"|[^\s"]+/g)) if (morceaux.length < LISTE_MAX) morceaux.push(r[1] ?? r[0]);
    }
    lancer(morceaux, programme.nom, depuis);
  };

  // Une commande entière : ce qu'elle compte et ce qu'elle cite.
  const lire = (cmd, appel) => {
    const [tete] = cmd;
    if (appel === '.') { citer(tete.v, 'include'); return; }
    if (!appel && (tete.cite || tete.expr)) return;   // une expression, pas une commande
    const nom = tete.v.toLowerCase();
    if (nom === 'using') { if (/^module$/i.test(cmd[1]?.v || '') && /[\\/]/.test(cmd[2]?.v || '')) citer(cmd[2].v, 'import', ICI); return; }
    if (nom === 'import-module' || nom === 'ipmo') { for (const v of deplier(cmd.slice(1))) if (/[\\/]/.test(v)) citer(v, 'import'); return; }
    if (ALLER.has(nom)) {
      if (nom.startsWith('push')) retours.push(cwd);
      const ou = cmd.slice(1).find((m) => m.cite || m.expr || !/^-/.test(m.v));
      if (ou) cwd = situer(ou.v);
      return;
    }
    if (nom === 'pop-location' || nom === 'popd') { cwd = retours.length ? retours.pop() : null; return; }
    if (RESEAU_PS.has(nom)) { externes++; return; }
    if (nom === 'describe') decrit = true;
    if (PRENEURS.has(nom)) { for (const v of deplier(cmd.slice(1))) if (/\.ps1$/i.test(v)) citer(v, 'call'); return; }
    if (DEMARREURS.has(nom)) { demarrer(cmd); return; }
    lancer([tete.v, ...deplier(cmd.slice(1))], tete.nom, cwd);
  };

  // Ce que vaut une commande, si c'est un chemin sûr.
  const valeur = (cmd) => {
    if (cmd.length === 1) return cmd[0].v;
    const libres = () => cmd.slice(1).filter((m) => m.cite || m.expr || !CHEMINS.test(m.v)).map((m) => m.v);
    if (!cmd[0].cite && !cmd[0].expr) {
      const args = cmd.length <= LISTE_MAX ? libres() : [];
      switch (cmd[0].v.toLowerCase()) {
        case 'split-path': {
          const f = args.findIndex((v) => /^-leaf$/i.test(v));
          if (f >= 0) args.splice(f, 1);
          return args.length !== 1 ? INCONNU : f >= 0 ? feuille(args[0]) : parent(args[0]);
        }
        case 'join-path': return args.length > 1 ? court(joindre(args)) : INCONNU;
        case 'resolve-path': case 'convert-path': case 'get-item': case 'gi': return args.length === 1 ? args[0] : INCONNU;
        default: return INCONNU;
      }
    }
    if (cmd.length > LISTE_MAX) return INCONNU;
    // « $a + '\x.ps1' », « $nom -replace '\.Tests\.', '.' »
    let v = cmd[0].v;
    for (let k = 1; k < cmd.length; k += 2) {
      const op = cmd[k], a = cmd[k + 1];
      if (op.cite || op.expr || !a) return INCONNU;
      if (op.v === '+') v = court(v + a.v);
      else if (/^-[ci]?replace$/i.test(op.v)) {
        const suite = cmd[k + 2]?.suite ? cmd[k + 2].v : '';
        if (cmd[k + 2]?.suite) k++;
        v = remplacer(v, /^(?:[\w-]|\\\.)+\$?$/.test(a.v) ? a.v.replaceAll('\\', '') : INCONNU, suite);
      } else return INCONNU;
    }
    return v;
  };
  // Pester : « x.Tests.ps1 » cherche « x.ps1 » en ôtant « .Tests » de son propre nom.
  function remplacer(v, avant, apres) {
    if (!sure(v) || !sure(avant) || !sure(apres) || !avant) return INCONNU;
    if (avant.endsWith('$')) { const a = avant.slice(0, -1); return v.toLowerCase().endsWith(a.toLowerCase()) ? v.slice(0, v.length - a.length) + apres : v; }
    return court(v.split(avant).join(apres));
  }

  const finirMot = (c) => {
    const { mot } = c;
    if (!mot) return;
    c.mot = null;
    if (c.redirige) { c.redirige = false; return; }
    const { cmd } = c, enTete = !cmd.length && !c.cible;
    if (mot.cite && mot.v.length >= 12) { if (c.sql || c.cible || PARAMETRE_SQL.test(cmd[cmd.length - 1]?.v || '')) chaines.push(mot.v); else c.textes.push(mot.v); }
    if (mot.v.length > 4 * LONG_MAX) mot.v = INCONNU;
    mot.suite = c.virgule;   // précédé d'une virgule : la suite d'une liste
    c.virgule = false;
    if (enTete && mot.pur && (c.parametres || c.boucle)) { c.boucle = false; affecter(mot.nom, INCONNU, null); }
    if (!cmd.length && !mot.cite && !mot.expr && !c.appel) {
      const cle = mot.v.toLowerCase();
      if (c.cle === 'function' || c.cle === 'class') { if (!c.nomme) { c.nomme = true; if (c.cle === 'class') classes++; else fonctions++; } return; }
      if (MOTS_CLES.has(cle) && (!c.table || c.cible) && !c.tube && !c.choix) {
        if (DECISIONS.has(cle)) branchements++;
        if (c.cible && cle !== 'return') { for (const n of c.cible) affecter(n, INCONNU, null); if (!c.table) c.cible = null; }
        c.cle = /^(?:function|filter|workflow)$/.test(cle) ? 'function' : cle === 'enum' ? 'class' : cle;
        c.nomme = false;
        if (/^(?:return|throw|exit|else|do|try|finally|begin|process|end)$/.test(cle)) c.cle = /^(?:return|throw|exit)$/.test(cle) ? '' : 'bloc';
        return;
      }
      if (CLIENT_SQL.test(barres(mot.v)) || /^invoke-(?:sqlcmd|dbaquery)$/i.test(mot.v)) c.client = true;
    }
    if (c.cle === 'catch') return;   // le type attrapé
    if (cmd.length || !mot.expr) c.cle = c.cle === 'switch' ? 'switch' : '';
    cmd.push(mot);
  };

  const finirCommande = (c, tube = false) => {
    finirMot(c);
    const { cmd } = c;
    c.redirige = c.virgule = false;
    if (cmd.length) {
      c.cmd = [];
      lire(cmd, c.appel);
      c.nombre++;
      const v = c.tube || tube || c.appel ? INCONNU : valeur(cmd);
      const liste = c.tube || tube || c.appel ? null : cmd.every((m, k) => !k || m.suite) ? deplier(cmd) : null;
      c.valeur = c.nombre > 1 ? INCONNU : v;
      if (c.cible && !tube) {
        // Une seule chaîne qui porte plusieurs arguments reste une liste d'un élément.
        const l = liste && (cmd.length > 1 || cmd[0].liste) ? liste : cmd.length === 1 && cmd[0].cite && /\s/.test(v) ? [v] : null;
        c.cible.forEach((n) => affecter(n, c.cible.length > 1 ? INCONNU : v, l));
      }
      if (c.tous.length < LISTE_MAX) { if (liste) c.tous.push(...liste); else c.tous.push(v); }
    }
    if (!tube) {
      c.cible = null;
      if (c.client || c.sql) chaines.push(...c.textes.splice(0));
      c.textes = []; c.client = false;
    }
    c.appel = '';
    c.tube = tube;
  };

  const fermer = (c) => {
    finirCommande(c);
    pile.pop();
    if (c.cwd !== undefined) cwd = c.cwd;
    const { pour } = c;
    if (!pour) return;
    if (c.methode === undefined) {
      pour.v += c.nombre === 1 ? court(c.valeur) : INCONNU;
      if (c.fin === ')' && !pour.cite && c.tous.length) pour.liste = c.tous.slice(0, LISTE_MAX);
      return;
    }
    // Un appel de méthode sur la valeur déjà lue.
    const args = c.tous, io = CHEMIN_IO.exec(pour.v), sien = c.methode.toLowerCase();
    pour.liste = null;
    if (io) {
      const f = io[1].toLowerCase();
      if (!args.length) pour.v = INCONNU;
      else if (f === 'combine' || f === 'join') pour.v = args.length < LISTE_MAX ? court(joindre(args)) : INCONNU;
      else pour.v = args.length !== 1 ? INCONNU : f === 'getfullpath' ? args[0] : f === 'getdirectoryname' ? parent(args[0]) : feuille(args[0]);
    } else if (sien === 'replace' && args.length === 2) pour.v = remplacer(pour.v, args[0].replace(/\$$/, INCONNU), args[1]);
    else if (sien !== 'tostring' && sien !== 'trim') pour.v = INCONNU;
  };

  // Un membre lu sur une valeur : « .Path », « .Parent.FullName », « .MyCommand.Definition ».
  const membre = (mot, nom) => {
    const n = nom.toLowerCase();
    mot.pur = false; mot.liste = null;
    if (t[i] === '(') { mot.membre = nom; return; }
    if (mot.v === MOI) mot.v = n === 'mycommand' ? MOI : n === 'path' || n === 'definition' || n === 'source' ? moi : n === 'name' ? nomDuFichier : INCONNU;
    else if (n === 'parent' || n === 'directory' || n === 'directoryname') mot.v = parent(mot.v);
    else if (n === 'name') mot.v = feuille(mot.v);
    else if (n !== 'path' && n !== 'fullname' && n !== 'providerpath') mot.v = INCONNU;
  };

  const suite = (re) => { re.lastIndex = i; const r = re.exec(t); if (r) i += r[0].length; return r; };
  // « $nom » ou « $( … ) » ; rend faux si ce « $ » n'est qu'un caractère.
  const developper = (mot) => {
    if (t[i + 1] === '(') { i += 2; ouvrir(')', { pour: mot, sql: false }); return true; }
    const r = suite(VARIABLE);
    if (!r) return false;
    const nom = (r[1] ?? r[2] ?? '').toLowerCase().replace(/^(?:script|global|local|private|using|variable):/, '');
    const seul = !mot.v && !mot.expr;
    if (seul) { mot.nom = nom; if (!mot.cite) { mot.pur = true; mot.liste = listes.get(nom) || null; } } else { mot.pur = false; mot.liste = null; }
    mot.v = court(mot.v) + lireVariable(nom);
    return true;
  };

  ouvrir('', {});
  while (i < t.length) {
    const c = pile[pile.length - 1], s = t[i];
    if (c.genre !== 'code') {
      const texte = c.genre === 'texte', r = suite(texte ? DANS_TEXTE : DANS_GUILLEMETS);
      if (r) c.mot.v += r[0];
      else if (s === '`') { c.mot.v += t[i + 1] ?? ''; i += 2; }
      else if (s === '$') { if (!developper(c.mot)) { c.mot.v += s; i++; } }
      else if (texte) { if (t.startsWith('"@', i + 1)) { i += 3; pile.pop(); } else { c.mot.v += s; i++; } }
      else if (t[i + 1] === '"') { c.mot.v += '"'; i += 2; }
      else { i++; pile.pop(); }
      continue;
    }
    const mot = () => (c.mot ||= nouveauMot());
    // Un texte collé derrière une variable (« $ici\x.ps1 ») prolonge le mot.
    const ajouter = (v) => { const m = mot(); m.v += v; m.pur = false; m.liste = null; m.colle = true; };
    if (s === '\n' && c.choix) { i++; finirMot(c); }
    else if (s === '\n') { i++; finirMot(c); const der = c.cmd[c.cmd.length - 1]; if (!c.virgule && !(der && !der.cite && der.v === '+' && c.cmd.length > 1)) finirCommande(c, c.tube && !c.cmd.length); }
    else if (/\s/.test(s)) { finirMot(c); i++; }
    else if (s === '#' && (!c.mot || t[i - 1] === ')')) { const f = t.indexOf('\n', i); i = f < 0 ? t.length : f; }
    else if (s === '<' && t[i + 1] === '#') { const f = t.indexOf('#>', i + 2); i = f < 0 ? t.length : f + 2; }
    else if (s === '`') {
      if (t[i + 1] === '\n') { finirMot(c); i += 2; } else if (t[i + 1] === '\r' && t[i + 2] === '\n') { finirMot(c); i += 3; }
      else { ajouter(t[i + 1] ?? ''); i += 2; }
    } else if (s === "'") {
      let f = t.indexOf("'", i + 1), v = '';
      while (f >= 0 && t[f + 1] === "'") { v += t.slice(i + 1, f + 1); i = f + 1; f = t.indexOf("'", i + 1); }
      if (f < 0) f = t.length;
      const colle = !!c.mot;
      ajouter(v + t.slice(i + 1, f)); c.mot.cite = true; c.mot.colle = colle; i = f + 1;
    } else if (s === '"') { const m = mot(); m.cite = true; m.pur = false; i++; pile.push({ genre: 'guillemets', mot: m }); }
    else if (s === '@' && !c.mot) {
      const h = suite(TEXTE_LIBRE);
      if (h) {
        const m = mot();
        m.cite = true;
        if (h[1] === '"') { i--; pile.push({ genre: 'texte', mot: m }); continue; }   // le retour à la ligne peut déjà fermer
        const f = t.indexOf("\n'@", i - 1);
        m.v = t.slice(i, f < 0 ? t.length : f); i = f < 0 ? t.length : f + 3;
      } else if (t[i + 1] === '(') { i += 2; const m = mot(); m.expr = true; ouvrir(')', { pour: m }); }
      else if (t[i + 1] === '{') { i += 2; const m = mot(); m.expr = true; m.v = INCONNU; ouvrir('}', { table: true }); }
      else { const r = suite(ECLAT); if (r) { const m = mot(); m.v = INCONNU; m.liste = listes.get(r[1].toLowerCase()) || null; } else { ajouter(s); i++; } }
    } else if (s === '$') {
      const m = mot(), debut = !m.v && !m.cite;
      if (!developper(m)) { ajouter(s); i++; } else if (debut) m.expr = true;
    } else if (s === '[') {
      if (c.mot) { i++; c.mot.v = INCONNU; c.mot.pur = false; c.mot.liste = null; ouvrir(']', {}); }
      else {
        const r = suite(TYPE), n = r && suite(STATIQUE);
        if (n) { const m = mot(); m.expr = true; m.v = `${r[0]}::${n[1]}`; if (t[i] === '(') m.membre = n[1]; else m.v = INCONNU; }
        else if (!r) { i++; ouvrir(']', {}); }   // un attribut, ou une condition
      }
    } else if (s === '(') {
      i++;
      const m = c.mot;
      if (m && c.classe && !c.cmd.length && !m.expr && !m.cite) { methodes++; c.mot = null; c.cle = 'function'; c.nomme = true; ouvrir(')', { parametres: true }); }
      else if (m?.membre) { const { membre: methode } = m; m.membre = ''; ouvrir(')', { pour: m, methode, sql: true }); }
      else {
        finirMot(c);
        if (c.cle === 'function' || c.cle === 'param') ouvrir(')', { parametres: true });
        else if (c.cle && !c.cmd.length) ouvrir(')', { boucle: c.cle === 'foreach' });
        else { const n = mot(); n.expr = true; ouvrir(')', { pour: n, sql: c.sql || !!c.cible || c.client }); }
      }
    } else if (s === '{') {
      i++; finirMot(c);
      const { cle, cmd } = c;
      if (c.choix && !cmd.length && !c.condition) { c.condition = true; ouvrir('}', {}); }   // « { $_ -gt 3 } { … } »
      else if (c.choix) { if (cmd[0]?.cite || !/^default$/i.test(cmd[0]?.v || '')) branchements++; c.condition = false; c.cmd = []; ouvrir('}', {}); }
      else if (cle && (!cmd.length || cle === 'switch')) { c.cle = ''; c.cmd = []; ouvrir('}', { choix: cle === 'switch', classe: cle === 'class', ...(cle === 'function' && { cwd }) }); }
      else {
        if (cmd.length && !cmd[0].cite && !cmd[0].expr && /^it$/i.test(cmd[0].v)) essais++;
        const m = mot(); m.expr = true; m.v = INCONNU; ouvrir('}', {});
      }
    } else if (s === ')' || s === '}' || s === ']') {
      i++;
      // Un « [ » jamais fermé ne retient pas la parenthèse qui l'entoure.
      if (c.fin === ']' && s !== ']' && pile[pile.length - 2]?.fin === s) { fermer(c); fermer(pile[pile.length - 1]); } else if (c.fin === s) fermer(c); else finirCommande(c);
    } else if (s === ';') { i++; finirCommande(c); }
    else if (s === ',') { i++; finirMot(c); if (c.parametres) finirCommande(c); else c.virgule = true; }
    else if (s === '|') {
      if (t[i + 1] === '|') { finirCommande(c); branchements++; i += 2; } else { finirCommande(c, true); i++; }
    } else if (s === '&') {
      if (t[i + 1] === '&') { finirCommande(c); branchements++; i += 2; }
      else { i++; if (!c.mot && !c.cmd.length) c.appel = '&'; else finirCommande(c); }
    } else if (s === '>') {
      if (c.mot && !c.mot.cite && /^[\d*]$/.test(c.mot.v)) c.mot = null; else finirMot(c);
      i++;
      if (t[i] === '>') i++;
      if (t[i] === '&') i += 2; else c.redirige = true;
    } else if (s === '.' && !c.mot && !c.cmd.length && !c.appel && /[\s"'$(]/.test(t[i + 1] ?? '')) { i++; c.appel = '.'; }
    else if ((s === '.' || (s === '?' && c.mot?.expr)) && (c.mot?.expr || c.mot?.cite) && !c.mot.colle) { const r = suite(MEMBRE); if (r) membre(c.mot, r[1]); else { ajouter(s); i++; } }
    else if (s === ':' && c.mot?.expr && suite(STATIQUE)) c.mot.v = INCONNU;
    else {
      const premier = c.cmd[0] || c.mot, affecte = !c.cible && premier && !c.appel && (c.table || (premier.expr && !premier.cite)) && (!c.mot || c.mot.expr || c.table);
      const r = affecte && suite(OPERATION);
      if (r) {
        finirMot(c);
        const simple = r[0] === '=';
        c.cible = c.table ? [''] : c.cmd.filter((m) => m.pur).map((m) => m.nom);
        if (!simple || c.cmd.length > 1) { for (const n of c.cible) affecter(n, INCONNU, null); if (!c.table) c.cible = ['']; }
        c.cmd = [];
      } else if (s === '-' && c.mot?.expr && suite(LOGIQUE)) { finirMot(c); branchements++; ajouter('-'); finirMot(c); }
      else if (/[-=.+*/%?]/.test(s)) {
        if (s === '-' && t.startsWith('--%', i) && !c.mot) { const f = t.indexOf('\n', i); i = f < 0 ? t.length : f; continue; }
        // « $a+'\x' », « ($b)+1 » : l'opérateur sépare deux mots.
        if (s === '+' && c.mot?.expr && !/^-/.test(c.mot.v) && /["'$( ]/.test(t[i + 1] ?? '')) { finirMot(c); ajouter(s); finirMot(c); } else ajouter(s);
        i++;
        if (s === '-' && c.mot.v === '-') { const o = suite(ORDINAIRE); if (o) { c.mot.v += o[0]; if (/^-(?:and|or|xor)$/i.test(c.mot.v)) branchements++; } }
      } else { const o = suite(ORDINAIRE); if (o) ajouter(o[0]); else { ajouter(s); i++; } }
    }
  }
  while (pile.length) { const c = pile[pile.length - 1]; if (c.genre === 'code') fermer(c); else pile.pop(); }

  const e = { lang: 'ps', lignes: compterLignes(t), classes, methodes, fonctions, tests: decrit || test ? essais : 0, branchements, externes };
  if (refs.size) e.appelle = [...refs].map(([cle, n]) => [...JSON.parse(cle), n]);
  Object.assign(e, sqlDesChaines(chaines));
  return e;
}

// Un module se cite aussi sans extension, par son dossier, ou par son manifeste, qui n'est pas lu.
const essais = (c, nature) => (nature !== 'import' ? [c] : [c, c + '.psm1', c.replace(/\.psd1$/i, '') + '.psm1', c.replace(/\/$/, '') + '/' + c.replace(/\/$/, '').split('/').pop() + '.psm1']);
const relier = (recs, ajouter, projet) => relierAppels(recs, ajouter, projet, { essais, casse: false });

export default {
  langue: 'ps',
  extensions: ['ps1', 'psm1'],
  extraire,
  classer,
  relier,
  sansVoix: true,
};

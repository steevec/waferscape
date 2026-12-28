// Waferscape — scripts Batch de Windows (bat, cmd).
//
// Un script en appelle un autre (« call x.bat », « x.cmd », « start "" x.bat ») ou lance un fichier, dans n'importe
// quelle langue lue (« python "%~dp0x.py" », « powershell -File x.ps1 »). Comme pour le Shell, le texte est lu
// commande par commande : un chemin cité dans un « echo » ou un « rem » n'est pas un appel.
//
// Un chemin n'est suivi que s'il est écrit en clair, ou s'il part du dossier du script : « %~dp0 », « %~f0 »,
// « %~dpn0.ps1 », « %CD% », la variable qui en reçoit un, « for %%I in ("%~dp0..") do … %%~fI ».
// « cd », « pushd » et « popd » sont suivis.
//
// Non suivis : un argument (« %1 »), une autre variable de boucle, une variable d'environnement ou saisie, « goto ».

import { compterLignes, sqlDesChaines } from '../texte.js';
import { ABSOLU, CLIENT_SQL, DEPART, DU_DEPART, DU_SCRIPT, ICI, INCONNU, LONG_MAX, RESEAU, classer, fichiersLances, mots, relierAppels } from './commandes.js';

const PREFIXES = mots('if for else');   // après eux, « ( » ouvre un bloc
const INTERNES = mots('set cd chdir pushd popd echo title goto exit setlocal endlocal color cls pause shift ver verify vol date time prompt path type del erase copy move ren rename md mkdir rd rmdir dir assoc ftype break mklink');
const ORDINAIRE = /[^\s"^%!&|<>()]+/y, DANS_GUILLEMETS = /[^"%!\r\n]+/y, LIGNE = /[^\n]*/y;
const PROPRE = /%~([a-z]{0,8})0/iy, ARGUMENT = /%(?:~[a-z]{0,8}(?:\$\w{1,40}:)?)?[1-9*]/iy;
const BOUCLE = /%%(?:~([a-z]{0,8}))?([a-z])/iy;
const VARIABLE = /%([^%\s:=]{1,60})(?::([^%\r\n]{0,80}))?%/y, DIFFEREE = /!([^!%\s:=]{1,60})(?::([^!\r\n]{0,80}))?!/y;

const barres = (v) => v.replaceAll('\\', '/');
const sure = (v) => v.length <= LONG_MAX && !v.includes(INCONNU);
const sansFin = (v) => v.replace(/(?<=[^/])\/$/, '');
// Les morceaux qu'un « ~dpnx » demande d'un chemin.
function morceaux(v, lettres) {
  const l = lettres.toLowerCase().replace(/[^dpnxf]/g, '');
  if (!l || l === 'f' || !sure(v)) return sure(v) ? v : INCONNU;
  const x = sansFin(barres(v)), k = x.lastIndexOf('/') + 1, nom = x.slice(k), point = nom.lastIndexOf('.');
  const dossier = l.includes('d') && l.includes('p');
  if (!dossier && /[dp]/.test(l)) return INCONNU;
  if (/(?:^|\/)\.\.?$/.test(x) || (dossier && !k)) return INCONNU;
  return (dossier ? x.slice(0, k) : '') + (l.includes('n') ? (point > 0 ? nom.slice(0, point) : nom) : '') + (l.includes('x') && point > 0 ? nom.slice(point) : '');
}

function extraire(t, chemin = '', signaler) {
  const positions = signaler && new Map();
  const moi = `${ICI}/${chemin.slice(chemin.lastIndexOf('/') + 1)}`;
  const variables = new Map(), boucles = new Map(), chaines = [], refs = new Map(), retours = [], etiquettes = new Set(), appelees = new Set();
  let branchements = 0, externes = 0, i = 0, cwd = DEPART, blocs = 0;
  let cmd = [], mot = null, brut = '', redirige = false, cite = false, tube = [], client = false;

  // Deux valeurs différentes pour une même variable : on ne sait plus laquelle vaut. « set X= » la vide avant
  // un essai : ce n'est pas une valeur.
  const affecter = (nom, v) => {
    const cle = nom.trim().toLowerCase(), x = sure(v) ? v : INCONNU, avant = variables.get(cle);
    if (cle && v) variables.set(cle, avant !== undefined && sansFin(barres(avant)) !== sansFin(barres(x)) ? INCONNU : x);
  };

  // Un chemin, rapporté au dossier du script, à celui d'où il est lancé, ou absolu ; null s'il reste incertain.
  const situer = (v) => {
    if (!v || !sure(v)) return null;
    const x = sansFin(barres(v).replace(/(?<=.)\/{2,}/g, '/'));
    if (/^[a-z]:\//i.test(x) || /^[\x01\x02](?:\/|$)/.test(x)) return /[\x01\x02]/.test(x.slice(1)) ? null : x;
    if (cwd === null || /^(?:\/|[a-z]+:)|[\x01\x02*?]/i.test(x)) return null;
    return cwd.length + x.length < LONG_MAX ? `${cwd}/${x}` : null;
  };
  const citer = (v) => {
    const x = situer(v);
    if (x === null || x.length < 3) return;
    const cle = JSON.stringify([x[0] === ICI ? DU_SCRIPT : x[0] === DEPART ? DU_DEPART : ABSOLU, x[0] < ' ' ? x.slice(2) : x, 'call']);
    refs.set(cle, (refs.get(cle) || 0) + 1);
  };

  const lancer = (l, variable, appel) => {
    const { nom, scripts, commande } = fichiersLances(l, variable);
    if (RESEAU.has(nom.toLowerCase())) externes++;
    if (scripts) for (const v of scripts) citer(v);
    // Windows cherche aussi le programme dans le dossier courant.
    else if (commande && (appel || commande.includes('/') || /\.(?:bat|cmd|py)$/i.test(commande))) citer(commande);
  };

  // Une commande : ses mots, et son texte tel qu'il est écrit, variables remplacées.
  const lire = (l, texte) => {
    let k = 0;
    // « if … », « else », « for … do » précèdent une autre commande.
    for (;;) {
      const nom = l[k]?.cite ? '' : l[k]?.v.toLowerCase();
      if (nom === 'else' || nom === 'do') { k++; continue; }
      if (nom === 'for') {
        branchements++;
        for (k++; k < l.length && (l[k].cite || !/^do$/i.test(l[k].v)); k++);
        k++;
      } else if (nom === 'if') {
        branchements++;
        k++;
        while (l[k] && /^(?:\/i|not)$/i.test(l[k].v)) k++;
        if (!l[k]) return;
        const a = l[k].brut, b = l[k + 1]?.brut || '';
        k += /^(?:exist|defined|errorlevel|cmdextversion)$/i.test(a) ? 2 : /[^=]==[^=]/.test(a) ? 1 : a.endsWith('==') || (b.startsWith('==') && b.length > 2) ? 2 : 3;
      } else break;
    }
    if (k >= l.length) return;
    const nom = l[k].v.toLowerCase(), suite = l.slice(k + 1);
    if (nom === 'set') {
      const r = /(?:^|[\s@(])set\s+(\/[ap]\s+)?("?)([^=]{1,80})=(.*)$/is.exec(texte.length > 4 * LONG_MAX ? '' : texte);
      if (!r) return;
      let v = r[4].trimEnd();
      if (r[2]) { const f = v.lastIndexOf('"'); if (f >= 0) v = v.slice(0, f); }
      affecter(r[3].replace(/^"/, ''), r[1] ? INCONNU : v.replaceAll('"', ''));
      if (v.length >= 12) chaines.push(v);
      return;
    }
    if (/^(?:cd|chdir|pushd)(?:$|[.\\/])/.test(nom)) {
      const colle = barres(nom).replace(/^(?:cd|chdir|pushd)/, ''), ou = colle && colle !== '/d' ? { v: colle } : suite.find((m) => !/^\/d$/i.test(m.v));
      if (nom.startsWith('pushd')) retours.push(cwd);
      if (ou) cwd = situer(ou.v);
      return;
    }
    if (nom === 'popd') { cwd = retours.length ? retours.pop() : null; return; }
    if (INTERNES.has(nom) || /^echo\W/.test(nom)) return;
    if (CLIENT_SQL.test(barres(nom))) client = true;
    const valeurs = (x) => x.map((m) => barres(m.v));
    if (nom === 'call') {
      if (!suite.length) return;
      if (suite[0].v[0] === ':') appelees.add(suite[0].v.slice(1).toLowerCase());
      else if (!INTERNES.has(suite[0].v.toLowerCase())) lancer(valeurs(suite), suite[0].nom, true);
      return;
    }
    if (nom === 'start') {
      const avant = cwd;
      let j = suite[0]?.brut[0] === '"' ? 1 : 0;   // le titre de la fenêtre
      for (; j < suite.length && /^\/[a-z]/i.test(suite[j].v); j++) if (/^\/d$/i.test(suite[j].v)) cwd = situer(suite[++j]?.v);
      if (j < suite.length) lancer(valeurs(suite.slice(j)), suite[j].nom, true);
      cwd = avant;
      return;
    }
    lancer(valeurs(l.slice(k)), l[k].nom, false);
  };

  const finirMot = () => {
    if (!mot) return;
    const m = mot;
    mot = null;
    if (redirige) { redirige = false; return; }
    if (m.v.length > 4 * LONG_MAX) m.v = INCONNU;
    cmd.push(m);
  };
  const finirCommande = (enTube = false) => {
    finirMot();
    redirige = false;
    if (cmd.length) {
      const l = cmd, texte = brut;
      cmd = [];
      lire(l, texte);
      // Une requête est un argument entre guillemets, ou le texte d'un « echo » envoyé au client.
      const message = /(?:^|\s)echo[.:(]?\s/i.exec(texte.slice(0, LONG_MAX));
      for (const v of message ? [texte.slice(message.index + message[0].length)] : l.map((m) => m.v)) if (v.length >= 12) tube.push(v);
    }
    brut = '';
    if (!enTube) { if (client) for (const x of tube) chaines.push(x); tube = []; client = false; }
  };
  const ajouter = (v, ecrit = v) => { mot ||= { v: '', brut: '', cite: false, nom: '' }; mot.v += v; mot.brut += ecrit; brut += ecrit; };

  const suite = (re) => { re.lastIndex = i; const r = re.exec(t); if (r) i += r[0].length; return r; };
  const lue = (r) => {
    const nom = r[1].toLowerCase(), v = nom === 'cd' ? cwd ?? INCONNU : variables.get(nom) ?? INCONNU;
    // « %ICI:~0,-1% » ôte la barre qui finit « %~dp0 ».
    const x = r[2] === undefined ? v : r[2].trim() === '~0,-1' && /[\\/]$/.test(v) ? v.slice(0, -1) : INCONNU;
    if (!mot?.v) { ajouter(''); mot.nom = r[1]; }
    ajouter(x);
  };
  const developper = () => {
    let r;
    if (t[i] === '!') { if ((r = suite(DIFFEREE))) lue(r); else { ajouter('!'); i++; } }
    else if ((r = suite(PROPRE))) ajouter(morceaux(moi, r[1]));
    else if ((r = suite(BOUCLE))) ajouter(morceaux(boucles.get(r[2]) ?? INCONNU, r[1] || ''));
    else if (t.startsWith('%0', i)) { ajouter(moi); i += 2; }
    else if (suite(ARGUMENT)) ajouter(INCONNU);
    else if (t[i + 1] === '%') { ajouter('%'); i += 2; }
    else if ((r = suite(VARIABLE))) lue(r);
    else { ajouter('%'); i++; }
  };

  // « for %%I in ( … ) » : `i` suit la parenthèse. Une seule valeur, sans option : %%I la reçoit.
  const lireEnsemble = () => {
    const option = cmd[1]?.v[0] === '/' ? cmd[1].v.toLowerCase() : '', debut = cmd.length, garde = brut;
    let ouvert = false;
    while (i < t.length && t[i] !== '\n' && (ouvert || t[i] !== ')')) {
      const s = t[i];
      if (s === '"') { ouvert = !ouvert; ajouter('', '"'); mot.cite = true; i++; }
      else if (s === '%' || s === '!') developper();
      else if (!ouvert && /[\s,;=]/.test(s)) { finirMot(); i++; }
      else if (s === '^' && !ouvert) { ajouter(t[i + 1] ?? ''); i += 2; }
      else { ajouter(s); i++; }
    }
    finirMot();
    if (t[i] === ')') i++;
    const l = cmd.splice(debut), lettre = /^%?%?([a-z])$/i.exec(cmd[cmd.length - 2]?.ecrit || '')?.[1];
    brut = garde;
    if (option === '/f') {
      // Le résultat d'une commande : « in ('python x.py') ».
      if (/^['`]/.test(l[0]?.brut || '')) {
        l[0].v = l[0].v.slice(1); l[0].brut = l[0].brut.slice(1);
        const der = l[l.length - 1]; der.v = der.v.replace(/['`]$/, '');
        lire(l[0].v ? l : l.slice(1), '');
      }
    }
    if (lettre) { const x = !option && l.length === 1 && !/[*?]/.test(l[0].v) ? situer(l[0].v) ?? INCONNU : INCONNU; boucles.set(lettre, x); }
  };

  while (i < t.length) {
    const s = t[i];
    if (s === '\n') { i++; cite = false; finirCommande(); }
    else if (cite) {
      const r = suite(DANS_GUILLEMETS);
      if (r) ajouter(r[0]);
      else if (s === '"') { ajouter('', '"'); cite = false; i++; }
      else if (s === '\r') i++;
      else developper();
    } else if (s === '"') { ajouter('', '"'); mot.cite = true; cite = true; i++; }
    else if (/\s/.test(s)) { finirMot(); if (cmd.length) brut += ' '; i++; if (cmd.length === 1 && /^rem$/i.test(cmd[0].v)) { suite(LIGNE); cmd = []; brut = ''; } }
    else if (s === '^') {
      if (t[i + 1] === '\n') i += 2; else if (t[i + 1] === '\r' && t[i + 2] === '\n') i += 3;
      else { ajouter(t[i + 1] ?? ''); i += 2; }
    } else if (s === '@' && !mot && !cmd.length) i++;
    else if (s === ':' && !mot && !cmd.length) {
      const r = suite(LIGNE), nom = /^:\s*([^\s:&|<>()]+)/.exec(r[0].slice(0, 200));
      if (nom) {
        const cle = nom[1].toLowerCase();
        if (positions && !etiquettes.has(cle)) positions.set(cle, [nom[1], r.index]);
        etiquettes.add(cle);
      }
    } else if (s === '%' && cmd.length && !mot && /^for$/i.test(cmd[0].v) && /^%%[a-z]\s/i.test(t.slice(i, i + 4))) {
      ajouter(t[i + 2]); mot.ecrit = t[i + 2]; i += 3;
    } else if (s === '%' || s === '!') developper();
    else if (s === '&' || s === '|') {
      if (t[i + 1] === s) { finirCommande(); branchements++; i += 2; } else { finirCommande(s === '|'); i++; }
    } else if (s === '>' || s === '<') {
      if (mot && !mot.cite && /^\d$/.test(mot.v)) mot = null; else finirMot();
      i++;
      if (t[i] === s) i++;
      if (t[i] === '&') i += 2; else redirige = true;
    } else if (s === '(') {
      const tete = cmd[0]?.v.toLowerCase();
      i++;
      if (!mot && tete === 'for' && /^in$/i.test(cmd[cmd.length - 1].v)) lireEnsemble();
      else if (!mot && (!cmd.length || PREFIXES.has(tete))) { finirCommande(); blocs++; }
      else ajouter(s);
    } else if (s === ')') {
      i++;
      if (blocs) { finirCommande(); blocs--; } else ajouter(s);
    } else { const r = suite(ORDINAIRE); ajouter(r[0]); }
  }
  finirCommande();

  // Une étiquette qu'un « call :nom » appelle tient lieu de fonction ; les autres ne servent qu'à « goto ».
  const utilisees = [...etiquettes].filter((x) => appelees.has(x));
  if (signaler) for (const cle of utilisees) signaler(...positions.get(cle), 'fonction');
  const fonctions = utilisees.length;
  const e = { lang: 'batch', lignes: compterLignes(t), fonctions, branchements, externes };
  if (refs.size) e.appelle = [...refs].map(([cle, n]) => [...JSON.parse(cle), n]);
  Object.assign(e, sqlDesChaines(chaines));
  return e;
}

// « call outil » lance outil.bat ou outil.cmd.
const essais = (c) => (/\.(?:bat|cmd)$/i.test(c) ? [c] : [...(/\.\w+$/.test(c) ? [c] : []), c + '.bat', c + '.cmd']);
const relier = (recs, ajouter, projet) => relierAppels(recs, ajouter, projet, { essais, casse: false });

export default {
  langue: 'batch',
  extensions: ['bat', 'cmd'],
  extraire,
  classer,
  relier,
  sansVoix: true,
};

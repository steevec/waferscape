// Waferscape — ce que les scripts Shell et Windows ont en commun : les programmes qui en lancent d'autres,
// et la façon de retrouver dans le projet un fichier que le script nomme par son chemin.

import path from 'node:path';

export const mots = (liste) => new Set(liste.split(' '));

// Dans la valeur d'un mot, ICI tient lieu du dossier du script, DEPART de celui d'où il est lancé, et
// INCONNU de ce qu'on ne sait pas lire.
export const INCONNU = '\0', ICI = '\x01', DEPART = '\x02';
export const LONG_MAX = 300;   // au-delà, ce n'est plus un chemin (et une suite de « cd a » ne grossit pas sans fin)

export const RESEAU = mots('curl wget ssh scp sftp rsync ftp lftp nc ncat');
export const CLIENT_SQL = /(?:^|\/)(?:mysql|mariadb|psql|sqlite3|sqlcmd)(?:\.exe)?$/;

// Interprètes : leur nom, la variable qui le porte d'habitude, l'option qui remplace le fichier, celles à valeur.
const INTERPRETES = [
  [/^(?:ba|z|da|k)?sh$/, /^(?:BASH|SHELL)(?:_BIN)?$/i, /^-[a-z]*[cs]$/, /^[-+][a-z]*[oO]$|^--(?:rcfile|init-file)$/],
  [/^(?:python[\d.]*|pythonw|py|pypy\d?)$/, /^PY(?:THON)?\d*w?(?:_\w+)?$/i, /^-[A-Za-z]*[cm]$/, /^-[WX]$/],
  [/^(?:node|nodejs|tsx|ts-node|bun|deno)$/, /^NODE(?:_BIN)?$/i, /^(?:-e|-p|-pe|--eval|--print)$/, /^(?:-r|--require|--import|--loader|-C|--conditions)$/],
  [/^php[\d.]*$/, /^PHP\d*(?:_BIN)?$/i, /^-[rSBRE]$/, /^-[dczt]$/],
  [/^(?:powershell|pwsh)$/i, /^(?:POWERSHELL|PWSH|PSEXE)(?:_BIN)?$/i, /^-(?:c|command|e|ec|enc\w*)$/i, /^-(?:ep|ex\w*|w|wi\w*|wd|wo\w*|v|version|inp\w*|o\w*|config\w*|psconsolefile|settings\w*|custom\w*)$/i],
];
const PYTHON = INTERPRETES[1];

// Les fichiers que lance la commande placée en `k` : `nom`, son nom sans dossier ni « .exe » ; `variable`, celle
// qui le porte quand il n'est pas écrit. Rend null si ce n'est pas un interprète connu.
export function scriptsLances(cmd, k, nom, variable) {
  if (/^cmd$/i.test(nom) || /^comspec$/i.test(variable || '')) return parCmd(cmd, k + 1);
  const interprete = INTERPRETES.find(([n, v]) => n.test(nom) || (variable && v.test(variable)));
  if (nom === 'pytest' || (interprete === PYTHON && cmd[k + 1] === '-m' && cmd[k + 2] === 'pytest')) {
    return cmd.slice(k + 1).filter((v) => /^[^-].*\.py(?:::|$)/.test(v)).map((v) => v.split('::', 1)[0]);
  }
  if (!interprete) {
    const p = cmd.indexOf('--python', k) + 1;   // un script donné à Blender
    return p && /\.py$/.test(cmd[p]) ? [cmd[p]] : null;
  }
  for (k++; k < cmd.length; k++) {
    if (interprete[2].test(cmd[k])) return [];
    if (interprete[3].test(cmd[k])) k++;
    else if (!/^[-+]/.test(cmd[k]) && !(cmd[k] === 'run' && /^(?:bun|deno)$/.test(nom))) return [cmd[k]];
  }
  return [];
}

// « cmd /c x.bat », « cmd //c "call x.bat 1" », « cmd /c python x.py ».
function parCmd(cmd, k) {
  let execute = false;
  while (/^\/{1,2}[a-z]/i.test(cmd[k] || '')) execute = /^\/+[ck]$/i.test(cmd[k++]) || execute;
  if (/^call$/i.test(cmd[k] || '')) k++;
  if (!execute || k >= cmd.length) return [];
  const v = cmd[k].replaceAll('\\', '/').replace(/^call\s+/i, '');
  const script = v.length <= LONG_MAX && /^.*?\.(?:bat|cmd)(?=\s|$)/i.exec(v);
  if (script) return [script[0]];
  const nom = v.slice(v.lastIndexOf('/') + 1).replace(/\.exe$/i, '').toLowerCase();
  return (nom !== 'cmd' && scriptsLances(cmd, k, nom, '')) || [];
}

const LANCEURS = mots('npx uv poetry pipenv run conhost');

// Une commande de Windows, barres obliques déjà posées : `nom`, celui du programme ; `commande`, tel qu'il est écrit ;
// `scripts`, les fichiers qu'il lance, ou null. `variable` porte le programme quand sa valeur est inconnue.
export function fichiersLances(l, variable = '') {
  let k = 0;
  const nomDe = () => (l[k] || '').slice((l[k] || '').lastIndexOf('/') + 1).replace(/\.exe$/i, '');
  while (LANCEURS.has(nomDe().toLowerCase())) { k++; while (/^-/.test(l[k] || '')) k++; }
  if (k >= l.length) return { nom: '', commande: '', scripts: null };
  // « $GitBash », « $pythonExe », « %NODE_PATH% » : le nom de la variable dit le programme.
  const porteur = k || !l[0].includes(INCONNU) ? '' : variable.replace(/^git(?=.)/i, '').replace(/(?<=.)_?(?:exe|path|bin|cmd)$/i, '');
  const nom = nomDe();
  return { nom, commande: l[k], scripts: scriptsLances(l, k, nom.toLowerCase(), porteur) };
}

// ---- Classement -------------------------------------------------------------------

const DOSSIERS_TESTS = mots('test tests spec specs e2e bats');
export const enTest = (nom) => /\.bats$/i.test(nom) || /(?:^tests?|[._-]tests?)(?:[._-].*)?\.\w+$/i.test(nom);

export function classer({ nom, dossiers }, e) {
  return { layer: 'server', kind: e.tests || enTest(nom) || dossiers.some((d) => DOSSIERS_TESTS.has(d)) ? 'test' : 'functions' };
}

// ---- Liens ------------------------------------------------------------------------

// D'où part un chemin relevé par un script.
export const DU_DEPART = 0, DU_SCRIPT = 1, ABSOLU = 2;

// Relie chaque script à ce qu'il cite (`e.appelle` : [départ, chemin, nature, nombre]). `essais(chemin, nature)` rend
// les noms à essayer dans l'ordre ; `casse` à faux : sous Windows, « Outil.ps1 » et « outil.ps1 » sont le même fichier.
export function relierAppels(recs, ajouter, { racine, tous }, { essais = (c) => [c], casse = true } = {}) {
  const parChemin = new Map(tous.map((r) => [r.chemin, r])), sansCasse = new Map();
  // Deux fichiers que seule la casse distingue : aucun des deux.
  if (!casse) for (const r of tous) { const k = r.chemin.toLowerCase(); sansCasse.set(k, sansCasse.has(k) ? null : r); }
  const fichier = (dossier, reste, nature) => {
    for (const c of essais(reste, nature)) {
      const n = path.posix.normalize(dossier + c), r = parChemin.get(n) || sansCasse.get(n.toLowerCase());
      if (r) return r;
    }
    return null;
  };
  const base = path.resolve(racine).replaceAll('\\', '/').replace(/\/$/, '').toLowerCase() + '/';
  for (const r of recs) {
    const dossier = r.chemin.slice(0, r.chemin.lastIndexOf('/') + 1);
    for (const [depart, reste, nature, n] of r.e.appelle || []) {
      let cible = null;
      if (depart === DU_SCRIPT) cible = fichier(dossier, reste, nature);
      else if (depart === ABSOLU) { const x = path.posix.normalize(reste); if (x.toLowerCase().startsWith(base)) cible = fichier('', x.slice(base.length), nature); }
      else {
        // D'où le script est lancé n'est pas écrit : la racine du projet, son dossier, ou un dossier entre
        // les deux. Deux fichiers possibles : pas de lien.
        const trouves = new Set();
        for (let d = dossier; ; d = d.slice(0, d.lastIndexOf('/', d.length - 2) + 1)) {
          const f = fichier(d, reste, nature);
          if (f) trouves.add(f);
          if (!d) break;
        }
        if (trouves.size === 1) [cible] = trouves;
      }
      ajouter(r, cible, nature === 'call' || nature === 'import' ? nature : 'include', n);
    }
  }
}

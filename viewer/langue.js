// Node expose aussi navigator : dans le terminal, c'est la locale du système qui compte.
// LC_MESSAGES permet de choisir la langue des messages indépendamment des autres formats.
export const langueDe = (locale) => /^fr(?:[-_.@]|$)/i.test(locale) ? 'fr' : 'en';
export const langue = langueDe(typeof window === 'undefined'
  ? process.env.LC_MESSAGES || Intl.NumberFormat().resolvedOptions().locale
  : navigator.language);

export const texte = (en, fr, cible = langue) => cible === 'fr' ? fr : en;
export const pourcentage = (valeur) => Math.round(valeur * 100) + texte('%', ' %');

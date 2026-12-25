// Le code a-t-il changé depuis que la ville est affichée ? Le contrôle ne part qu'au retour sur la page : ni
// minuterie, ni surveillance du disque. Il relit la liste des fichiers côté serveur, d'où un délai entre deux.
// Sans DOM : se teste hors navigateur (scripts/changement.test.js).

// Assez court pour qu'un aller-retour dans l'éditeur soit vu, assez long pour que « focus » et
// « visibilitychange », émis ensemble, ne comptent que pour un.
export const DELAI_MS = 2000;

// reference : l'empreinte du modèle affiché ; absente (démonstration, autre serveur), rien n'est jamais demandé.
// demander : rend la promesse de l'empreinte actuelle. signaler : appelée une seule fois, à la première différence.
// Rend la fonction à appeler à chaque retour. Une erreur ou une réponse vide se tait : le retour suivant réessaie.
export function creerControle({ reference, demander, signaler, horloge = () => performance.now() }) {
  let fini = !reference, enCours = false, dernier = -Infinity;
  return async () => {
    if (fini || enCours || horloge() - dernier < DELAI_MS) return;
    enCours = true;
    try {
      const actuelle = await demander();
      if (actuelle && actuelle !== reference) { fini = true; signaler(); }
    } catch { /* serveur arrêté */ } finally { enCours = false; dernier = horloge(); }
  };
}

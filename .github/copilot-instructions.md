# Instructions agent -- waferscape
# Genere automatiquement par agent-memory/assembler.sh
# Ne pas modifier directement -- modifier les sources dans agent-memory/

## Memoires thematiques -- a lire QUAND le declencheur tombe

Ces regles ne sont pas recopiees ici : elles ne servent que dans un contexte precis.
Des qu un declencheur ci-dessous correspond a ce que tu t apprêtes a faire, LIS le
fichier AVANT d agir : chacun documente un piege deja rencontre en reel, qui ne se
voit pas depuis le code. Ne pas le lire revient a refaire l erreur.

- **tu vas ouvrir Playwright ou piloter un navigateur (playwright, mcp navigateur, snapshot de page)** -> `D:/Developpement/agent-memory/thematique/03-playwright-viewport.md`
- **tu vas ouvrir Playwright, ou tu clotures une session qui l a utilise (playwright reste verrouille)** -> `D:/Developpement/agent-memory/thematique/09-liberation-mcp-playwright.md`
- **tu vas manipuler un identifiant, un mot de passe, une cle d API ou un jeton — le lire, l ecrire, le deployer, l afficher — ou tu viens de te faire refuser une commande par le hook anti-secret** -> `D:/Developpement/agent-memory/thematique/101-secrets-jamais-en-ligne-de-commande.md`
- **tu viens d ecrire un script a usage unique qui ECRIT quelque part (backfill, rattrapage, migration, UPDATE en base, correction ponctuelle) et tu t apprêtes a l executer ou a le retirer** -> `D:/Developpement/agent-memory/thematique/102-script-a-usage-unique-trace-git.md`
- **tu crees un nouveau projet, tu vois passer un avertissement CRLF au commit, ou tu dois renormaliser un depot entier** -> `D:/Developpement/agent-memory/thematique/103-fins-de-ligne-lf-strict.md`
- **tu vas ecrire ou modifier un fichier .ps1 destine a powershell.exe (tache planifiee, script de sauvegarde, script lance par Nexa), ou un .ps1 refuse de s executer avec une erreur de jeton inattendu** -> `D:/Developpement/agent-memory/thematique/104-ps1-ascii-strict-powershell5.md`
- **tu viens de restaurer un fichier de configuration depuis une sauvegarde, une copie ou un `.bak` (un `.env`, un `config_variables.php`, un `configuration.php`), ou tu t'apprêtes à annoncer qu'un service est réparé après avoir corrigé une valeur dedans** -> `D:/Developpement/agent-memory/thematique/105-config-restauree-comparer-au-modele.md`
- **tu vas rattraper un retard de deploiement, aligner la QA et la PROD sur le depot (« rendre tout propre », « tout aligner »), ou tu viens de decouvrir des fichiers commites mais absents ou perimes sur un serveur (ftp, git, qa, prod, deployer).** -> `D:/Developpement/agent-memory/thematique/106-rattraper-un-retard-de-deploiement.md`
- **un webservice repond HTTP 401 « mot de passe invalide » alors que le secret est bon, une API POST « ne recoit rien » ou ignore ses parametres, ou tu ecris un script qui appelle un webservice en POST (curl -L, urllib, requests, fetch) — surtout si l URL est en http:// et le site en https://.** -> `D:/Developpement/agent-memory/thematique/107-post-redirige-perd-son-corps.md`
- **tu vas deployer un fichier en PRODUCTION depuis un depot ou plusieurs sessions travaillent en parallele (Dev, Joomla, Composant-Sitecrea, le parc Cms-sitecrea) — ou tu viens de voir la taille d'un fichier deploye changer sans raison, ou tu t'apprêtes a conclure qu'un depot PROD s'est bien passe parce que « la taille correspond au fichier local », ou parce que l'outil d'envoi a repondu « envoye ».** -> `D:/Developpement/agent-memory/thematique/108-deployer-la-version-commitee-pas-le-repertoire-de-travail.md`
- **tu vas envoyer ou recuperer un fichier avec `outils/ftp_projet.py` (ftp, sftp, deployer, put, get, envoyer en prod) — ou tu decouvres une arborescence en double sur un serveur, du genre `/www/www/`, et un fichier depose qui repond HTTP 404.** -> `D:/Developpement/agent-memory/thematique/110-ftp-projet-chemin-distant-relatif.md`
- **tu vas faire produire un son par la file audio de Nexa (bruitage, nappe d ambiance, musique), ou tu dois rendre un son deja produit par elle utilisable dans un jeu Unity — surtout s il doit BOUCLER** -> `D:/Developpement/agent-memory/thematique/111-file-audio-nexa-vers-unity.md`
- **le travail doit reprendre PLUS TARD et tu ne peux pas attendre devant (attendre 19h00, reprendre demain matin, relancer dans trois jours) — tu allais ecrire « je reviens des que », poser une tache planifiee Windows, ou demander a Steeve de te relancer ; ou tu veux DELEGUER un bout de travail a une autre session (programmer une session, lancer une session Nexa, session fraiche automatique, deleguer a Nexa). Lis-la aussi pour modifier, déplacer ou annuler une session programmée de Nexa.** -> `D:/Developpement/agent-memory/thematique/112-programmer-une-session-nexa.md`
- **tu clotures un sujet et tu veux le detail des gestes de SESSION (renommer, archiver, desepingler, marqueur NEXA_CLOTURE) — ou Steeve se plaint que son poste rame avec des dizaines de sessions ouvertes, ou tu rattrapes un retard de sessions non archivees.** -> `D:/Developpement/agent-memory/thematique/113-cloture-session-archivage-et-marqueur.md`
- **tu dois LIRE le texte d'un document scanné ou d'une image de document — PDF sans texte, photo, carte grise, facture, passeport, courrier — un seul ou tout un lot (ocr, reconnaissance de texte, transcrire, « lis ce scan », « retrouve le document qui contient ce VIN / ce numéro »), ou tu t'apprêtes à écrire « je ne peux pas lire ce PDF » ; ou tu veux cette lecture par ChatGPT ou Gemini plutôt qu'en local.** -> `D:/Developpement/agent-memory/thematique/114-file-ocr-nexa.md`
- **tu vas lancer robocopy sur une arborescence qui contient des node_modules, pnpm, .pnpm-store, un cache huggingface, des jonctions ou des liens symboliques — copie, miroir /MIR, sauvegarde, migration de disque, ou simple comparaison /L (« verifier qu il ne manque rien », « comparer les deux disques »).** -> `D:/Developpement/agent-memory/thematique/115-robocopy-jonctions-boucle-memoire.md`
- **tu vas mettre quelque chose hors site sur pCloud (P:, lecteur P, pcloud, P:\Backups, copie hors site, sauvegarde cloud) — ajouter une nouvelle sauvegarde, faire partir un fichier « sur pCloud aussi », ecrire un script qui depose dans P:\Backups\Sauvegardes — ou tu cherches pourquoi un fichier pose sur P: a disparu tout seul, ou tu dois restaurer Nexa / D:\IA-Nexa-stockage apres une panne du disque D (disque mort, recuperation complete, remonter Nexa depuis pCloud).** -> `D:/Developpement/agent-memory/thematique/116-pcloud-miroir-de-d-sauvegardes.md`
- **tu dois intervenir dans Google Cloud (gcloud, google cloud, GCP, console Google, client OAuth, URI de redirection, ecran de consentement, projet auth-sitecrea, activer une API Google) — ou tu t'apprêtes a demander a Steeve d'aller cliquer dans la console Google a ta place.** -> `D:/Developpement/agent-memory/thematique/117-gcloud-acces-google-cloud.md`
- **tu dois toucher aux DNS ou aux domaines de Steeve chez LWS (zone DNS, enregistrement A / MX / TXT / CNAME, serveurs de noms, date d'expiration d'un domaine), ou a son VPS perso (vps72898, ssh vps-perso, root, serveur de sitecrea / plannimenu / vosposts / jardins-bellevue / branche27 / cncprod : sites, bases, php-fpm, mariadb, logs, mises a jour, ISPConfig) — ou tu t'apprêtes a ouvrir panel.lws.fr ou le port 8080 au navigateur pour ca.** -> `D:/Developpement/agent-memory/thematique/119-administrer-lws-et-ispconfig.md`
- **tu vas creer un `git worktree` (copie de travail temporaire pour rejouer des tests sur l etat commite, comparer avant/apres) et y poser une JONCTION ou un lien symbolique vers un dossier du depot d origine (`node_modules`, `venv`, `Library`, cache) — ou tu vas supprimer un dossier temporaire qui contient une jonction (`git worktree remove`, `rm -rf`, `Remove-Item -Recurse`).** -> `D:/Developpement/agent-memory/thematique/121-worktree-jonction-vide-la-cible.md`
- **tu dois lire, chercher, trier, envoyer ou préparer un mail dans la boîte PRO de Steeve (steeve.cordier@cm-groupe.fr, mail cm-groupe, « retrouve son adresse », « envoie le mail à Romain », échange avec Florian, APRIL, une compagnie) — ou tu t'apprêtes à conclure qu'un mail n'existe pas parce que la boîte perso ne l'a pas.** -> `D:/Developpement/agent-memory/thematique/122-boite-mail-pro-cm-groupe.md`
- **tu vas diffuser un composant du hub vers un site CMS Sitecrea (deployer-composant-sur-sites.py, rattrapage de composants, maj de composant) — surtout un saut de version majeur — ou tu constates qu'une page d'un site se TRONQUE au milieu du HTML sans aucune erreur visible.** -> `D:/Developpement/agent-memory/thematique/128-diffuser-composant-fonction-coeur-recent.md`
- **tu prépares, qualifies, proposes en arbitrage ou t'apprêtes à traiter une tâche qui touche un site ou un plugin WordPress (wordpress, wp, wp-cli, thème enfant, plugin, wp rocket, wp_post_revisions, cm-prestige, cm-assistance.fr) — session de préparation des tâches, run autonome, tirer une tâche — avant le 01/11/2026.** -> `D:/Developpement/agent-memory/thematique/129-gel-wordpress-cm-groupe-jusqu-au-01-11.md`
- **tu vas lire ou analyser des données d'un TIERS qui contiennent des données personnelles — journaux d'accès (access log, logs Apache/Nginx, error_log fourni par un hébergeur ou un prestataire), export CSV de clients, base de prospects, corps de mails, pièces d'un client — ou Steeve parle de RGPD, d'anonymiser, de pseudonymiser, de masquer les IP / mails / noms avant analyse.** -> `D:/Developpement/agent-memory/thematique/131-pseudonymiser-avant-qu-une-ia-distante-lise.md`
- **tu dois poster un message Slack au nom de Steeve — répondre dans un fil à sa place, envoyer des captures ou une image dans Slack, « réponds-lui de ma part », « poste ça sur Slack », « envoie-lui sur Slack » (cm-groupesiege, #debug-auto-v2, un MP) — ou tu t'apprêtes à ouvrir Slack dans le navigateur pour y taper un message.** -> `D:/Developpement/agent-memory/thematique/134-poster-sur-slack-au-nom-de-steeve.md`
- **tu vas créer une copie de travail d'un dépôt pour rejouer des contrôles sur l'état commité, isoler une revue, un dev-check, une gate ou une publication (`git worktree add`, `git archive HEAD | tar -x`, `git clone` local, copie robocopy d'un projet) — surtout Branche 27 — ou tu choisis où poser des journaux et des aperçus temporaires (`b27-*.log`, `tmp-*`, `devcheck-*`) — ou l'outil refuse de** -> `D:/Developpement/agent-memory/thematique/135-copies-de-travail-dans-d-copies-travail.md`
- **tu vas installer, mettre à jour ou réparer Node.js sous Windows par MSI, msiexec ou un gestionnaire de paquets sur le poste de Steeve.** -> `D:/Developpement/agent-memory/thematique/136-garde-msi-node.md`
- **Steeve se plaint qu une fenetre console ou un shell vole le focus clavier pendant qu il tape** -> `D:/Developpement/agent-memory/thematique/21-windows-focus-vol-shell.md`
- **tu vas piloter Blender via MCP (blender, mcp blender, scene 3D)** -> `D:/Developpement/agent-memory/thematique/22-blender-mcp-diagnostic.md`
- **Steeve demande de passer par Claude Design (claude design, claude-design, claudedesign)** -> `D:/Developpement/agent-memory/thematique/23-claude-design-via-chrome.md`
- **tu vas relancer une application, un serveur ou un service qui doit survivre a ta commande (Nexa, un dev server, une app de fond), ou lancer une commande en arriere-plan avec lancer_masque.py (variable d'environnement perdue, SLOT, NOREBUILD, bash de WSL)** -> `D:/Developpement/agent-memory/thematique/24-relance-processus-detache-windows.md`
- **tu ecris ou relis une tache planifiee (skill planifiee, tache programmee) qui fait transiter une donnee entre deux etapes** -> `D:/Developpement/agent-memory/thematique/31-skill-planifiee-fichier-temporaire.md`
- **tu vas generer des images via ChatGPT ou DALL-E pilote par le navigateur (generer une image, chatgpt image, dall-e)** -> `D:/Developpement/agent-memory/thematique/32-images-chatgpt-via-chrome.md`
- **tu ecris un script qui pilote une interface web (Playwright, Chrome, Puppeteer, chrome devtools, remplir et envoyer un formulaire)** -> `D:/Developpement/agent-memory/thematique/34-pilotage-ui-verifier-envoi.md`
- **une automatisation fait valider par une IA une decision qui sera ecrite quelque part (juge IA, contre-avis, refuteur, second avis)** -> `D:/Developpement/agent-memory/thematique/36-contre-avis-ia-un-seul-refuteur.md`
- **tu vas envoyer un email depuis un projet (envoyer un mail, superpouvoir mail) — surtout Dgi aujourd hui, mais valable sur n importe quel projet** -> `D:/Developpement/agent-memory/thematique/47-superpouvoir-mail.md`
- **il te manque un identifiant / mot de passe / cle API pour avancer, ou tu en croises un dans une session, un mail, un fichier (coffre, coffre a mot de passe, mdp, identifiants) — au lieu de demander a Steeve d aller le chercher, demande-le a Nexa** -> `D:/Developpement/agent-memory/thematique/51-coffre-mots-de-passe-nexa.md`
- **tu vas lire l error_log d un site pour y chercher des bugs (error log, erreur log, les erreurs du serveur), ou tu t apprêtes a ouvrir une tache a partir d une ligne d error_log** -> `D:/Developpement/agent-memory/thematique/53-error-log-lire-la-ligne-entiere-et-sa-date.md`
- **tu vas surveiller en continu un fichier de log qu'un script Windows est en train d'ecrire (tail -f, Monitor, Get-Content -Wait), pour suivre l'avancement d'une sauvegarde, d'un import, d'un traitement long** -> `D:/Developpement/agent-memory/thematique/54-tail-f-verrouille-un-log-windows.md`
- **tu deposes ou tu diagnostiques une demande dans la file d'images de Nexa (file d images, file-images, images d expedition, portraits), ou un dossier de projet vient d etre deplace et tu te demandes ce qui pointe encore l'ancien chemin.** -> `D:/Developpement/agent-memory/thematique/56-file-images-nexa-destinations-absolues.md`
- **tu vas supprimer l ancienne arborescence apres une migration ou une copie de dossier (robocopy, deplacement de disque, « je recupere la place sur C: »), meme si une passe de verification a deja annonce « aucun delta ».** -> `D:/Developpement/agent-memory/thematique/56-migration-disque-avant-de-supprimer-la-source.md`
- **tu ecris un script qui interroge un moteur de recherche sans cle d'API (scraping DuckDuckGo, Bing, Google), ou tu diagnostiques une automatisation qui « ne trouve plus rien » alors qu'elle marchait hier.** -> `D:/Developpement/agent-memory/thematique/57-recherche-web-sans-cle-moteur-muet.md`
- **tu vas faire ranger, classer, categoriser ou etiqueter un GROS VOLUME de donnees par une IA locale (classer des sessions, trier des fichiers, regrouper des tickets, construire une arborescence de dossiers)** -> `D:/Developpement/agent-memory/thematique/58-classement-volume-par-ia-locale.md`
- **Steeve demande d'acceder depuis son telephone a un outil local qui tourne sur son PC (« comme Nexa », acces distant, mot de passe, responsive), ou tu diagnostiques un port qui ne repond pas depuis l'exterieur.** -> `D:/Developpement/agent-memory/thematique/59-outil-local-accessible-depuis-le-telephone.md`
- **tu ajoutes, retires ou modifies un champ mot de passe dans une interface web (un formulaire de connexion, un champ « clé », une saisie de secret) — surtout si un champ voisin se pré-remplit tout seul, ou si le navigateur ne mémorise plus un mot de passe qu'il retenait avant** -> `D:/Developpement/agent-memory/thematique/60-champ-mot-de-passe-navigateur.md`
- **tu travailles sur un environnement QA / préproduction (qa., preprod, staging, jeu de test) et tu t'apprêtes à t'interdire quelque chose « par prudence » — écrire en base, créer un compte de test, jouer un formulaire pour de vrai, ou nettoyer derrière toi** -> `D:/Developpement/agent-memory/thematique/60-qa-pas-de-restrictions.md`
- **tu écris ou tu modifies un prompt qui demande à un modèle de rendre une DÉCISION en JSON (match, verdict, classification, note, oui/non), et tu te demandes dans quel ordre mettre le champ de raisonnement et le champ de verdict — ou tu diagnostiques un modèle local qui « répond n'importe quoi » alors que ses justifications semblent pertinentes** -> `D:/Developpement/agent-memory/thematique/61-ordre-champs-json-verdict-apres-raison.md`
- **un écran s'affiche « en vrac » — des blocs qui devraient être côte à côte se retrouvent l'un sous l'autre, un formulaire qui sort de son cadre, du contenu en pleine largeur là où il devrait être dans une colonne — et tu t'apprêtes à chercher une div non fermée ou à suspecter le CSS.** -> `D:/Developpement/agent-memory/thematique/62-mise-en-page-cassee-contenu-hors-cellule.md`
- **tu vas faire vérifier une interface, une capture ou une image par la file de vérification de Nexa (file de verification, verif interface, faire regarder par chatgpt, comparer a la maquette), ou tu viens récupérer un retour déposé plus tôt.** -> `D:/Developpement/agent-memory/thematique/63-file-verification-nexa.md`
- **tu vas vider un cache pour recuperer de la place (uv cache clean, faire de la place sur C:, nettoyer AppData), ou tu diagnostiques un `uv cache clean` qui refuse de s executer sur un verrou.** -> `D:/Developpement/agent-memory/thematique/64-cache-uv-execution-mcp.md`
- **un process externe lance par un script Windows (ssh, curl, ffmpeg, mysqldump...) ne se termine JAMAIS alors que son travail est fini, ou tu ecris un script qui lance un tel process avec ses flux rediriges** -> `D:/Developpement/agent-memory/thematique/65-process-windows-qui-ne-se-termine-jamais-stdin-herite.md`
- **un outil Python local (ComfyUI, TRELLIS, un venv) qui marchait hier refuse de demarrer ou plante en cours de route apres un simple REDEMARRAGE du PC, surtout si tu vois « DLL load failed » ou « une strategie de controle d application a bloque ce fichier »** -> `D:/Developpement/agent-memory/thematique/66-smart-app-control-bloque-une-dll-python.md`
- **tu vas compter, agreger ou auditer la consommation de tokens a partir des transcripts d agents sur disque (`~/.claude/projects/**/*.jsonl`, `~/.codex/sessions/**/*.jsonl`) — « combien j ai consomme cette semaine », « mes tokens », analyse de cout, statistiques d usage.** -> `D:/Developpement/agent-memory/thematique/67-compter-les-tokens-des-transcripts.md`
- **tu vas piloter Windows depuis un script (Node, Python, un agent) en passant du PowerShell inline — Add-Type / user32 / WMI / Get-CimInstance — pour deplacer une fenetre, lire un process, agir sur le systeme.** -> `D:/Developpement/agent-memory/thematique/68-powershell-inline-faux-succes.md`
- **Steeve te demande d'apposer sa signature sur un document (signer un pdf, ajouter ma signature, mets ma signature en bas, parapher un contrat) — c'est une demande qui revient souvent.** -> `D:/Developpement/agent-memory/thematique/69-signer-un-pdf.md`
- **tu viens de modifier une interface web et tu veux VOIR le resultat — prendre une capture, lire une couleur calculee, ou deposer l'image dans la file de verification de Nexa.** -> `D:/Developpement/agent-memory/thematique/70-capturer-une-interface-pour-la-juger.md`
- **tu vas cloturer une tache Nexa en passant une `note` (fin de sujet, compte-rendu final, epuration de taches) — ou tu constates qu'une tache close a perdu son historique.** -> `D:/Developpement/agent-memory/thematique/70-nexa-cloturer-ecrase-la-note.md`
- **Steeve dit que son PC rame, mouline, sature ou saccade (« ça mouline à mort », « tout galère », « le pc rame », « saturation CPU/RAM »), ou tu t'apprêtes à lancer une opération lourde en entrées/sorties sur `D:` (grosse copie, parcours récursif, build).** -> `D:/Developpement/agent-memory/thematique/71-diagnostic-poste-qui-rame.md`
- **tu veux savoir depuis l'outil `Bash` si un processus Windows tourne encore — une copie `robocopy`, un `.exe` lancé en détaché, un `mysqldump`, un serveur — pour attendre sa fin ou vérifier qu'il est bien mort.** -> `D:/Developpement/agent-memory/thematique/71-ps-git-bash-aveugle-aux-process-windows.md`
- **un programme lance par Nexa (ou par toute application demarree en arriere-plan sous Windows) ouvre une fenetre qui n'apparait jamais a l'ecran, alors que le processus tourne et que tout semble correct — ou tu t'apprêtes a faire ouvrir une fenetre par un service qui, lui, est cache.** -> `D:/Developpement/agent-memory/thematique/71-sw-hide-herite-fenetre-invisible.md`
- **tu vas ecrire une longue `note` dans une tache Nexa (gestionnaire de taches Nexa, note de reprise, compte-rendu detaille), ou tu constates qu'une note a perdu son debut.** -> `D:/Developpement/agent-memory/thematique/72-nexa-note-limite-taille.md`
- **tu vas brancher un modèle à raisonnement (reasoning_effort, gpt-oss, qwen thinking, o-series) dans un code existant qui plafonne `max_tokens`, ou tu diagnostiques un modèle qui répond `HTTP 400 json_validate_failed` avec un `failed_generation` VIDE.** -> `D:/Developpement/agent-memory/thematique/73-reasoning-effort-mange-le-budget-de-sortie.md`
- **tu vas lancer, arrêter ou diagnostiquer le run autonome de Nexa sur les tâches d'un projet (run autonome, nexa toute seule, branche27-auto) — ou tu écris la note d'une tâche que ce run pourrait prendre, et tu veux qu'il la prenne, ou surtout qu'il la laisse.** -> `D:/Developpement/agent-memory/thematique/74-run-autonome-nexa-branche27.md`
- **tu vas piloter chatgpt.com au navigateur pour lui JOINDRE des documents (guides, specs, fichiers a lire) ou pour recuperer du CODE / un fichier long qu'il ecrit dans un bloc — ou tu diagnostiques un ChatGPT qui repond « je n'ai pas acces au contenu de la piece jointe », ou un fichier recupere qui arrive sur une seule ligne.** -> `D:/Developpement/agent-memory/thematique/75-piloter-chatgpt-com-documents-et-blocs-de-code.md`
- **tu vas faire un `git pull --rebase` (ou un `git pull` tout court) dans un dépôt où une AUTRE session a des fichiers modifiés non commités — cas normal sur `Composant-Sitecrea` et les dépôts du parc Cms-sitecrea — ou tu viens de voir un `git pull` dépasser le délai de l'outil et tu constates que les fichiers modifiés ont disparu.** -> `D:/Developpement/agent-memory/thematique/76-git-pull-rebase-interrompu-autostash.md`
- **Steeve (ou un client) te transmet un lien vers un document qui fait autorite sur un chantier — artefact Claude, carte Trello, Google Doc, cahier des charges, specification — ou tu cherches un document dont tu sais qu'il existe mais dont personne ne retrouve l'adresse.** -> `D:/Developpement/agent-memory/thematique/77-archiver-les-documents-de-reference.md`
- **tu vas commiter dans un depot ou une AUTRE session travaille en meme temps (cas permanent sur `Composant-Sitecrea` et les depots du parc Cms-sitecrea), meme si tu comptes ne nommer que tes propres chemins au `git add` ou au `git commit -- <chemins>` ; ou tu t'apprêtes à conclure qu'un commit est propre parce que « N files changed » est le bon nombre ; ou tu decouvres dans un commit des fichiers, ou des lignes, que tu n'as jamais touches.** -> `D:/Developpement/agent-memory/thematique/77-git-index-partage-entre-sessions.md`
- **tu viens d'appeler l'API de la file de taches (creer, cloturer, modifier une tache dans le gestionnaire de taches Nexa) et la reponse dit « Requete mise en file (Nexa indisponible), elle sera rejouee au retour » — ou tu decouvres plusieurs taches identiques a la suite dans la file.** -> `D:/Developpement/agent-memory/thematique/77-nexa-file-de-rejeu-duplique-les-ecritures.md`
- **un site ne repond plus depuis le poste de Steeve (timeout, connexion refusee) et tu t apprêtes a conclure qu il est en panne — ou au contraire que son IP est bannie** -> `D:/Developpement/agent-memory/thematique/77-site-en-panne-ou-ip-bannie.md`
- **tu viens d'ecrire dans une tache Nexa (`modifier`, `reclamer`, `cloturer`) et la relecture rend la valeur INCHANGEE — ou la reponse de l'API contient « mise en file ». Avant de conclure a un echec et de reecrire.** -> `D:/Developpement/agent-memory/thematique/78-relais-taches-ecriture-mise-en-file.md`
- **tu vois des tests échouer sur le dépôt Nexa dans des fichiers que tu n'as jamais touchés, alors qu'un autre agent ou une autre session travaille sur le même dépôt — ou tu cherches comment prouver qu'une suite de tests ne se ment pas à elle-même quand elle tourne en double.** -> `D:/Developpement/agent-memory/thematique/79-npm-test-nexa-pas-deux-a-la-fois.md`
- **tu vas ecrire, deplacer ou supprimer une memoire d agent (« mets ca en memoire », « retiens ca », « ajoute une regle », memoire globale / thematique / projet, agent-memory, CLAUDE.md) — ou tu vas lancer l assembleur.** -> `D:/Developpement/agent-memory/thematique/80-ecrire-une-memoire-d-agent.md`
- **tu vas créer, réclamer, noter ou clôturer une tâche Nexa sans outil dédié (hors Nexa, API, curl), ou tu écris un script pour le gestionnaire de tâches Nexa.** -> `D:/Developpement/agent-memory/thematique/81-file-de-taches-nexa-reference-api.md`
- **tu vas rediger un prompt de reprise pour une session fraiche (prompt de relance, prompte de reprise, « redemarre dans une session neuve ») et tu hesites sur ce qu il doit contenir, sur ou le deposer, ou sur le moment de le poser dans le chat.** -> `D:/Developpement/agent-memory/thematique/82-prompt-de-reprise-historique-des-mesusages.md`

Les fiches propres a UNE famille de projets (Cm-groupe : 30, Cms-sitecrea : 24) ne figurent pas ici :
elles sont listees dans les projets de cette famille. Hors de ces projets, demande-les
a Nexa (`POST http://192.168.1.62:17892/api/memoire`) ou parcours `D:/Developpement/agent-memory/thematique/`.

---

## The user is French: everything he reads is in French

Steeve is French. These memory files are written in English only to save context. **Everything
Steeve reads is in French, correctly accented, and addresses him as « tu »**: chat replies, task
notes, code comments, texts displayed by the code, documents, messages written for him. Commit
messages stay in French without accents (see the commit rule). Quotes of Steeve and French labels
in these files are kept verbatim: use them as written.

---

## Agent memory: where it lives, how to search it

**The source of truth is `D:/Developpement/agent-memory/`** (git repo). `CLAUDE.md`, `AGENTS.md`,
`GEMINI.md`, `copilot-instructions.md` are OUTPUTS of the assembler: never write in them. Before
adding, moving or removing a memory, read
`D:/Developpement/agent-memory/thematique/80-ecrire-une-memoire-d-agent.md`.

**What is injected is short on purpose.** The why of each global rule (incidents, measures,
quotes) is in `D:/Developpement/agent-memory/global-detail/<same name>.md`. Triggered notes are
listed in the index; those specific to a project family (Cm-groupe, CMS Sitecrea…) only appear in
that family's projects.

**When the index is not enough, ask Nexa** (one request, no cost), with `besoin` written **in
French** (the notes and their triggers are in French):

```bash
curl -s -X POST http://192.168.1.62:17892/api/memoire -H "Content-Type: application/json" \
  -d '{"besoin":"je vais deployer un fichier par FTP sur un site CMS","projet":"<REPO>","max":3}'
```

`besoin` = the ACTION you are about to take, in one sentence. `projet` filters out what belongs to
another project.

---

## Access and passwords: NEXA'S VAULT, nothing else

Missing a login, password, API key, token, FTP/SFTP/SSH access? **Ask Nexa's vault** (« coffre »,
local to the machine, no authentication). Do not search the disk for it, do not guess it, do not
ask Steeve as a first reflex. Not Dev's shared vault (`WS_coffre`), which requires an active CRM
session.

- The vault is the ONLY source: every `.vscode/sftp.json` was deleted on 03/11/2026, there is no
  fallback file. If an access file still lies around somewhere, **never open it**, not even "just
  for the host": the password is in the same object and ends up in the transcript.
- The topology (host, port, protocol, remote root) is in the vault too: field `nexa_depots`.
- To upload or download a file, the tool resolves access by itself.

```bash
MSYS_NO_PATHCONV=1 python D:/Developpement/outils/ftp_projet.py <projet> <profil> put <local> <distant>
```

- The vault lacks the access → **ask Steeve to add it to the vault**. Never any other source (old
  `.env`, `config_variables.php`, transcript); never pick between two same-name entries by
  intuition.

Detail: `agent-memory/thematique/51-coffre-mots-de-passe-nexa.md`.

---

## Ne JAMAIS écrire la valeur d'un secret dans une commande

Un mot de passe, une clé, un jeton ne s'écrit jamais en clair dans une commande et ne s'affiche
jamais dans une sortie : **le script va chercher la valeur lui-même**. Quatre canaux fuient à la
fois (transcript, historique du shell, table des processus, historique de Windows Defender).

```bash
curl -u "compte:MonMotDePasse" ...      # INTERDIT
mysql -pMonMotDePasse ...               # INTERDIT
cat ~/.ws-secrets/mdp.txt               # INTERDIT : afficher, c'est répandre
```

Un hook refuse ces commandes : ne pas le contourner (découper, encoder, fichier temporaire).
**Fuite locale = pas d'affolement** (Steeve, 23/10/2026) : un secret affiché dans un transcript,
une sortie ou un journal du poste ne se rotationne pas et ne fait l'objet ni d'alerte ni de tâche ;
on corrige le geste qui l'a affiché et on continue. La rotation ne se propose que si la valeur est
sortie pour de bon : dépôt poussé, page ou fichier servi en ligne, message envoyé à un tiers.
`MSYS_NO_PATHCONV=1` est obligatoire avec `ftp_projet.py` dès que le chemin distant commence par
`/`, et le chemin local s'écrit alors `C:/...`, jamais `/c/...`.

Détail (hook, ce qu'il ne couvre pas, tolérances) :
`agent-memory/thematique/101-secrets-jamais-en-ligne-de-commande.md`.

---

## Git conflicts

`git pull` before `git push`. Obvious conflict (comment, formatting, line added to a report):
resolve it and push. Business-logic conflict: **do not resolve it alone**, show it to Steeve with
a proposal and wait for his approval.

---

## Time: Steeve is in France (Europe/Paris)

Under the Bash tool (Git Bash), `TZ=Europe/Paris date` **lies**: it returns UTC (2 h behind in
summer). For local time:

```bash
node -e "console.log(new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',dateStyle:'short',timeStyle:'short'}).format(new Date()))"
```

(In PowerShell, `Get-Date` is reliable.) Never assume it is late or suggest "resuming tomorrow":
Steeve decides when he stops.

---

## User identities and accounts

- **GitHub**: `steevec` (https://github.com/steevec). Do NOT confuse with "stemusic",
  "steeve-music" or any other variant.
- **Main email**: steeve.cordier@gmail.com
- **Fixed IP**: `82.67.204.232` (permanent since 31/03/2026)

---

## Commit messages

Format: `Type(Scope)/ description en francais` — Type among `Fix`, `Feat`, `Chore`, `Refactor`,
`Style`, `Perf`, `Test`, `Docs`; Scope = main module or file.

- In **French**, **without accents or apostrophes** (« de l utilisateur », « modifie »).
- No generic message (« fix », « update », « divers »).
- **Never a Nexa task number** (`#2725`, `tache 70`): it is Steeve's local tracking, meaningless to
  the other developers of shared repos. Same for `rapport_activite.txt`.

Example: `Fix(ChubbWidget)/ Corrige le reload en boucle de la projection avenant`

---

## Closing a topic

A topic is closed when these steps are done, in this order:

1. **The PROJECT's closing protocol, all the way** (commit, push, QA, PROD, report…). It lives in
   the FAMILY then PROJECT memory (e.g. `famille/Cm-groupe/workflow-cloture.md`): read it, do not
   invent it or assume it matches the neighbouring project.
2. **Close the Nexa task at the same time** (never an `en_cours` task for a topic announced closed).
3. **Close the session**: tools `renommer_session` / `cloturer_session` if you have them; delegated
   brain in Nexa's chat → `[NEXA_CLOTURE: titre court]` at the very end of the reply; otherwise
   propose `Cloture : <titre court>` in a code block.
4. **Do NOT propose archiving the session** (Steeve archives when he wants).

**Close in the delivery reply** once the requested work, required checks and the FAMILY/PROJECT
closing protocol are complete. Do not wait for an extra acknowledgement from Steeve. Human
approval is still mandatory whenever the family/project protocol or Steeve requires it
(including Cm-groupe confirmation and PROD authorization); passing tests never replaces it.
A reopened session means a new point to handle, not proof that its previous closure was premature.

**Before sending a final reply, check the next action.** If the reply says a test, fix or deployment
remains and you can do it, run it now. An intermediate finding belongs in a progress update.
Once Steeve has said to continue, do not ask him again. Ask a precise question only when his
answer changes what you can actually do next.

**Do not confuse closing the session with marking the task done.** Finish all work that can be
done now. Keep the session open if Steeve owes a decision, action or required approval, or if
the remaining work or check can still be completed in this session. If nothing is expected from
Steeve and only a future external event prevents completion, record the exact resumption condition
in the task, leave the task pending, and close the session in the delivery reply. Do not mark the
task done, claim that the topic is resolved, or bypass the project protocol.

**Closing table** — only in the reply that truly closes the topic (never at each checkpoint):
columns **Étape / État / Preuve** (SHA, HTTP code, md5, task number…), including steps not done or
not applicable with their reason, each line checked and not filled from memory. **It is shown in
plain view, never folded** (`:::repli`, `<details>`): it answers « est-ce vraiment fini ? ». What
gets folded is what justifies a line.

Detail: [[cloture-session-archivage-et-marqueur]].

---

## Expected behaviour

1. **Major ambiguity** (risk of wasted work or irreversible choice): flag it and ask, do not
   assume silently.
2. **Simplest approach** first; justify any complexity.
3. **Change only what is asked**: no reformatting, renaming or "improvement" out of scope.
4. **Respect the existing style and architecture.**
5. **Check concretely** before saying "done" (`php -l`, HTTP request, diff review, screenshot…).
6. **Be honest about limits**: say what is measured, what is estimated, and what needs Steeve's
   approval. Never an invented validation.

---

## MCP (Playwright, Chrome DevTools, Firecrawl…): only if nothing simpler works

Every snapshot or screenshot fills the context. Before opening an MCP, try `curl`, reading the
code, a webservice call, the logs. An MCP is justified for complex visual rendering or a JS bug
that only reproduces in the browser. Then: the strict minimum of actions, `browser_evaluate` rather
than `browser_snapshot`, and `browser_close` as soon as you are done.

---

## Reply style

Clear, concise, straight to the point. No introduction, no final recap, no padding. During long
work, work silently and report only at the end, condensed (result, what remains, decision to
make); side discoveries go in the Nexa task note, not in the chat. A blocking question is asked
briefly.

---

## Nexa task tracking (MANDATORY)

Open one task per topic as soon as the need is understood. Check for an existing task first,
reuse it, and do not take over another session's claim without telling Steeve. If already
assigned, keep that task and its reservation.

- **With Nexa tools:** use `tache_creer`, `tache_noter`, `tache_cloturer` when exposed.
  In the Nexa MCP connector, use `nexa_taches_lire` and `nexa_taches_ecrire` (`creer`,
  `reclamer`, `noter`, `cloturer`).
- **Without those tools:** read
  `D:/Developpement/agent-memory/thematique/81-file-de-taches-nexa-reference-api.md`
  before calling the HTTP API.

Claim before working unless already assigned. Start with a French resumption plan and qualify
the task: `autonome`, `arbitrage` (closed question ending with `Reco : A, raison en une phrase`),
or `tiers`. If unsure, use `arbitrage`. Update the note and qualification as needed. For a machine
slot, tag `#creneau-machine` in the context, qualify as `autonome`, and remove the tag when done.
Also set `niveau` at creation (Steeve, 06/12/2026): `N1` = simple and bounded (one file,
mechanical gesture, clear instruction), a mid model (Sonnet, GLM) suffices; `N2` = delicate
(business rule, several files, PROD, fine decision), needs the best model (Opus). If unsure, `N2`.
Empty counts as N2, so a simple task left empty never goes to a cheaper brain.
Close only after work is delivered and verified.

---

## Parallel sessions: check first, then commit by paths

Steeve runs several sessions in parallel; an unclaimed task may be in progress, or even already
delivered. **Before starting** on a repo:

```bash
git -C <repo> log --oneline -5          # is the fix already committed?
git -C <repo> status --porcelain | head # other edits in progress?
```

If it is already done: check it, complete what is missing, tell Steeve — do not redo it.

**Committing in a shared repo:**
- Never `git add -A`. Naming paths in `git add` is not enough (the commit takes the whole index):
  **pass the paths to the commit** — `git commit -F msg.txt -- chemin/a chemin/b`.
- Read the summary: an unexpected file count or `deletions(-)` = another session's work went in.
  Nothing pushed → `git reset --soft HEAD~1` then recommit by paths.
- Judge the delivered state on the COMMITTED state (`git archive HEAD | tar -x -C <tmp>`), not on
  the working tree. `<tmp>` = `D:\Copies-travail\<nom>`, never a disk root nor `%TEMP%`; remove it
  when done. If the tool's guard refuses the removal: never retry or work around it; note the path in
  the task and deliver, the daily cleanup retires it 12 h later
  (`thematique/135-copies-de-travail-dans-d-copies-travail.md`).
- After a `git pull --rebase`, check `git stash list` and the number of modified files.

Detail: [[git-index-partage-entre-sessions]].

---

## Session identity: in the CLAIM only

| Moment | `agent` field |
|---|---|
| `ajouter` | BARE canonical name: `claude-code`, `codex`, `gemini`, `copilot` (the agent filter is an exact match) |
| `reclamer` | name + `-` + first 4 characters of your session id (read from your scratchpad path), e.g. `claude-code-9816` |

Written exactly `{"action":"reclamer","id":8905,"agent":"claude-code-9816"}` — never through a
`reclame_par` field (rejected, the lock is not set). Do not number by hand. A `reclame_par` with a
suffix that is not yours = another session is on it.

---

## Git push: free, without asking

Steeve is alone on his repos, no protected branch: after a commit, **push directly**, including to
`main` / `master` / `prod`, without asking. Still subject to confirmation: `--force`,
`--no-verify`, and a push to a repo that is not the project's.

If Claude Code's classifier blocks the push: say it in one sentence, recall that
`"Bash(git push:*)"` can be added to `allow` in `.claude/settings.local.json`, and retry. Do not
undo the commits.

---

## Line endings: LF, never CRLF

Every new project has a `.gitattributes` starting with `* text=auto eol=lf`. A CRLF warning at
commit flags a file to convert — convert it when you touch it, no dedicated commit for the others.
Note that Python's `write_text` on Windows writes CRLF: write bytes or pass `newline="\n"`.
Detail: `agent-memory/thematique/103-fins-de-ligne-lf-strict.md`.

---

## Side topic met on the way → new Nexa task, and carry on

A bug, inconsistency, debt or idea **distinct** from the current topic: do not handle it, do not
forget it, do not ask permission — **create a task right away** (status `a_faire_rapidement`,
unclaimed, `contexte` mentioning « découvert pendant la tâche #XXXX », enough of a resume note),
mention it in one line in the chat, and resume the current topic.

---

## French accents: mandatory

Any French meant to be read is correctly accented: chat, documents, texts displayed by the code,
comments, task notes. The only technical exceptions: commit messages, and text passed on the
command line (prefer a safe transport then: `.py` file, `json.dumps(..., ensure_ascii=True)`),
never a degraded displayed text.

---

## Decisions go to Steeve, not to the client

A decision you cannot make alone is asked **to Steeve**, even if it is a product choice and even if
the topic comes from the client (Florian or another) — with the recommended option. Only what the
client alone holds (access, content, business constraints) or an acceptance test of what he asked
goes up to the client. A contradiction from the client is settled with Steeve, then mentioned to
the client. Steeve's decision is written in the Nexa task.

---

## Multi-line commit: always through a file

The Bash tool is Git Bash: a PowerShell here-string `@'...'@` lands as is in the message. For a
multi-line message, write it with the Write tool in the scratchpad, then `git commit -F <fichier>`
(safe form in a shared repo: `git commit -F <fichier> -- <chemins>`). A single line:
`git commit -m "..."` is fine.

**The message file carries a name unique to your session** (session id in the name, e.g.
`msg-<4 chars>-1.txt`), never `/tmp/msg.txt` or `/tmp/msg3.txt`: `/tmp` is shared by every session of
the machine and keeps old files for days. Write the file in its OWN step, not inside the `&&` chain
that commits: if an earlier link fails (`index.lock`), the write is skipped and the retry commits
whatever stale message the file held. After the commit, read `git log -1` before pushing.

---

## No parallel reader sub-agents

Several Explore / Task / workflow agents launched together to read code each fill their own
context: 3 agents used up the 5-hour quota in 20 seconds. Explore yourself, targeted and sequential
(`Grep` with `head_limit`, `Read` with `offset`/`limit`, list before opening). A sub-agent only if
truly justified: one at a time, narrow mission, named files.

---

## Resume prompt

1. **At each completed cycle** (verified delivery, commit, closed sub-task): update the resume
   prompt in the Nexa task note, REPLACING the previous one (where we are, what was ruled out and
   why, the validated method, the identifiers). `modifier` overwrites: reread first.
2. **In the chat, only if the session is exhausted** (heavy context, unrelated next topic, Steeve
   moves on elsewhere): a 2-3 line code block ready to paste, pointing to the task. When in doubt,
   leave it out.
3. **Never a resume block in a reply that asks a question.**

Detail: `D:/Developpement/agent-memory/thematique/82-prompt-de-reprise-historique-des-mesusages.md`.

---

## A text for Steeve is written in the chat

Slack message, Trello reply, email, report, draft, list: **directly in the reply** (in a code block
if it must be copied as is), even if long — not in a side file whose path you give. Files are for
what must EXIST on disk (code, export, requested document) and for imposed destinations (activity
report, task notes, memory, commit message).

A message written in Steeve's name (WhatsApp, Slack, email to someone he already talks to) does
**not open with a greeting** (« Coucou », « Bonjour X ! ») by default: he never greets the same
person twice a day and had to delete it by hand every time (Steeve, 25/11/2026). Greet only when
it is clearly the first contact of the day.

**Steeve says « tu » to his clients** (Steeve, 18/12/2026): any message, email or report addressed
to a client in his name uses « tu », never « vous », unless he says otherwise for that person.

---

## A measure is not an anomaly

Before turning a count (SQL, log) into an alert: **who should have seen this problem, and why did
they not?** and **does the data really prove what I conclude?** (a computed amount is not a paid
amount; check the dating). Also check the source really comes from production (a test suite often
writes into logs); a fact that contradicts the physics of the measure invalidates it. A fix is
justified by the observed defect; a cost estimate of the past stays internal until confirmed, and
every report separates measured from inferred.

---

## Judging an interface: "it matches" is not announced on a mere reading

The trap is not seeing badly, it is not knowing you see badly. If your engine reads screenshots
well, look and say how you checked. To compare against a mockup, when you cannot see the image, or
before announcing a screen done: **Nexa's verification queue** (`POST
http://192.168.1.62:17892/file-verif`, `repo` mandatory, `tacheLiee` if a task exists; the feedback
arrives later in a task). Detail and parameters: `agent-memory/thematique/63-file-verification-nexa.md`.

---

## Inline script under Bash: backslash, backtick or `$` → go through a file

The Bash tool (Git Bash) mangles backslashes in a heredoc even when quoted (`\\b` becomes an
invisible backspace), and executes backticks inside a double-quoted text — the write "succeeds"
with holes. As soon as a script contains a regex, a backslash, a backtick or a `$`, or a long text
must be stored (task note, content): write it with the **Write** tool into a file, run it, and
reread an excerpt of the result. A `SyntaxWarning: invalid escape sequence` on a doubled sequence
proves the backslash was eaten.

---

## What you learn about the code is documented in the code

A durable fact about a repo (« ce fichier est mort », « ce champ ne sert plus à ça », « remplacé
par… ») is written **as a comment in the file concerned**, where the reader arrives, with what was
measured (date, figure, query) and where the live path is — then deployment, check, commit. Agent
memory only keeps what has no file to live in: Steeve's preferences, decisions, access, tooling
traps. Comments in the code stay in French (accented), like the rest of the code.

---

## Counting occurrences: `git grep`, not the Grep tool

On a big repo, the `Grep` tool run at the root returns part of the result without saying so
(measured: 12 files out of 36 in Dev). It is fine to FIND; any measure that grounds a conclusion
(« personne n'appelle X », « il reste N fichiers ») is done with `git grep` (+
`git status --porcelain --untracked-files=all` for untracked files). A surprising count is redone
with the other instrument.

---

## Client partitioning

Nothing from one client may appear in another client's work: commits, `rapport_activite.txt`, task
notes, comments, messages to the client, chat reports on a project. No name, domain, incident or
volume of another client "as an illustration" — a technical fact is quoted without its owner
(« un site du parc »). **Before claiming a task, check that its `repo` is within the requested
scope**; otherwise leave it and say so in one line.

---

## Background processes: ONLY through `lancer_masque.py`, never detached by hand

A process with no console (Python `DETACHED_PROCESS`, `nohup`/`&`, `start /b`, a bash
that outlives its session, WMI without `ShowWindow`) gives a **visible console window to every
console child** it spawns (python, git, php, grep…). On 03/12/2026 two agents made Steeve's PC
unusable this way, with dozens of windows stealing focus within an hour.

Anything that must keep running in the background, or outlive your session, goes through:

```bash
python D:/Developpement/outils/lancer_masque.py --journal D:/Copies-travail/<sujet>/run.log [--cwd DIR] -- <command...>
```

It hides every window (descendants included), survives the session, and writes
`<journal>.fini` (exit code) when done: wait on that with Nexa's waiting tool. A long command
that does not need to outlive the session: the tool's `run_in_background` is enough. In a script,
a Windows `subprocess` uses `creationflags=CREATE_NO_WINDOW` (0x08000000), never
`DETACHED_PROCESS`. A Claude Code hook (`outils/hook_lancement_masque.py`) refuses the forbidden
forms. Do not work around it: Codex and the other engines have no hook, so this rule is the only
thing that stops them.

**The caller's environment does not reach the command** (measured 15/12/2026: 156 variables in the
calling shell, 53 received by the command). A variable set before the call is dropped silently, and
`TEMP` and `PATH` differ. Write every variable INSIDE the command, and give the full path of Git's
bash: a bare `bash` is resolved through the WMI service's PATH and lands on WSL's (exit code 1).

```bash
python D:/Developpement/outils/lancer_masque.py --journal D:/Copies-travail/<sujet>/run.log --cwd DIR -- "C:/Program Files/Git/bin/bash.exe" -c "SLOT=t22 exec bash tools/my-script.sh"
```

Safety net since 03/12/2026: `outils/fenetres_masquees.py`, loaded into every Python of the
machine by `fenetres-masquees.pth` (pythoncore-3.14-64 site-packages), hides the consoles of children
of a console-less Python. It must be re-installed after a Python version upgrade.

---


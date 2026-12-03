# Le rédacteur : rédacteur de courriers administratifs

Le rédacteur prépare vos **courriers de réponse** et vos **notes au Directeur** à partir des dossiers imputés, dans la mise en page et le style de vos courriers déjà signés.

- **Modèles** : déposez tous vos courriers signés (Word, PDF, scans, photos), autant que vous voulez. L'application relève l'en-tête, les armoiries, les références, la ville et la date en blanc, le destinataire, l'objet, les formules d'appel et de politesse, l'ampliation et le pied de page. Les actes (ordre de mission, décision, note de service, attestation…) sont reconnus à leur titre en capitales : l'en-tête s'arrête au titre, le corps garde ses lignes de formulaire (« Grade : », « Fonction : »…) et « Fait à Abidjan, le » est placé au-dessus de la signature. Un acte n'est jamais repris comme mise en page ni comme exemple de style d'un courrier. Un bordereau ou un soit-transmis (« DESTINATAIRE : », « OBSERVATIONS : ») est lu lui aussi : le destinataire est mis à sa place, et sans formule de politesse le courrier s'arrête à son pied de page, après la ligne « OBSERVATIONS : … » ou à l'en-tête de la page suivante (« UNION - DISCIPLINE - TRAVAIL »), si bien qu'un tableau ou un état annexé n'entre pas dans le corps. Un bordereau de transmission sans « Objet » (« BORDEREAU DE TRANSMISSION DE PIECES ET DOCUMENTS », « Adressé à : … ») est lu aussi : le destinataire est mis à sa place, la liste des pièces fait le corps, « LE DIRECTEUR » va dans la signature, et la ligne « Objet : », vide, n'est ni montrée ni imprimée. Un fichier qui réunit plusieurs documents (par exemple un bordereau, le projet d'arrêté qu'il transmet et la lettre de rejet du contrôleur) ne sert de modèle que pour son premier document : la suite commence là où un deuxième en-tête officiel (« REPUBLIQUE DE COTE D'IVOIRE », la devise, « MINISTERE DES … ») ou les visas d'un arrêté (« Vu la Constitution ») reviennent. Les modèles déjà déposés de ce genre sont relus une fois au démarrage de la 0.6.2, sans toucher ce que vous avez retapé. Une formule d'appel mal lue n'est plus collée à l'objet. Les tableaux annexés après la signature, les filigranes, les pieds de page répétés et les débris de lecture sont retirés du corps et de l'ampliation ; un tableau qui fait partie du courrier est gardé (voir « Tableaux »). Après la formule de politesse, la mention « PJ. … » ou la liste « Pièces jointes : » va dans le bloc P.J. ; la pièce annexée qui suit (programme, état, liste d'équipes) n'est reprise ni dans la signature ni ailleurs. Le pied de page ne garde que l'adresse de la direction : numéros de page, « Edition du … », titres d'annexe et débris du scan sont écartés, et un « lateau » rogné redevient « Plateau ». Sur la page d'un modèle, « Retour aux modèles » rouvre la liste à la même page, et « Précédent » / « Suivant » passent d'un modèle à l'autre ; cette barre reste fixée en haut pendant le défilement (de même sur la page d'un dossier).
- **Lucarne des dossiers imputés** : glissez le dossier imputé par le Directeur (courrier reçu, fiche d'imputation, pièces). L'application en tire le demandeur, les références, l'instruction du Directeur, l'échéance et les points à vérifier.
- **Pièces justificatives** : ajoutez-les au dossier ; cochez « P.J. » pour les mentionner dans le courrier. La mention « P.J. : » (une pièce par ligne) se place en bas de la page, sous la signature, au-dessus de l'ampliation et du pied de page, comme sur les courriers signés ; de même à l'impression et dans l'export Word.
- **Rédaction** : choisissez « Courrier de réponse » ou « Note au Directeur », écrivez vos consignes (une idée par ligne), puis relisez le projet sur une page A4 modifiable.
- **Éditeur** : modèles à appliquer, options d'édition (en-tête, date, références, pied de page), police, taille, alignement, interligne, aperçu, annuler et rétablir, retouches (« plus court », « ton plus ferme »…).
- **Tableaux** : un tableau du courrier (répartition de crédits, virement, liste de pièces) est repris fidèlement, avec ses lignes, ses colonnes et ses intitulés. Il est lu dans un modèle Word ou LibreOffice (tableau à bordures ; un tableau sans bordure qui ne sert qu'à la mise en page, comme l'en-tête sur deux colonnes, est lu comme avant), dans un PDF tiré de Word (colonnes retrouvées d'après la position du texte) ou dans un scan (filets effacés avant la lecture, même sur une page penchée, colonnes retrouvées d'après la position des mots, montants mal lus regroupés par trois : « 1500 000 » devient « 1 500 000 »). Sur la feuille, chaque cellule se modifie ; « + Ligne », « + Colonne », « Ligne d'intitulés » et « Supprimer le tableau » sont sous le tableau, et « + Insérer un tableau » en ajoute un là où se trouve le curseur. À la rédaction, le tableau d'une pièce du dossier est recopié à l'identique (le modèle de rédaction n'écrit qu'un renvoi « [TABLEAU n] », remplacé par le tableau exact) ; les retouches ne le modifient pas. Export Word et impression avec de vrais tableaux à bordures, chiffres alignés à droite.
- **Relecture** : les tournures qui sonnent « texte généré » sont repérées et signalées dans « Avant signature » (module `lib/relecture.ts`).
- **Export** en Word (`.docx`) et en PDF, impression directe.
- **OCR** : la page « OCR » (barre d'outils et menu) lit le texte d'un scan, d'un PDF ou d'une photo, sans Internet. Le texte se corrige sur place, se copie, s'enregistre en Word ou en `.txt`, ou s'ajoute aux modèles signés.

L'espace de signature reste vide : le Directeur signe à la main.

## Installer sur Windows

Téléchargez le dernier `Le-redacteur-Setup-*.exe` dans les [releases](../../releases), puis double-cliquez dessus. Vos données sont stockées dans `%APPDATA%\Le redacteur`.

Windows peut afficher « Windows a protégé votre ordinateur », car l'installateur n'est pas signé : cliquez sur « Informations complémentaires », puis « Exécuter quand même ».

## Tout sur l'ordinateur, sans Internet

L'application n'a besoin ni de clé ni d'Internet. Elle lit les courriers Word, les PDF et les fichiers texte, reprend la mise en page et les formules de vos modèles et assemble le projet à partir de vos consignes.

Les photos et les PDF scannés sont lus sur l'ordinateur par OCR, reconnaissance de caractères (Tesseract, en français, sans clé ni Internet). La lecture tourne **en arrière-plan**, un fichier après l'autre, pendant que vous travaillez ; la barre d'état indique la progression. Si l'application est fermée en cours de route, la lecture reprend au démarrage suivant. Une page passée couchée ou à l'envers dans le scanner est relue tournée, et une photo de téléphone est redressée. Un PDF dont le texte est brouillé (polices mal encodées) est lu comme un scan, et les lignes de débris (tampons, signatures) sont retirées. Un texte qui reste illisible n'est pas gardé : le courrier est signalé pour que vous en déposiez une version plus nette. Les scans mal lus par les versions précédentes sont relus automatiquement une fois.

La lecture garde la mise en page du courrier : les deux colonnes de l'en-tête (timbre à gauche ; République, ville, date et destinataire à droite) ne sont pas mélangées, les paragraphes sont séparés et le pied de page est mis à part. Les cachets, dates et numéros tamponnés, signatures et griffes à l'encre bleue ou violette sont effacés avant la lecture : la date et le numéro restent en blanc, à compléter à la main. Les signes de la bande imprimée du papier officiel, des armoiries et des traits sont retirés. Les PDF de photocopieur en noir et blanc (CCITT, JBIG2) et les JPEG 2000 sont lus eux aussi. Sur une photocopie ou un fax mouchetés, les points isolés sont effacés et les traits épaissis amincis avant la lecture ; un scan propre n'est pas modifié. Au premier démarrage de la version 0.5.6, les modèles scannés déjà déposés sont relus une fois avec cette lecture. Les mots en capitales que la lecture colle entre eux (« DESFINANCES ETDUBUDGET ») sont séparés. Au premier démarrage de la version 0.5.9, les modèles déjà déposés sont corrigés une fois : mots collés séparés, et ordres de mission ou décisions relus comme des actes. Au premier démarrage de la version 0.5.10, les champs vides ou mal lus des modèles (destinataire, référence « IMFB/… », ville, objet, ampliation, pied de page) sont complétés ; un champ saisi à la main n'est pas touché. Au premier démarrage de la version 0.5.12, la fin des modèles déjà déposés est corrigée de même : pied de page réduit à l'adresse, signature débarrassée de la mention « PJ. », de la liste des pièces jointes et de l'annexe. Vérifiez l'en-tête dans « Réglages du modèle ».

Pour lire un document à la demande, ouvrez **OCR** : déposez un ou plusieurs fichiers (PDF, JPG, PNG), jusqu'à 30 pages chacun. Les pages d'un PDF qui ont déjà un vrai texte sont reprises telles quelles, les autres sont lues en image. Une note indique si la lecture est nette ou à relire. Pendant ce temps, la lecture en arrière-plan attend son tour.

## Rédaction par le modèle installé sur l'ordinateur

Pour des projets vraiment rédigés (et des retouches libres : « citer l'article 64 », « ajouter un rappel du délai »…), installez le modèle de rédaction depuis les **Paramètres** : **Ministral 3 8B** (Mistral AI, licence Apache 2.0, fichier GGUF `Q4_K_M` de 5,2 Go). Il est téléchargé une seule fois depuis Hugging Face, vérifié (empreinte SHA-256), puis tout se fait sans Internet.

- Le téléchargement passe par le réseau du système (proxy et certificats de Windows), reprend tout seul après une coupure et peut être mis en pause ; il repart là où il s'était arrêté, même après la fermeture de l'appli. « J'ai déjà le fichier » permet de l'installer depuis une clé USB.
- Le modèle tourne avec [llama.cpp](https://github.com/ggml-org/llama.cpp) (`llama-server`, licence MIT), livré avec l'appli. Il démarre à la première demande et s'arrête après dix minutes sans travail pour rendre la mémoire.
- Il analyse les dossiers, rédige les courriers et les notes, fait la seconde passe de relecture anti-IA et les retouches, avec les mêmes consignes que Claude (`lib/consignes.ts`), resserrées pour tenir dans 8 192 jetons (`lib/local.ts`). Réponses contraintes par schéma JSON.
- Les références citées par le modèle (lois, décrets, arrêtés, décisions, courriers, articles) sont contrôlées (`lib/sources.ts`) : celles qui ne figurent ni dans les pièces du dossier, ni dans les courriers signés, ni dans les consignes sont remplacées par [à compléter] et signalées dans les remarques, de même que les articles introuvables.
- Mémoire : 8 Go au moins, 16 Go conseillés. Comptez quelques minutes par projet sur un ordinateur de bureau ; l'avancement s'affiche dans le dossier et dans le projet.
- Sans le modèle, ou s'il échoue, le projet est assemblé à partir des consignes et des formules des courriers signés, comme avant.

## Gros volumes

- Dépôt de centaines de fichiers, ou d'un dossier entier glissé dans la zone de dépôt : l'envoi se fait par lots de 20 fichiers, puis les courriers sont lus deux à la fois en file d'attente.
- Recherche plein texte (SQLite FTS5, sans tenir compte des accents) dans les modèles, les dossiers, le texte de leurs pièces et les projets rédigés.
- Listes (modèles, dossiers, courriers, recherche) découpées en pages numérotées, en haut et en bas de la liste : « 51 à 100 sur 1 040 », page précédente ou suivante, numéro de page à cliquer ou à saisir, et 50, 100, 200 ou 500 éléments par page. Le choix est gardé pour chaque liste d'un démarrage à l'autre.
- Sauvegarde automatique de la base une fois par jour dans `sauvegardes/` (les dix dernières sont gardées), et bouton « Sauvegarder maintenant » dans les Paramètres.
- Essai : 1 040 fichiers (1 000 courriers texte et 40 scans) déposés d'un coup ; les courriers texte sont lus en quelques secondes, les 40 scans en 75 secondes en arrière-plan, et une recherche répond en moins de 10 ms.

| Variable | Rôle |
|---|---|
| `APP_PASSWORD` | Mot de passe facultatif, utile si l'application est en ligne |
| `DATA_DIR` | Dossier des données (`./data` par défaut) |
| `ANTHROPIC_API_KEY` | Facultatif, pour une installation web seulement : analyse et rédaction par Claude. L'appli de bureau ne l'utilise pas. |
| `MODELES_DIR` | Dossier du modèle de rédaction (`<DATA_DIR>/modeles` par défaut ; `%APPDATA%\Le redacteur\modeles` dans l'appli de bureau) |
| `LLAMA_SERVER` | Chemin de `llama-server` (`llama-server` du PATH par défaut) |
| `MODELE_GGUF`, `LLAMA_URL` | Développement : un autre fichier GGUF, ou un serveur llama.cpp déjà lancé |

## Lancer depuis le code

Il faut [Node.js](https://nodejs.org) 22.13 ou plus récent.

```bash
npm install
npm run build
npm start
```

Puis ouvrez http://localhost:3000. Pour développer : `npm run dev`. Tests de la relecture, du contrôle des références et de la lisibilité : `node --test scripts/test-*.mjs` (relecture, références, lisibilité, découpage des modèles, lecture des scans, pagination).

## Où sont mes données ?

Tout reste sur l'ordinateur, dans le dossier des données : la base SQLite `redacteur.db`, les fichiers déposés dans `fichiers/` et les sauvegardes dans `sauvegardes/`. Rien n'est envoyé sur Internet.

## Construire l'installateur Windows

Le workflow GitHub `Installateur Windows` construit le `.exe` sur une machine Windows et le publie dans une release à chaque tag `v*`, ou quand on le lance à la main depuis l'onglet Actions en indiquant une version.

En local : `npm run build`, `npm run desktop:prepare`, puis dans `desktop/` : `npm install` et `npm run dist:win`.

## Technique

- Next.js 16 (App Router) et React 19, TypeScript
- SQLite intégré à Node (`node:sqlite`), sans dépendance native
- Lecture des fichiers : `mammoth` (Word), `unpdf` (PDF), `jszip` (en-têtes, pieds de page et images des `.docx`, OpenDocument)
- Lecture des scans : `pdfjs-dist` et `tesseract.js` dans la page, fichiers copiés dans `public/ocr` par `scripts/copier-ocr.mjs`
- Recherche : index FTS5 de SQLite ; traitements en file d'attente (`lib/file-attente.ts`), reprise au démarrage (`instrumentation.ts`)
- Export Word avec `docx` ; export PDF par Electron (`printToPDF`)
- Modèle local : Ministral 3 8B Instruct (GGUF Q4_K_M) servi par `llama-server` (llama.cpp, version processeur pour Windows, ajoutée par le workflow dans `desktop/llama`), API compatible OpenAI en flux, `response_format` JSON Schema (`lib/modele.ts`, `lib/local.ts`) ; téléchargement par Electron (`desktop/modele.cjs`)
- Installation web avec clé : Claude (`claude-opus-5-5`) via le SDK officiel `@anthropic-ai/sdk`, sorties structurées
- Application de bureau Electron (dossier `desktop/`) qui embarque le serveur Next.js autonome, installateur NSIS pour Windows

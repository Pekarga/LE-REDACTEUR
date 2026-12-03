// Tests du découpage des modèles (lib/demo.ts) : node --test scripts/test-decoupage.mjs
// Les documents ci-dessous sont fictifs : noms, matricules et références inventés.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// lib/demo.ts importe « ./style » sans extension, comme le veut Next.js : on ajoute « .ts » pour Node.
registerHooks({
  resolve(spec, ctx, next) {
    try {
      return next(spec, ctx);
    } catch (e) {
      if (spec.startsWith(".") && !/\.\w+$/.test(spec)) return next(`${spec}.ts`, ctx);
      throw e;
    }
  },
});
const { decouperCourrier, analyserSigneDemo, finAcorriger, plusieursDocuments, champsARelire } = await import("../lib/demo.ts");
const { separerMotsColles } = await import("../lib/ocr-texte.ts");

// Texte tel que la lecture d'un scan le rend : colonne de gauche, colonne de droite, puis le reste.
const ORDRE_DE_MISSION = `MINISTERE DE L'ECONOMIE, DES FINANCES
ET DU BUDGET
----------
DIRECTION GENERALE DU BUDGET
ET DES FINANCES
----------
DIRECTION DU CONTROLE BUDGETAIRE
----------
N° ______/MEFB/DGBF/DCB/ep

REPUBLIQUE DE COTE D'IVOIRE
Union - Discipline - Travail
----------

ORDRE DE MISSION EN COTE D'IVOIRE

LE DIRECTEUR DU CONTROLE BUDGETAIRE

Autorisation n°
Donne l'ordre à M. KOFFI Ama Fictif
Matricule : 000 000-Z
Grade : A4
Indice :
Fonction : Chef de service des études fictives
de se rendre en mission à Bouaké,
Objet de la mission : Participer à l'atelier de validation du rapport
annuel de performance des établissements publics
Itinéraire : Abidjan - Bouaké - Abidjan
Moyen de transport : véhicule administratif
Visa : Groupe de déplacement :

Fait à Abidjan, le

LE DIRECTEUR

__________
Immeuble fictif, Plateau - 01 BP 000 Abidjan 01`;

test("un ordre de mission est lu comme un acte : en-tête, références, titre, corps, « Fait à …, le »", () => {
  const b = decouperCourrier(ORDRE_DE_MISSION);
  assert.equal(b.genre, "acte");
  assert.equal(b.titre, "Ordre de mission");
  // L'en-tête s'arrête au titre.
  assert.match(b.entete, /^MINISTERE DE L'ECONOMIE, DES FINANCES\nET DU BUDGET/);
  assert.match(b.entete, /DIRECTION DU CONTROLE BUDGETAIRE/);
  assert.doesNotMatch(b.entete, /ORDRE DE MISSION|Grade|Fonction/);
  assert.equal(b.enteteDroite.split("\n")[0], "REPUBLIQUE DE COTE D'IVOIRE");
  assert.match(b.enteteDroite, /Union - Discipline - Travail/);
  assert.equal(b.refs, "N° ______/MEFB/DGBF/DCB/ep");
  // Le corps commence au titre et garde les lignes du formulaire.
  assert.equal(b.corps[0], "ORDRE DE MISSION EN COTE D'IVOIRE");
  const corps = b.corps.join("\n\n");
  assert.match(corps, /\nGrade : A4\nIndice :\nFonction : Chef de service/);
  assert.match(corps, /études fictives\nde se rendre en mission à Bouaké,\nObjet de la mission/);
  // Une phrase coupée en fin de ligne est recollée.
  assert.match(corps, /Participer à l'atelier de validation du rapport annuel de performance des établissements publics\n/);
  assert.doesNotMatch(corps, /Fait à|LE DIRECTEUR\n*$|Immeuble/);
  assert.equal(b.objet, "Participer à l'atelier de validation du rapport annuel de performance des établissements publics");
  assert.equal(b.lieu, "Abidjan");
  assert.equal(b.dateBlanche, true);
  assert.equal(b.signature, "LE DIRECTEUR");
  assert.equal(b.pied, "Immeuble fictif, Plateau - 01 BP 000 Abidjan 01");
  assert.equal(b.destinataire, "");
  assert.equal(b.appel, "");
  assert.equal(b.politesse, "");
});

test("le modèle d'un ordre de mission porte le type « Ordre de mission »", () => {
  const lu = analyserSigneDemo(ORDRE_DE_MISSION);
  assert.equal(lu.genre, "acte");
  assert.equal(lu.type, "Ordre de mission");
  assert.equal(lu.lieu, "Abidjan");
});

test("un titre aux mots collés est reconnu, et une décision datée garde sa date", () => {
  const b = decouperCourrier(`DIRECTION DU CONTROLE BUDGETAIRE
N° 012/MEFB/DGBF/DCB

DECISION N° 012/MEFB/DGBF/DCB
portant désignation d'un agent fictif

Article 1 : Monsieur ZAN Fictif est désigné pour assurer l'intérim.
Article 2 : La présente décision prend effet à compter de sa date de signature.

Abidjan, le 3 mars 2026

LE DIRECTEUR`);
  assert.equal(b.genre, "acte");
  assert.equal(b.titre, "Décision");
  assert.equal(b.lieu, "Abidjan");
  assert.equal(b.dateBlanche, false);
  assert.equal(b.corps[0], "DECISION N° 012/MEFB/DGBF/DCB\nportant désignation d'un agent fictif");
  assert.equal(b.corps.length, 2);
  assert.equal(b.signature, "LE DIRECTEUR");
  const colle = decouperCourrier("MINISTERE DE L'ECONOMIE DESFINANCES\nETDUBUDGET\n\nORDREDEMISSION\nGrade : A3");
  assert.equal(colle.titre, "Ordre de mission");
  assert.equal(colle.entete, "MINISTERE DE L'ECONOMIE DES FINANCES\nET DU BUDGET");
  assert.equal(colle.corps[0], "ORDRE DE MISSION\nGrade : A3");
});

test("un courrier reste un courrier, même avec un mot d'acte en capitales dans le corps", () => {
  const b = decouperCourrier(`DIRECTION DU CONTROLE BUDGETAIRE
N° 101/MEFB/DGBF/DCB

Abidjan, le

Monsieur le Directeur Général
de l'Agence Fictive

Objet : Demande d'ATTESTATION DE SERVICE FAIT

Monsieur le Directeur Général,

Par courrier du 2 mars 2026, vous m'avez transmis votre demande.

ATTESTATION DE SERVICE FAIT A FOURNIR

Je vous prie d'agréer, Monsieur le Directeur Général, l'assurance de ma considération distinguée.`);
  assert.equal(b.genre, "courrier");
  assert.equal(b.objet, "Demande d'ATTESTATION DE SERVICE FAIT");
  assert.equal(b.appel, "Monsieur le Directeur Général,");
  assert.equal(b.lieu, "Abidjan");
  assert.equal(b.corps.length, 2);
});

test("une note au Directeur reste une note", () => {
  const b = decouperCourrier(`NOTE A
MONSIEUR LE DIRECTEUR DU CONTROLE BUDGETAIRE
Objet : Décision portant modification du budget de l'EPN-X

Par décision du 2 février 2026, le Directeur de l'EPN-X procède à la modification du budget.`);
  assert.equal(b.genre, "note");
});

test("les mots en capitales collés par la lecture sont séparés", () => {
  assert.equal(separerMotsColles("MINISTERE DE L'ECONOMIE DESFINANCES ETDUBUDGET"), "MINISTERE DE L'ECONOMIE DES FINANCES ET DU BUDGET");
  assert.equal(separerMotsColles("MINISTÈREDEL'ÉCONOMIE"), "MINISTÈRE DE L'ÉCONOMIE");
  assert.equal(separerMotsColles("REPUBLIQUEDECOTED'IVOIRE"), "REPUBLIQUE DE COTE D'IVOIRE");
  assert.equal(separerMotsColles("DIRECTIONDUCONTROLEBUDGETAIRE"), "DIRECTION DU CONTROLE BUDGETAIRE");
  assert.equal(separerMotsColles("ORDREDEMISSION EN COTE D'IVOIRE"), "ORDRE DE MISSION EN COTE D'IVOIRE");
  // Un mot inconnu, un vrai mot, une ligne en minuscules : rien ne change.
  assert.equal(separerMotsColles("DIRECTION DES DEPENSES ET DES DELEGATIONS"), "DIRECTION DES DEPENSES ET DES DELEGATIONS");
  assert.equal(separerMotsColles("DESTINATAIRES : IMMEUBLE SCIAM"), "DESTINATAIRES : IMMEUBLE SCIAM");
  assert.equal(separerMotsColles("Vu le décret desfinances etdubudget"), "Vu le décret desfinances etdubudget");
  assert.equal(separerMotsColles("N° 0123/MEFB/DGBF/DCB"), "N° 0123/MEFB/DGBF/DCB");
});

// Bordereau d'envoi scanné, suivi d'un tableau annexé (noms et montants fictifs) et des débris du papier.
const BORDEREAU_ET_ANNEXE = `MINISTERE DES FINANCES
ET DU BUDGET
----------
Direction Générale du Budget
et des Finances
DIRECTION DU CONTROLE
BUDGETAIRE
LE DIRECTEUR
DESTINATAIRE : Monsieur le Président
de l'Université Fictive
de Korhogo (UFK)
IMFB/DGBF/DCB/ha

REPUBLIQUE DE CÔTE D'IVOIRE
Union - Discipline - Travail

Objet : Correction mesures nouvelles de la masse salariale 2025 de l'Université
Fictive de Korhogo (UFK)
OBSERVATIONS : Pour prise en compte

__________
Plateau — Cité Financière — Tour F- 9ème Etage — BP V 57 Abidjan - Tél : 27 20 30 52 75

MINISTERE DES FINANCES ET DU BUDGET )

REPUBLIQUE DE CÔTE D'IVOIRE Union - Discipline - Travail

GLISSEMENT CATEGORIEL

3897190 | 1559699 | 291878 | 145852 | 56380 | 308007 | 2361816

ZORO BI FICTIF | 456957S | 2975618 | 551066 | 275368 | 106445

19 miel 5

REPRODUCTION INTERDITE

fe Côte d'Ivoire République de Côte d'Ivoire République de Côte d'ivoise 1@7, République de Côte d'Ivoire

S oo eo oo oe oo e ooo o e Oo eo o|Jo ojo ojo Oo oo o [æ) ooo oo oo Oo oo OJO/O O O oO o OJOJOJO ojo`;

test("un bordereau suivi d'un tableau annexé : champs remplis, corps limité à la lettre", () => {
  const b = decouperCourrier(BORDEREAU_ET_ANNEXE);
  assert.equal(b.genre, "courrier");
  assert.equal(b.destinataire, "Monsieur le Président\nde l'Université Fictive\nde Korhogo (UFK)");
  assert.doesNotMatch(b.entete, /DESTINATAIRE|Président/);
  assert.match(b.entete, /LE DIRECTEUR$/);
  assert.equal(b.refs, "N° ______/MFB/DGBF/DCB/ha");
  assert.equal(b.objet, "Correction mesures nouvelles de la masse salariale 2025 de l'Université Fictive de Korhogo (UFK)");
  assert.deepEqual(b.corps, ["OBSERVATIONS : Pour prise en compte"]);
  assert.equal(b.pied, "Plateau — Cité Financière — Tour F- 9ème Etage — BP V 57 Abidjan - Tél : 27 20 30 52 75");
  assert.equal(b.lieu, "Abidjan");
  assert.equal(b.dateBlanche, true);
});

test("l'ampliation s'arrête au pied de page ; la page annexée qui suit est ignorée", () => {
  const b = decouperCourrier(`DIRECTION DU CONTROLE BUDGETAIRE
N° 0412/MFB/DGBF/DCB

Abidjan, le

Objet : Notification des crédits 2024

Monsieur le Président,

J'ai l'honneur de vous notifier les crédits autorisés au titre de l'exercice 2024.

Je vous prie d'agréer, Monsieur le Président, l'assurance de ma considération distinguée.

Ampliation :
- Contrôleur Budgétaire de l'UFK
- Agent Comptable de l'UFK
Plateau - Cité Financière - Tour F - 9e étage
BPV 20 Abidjan - Tél 27 20 30 52 75 - Email : dcb@budget.gouv.ci
ayerème tnosacs de Esvotion don Marathon Pradeytantns de
NOTIFICATION DE CREDITS AUTORISES AUX ETABLISSEMENTS PUBLICS NATIONAUX 2024
BODEET 2673`);
  assert.equal(b.ampliation, "- Contrôleur Budgétaire de l'UFK\n- Agent Comptable de l'UFK");
  assert.equal(b.pied, "Plateau - Cité Financière - Tour F - 9e étage\nBPV 20 Abidjan - Tél 27 20 30 52 75 - Email : dcb@budget.gouv.ci");
  assert.equal(b.signature, "");
  assert.deepEqual(b.corps, ["J'ai l'honneur de vous notifier les crédits autorisés au titre de l'exercice 2024."]);
});

test("les débris du scan sont reconnus ; les phrases d'un courrier, même chiffrées, restent", async () => {
  const { paragrapheParasite } = await import("../lib/lisibilite.ts");
  for (const p of [
    "3897190 | 1559699 | 291878 | 145852 | 56380 | 308007 | 2361816",
    "19 miel 5",
    "212 8/8 N pas",
    "sis um oo",
    "nie",
    "ALIQHALNI",
    "REPRODUCTION INTERDITE",
    "fe Côte d'Ivoire République de Côte d'Ivoire République de Côte d'ivoise 1@7",
    "oe ojo ooeo Ui UT Um ui) U_n ui ui Ou jui ui Uijui y vu vu Uri jun Un",
    "__________ amoazpaigpepanbygndau Ml SNOALP 3305",
    "0901 9 © om œ| à 210 =m",
  ]) assert.equal(paragrapheParasite(p), true, p);
  for (const p of [
    "Par courrier du 2 mars 2026, vous m'avez transmis votre demande.",
    "Il en va de même pour le reste.",
    "Ligne 6221 : 1 500 000 FCFA ; ligne 6222 : 2 000 000 FCFA.",
    "pour un montant de quinze millions (15 000 000) FCFA.",
    "I| parait inapproprié d'opérer ce virement de crédits vers une autre nature économique.",
    "OBSERVATIONS : Pour prise en compte",
    "Or, un tel virement ne peut être autorisé que par arrêté ministériel.",
    "Vos instructions m'obligeraient.",
  ]) assert.equal(paragrapheParasite(p), false, p);
  // Les paragraphes des courriers fictifs de ces tests ne sont jamais pris pour des débris.
  for (const t of [ORDRE_DE_MISSION]) for (const p of decouperCourrier(t).corps.join("\n").split("\n")) assert.equal(paragrapheParasite(p) && p.length > 40, false, p);
});

test("un projet rédigé par le modèle est nettoyé et complété", async () => {
  const { completer } = await import("../lib/local.ts");
  const r = completer(
    {
      objet: "",
      vref: "",
      destinataire: "",
      appel: "",
      corps: ["Par courrier du 2 mars 2026, vous m'avez transmis votre demande.", "3897190 | 1559699 | 291878 | 145852", "sis um oo"],
      politesse: "",
      pj: [],
      ampliation: [],
      remarques: [],
    },
    "courrier",
  );
  assert.deepEqual(r.corps, ["Par courrier du 2 mars 2026, vous m'avez transmis votre demande."]);
  assert.equal(r.destinataire, "A\n[à compléter : destinataire]");
  assert.equal(r.appel, "[à compléter : formule d'appel],");
  assert.match(r.politesse, /^Je vous prie d'agréer/);
  assert.equal(r.objet, "[à compléter : objet]");
});

// Fin de courrier commune aux tests suivants (fictive).
const DEBUT_MISSION = `DIRECTION DU CONTROLE BUDGETAIRE
N° 0518/MFB/DGBF/DCB

Abidjan, le

Objet : Mission de suivi des établissements publics

Monsieur le Directeur Général,

J'ai l'honneur de vous informer qu'une mission de suivi se rendra dans vos services du 3 au 7 novembre 2025.

`;
const ADRESSE = "Plateau — Cité Financière — Tour F- 9ème Etage — BP V 57 Abidjan - Tél : 27 20 30 52 75";
const CORPS_MISSION = ["J'ai l'honneur de vous informer qu'une mission de suivi se rendra dans vos services du 3 au 7 novembre 2025."];

test("le pied de page ne garde que l'adresse, sans les débris du scan qui la suivent", () => {
  const b = decouperCourrier(`${DEBUT_MISSION}Je vous prie d'agréer, Monsieur le Directeur Général, l'assurance de ma considération distinguée.

__________
${ADRESSE}
/ — / —— re - .— ——— T - 7 - - = - -
Lu 20000 RE Le ie en Peel épaves —__ po ___ __.`);
  assert.equal(b.pied, ADRESSE);
  assert.equal(b.signature, "");
  assert.deepEqual(b.corps, CORPS_MISSION);
});

test("« PJ. … » reste une pièce jointe ; l'annexe, le numéro de page et l'autre page sont écartés", () => {
  const b = decouperCourrier(`${DEBUT_MISSION}Je vous prie d'agréer, Monsieur le Directeur Général, l'assurance de ma considération.

LE DIRECTEUR

PJ. Programme de la mission

PROGRAMME DE LA MISSION DE SUIVI DES ETABLISSEMENTS PUBLICS NATIONAUX
EQUIPE 1
KOUAME Fictif, Contrôleur
YAO Fictif, Chargé d'études
__________
${ADRESSE}
Page 1 sur2
EQUIPE 4
N'GUESSAN Fictif, Contrôleur`);
  assert.equal(b.pj, "Programme de la mission");
  assert.equal(b.signature, "LE DIRECTEUR");
  assert.equal(b.pied, ADRESSE);
  assert.equal(b.ampliation, "");
  assert.deepEqual(b.corps, CORPS_MISSION);
});

test("une liste « Pièces-jointes : » à tirets est recollée ; « lateau » redevient « Plateau »", () => {
  const b = decouperCourrier(`${DEBUT_MISSION}Je vous prie d'agréer, Monsieur le Directeur Général, l'assurance de ma considération distinguée.

Pièces-jointes :
- Situation d'exécution des recettes des EPN
au 30 septembre 2025 ;
- Tableau des écarts constatés.

lateau — Cité Financière — Tour F- 9ème Etage — BP V 57 Abidjan - Tél : 27 20 30 52 75
Edition du : 13/10/25 - 11:36:39
Page
SITUATION D'EXECUTION DES RECETTES - EPN`);
  assert.equal(b.pj, "Situation d'exécution des recettes des EPN au 30 septembre 2025 ;\nTableau des écarts constatés.");
  assert.equal(b.signature, "");
  assert.equal(b.pied, ADRESSE);
});

test("une liste de pièces sans tirets, une « Amoliation » mal lue et une liste numérotée", () => {
  const b = decouperCourrier(`${DEBUT_MISSION}Je vous prie d'agréer, Monsieur le Directeur Général, l'assurance de ma considération distinguée.

P.J :
Programme de la mission
Liste des participants

Amoliation :
Contrôleur Budgétaire de l'UFK`);
  assert.equal(b.pj, "Programme de la mission\nListe des participants");
  assert.equal(b.ampliation, "Contrôleur Budgétaire de l'UFK");
  assert.equal(b.signature, "");
  const n = decouperCourrier(`${DEBUT_MISSION}Je vous prie d'agréer, Monsieur le Directeur Général, l'assurance de ma considération distinguée.

Pièces jointes :
1. Programme de la mission ;
2. Liste des participants.`);
  assert.equal(n.pj, "Programme de la mission ;\nListe des participants.");
});

test("au démarrage, la fin des modèles lus par une version précédente est corrigée, pas ce qu'on a tapé", () => {
  const texte = `${DEBUT_MISSION}Je vous prie d'agréer, Monsieur le Directeur Général, l'assurance de ma considération.

PJ. Programme de la mission

PROGRAMME DE LA MISSION DE SUIVI DES ETABLISSEMENTS PUBLICS NATIONAUX
EQUIPE 1
KOUAME Fictif, Contrôleur
__________
${ADRESSE}
Page 1 sur2
EQUIPE 4`;
  const lu = decouperCourrier(texte);
  // Ce qu'une version précédente avait enregistré.
  const ancien = {
    texte,
    signature: "PJ. Programme de la mission\nPROGRAMME DE LA MISSION DE SUIVI DES ETABLISSEMENTS PUBLICS NATIONAUX\nEQUIPE 1",
    ampliation: "",
    pied: `${ADRESSE}\nPage 1 sur2\nEQUIPE 4`,
  };
  assert.deepEqual(finAcorriger(ancien, lu), { signature: "", pied: ADRESSE });
  // « lateau » rogné : le pied est remis d'aplomb.
  const rogne = ADRESSE.replace(/^P/, "");
  assert.deepEqual(finAcorriger({ texte: texte.replace(ADRESSE, rogne), signature: "", ampliation: "", pied: rogne }, lu), { pied: ADRESSE });
  // Une signature et un pied tapés à la main, absents du scan, restent tels quels.
  assert.deepEqual(finAcorriger({ texte, signature: "Le Directeur\nP.O. Le Sous-Directeur", ampliation: "", pied: `${ADRESSE}\nSite : budget.gouv.ci` }, lu), {});
  assert.deepEqual(finAcorriger({ texte, signature: "", ampliation: "", pied: `${ADRESSE}\nDirection du Contrôle Budgétaire` }, lu), {});
  // Déjà propre : rien à faire.
  assert.deepEqual(finAcorriger({ texte, signature: lu.signature, ampliation: lu.ampliation, pied: lu.pied }, lu), {});
});

// Bordereau dont le tableau annexé (montants fictifs) vient avant le pied de page.
const BORDEREAU_TABLEAU = `MINISTERE DES FINANCES
ET DU BUDGET
----------
Direction Générale du Budget
et des Finances
DIRECTION DU CONTROLE
BUDGETAIRE
LE DIRECTEUR
DESTINATAIRE : Monsieur le Président
de l'Université Fictive
de Korhogo (UFK)
IMFB/DGBF/DCB/ha

REPUBLIQUE DE CÔTE D'IVOIRE
Union - Discipline - Travail

Objet : Correction mesures nouvelles de la masse salariale 2025 de l'Université
Fictive de Korhogo (UFK)

OBSERVATIONS : Pour prise en compte

UNION - DISCIPLINE - TRAVAIL À

MINISTERE DES FINANCES ET DU BUDGET

MASSE SALARIALE 2025 (UFK) : MESURES NOUVELLES

TRANSFERT SOLDE

Nombre d'agents Montant

Transfert Solde 2025

II- AVANCEMENT INDICIAIRE

Nombre d'agents Montant 5 1 239 086

Catégorie CATEGORIE A

PRIME EXCEPTIONNELLE DE FIN D'ANNEE 2025

Prime ADO

TOTAL GENERAL DES MESURES NOUVELLES : 29 228 683 FCFA

Plateau — Cité Financière — Tour F- 9ème Etage — BP V 57 Abidjan - Tél : 27 20 30 52 75`;

test("un bordereau suivi de son tableau : le corps s'arrête après « OBSERVATIONS : … »", () => {
  const b = decouperCourrier(BORDEREAU_TABLEAU);
  assert.deepEqual(b.corps, ["OBSERVATIONS : Pour prise en compte"]);
  assert.equal(b.pied, "Plateau — Cité Financière — Tour F- 9ème Etage — BP V 57 Abidjan - Tél : 27 20 30 52 75");
  // Sans ligne vide entre « OBSERVATIONS » et la page annexée.
  const serre = decouperCourrier(BORDEREAU_TABLEAU.replace("Pour prise en compte\n\n", "Pour prise en compte\n"));
  assert.deepEqual(serre.corps, ["OBSERVATIONS : Pour prise en compte"]);
  // Un soit-transmis sans « OBSERVATIONS » : le corps s'arrête à l'en-tête de la page annexée.
  const st = decouperCourrier(
    BORDEREAU_TABLEAU.replace("OBSERVATIONS : Pour prise en compte", "Transmis pour attribution et suite à donner."),
  );
  assert.deepEqual(st.corps, ["Transmis pour attribution et suite à donner."]);
});

test("une formule d'appel mal lue n'est plus collée à l'objet", () => {
  const b = decouperCourrier(`DIRECTION DU CONTROLE BUDGETAIRE
N° 0233/MFB/DGBF/DCB

Abidjan, le

A
Madame la Directrice
du Fonds Fictif

Objet : Votre demande de modification
du budget 2024

Madame la Dir<-ctrïcé.

Par courrier du 2 mars 2026, vous m'avez transmis votre demande.

Je vous prie d'agréer, Madame la Directrice, l'expression de ma considération distinguée.`);
  assert.equal(b.objet, "Votre demande de modification du budget 2024");
  assert.equal(b.appel, "Madame la Directrice,");
  assert.deepEqual(b.corps, ["Par courrier du 2 mars 2026, vous m'avez transmis votre demande."]);
});

// Un scan qui réunit trois documents (tout est fictif) : le bordereau de la direction, le projet d'arrêté
// qu'il transmet, puis la lettre de rejet du contrôleur. Seul le premier sert de modèle.
const BORDEREAU_SEUL = `MINISTERE DES FINANCES
ET DU BUDGET
----------
DIRECTION GENERALE DU BUDGET
ET DES FINANCES
----------
DIRECTION DU CONTROLE
BUDGETAIRE
----------
LE DIRECTEUR
N° ______/MFB/DGBF/DCB/xx

REPUBLIQUE DE CÔTE D'IVOIRE
Union - Discipline - Travail

BORDEREAU DE TRANSMISSION DE PIECES ET DOCUMENTS
Adressé à :
Monsieur le Contrôleur Financier
auprès du Ministère des Finances et du Budget
ABIDJAN

Projet d'arrêté portant transfert de crédits d'un montant de douze millions (12 000 000) FCFA au profit de l'Office Fictif de la Recherche (OFR). 03 Pour visa

LE DIRECTEUR

Abidjan-Plateau
Tel : (+225) 27 20 00 00 00
Immeuble Fictif - 19ème étage
Fax : (+225) 27 20 00 00 01`;

const PROJET_D_ARRETE = `
MINISTERE DES FINANCES ET DU BUDGET
REPUBLIQUE DE COTE D'IVOIRE
UNION-DISCIPLINE-TRAVAIL
ARRETE N°/MFB/DGBF/DCB/xx du
: Portant transfert de crédits d'un montant de douze millions (12 000 000) FCFA au profit de l'Office Fictif de la Recherche (OFR), exercice 2025
LE MINISTRE DES FINANCES ET DU BUDGET
Vu la Constitution ;
Vu la loi organique n°2014-336 du 05 juin 2014 relative aux lois de finances ;
Vu l'arrêté n°0116/MFB du 31 janvier 2024 portant réforme des procédures ;
Vu le courrier n°101/MFX/DG du 3 mars 2025 du Directeur Général de l'Office Fictif de la Recherche ;
Considérant les nécessités de service ;
ARRETE
Article 1 : Est autorisé, pour l'exercice 2025, le transfert de crédits d'un montant de douze millions (12 000 000) FCFA.
Article 2 : Le présent arrêté sera enregistré et publié partout où besoin sera.
Abidjan-Plateau
Fax : (+225) 27 20 00 00 01`;

const LETTRE_DE_REJET = `
MINISTERE DES FINANCES ET DU BUDGET
REPUBLIQUE DE COTE D'IVOIRE
Union - Discipline - Travail
LE CONTROLEUR FINANCIER
N° 000123 / MFB/DCF/CF-MFB
Abidjan, le
Monsieur le Directeur du Contrôle Budgétaire
ABIDJAN

Objet : Rejet ARRETE n° 123 d'un montant de 12 000 000 FCFA au profit de l'Office Fictif de la Recherche (OFR)

Réf : V/BE n° 123 du 05/08/2025

Observations :
Le projet d'arrêté ne précise pas l'imputation budgétaire de l'activité bénéficiaire.`;

/** Le bordereau, lu seul : ni l'arrêté ni la lettre de rejet ne s'y mêlent. */
function bordereauSeul(b) {
  assert.equal(b.genre, "courrier");
  assert.match(b.entete, /^MINISTERE DES FINANCES\nET DU BUDGET/);
  assert.match(b.entete, /LE DIRECTEUR$/);
  assert.doesNotMatch(b.entete, /BORDEREAU|Adressé|Vu |Article|ARRETE|CONTROLEUR|Plateau|Immeuble/);
  assert.equal(b.enteteDroite, "REPUBLIQUE DE CÔTE D'IVOIRE\nUnion - Discipline - Travail");
  assert.equal(b.refs, "N° ______/MFB/DGBF/DCB/xx");
  assert.equal(b.destinataire, "Monsieur le Contrôleur Financier\nauprès du Ministère des Finances et du Budget\nABIDJAN");
  assert.equal(b.objet, "");
  assert.equal(b.corps[0], "BORDEREAU DE TRANSMISSION DE PIECES ET DOCUMENTS");
  assert.match(b.corps[1], /^Projet d'arrêté portant transfert de crédits/);
  assert.doesNotMatch(b.corps.join("\n"), /Constitution|Article|Rejet|Observations|LE MINISTRE/);
  assert.equal(b.signature, "LE DIRECTEUR");
}

test("un scan qui réunit bordereau, projet d'arrêté et lettre de rejet : seul le bordereau est lu", () => {
  const texte = `${BORDEREAU_SEUL}\n${PROJET_D_ARRETE}\n${LETTRE_DE_REJET}`;
  assert.equal(plusieursDocuments(texte), true);
  const b = decouperCourrier(texte);
  bordereauSeul(b);
  assert.equal(b.pied, "Abidjan-Plateau\nTel : (+225) 27 20 00 00 00\nImmeuble Fictif - 19ème étage\nFax : (+225) 27 20 00 00 01");
  assert.equal(b.lieu, "Abidjan");
  // Lu seul, le bordereau donne la même chose.
  assert.equal(plusieursDocuments(BORDEREAU_SEUL), false);
  assert.deepEqual(decouperCourrier(BORDEREAU_SEUL), b);
  // Le résumé du modèle vient du bordereau, pas de l'arrêté ni du rejet.
  const lu = analyserSigneDemo(texte);
  assert.equal(lu.objet, "");
  assert.doesNotMatch(`${lu.resume} ${lu.type}`, /Rejet|Constitution/);
});

test("documents réunis, tels qu'un scan les lit : guillemet devant « ARRETE », « Mu » pour « Vu », sans ministère", () => {
  const arrete = PROJET_D_ARRETE.replace("MINISTERE DES FINANCES ET DU BUDGET\nREPUBLIQUE", "REPUBLIQUE")
    .replace("ARRETE N°/MFB", "“ARRETE N°/MFB")
    .replace("Vu la Constitution", "Mu - la Constitution");
  const b = decouperCourrier(`${BORDEREAU_SEUL}\n${arrete}\n${LETTRE_DE_REJET}`);
  bordereauSeul(b);
});

test("documents réunis sans en-tête officiel répété : les visas de l'arrêté marquent le document suivant", () => {
  const sansEntete = (t) => t.split("\n").filter((l) => !/^(MINISTERE|REPUBLIQUE|UNION|Union)/.test(l)).join("\n");
  const b = decouperCourrier(`${BORDEREAU_SEUL}\n${sansEntete(PROJET_D_ARRETE)}\n${sansEntete(LETTRE_DE_REJET)}`);
  bordereauSeul(b);
});

test("rien n'est coupé dans un courrier ou un acte d'un seul tenant", () => {
  // Un courrier dont l'objet vient avant la page annexée : découpage inchangé.
  assert.equal(plusieursDocuments(BORDEREAU_ET_ANNEXE), false);
  assert.equal(plusieursDocuments(BORDEREAU_TABLEAU), false);
  // Un acte de deux pages dont l'en-tête et le titre reviennent en haut de la seconde.
  const deuxPages = ORDRE_DE_MISSION.replace(
    "Itinéraire :",
    "MINISTERE DE L'ECONOMIE, DES FINANCES ET DU BUDGET\nREPUBLIQUE DE COTE D'IVOIRE\nORDRE DE MISSION EN COTE D'IVOIRE (suite)\nItinéraire :",
  );
  assert.equal(plusieursDocuments(deuxPages), false);
  const b = decouperCourrier(deuxPages);
  assert.equal(b.genre, "acte");
  assert.equal(b.lieu, "Abidjan");
  assert.equal(b.signature, "LE DIRECTEUR");
});

test("au démarrage, un modèle à plusieurs documents est relu sur le premier, sans toucher ce qu'on a tapé", () => {
  const texte = `${BORDEREAU_SEUL}\n${PROJET_D_ARRETE}\n${LETTRE_DE_REJET}`;
  const lu = analyserSigneDemo(texte);
  assert.equal(lu.type, "Transmission");
  // Ce qu'une version précédente avait rangé : l'en-tête avale l'arrêté, l'objet vient de la lettre de rejet.
  const ancien = {
    ...lu,
    texte,
    type: "Réponse défavorable",
    entete: "MINISTERE DES FINANCES\nET DU BUDGET\nLE DIRECTEUR\nBORDEREAU DE TRANSMISSION DE PIECES ET DOCUMENTS\nVu la Constitution ;\nLE CONTROLEUR FINANCIER",
    refs: "N° ______/MFB/DGBF/DCB/xx\nFax : (+225) 27 20 00 00 01\nN° 000123 / MFB/DCF/CF-MFB",
    objet: "Rejet ARRETE n° 123 d'un montant de 12 000 000 FCFA au profit de l'Office Fictif de la Recherche (OFR)",
    destinataire: `${lu.destinataire}\nProjet d'arrêté portant transfert de crédits d'un montant de douze millions (12 000 000) FCFA`,
    enteteDroite: "REPUBLIQUE DE CÔTE D'IVOIRE\nUnion - Discipline - Travail\nREPUBLIQUE DE COTE D'IVOIRE\nUNION-DISCIPLINE-TRAVAIL",
    signature: "",
  };
  const patch = champsARelire(ancien, lu);
  assert.equal(patch.objet, "");
  assert.equal(patch.entete, lu.entete);
  assert.equal(patch.refs, "N° ______/MFB/DGBF/DCB/xx");
  assert.equal(patch.destinataire, lu.destinataire);
  assert.equal(patch.enteteDroite, "REPUBLIQUE DE CÔTE D'IVOIRE\nUnion - Discipline - Travail");
  assert.equal(patch.signature, "LE DIRECTEUR");
  assert.equal(patch.type, "Transmission");
  // Retapés dans « Réglages du modèle » : le destinataire et le type restent tels quels.
  const tape = { ...ancien, destinataire: "Monsieur le Contrôleur Financier\nA B I D J A N", type: "Bordereau d'envoi" };
  const p2 = champsARelire(tape, lu);
  assert.equal("destinataire" in p2, false);
  assert.equal("type" in p2, false);
  assert.equal(p2.objet, "");
  // Déjà relu : plus rien à faire.
  assert.deepEqual(champsARelire({ ...lu, texte }, lu), {});
});

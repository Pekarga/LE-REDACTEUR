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
const { decouperCourrier, analyserSigneDemo } = await import("../lib/demo.ts");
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

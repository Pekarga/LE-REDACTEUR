// Tests de lib/lisibilite.ts : node --test scripts/test-lisibilite.mjs
// Le courrier ci-dessous est fictif (références et montants inventés pour l'essai).
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// lib/lisibilite.ts importe « ./tableaux » sans extension, comme le veut Next.js : on ajoute « .ts » pour Node.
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
const { lisible, noteLisibilite, sansDebris } = await import("../lib/lisibilite.ts");

const COURRIER = `MINISTERE DES FINANCES ET DU BUDGET
__________
DIRECTION GENERALE DU BUDGET ET DES FINANCES
DIRECTION DU CONTROLE BUDGETAIRE
N°____________/MFB/DGBF/DCB/SD-SIB-EPN/SIB/caa
A
Monsieur le Directeur
du Centre Régional des Œuvres Universitaires de DALOA (CROU-D)
D A L O A
Objet : Demande de visa de la décision portant modification budgétaire
Monsieur le Directeur,
Par courrier N°0456/2026/CROU-D/D du 2 octobre 2026, vous avez soumis à mon visa la décision portant modification du budget de l'exercice 2026 de votre établissement.
Après analyse, il ressort que cette modification consiste en un transfert de crédits de quatre millions (4 000 000) FCFA à l'intérieur de la nature de dépense « Biens et Services ».
Au vu de ce qui précède, j'ai l'honneur de vous retourner, revêtue de mon visa, la décision susvisée.
Je vous prie d'agréer, Monsieur le Directeur, l'assurance de ma considération distinguée.`;

// Ce que donne la lecture d'une page passée à l'envers dans le scanner.
const PAGE_A_L_ENVERS = `lo'AnoB-70Bpnq&q3p : jIpW] - GZ ZS OE O 9p 1e3 sa1 ; ap
ss7 IVNOI3IE ANOO SB1 À ® %& = ' euy 23
98 gE <» 4 SESROSPEZ 2e = < oc é2E85 Ta 0e
"s = 5 O NES © = - 3uc£e ”u 2 sy 252 55 ; < se0 _nzo = fc) pes o ce%s 5 D ê3 LÉZ 258 Z2"`;

test("un courrier est lisible", () => {
  assert.ok(noteLisibilite(COURRIER) >= 90, String(noteLisibilite(COURRIER)));
});

test("une page lue à l'envers ne l'est pas", () => {
  assert.equal(lisible(PAGE_A_L_ENVERS), false);
});

test("une couche de texte mal encodée ne l'est pas", () => {
  const decale = COURRIER.replace(/[a-y]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 1));
  const prive = COURRIER.replace(/[a-z]/g, (c) => String.fromCharCode(0xe000 + c.charCodeAt(0)));
  assert.equal(lisible(decale), false);
  assert.equal(lisible(prive), false);
});

test("un tableau de montants reste lisible", () => {
  const tableau = "ETAT D'EXECUTION BUDGETAIRE 2026\nLigne Libellé Dotation Engagé Disponible\n6011 Fournitures 15 000 000 12 500 000 2 500 000\n6052 Carburant 8 000 000 7 250 000 750 000\nTOTAL 23 000 000 19 750 000 3 250 000";
  assert.ok(lisible(tableau));
});

test("les lignes de débris sont retirées, les références et les sigles gardés", () => {
  const lu = `${COURRIER}\nii 3 T\n= © ”u 2 sy ;\n(FNLS)`;
  const propre = sansDebris(lu);
  assert.ok(propre.includes("N°____________/MFB/DGBF/DCB/SD-SIB-EPN/SIB/caa"));
  assert.ok(propre.includes("(FNLS)"));
  assert.ok(propre.includes("__________"));
  assert.ok(propre.includes("D A L O A"));
  assert.ok(propre.includes("\nA\n"));
  assert.ok(!propre.includes("ii 3 T"));
  assert.ok(!propre.includes("”u 2 sy"));
});

// Tests de lib/tableaux.ts : node --test scripts/test-tableaux.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  alignementColonne,
  assembler,
  ecrireTableau,
  estTableau,
  extraireTableaux,
  lireTableau,
  morceaux,
  remettreTableaux,
  tableauVide,
} from "../lib/tableaux.ts";

const TABLEAU = `| Ligne | Libellé | Montant (FCFA) |
|---|---|---:|
| 6221 | Frais de mission | 1 500 000 |
| 6222 | Carburant \\| lubrifiants | 2 000 000 |`;

test("un tableau se lit et se réécrit à l'identique", () => {
  const t = lireTableau(TABLEAU.split("\n"));
  assert.equal(t.entete, true);
  assert.deepEqual(t.lignes[0], ["Ligne", "Libellé", "Montant (FCFA)"]);
  assert.deepEqual(t.lignes[2], ["6222", "Carburant | lubrifiants", "2 000 000"]);
  assert.deepEqual(t.alignements, ["g", "g", "d"]);
  assert.equal(ecrireTableau(t), TABLEAU);
  assert.equal(alignementColonne(t, 0), "d"); // des numéros de ligne
  assert.equal(alignementColonne(t, 1), "g");
});

test("le texte et ses tableaux : morceaux dans l'ordre, rassemblés sans perte", () => {
  const texte = `J'ai l'honneur de vous transmettre la répartition suivante :\n\n${TABLEAU}\n\nVos instructions m'obligeraient.`;
  const ms = morceaux(texte);
  assert.deepEqual(ms.map((m) => m.type), ["texte", "tableau", "texte"]);
  assert.equal(assembler(ms), texte);
  // Deux tableaux séparés par une ligne vide restent deux tableaux.
  const deux = `${TABLEAU}\n\n${TABLEAU}`;
  assert.deepEqual(morceaux(deux).map((m) => m.type), ["tableau", "texte", "tableau"]);
  assert.equal(assembler(morceaux(deux)), deux);
});

test("une ligne isolée entre deux barres, ou des débris de scan, ne sont pas des tableaux", () => {
  assert.equal(lireTableau(["| seule ligne |"]), null);
  assert.equal(estTableau("3897190 | 1559699 | 291878 | 145852"), false);
  assert.equal(estTableau("| a | b |\n| c |"), false);
  assert.equal(estTableau("| a | b |\n| c | d |"), true);
  assert.equal(estTableau(TABLEAU), true);
});

test("les tableaux mis de côté reviennent à leur place", () => {
  const texte = `Premier paragraphe.\n\n${TABLEAU}\n\nDernier paragraphe.`;
  const { texte: sans, tableaux } = extraireTableaux(texte);
  assert.equal(sans, "Premier paragraphe.\n\n[TABLEAU 1]\n\nDernier paragraphe.");
  assert.deepEqual(tableaux, [TABLEAU]);
  assert.equal(remettreTableaux(sans, tableaux), texte);
  assert.equal(remettreTableaux("[TABLEAU 3]", tableaux), "[TABLEAU 3]");
});

test("un tableau vide à remplir", () => {
  const t = ecrireTableau(tableauVide(3, 2));
  assert.equal(t, "|  |  |  |\n|---|---|---|\n|  |  |  |\n|  |  |  |");
  assert.equal(estTableau(t), true);
});

test("rédaction : un renvoi « [TABLEAU n] » devient le tableau de la pièce, à l'identique", async () => {
  const { numeroterTableaux, reprendreTableaux } = await import("../lib/tableaux.ts");
  const { textes, tableaux } = numeroterTableaux([`Courrier reçu.\n\n${TABLEAU}\n\nFin.`]);
  assert.match(textes[0], /\[TABLEAU 1\]\n\| Ligne \| Libellé/);
  const r = reprendreTableaux(["Les crédits sont répartis comme suit :", "[TABLEAU 1]", "Je vous saurais gré de…"], tableaux);
  assert.deepEqual(r.corps, ["Les crédits sont répartis comme suit :", TABLEAU, "Je vous saurais gré de…"]);
  assert.deepEqual(r.remarques, []);
  // Renvoi au milieu d'une phrase : le tableau devient un paragraphe à lui seul.
  assert.deepEqual(reprendreTableaux(["Voici la répartition : [TABLEAU 1] arrêtée ce jour."], tableaux).corps, ["Voici la répartition :", TABLEAU, "arrêtée ce jour."]);
  // Recopié avec une erreur : le tableau de la pièce est remis, et c'est signalé.
  const deforme = TABLEAU.replace("1 500 000", "1 050 000");
  const d = reprendreTableaux([deforme], tableaux);
  assert.deepEqual(d.corps, [TABLEAU]);
  assert.equal(d.remarques.length, 1);
  // Un tableau nouveau est gardé, signalé ; un renvoi inconnu est retiré, signalé.
  const nouveau = "| Pièce | Nombre |\n|---|---|\n| Factures | 3 |";
  const n = reprendreTableaux([nouveau, "[TABLEAU 4]"], tableaux);
  assert.deepEqual(n.corps, [nouveau]);
  assert.equal(n.remarques.length, 2);
});

test("retouche : les tableaux sont protégés, et reviennent même si le modèle les oublie", async () => {
  const { protegerTableaux } = await import("../lib/tableaux.ts");
  const p = protegerTableaux(["Premier paragraphe.", TABLEAU, "Dernier paragraphe."]);
  assert.deepEqual(p.corps, ["Premier paragraphe.", "[TABLEAU 1]", "Dernier paragraphe."]);
  assert.deepEqual(p.restaurer(["Premier paragraphe, plus court.", "[TABLEAU 1]", "Dernier."], "plus court"), ["Premier paragraphe, plus court.", TABLEAU, "Dernier."]);
  assert.deepEqual(p.restaurer(["Premier.", "Dernier."], "plus court"), ["Premier.", TABLEAU, "Dernier."]);
  // La demande parlait du tableau : il peut disparaître.
  assert.deepEqual(p.restaurer(["Premier.", "Dernier."], "retire le tableau"), ["Premier.", "Dernier."]);
});

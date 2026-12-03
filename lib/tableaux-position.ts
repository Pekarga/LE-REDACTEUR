/**
 * Les tableaux d'une page lue mot à mot (OCR d'un scan, texte d'un PDF), retrouvés d'après la position
 * des mots : des lignes dont les mots se rangent dans les mêmes colonnes, séparées par de grands blancs
 * verticaux (les « couloirs »), sont les rangées d'un tableau. Une ligne qui ne remplit que quelques
 * colonnes, sans nombre, est la suite d'une cellule trop longue pour sa largeur (« Frais de / mission »).
 *
 * L'en-tête sur deux colonnes d'un courrier, la signature à droite et l'ampliation à gauche ne sont pas
 * des tableaux : deux colonnes ne suffisent que si l'une est faite de nombres.
 * Sans dépendance : utilisé par la page (OCR), le serveur (PDF) et les tests.
 */
import { celluleNumerique, type Tableau } from "./tableaux";

export type MotPose = { texte: string; x0: number; x1: number; y0: number; y1: number; confiance?: number };
/** Une ligne de la page : ses mots, et les lignes d'origine qu'elle réunit. */
export type LignePosee = { mots: MotPose[]; origines: number[] };
export type TableauTrouve = { lignes: number[]; tableau: Tableau; haut: number; bas: number };

const mediane = (v: number[]) => {
  if (!v.length) return 0;
  const t = [...v].sort((a, b) => a - b);
  return t[Math.floor(t.length / 2)];
};
const milieuY = (m: MotPose) => (m.y0 + m.y1) / 2;

/** Un trait de bordure lu comme un mot (« | », « [ », « — ») : il n'a pas sa place dans une cellule. */
const BORDURE = /^[|[\]{}()!_—–=-]+$/;
const nettoyerMot = (t: string) => t.replace(/^[|[\]{}]+|[|[\]{}]+$/g, "");

/**
 * Les lignes d'une page réunies par hauteur : deux lignes lues séparément (deux colonnes d'un tableau que
 * l'OCR a rangées dans deux blocs) mais à la même hauteur ne font qu'une ligne de la page.
 */
export function lignesDeLaPage(lignes: { mots: MotPose[] }[]): LignePosee[] {
  const posees = lignes
    .map((l, i) => ({ mots: [...l.mots].sort((a, b) => a.x0 - b.x0), origines: [i] }))
    .filter((l) => l.mots.length)
    .sort((a, b) => mediane(a.mots.map(milieuY)) - mediane(b.mots.map(milieuY)));
  const out: LignePosee[] = [];
  for (const l of posees) {
    const prec = out[out.length - 1];
    if (prec) {
      const h = mediane([...prec.mots, ...l.mots].map((m) => m.y1 - m.y0));
      const recouvre = !prec.mots.some((a) => l.mots.some((b) => a.x0 < b.x1 && b.x0 < a.x1));
      if (recouvre && Math.abs(mediane(prec.mots.map(milieuY)) - mediane(l.mots.map(milieuY))) < 0.5 * h) {
        prec.mots = [...prec.mots, ...l.mots].sort((a, b) => a.x0 - b.x0);
        prec.origines.push(...l.origines);
        continue;
      }
    }
    out.push({ mots: l.mots, origines: [...l.origines] });
  }
  return out;
}

type Groupe = { mots: MotPose[]; x0: number; x1: number };

/** Les mots d'une ligne regroupés en cellules : un blanc plus grand que `ecart` sépare deux cellules. */
function cellulesDe(mots: MotPose[], ecart: number): Groupe[] {
  const out: Groupe[] = [];
  for (const m of mots) {
    const g = out[out.length - 1];
    if (g && m.x0 - g.x1 <= ecart) {
      g.mots.push(m);
      g.x1 = Math.max(g.x1, m.x1);
    } else out.push({ mots: [m], x0: m.x0, x1: m.x1 });
  }
  return out;
}

/** Les colonnes : intervalles couverts par les cellules, séparés par des couloirs vides. */
function colonnesDe(rangs: Groupe[][], h: number): [number, number][] {
  const tous = rangs.flat();
  const min = Math.min(...tous.map((g) => g.x0));
  const max = Math.max(...tous.map((g) => g.x1));
  const pas = Math.max(1, Math.round(h / 6));
  const n = Math.ceil((max - min) / pas) + 1;
  const couverture = new Array(n).fill(0);
  for (const g of tous) for (let i = Math.floor((g.x0 - min) / pas); i <= Math.floor((g.x1 - min) / pas); i++) couverture[i]++;
  // Avec beaucoup de rangées, une cellule fusionnée (un intitulé sur deux colonnes) peut couvrir un couloir.
  const tolere = rangs.length >= 5 ? 1 : 0;
  const colonnes: [number, number][] = [];
  let debut = -1;
  let vide = 0;
  for (let i = 0; i < n; i++) {
    if (couverture[i] > tolere) {
      if (debut < 0) debut = i;
      else if (vide * pas >= 0.6 * h) {
        colonnes.push([min + debut * pas, min + (i - vide) * pas]);
        debut = i;
      }
      vide = 0;
    } else if (debut >= 0) vide++;
  }
  if (debut >= 0) colonnes.push([min + debut * pas, min + (n - vide) * pas]);
  return colonnes;
}

const colonneDe = (colonnes: [number, number][], x0: number, x1: number) => {
  const c = (x0 + x1) / 2;
  let meilleur = 0;
  let distance = Infinity;
  colonnes.forEach(([a, b], j) => {
    const d = c < a ? a - c : c > b ? c - b : 0;
    if (d < distance) {
      distance = d;
      meilleur = j;
    }
  });
  return meilleur;
};

/** Une cellule de nombre ou de code (« 6221 », « 12 500 000 », « -2 000 000 ») : elle ouvre une rangée. */
const codeOuNombre = (c: string) => celluleNumerique(c.replace(/^[+-]\s?/, "")) || /^(?=.*\d)[\w./-]{1,12}$/.test(c.trim());

/** « 1500 000 », « 3.500 000 » : un montant aux chiffres groupés, dont un groupe a été mal lu. */
const MONTANT_GROUPE = /^([+-]?)\s?(\d{1,6}(?:[ .]\d{3})+)$/;
/** « 4000000 » : un montant aux chiffres collés (cinq chiffres au moins, sans zéro devant). */
const MONTANT_COLLE = /^([+-]?)\s?([1-9]\d{4,})$/;
/** Un montant collé, signé (« -2000000 ») : une variation, pas un code ni un numéro. */
const MONTANT_COLLE_SIGNE = /^([+-])\s?([1-9]\d{4,})$/;
const grouper = (signe: string, chiffres: string) => signe + chiffres.replace(/\B(?=(\d{3})+(?!\d))/g, " ");

/**
 * Les montants lus avec leurs chiffres mal groupés (« 1500 000 », « 4000000 ») sont regroupés par trois,
 * comme sur le papier. Un nombre collé n'est regroupé que dans une colonne de montants groupés, ou s'il
 * est signé (« -2000000 ») dans un tableau de montants groupés ; un code (« 622100 ») ou un numéro de
 * téléphone (« 27 20 21 22 23 ») n'est pas touché.
 */
function regrouperMontants(rangees: string[][]): void {
  const n = Math.max(0, ...rangees.map((r) => r.length));
  const groupesTableau = rangees.some((r) => r.some((c) => MONTANT_GROUPE.test(c ?? "")));
  for (let j = 0; j < n; j++) {
    const groupesColonne = rangees.some((r) => MONTANT_GROUPE.test(r[j] ?? ""));
    for (const r of rangees) {
      const c = r[j] ?? "";
      const g = c.match(MONTANT_GROUPE);
      if (g) r[j] = grouper(g[1], g[2].replace(/[ .]/g, ""));
      else if (groupesTableau) {
        const m = c.match(groupesColonne ? MONTANT_COLLE : MONTANT_COLLE_SIGNE);
        if (m) r[j] = grouper(m[1], m[2]);
      }
    }
  }
}

/** « Objet : », même mal lu. */
const OBJET = /^[O0][bh][jiïl1]e[tf]\s*:/i;
/** La formule de politesse : le tableau d'un courrier vient avant. */
const POLITESSE = /\b(je vous prie d|veuillez (?:agr[ée]er|recevoir)|l'assurance de ma|l'expression de m|mes salutations|considération distinguée|haute considération)/i;

/** Les lignes de la page où chercher un tableau : après l'objet, avant la formule de politesse. */
export function zoneDuCorps(lignes: LignePosee[]): [number, number] {
  const texte = (l: LignePosee) => l.mots.map((m) => m.texte).join(" ");
  const objet = lignes.findIndex((l) => OBJET.test(texte(l).trim()));
  const debut = objet + 1;
  const politesse = lignes.findIndex((l, i) => i >= debut && POLITESSE.test(texte(l)));
  return [debut, politesse >= 0 ? politesse : lignes.length];
}

/**
 * Les tableaux de la page. `lignes` : les lignes de la page de haut en bas (lignesDeLaPage) ; `h` : la
 * hauteur des lettres ; `debut`, `fin` : les lignes où chercher (après l'objet, avant la politesse) ;
 * `grille` : la page a des filets de tableau. Sans filets, seul un tableau de nombres est reconnu : trois
 * signataires côte à côte ne sont pas un tableau.
 */
export function trouverTableaux(lignes: LignePosee[], h: number, debut = 0, fin = lignes.length, grille = true): TableauTrouve[] {
  const ecart = 1.5 * h;
  const mots = lignes.map((l) =>
    l.mots
      // Un mot très peu sûr n'est gardé que s'il a quatre lettres ou chiffres au moins (le reste d'un filet
      // se lit en signes courts).
      .filter((m) => ((m.confiance ?? 100) >= 20 || (m.texte.match(/[\p{L}\d]/gu)?.length ?? 0) >= 4) && !BORDURE.test(m.texte.trim()))
      .map((m) => ({ ...m, texte: nettoyerMot(m.texte) }))
      .filter((m) => m.texte),
  );
  const cellules = mots.map((ms) => cellulesDe(ms, ecart));
  const largeurPage = Math.max(1, ...mots.flat().map((m) => m.x1)) - Math.min(...mots.flat().map((m) => m.x0));
  const multi = (i: number) => cellules[i].length >= 2;
  const trouves: TableauTrouve[] = [];

  for (let i = debut; i < fin; ) {
    if (!multi(i)) {
      i++;
      continue;
    }
    // Les lignes du tableau : des lignes à plusieurs cellules, et entre elles au plus quatre lignes courtes
    // (la suite d'une cellule).
    const groupe = [i];
    let j = i + 1;
    while (j < fin) {
      let k = j;
      while (k < fin && k - j < 4 && !multi(k) && mots[k].length && cellules[k][0].x1 - cellules[k][0].x0 < 0.45 * largeurPage) k++;
      if (k < fin && multi(k) && mediane(mots[k].map(milieuY)) - mediane(mots[groupe[groupe.length - 1]].map(milieuY)) < 8 * h) {
        for (let x = j; x <= k; x++) groupe.push(x);
        j = k + 1;
      } else {
        // Les lignes courtes qui suivent la dernière rangée en sont peut-être la suite.
        let x = j;
        while (x < k && x - j < 4) groupe.push(x++);
        break;
      }
    }
    const rangsMulti = groupe.filter(multi).map((x) => cellules[x]);
    if (rangsMulti.length < 2) {
      i++;
      continue;
    }
    const colonnes = colonnesDe(rangsMulti, h);
    if (colonnes.length < 2) {
      i++;
      continue;
    }
    // Une ligne qui enjambe un couloir (un paragraphe) n'est pas dans le tableau : le tableau s'arrête avant.
    const enjambe = (x: number) => cellules[x].some((g) => colonnes.filter(([a, b]) => g.x0 < b && g.x1 > a).length >= 2);
    let dernier = groupe.length;
    for (let k = 0; k < groupe.length; k++) {
      if (enjambe(groupe[k])) {
        dernier = k;
        break;
      }
    }
    // Les lignes courtes laissées en fin de groupe ne sont gardées que si elles tombent dans une colonne.
    let membres = groupe.slice(0, dernier);
    while (membres.length && !multi(membres[membres.length - 1]) && membres.length > 1) {
      const x = membres[membres.length - 1];
      const prec = mediane(mots[membres[membres.length - 2]].map(milieuY));
      if (mediane(mots[x].map(milieuY)) - prec > 2.2 * h) membres = membres.slice(0, -1);
      else break;
    }
    if (membres.filter(multi).length < 2) {
      i = Math.max(i + 1, groupe[0] + 1);
      continue;
    }

    // Rangées : une ligne qui ne remplit, sans nombre, que des colonnes où la rangée a déjà du texte, et
    // moins de colonnes que sa première ligne, en est la suite.
    const rangees: string[][] = [];
    let remplies = 0;
    for (const x of membres) {
      const parColonne: string[] = Array(colonnes.length).fill("");
      for (const g of cellules[x]) {
        // Une cellule va tout entière dans sa colonne, même si son dernier mot déborde sur le couloir.
        const c = colonneDe(colonnes, g.x0, g.x1);
        const texte = g.mots.map((m) => m.texte).join(" ");
        parColonne[c] = parColonne[c] ? `${parColonne[c]} ${texte}` : texte;
      }
      const pleines = parColonne.map((c, j) => (c ? j : -1)).filter((j) => j >= 0);
      const prec = rangees[rangees.length - 1];
      // Une cellule seule, sans nombre, sous une rangée qui commence par un numéro ou un code, et qui laisse
      // vide la première colonne, est aussi une suite (le début de la cellule a pu être mal lu).
      const seuleSousUneRangee = (j: number) =>
        pleines.length === 1 && j > 0 && !!prec[0] && codeOuNombre(prec[0]) && prec.some((c, k) => k > 0 && celluleNumerique(c));
      const suite =
        prec &&
        pleines.length < remplies &&
        pleines.every((j) => (prec[j] || seuleSousUneRangee(j)) && !codeOuNombre(parColonne[j]) && !celluleNumerique(prec[j]));
      if (suite) pleines.forEach((j) => (prec[j] = prec[j] ? `${prec[j]} ${parColonne[j]}` : parColonne[j]));
      else {
        rangees.push(parColonne);
        remplies = pleines.length;
      }
    }

    // Un vrai tableau : deux rangées au moins ; avec deux colonnes seulement, l'une est faite de nombres.
    const corps = rangees.slice(1);
    const numerique = colonnes.some((_, j) => {
      const v = corps.map((r) => r[j]).filter(Boolean);
      return v.length >= 2 && v.filter((c) => codeOuNombre(c)).length * 2 >= v.length;
    });
    const remplissage = rangees.flat().filter(Boolean).length / (rangees.length * colonnes.length);
    const valable =
      rangees.length >= 2 &&
      remplissage >= 0.4 &&
      (numerique || grille) &&
      (colonnes.length >= 3 ? rangees.filter((r) => r.filter(Boolean).length >= 3).length >= 2 : numerique && rangees.length >= 3);
    if (valable) {
      regrouperMontants(rangees);
      const entete = rangees[0].every((c) => !c || !codeOuNombre(c)) && numerique;
      const tous = membres.flatMap((x) => mots[x]);
      trouves.push({
        lignes: membres,
        tableau: { lignes: rangees, entete, alignements: Array(colonnes.length).fill("g") },
        haut: Math.min(...tous.map((m) => m.y0)),
        bas: Math.max(...tous.map((m) => m.y1)),
      });
      i = membres[membres.length - 1] + 1;
    } else i++;
  }
  return trouves;
}

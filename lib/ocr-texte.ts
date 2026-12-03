/**
 * Remise en forme du texte lu par l'OCR, à partir de la position et de la sûreté de chaque mot :
 * - les signes parasites sont retirés : bande imprimée du papier officiel le long de la marge, points d'une
 *   photocopie, armoiries, traits, restes de cachets ;
 * - les deux colonnes de l'en-tête (timbre à gauche ; République, ville, date et destinataire à droite) ne
 *   sont plus mélangées ligne à ligne : la colonne de gauche vient d'abord, puis celle de droite, comme
 *   dans un courrier Word ;
 * - les paragraphes sont séparés par une ligne vide, d'après l'espace entre les lignes ;
 * - un tableau (des lignes dont les mots se rangent en colonnes) est écrit en lignes « | cellule | ».
 * Sans dépendance : utilisé par la page (components/ocr.ts) et par les tests.
 */
import { ecrireTableau } from "./tableaux";
import { lignesDeLaPage, trouverTableaux, zoneDuCorps } from "./tableaux-position";

export type Boite = { x0: number; y0: number; x1: number; y1: number };
export type MotLu = { texte: string; confiance: number; boite: Boite };
export type LigneLue = { mots: MotLu[]; paragraphe: number };

type Segment = { mots: MotLu[]; boite: Boite; haut: number; bas: number; ancre: number; ligne: number; texte: string; tableau?: boolean };
type Colonne = "g" | "d" | "p";

/** « Objet : », même mal lu (« Obiet », « 0bjet »). */
const OBJET = /^[O0][bh][jiïl1]e[tf]\s*:/i;
/** La formule d'appel : « Monsieur le Directeur, ». */
const APPEL = /^(Madame|Monsieur|Mesdames|Messieurs)\b[^.]{0,60},$/;

/** Ponctuation qui peut se trouver seule entre deux espaces dans un courrier. */
const PONCTUATION_SEULE = /^(?:[«»:;!?%()/–—-]|[-_—–=.]{3,}|\.{2,}|…)$/u;

function mediane(v: number[]): number {
  if (!v.length) return 0;
  const t = [...v].sort((a, b) => a - b);
  return t[Math.floor(t.length / 2)];
}

function quantile(v: number[], q: number): number {
  if (!v.length) return 0;
  const t = [...v].sort((a, b) => a - b);
  return t[Math.min(t.length - 1, Math.max(0, Math.round(q * (t.length - 1))))];
}

const signes = (m: MotLu) => m.texte.match(/[\p{L}\d]/gu)?.length ?? 0;
/** Un mot sûr : trois lettres ou chiffres au moins, bien reconnus. */
const bon = (m: MotLu) => m.confiance >= 70 && signes(m) >= 3;
/** Un mot sans lettre ni chiffre (« = », « $ », « | ») qui n'est pas une ponctuation d'usage. */
const signeParasite = (m: MotLu) => signes(m) === 0 && !PONCTUATION_SEULE.test(m.texte);
/** Un petit mot peu sûr : une lettre ou deux, ou un mot que l'OCR lui-même trouve douteux. */
const petitDouteux = (m: MotLu) => signes(m) <= 2 || m.confiance < 60;

function segment(mots: MotLu[], ligne: number): Segment {
  return {
    mots,
    ligne,
    boite: {
      x0: Math.min(...mots.map((m) => m.boite.x0)),
      y0: Math.min(...mots.map((m) => m.boite.y0)),
      x1: Math.max(...mots.map((m) => m.boite.x1)),
      y1: Math.max(...mots.map((m) => m.boite.y1)),
    },
    // Le milieu des mots, plutôt que leurs extrêmes : une ligne un peu penchée garde sa hauteur.
    haut: mediane(mots.map((m) => m.boite.y0)),
    bas: mediane(mots.map((m) => m.boite.y1)),
    // Le bas des premiers mots : deux lignes qui commencent à la même marge se comparent sans que la
    // pente du scan ne fausse l'interligne.
    ancre: mediane(
      (mots.filter((m) => signes(m) >= 2).slice(0, 3).length ? mots.filter((m) => signes(m) >= 2).slice(0, 3) : mots.slice(0, 1)).map(
        (m) => m.boite.y1,
      ),
    ),
    texte: mots.map((m) => m.texte).join(" "),
  };
}

/**
 * Mots des en-têtes administratifs, sans accents. Sert à séparer les mots en capitales que l'OCR colle
 * entre eux (« DESFINANCES ETDUBUDGET » → « DES FINANCES ET DU BUDGET ») : un mot collé n'est coupé que
 * s'il se décompose entièrement en mots de cette liste.
 */
const MOTS_ENTETE = new Set(
  `D' L' AU AUX DE DES DU EN ET LA LE LES SUR POUR PAR CHEZ AUPRES SOUS
  MINISTERE MINISTRE MINISTRES PREMIER PRESIDENCE PRESIDENT REPUBLIQUE COTE IVOIRE UNION DISCIPLINE TRAVAIL
  ECONOMIE FINANCES FINANCE BUDGET PORTEFEUILLE ETAT PLAN DEVELOPPEMENT TRESOR PUBLIC PUBLIQUE PUBLICS
  PUBLIQUES COMPTABILITE DIRECTION DIRECTIONS DIRECTEUR DIRECTRICE GENERALE GENERAL GENERAUX GENERALES
  CENTRALE CENTRAL REGIONALE REGIONAL DEPARTEMENTALE CONTROLE CONTROLEUR CONTROLEURS BUDGETAIRE BUDGETAIRES
  FINANCIER FINANCIERE FINANCIERS FINANCIERES FINANCEMENT AFFAIRES ADMINISTRATIVES ADMINISTRATIF ADMINISTRATION
  RESSOURCES HUMAINES MOYENS MARCHES SERVICE SERVICES SOUS-DIRECTION CABINET SECRETARIAT SECRETAIRE CHARGE
  CHARGEE MISSION MISSIONS ORDRE NOTE DECISION ARRETE ATTESTATION CERTIFICAT AUTORISATION CIRCULAIRE
  COMMUNIQUE CONVOCATION BORDEREAU ENVOI TRANSMISSION CHEF CELLULE BUREAU AGENCE OFFICE FONDS CAISSE
  NATIONALE NATIONAL INSPECTION INSPECTEUR VERIFICATION AUDIT DEPENSES DEPENSE RECETTES SOLDE PERSONNEL
  ETUDES PREVISIONS PROGRAMMATION PROGRAMME PROGRAMMES SUIVI EVALUATION SYNTHESE COORDINATION
  ETABLISSEMENTS ETABLISSEMENT EPN COLLECTIVITES TERRITORIALES DECENTRALISEES SECTEUR PARAPUBLIC
  INFORMATIQUE SYSTEMES INFORMATION ARCHIVES DOCUMENTATION JURIDIQUES CONTENTIEUX COURRIER COURRIERS
  ABIDJAN PLATEAU YAMOUSSOUKRO`.split(/\s+/),
);

/** Lettres sans accents, même longueur (« MINISTÈRE » → « MINISTERE »). */
const sansAccents = (t: string) => [...t].map((c) => c.normalize("NFD")[0]).join("");

/** Coupe un mot en capitales collé, s'il se décompose entièrement en mots d'en-tête ; sinon le rend tel quel. */
function decoller(mot: string): string {
  const cle = sansAccents(mot).replace(/’/g, "'");
  if (cle.length < 6 || MOTS_ENTETE.has(cle)) return mot;
  // Découpe en un minimum de mots connus (programmation dynamique).
  const n = cle.length;
  const meilleur: number[] = new Array(n + 1).fill(Infinity);
  const coupe: number[] = new Array(n + 1).fill(-1);
  meilleur[0] = 0;
  for (let i = 1; i <= n; i++) {
    for (let j = Math.max(0, i - 20); j < i; j++) {
      if (meilleur[j] + 1 < meilleur[i] && MOTS_ENTETE.has(cle.slice(j, i))) {
        meilleur[i] = meilleur[j] + 1;
        coupe[i] = j;
      }
    }
  }
  if (!Number.isFinite(meilleur[n]) || meilleur[n] < 2) return mot;
  const morceaux: string[] = [];
  for (let i = n; i > 0; i = coupe[i]) morceaux.unshift(mot.slice(coupe[i], i));
  // Pas d'espace après une apostrophe : « COTE D'IVOIRE ».
  return morceaux.reduce((t, m) => (t === "" ? m : /['’]$/.test(t) ? t + m : `${t} ${m}`), "");
}

/**
 * Sépare les mots collés d'une ligne en capitales (en-tête, titre) : « MINISTEREDEL'ECONOMIE » →
 * « MINISTERE DE L'ECONOMIE ». Une ligne en minuscules n'est pas touchée.
 */
export function separerMotsColles(ligne: string): string {
  const lettres = ligne.match(/\p{L}/gu) ?? [];
  if (lettres.length < 6 || lettres.filter((c) => c !== c.toUpperCase()).length > 0.25 * lettres.length) return ligne;
  return ligne.replace(/[\p{Lu}'’]{6,}/gu, (m) => (/^\p{Lu}/u.test(m) ? decoller(m) : m));
}

/** Corrections d'usage sur une ligne lue. */
function corriger(ligne: string): string {
  return separerMotsColles(
    ligne
      // « N°_____/MFB/DGBF » : la barre après les blancs à remplir est souvent lue « I ».
      .replace(/(_{2,}|°)\s*I(?=[A-Z]{2,}\/)/g, "$1/")
      // « Obiet : », « 0bjet : ».
      .replace(OBJET, "Objet :")
      // « Abidjan,le » : l'espace après la virgule.
      .replace(/(\p{L}),(le)\b/gu, "$1, $2")
      // « 9” étage » : le « e » en exposant est souvent lu comme un guillemet.
      .replace(/(\d)\s?[”“"'’](?=\s*étage)/gu, "$1e"),
  );
}

/**
 * Le texte d'une page, remis en forme. largeur, hauteur : taille de l'image lue, en pixels ; grille : la
 * page avait des filets de tableau (effacés avant la lecture). Sans filets, seul un tableau de nombres est
 * reconnu.
 */
export function texteMisEnPage(lignes: LigneLue[], largeur: number, hauteur = 0, grille = false): string {
  const toutes = lignes.map((l) => ({ ...l, mots: l.mots.filter((m) => m.texte.trim()) })).filter((l) => l.mots.length);
  const bons = toutes.flatMap((l) => l.mots.filter(bon));
  if (!bons.length) return toutes.map((l) => l.mots.map((m) => m.texte).join(" ")).join("\n");

  // Hauteur des caractères et marges du texte, tirées des mots sûrs.
  const h = mediane(bons.map((m) => m.boite.y1 - m.boite.y0)) || 20;
  const debuts = toutes.map((l) => l.mots.find(bon)?.boite.x0).filter((x): x is number => x !== undefined);
  const fins = toutes.map((l) => [...l.mots].reverse().find(bon)?.boite.x1).filter((x): x is number => x !== undefined);
  const gauche = quantile(debuts, 0.05);
  const droite = quantile(fins, 0.95);
  const milieu = (gauche + droite) / 2;
  const marge = 0.04 * (droite - gauche);
  const ecart = Math.max(2.2 * h, 0.035 * largeur);

  // 1. Mots parasites : signes isolés, et petits mots douteux dans les marges, hors de la colonne de texte.
  const nettoyees = toutes.map((l) =>
    l.mots
      .filter((m) => {
        if (signeParasite(m) && m.confiance < 90) return false;
        const horsColonne = m.boite.x1 < gauche - 0.4 * h || m.boite.x0 > droite + 0.4 * h;
        return !(horsColonne && petitDouteux(m));
      })
      .sort((a, b) => a.boite.x0 - b.boite.x0),
  );

  // 1 bis. Tableaux, entre l'objet et la formule de politesse : leurs lignes sont écrites à part.
  const segments: Segment[] = [];
  const dansTableau = new Set<number>();
  try {
    const posees = lignesDeLaPage(
      nettoyees.map((ms) => ({ mots: ms.map((m) => ({ texte: m.texte, confiance: m.confiance, ...m.boite })) })),
    );
    const [debut, fin] = zoneDuCorps(posees);
    for (const t of trouverTableaux(posees, h, debut, fin, grille)) {
      const origines = t.lignes.flatMap((i) => posees[i].origines);
      const mots = origines.flatMap((n) => nettoyees[n]);
      if (!mots.length) continue;
      origines.forEach((n) => dansTableau.add(n));
      const s = segment(mots, origines[0]);
      s.haut = t.haut;
      s.bas = t.bas;
      s.ancre = t.bas;
      s.tableau = true;
      s.texte = ecrireTableau({ ...t.tableau, lignes: t.tableau.lignes.map((r) => r.map((c) => (c ? corriger(c) : c))) });
      segments.push(s);
    }
  } catch {
    dansTableau.clear();
    segments.length = 0;
  }

  // 2. Segments : une ligne est coupée là où un grand blanc sépare deux colonnes. Les morceaux restés du
  //    même côté de la page (« N° » … « /MFB/DGBF », séparés par un numéro tamponné) restent ensemble.
  for (const [n, mots] of nettoyees.entries()) {
    if (dansTableau.has(n)) continue;
    const decoupe: MotLu[][] = [];
    for (const m of mots) {
      const dernier = decoupe[decoupe.length - 1];
      const prec = dernier?.[dernier.length - 1];
      if (prec && m.boite.x0 - prec.boite.x1 <= ecart) dernier.push(m);
      else decoupe.push([m]);
    }
    // Un morceau sans aucun mot sûr ni long mot (une référence « ___/MFB/DGBF/DCB » est souvent peu sûre),
    // et peu sûr dans l'ensemble, n'est que du bruit : armoiries, trait, reste de cachet.
    const bruit = (g: MotLu[]) =>
      !g.some((m) => bon(m) || (signes(m) >= 6 && m.confiance >= 40)) &&
      g.reduce((s, m) => s + m.confiance, 0) / g.length < 60;
    const morceaux = decoupe.filter((g) => !bruit(g));
    const cote = (ms: MotLu[]) => {
      const x0 = ms[0].boite.x0;
      const x1 = ms[ms.length - 1].boite.x1;
      return x1 <= milieu + marge ? "g" : x0 >= milieu - marge ? "d" : "p";
    };
    const groupes: MotLu[][] = [];
    for (const ms of morceaux) {
      const prec = groupes[groupes.length - 1];
      if (prec && cote(prec) === cote(ms) && cote(ms) !== "p") prec.push(...ms);
      else groupes.push(ms);
    }
    for (const g of groupes) {
      // Bouts de mots douteux aux extrémités (reste d'un trait, d'un cachet ou des armoiries).
      while (g.length > 1 && g[0].confiance < 35 && signes(g[0]) <= 3) g.shift();
      while (g.length > 1 && g[g.length - 1].confiance < 35 && signes(g[g.length - 1]) <= 3) g.pop();
      if (!bruit(g)) segments.push(segment(g, n));
    }
  }

  // 3. Colonnes : un segment qui passe le milieu de la page est en pleine largeur ; les autres sont à
  //    gauche ou à droite. L'en-tête (jusqu'à la première ligne pleine, souvent l'objet) est rendu colonne
  //    par colonne ; ensuite, une ligne courte à gauche n'est que la fin d'un paragraphe.
  // L'objet et la formule d'appel suivent toujours l'en-tête : ils ferment ses deux colonnes.
  const pleine = (s: Segment) =>
    !!s.tableau ||
    OBJET.test(s.texte) ||
    APPEL.test(s.texte) ||
    (s.boite.x0 < milieu - marge && s.boite.x1 > milieu + marge);
  const aDroite = (s: Segment) => s.boite.x0 >= milieu - marge && !pleine(s);
  segments.sort((a, b) => a.haut - b.haut || a.boite.x0 - b.boite.x0);

  const sortie: { s: Segment; colonne: Colonne }[] = [];
  let zone: Segment[] = [];
  let corpsCommence = false;
  const vider = () => {
    if (!zone.length) return;
    if (!corpsCommence) {
      for (const s of zone.filter((x) => !aDroite(x))) sortie.push({ s, colonne: "g" });
      for (const s of zone.filter(aDroite)) sortie.push({ s, colonne: "d" });
    } else {
      // Bas de page : de haut en bas ; sur une même hauteur, la signature (à droite) avant l'ampliation.
      const rangs = [...zone].sort((a, b) => {
        const memeRang = a.haut < b.bas && b.haut < a.bas;
        if (memeRang) return (aDroite(a) ? 0 : 1) - (aDroite(b) ? 0 : 1);
        return a.haut - b.haut;
      });
      for (const s of rangs) sortie.push({ s, colonne: aDroite(s) ? "d" : "p" });
    }
    zone = [];
  };
  for (const s of segments) {
    if (pleine(s)) {
      vider();
      corpsCommence = true;
      sortie.push({ s, colonne: "p" });
    } else zone.push(s);
  }
  vider();

  // 4. Texte : une ligne vide entre deux colonnes, et là où l'espace entre deux lignes est plus grand que
  //    l'interligne courant (changement de paragraphe). Le pied de page, en bas de la page et loin du
  //    reste, est précédé d'un trait, comme sur le papier.
  const pas: number[] = [];
  for (let i = 1; i < sortie.length; i++) {
    const d = sortie[i].s.ancre - sortie[i - 1].s.ancre;
    if (sortie[i].s.tableau || sortie[i - 1].s.tableau) continue;
    if (sortie[i].colonne === sortie[i - 1].colonne && d > 0.5 * h && d < 3 * h) pas.push(d);
  }
  const interligne = mediane(pas) || 1.5 * h;
  const texte: string[] = [];
  let pied = false;
  for (const [i, { s, colonne }] of sortie.entries()) {
    const prec = sortie[i - 1];
    // Un tableau, seul entre deux lignes vides.
    if (s.tableau) {
      texte.push("", s.texte, "");
      continue;
    }
    if (prec?.s.tableau) texte.push("");
    else if (prec) {
      const d = s.ancre - prec.s.ancre;
      if (!pied && hauteur && corpsCommence && s.haut > 0.88 * hauteur && s.haut - prec.s.bas > 2.5 * interligne) {
        pied = true;
        texte.push("", "__________");
      } else if (prec.colonne !== colonne || d > 1.25 * interligne || d < -h) texte.push("");
    }
    texte.push(corriger(s.texte));
  }
  return texte
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

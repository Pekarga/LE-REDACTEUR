/**
 * Lecture et rédaction sur l'ordinateur, sans Internet : Le rédacteur lit les courriers avec des règles simples
 * et assemble les réponses à partir de formules administratives d'usage.
 * Le résultat est à relire de près.
 */
import { paragrapheParasite } from "./lisibilite";
import { separerMotsColles } from "./ocr-texte";
import { contientTableau, ecrireTableau, morceaux, sansTableaux } from "./tableaux";
import { FORMULE_NOTE, adapterPolitesse, appelDepuisDestinataire, politesseDefaut, villeEspacee } from "./style";
import type { Analyse, Genre, GenreModele, Redaction, Ton } from "./types";

const MOIS_RE = "janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre";
const DATE_RE = new RegExp(`\\b(\\d{1,2}(?:er)?)\\s+(${MOIS_RE})\\s+(\\d{4})\\b`, "i");
/** « Abidjan, le », « Abidjan le 3 mars 2026 », « Lyon, le 1er juin 2026 », « Abidjan, ». */
const DATE_LINE_RE = new RegExp(
  `^([\\p{L}][\\p{L}\\-' ]{1,40}?)\\s*(?:,\\s*le|\\s+le|,)(\\s+\\d{1,2}(?:er)?\\s+(?:${MOIS_RE})\\s+\\d{4})?\\s*\\.?$`,
  "iu",
);
const REF_RE = /^(N°|N\s*\/\s*R[ée]f|V\s*\/\s*R[ée]f|R[ée]f(?:[ée]rence)?s?\s*[.:]|affaire suivie|dossier suivi|suivi par|t[ée]l[ée]?phone|t[ée]l\.|courriel|m[ée]l\s*:|e-?mail|fax)/i;
const CODE_RE = /[A-Z]{2,}\s*\/\s*[A-Z0-9-]{2,}\s*\//;
const APPEL_RE = /^(Madame|Monsieur|Mesdames|Messieurs|Ma[îi]tre|Docteur|Cher|Ch[èe]re)\b[^.\n]{0,60},$/;
const POLITESSE_RE = /(je vous prie d['’]agr[ée]er|veuillez agr[ée]er|je vous prie de (?:bien vouloir )?(?:croire|recevoir)|recevez|je vous prie d['’]accepter|veuillez (?:croire|recevoir)|vos instructions m['’]obligeraient)/i;
const CIVILITE_RE = /^(Madame|Monsieur|Mme|M\.|Mlle|Ma[îi]tre|Docteur|Mesdames|Messieurs)\s+\S/;
const REPUBLIQUE_RE = /^R[ÉE]PUBLIQUE\b/i;
const DEVISE_RE = /(union|discipline|travail|fraternit|libert|[ée]galit|unit[ée]|progr[èe]s|justice|paix)/i;
const SEPARATEUR_RE = /^[-_—–=*.\s]{3,}$/;
// « Ampliation », même mal lu (« Amoliation », « Amplation »).
const AMPLIATION_RE = /^(a(?:m|rn)[a-z]{1,2}iations?|amplations?|copies?(?:\s+[àa])?|destinataires? en copie)\s*:?\s*(.*)$/i;
/** « DESTINATAIRE : Monsieur le Président… » (bordereau d'envoi, soit-transmis). */
const DESTINATAIRE_RE = /^DESTINATAIRES?\s*:\s*(.*)$/i;
/** « Adressé à : Monsieur le Contrôleur Financier… » (bordereau de transmission). */
const ADRESSE_A_RE = /^Adress[ée]e?s?\s+[àa]\s*:?\s*(.*)$/i;
/** Le titre d'un bordereau : « BORDEREAU DE TRANSMISSION DE PIECES ET DOCUMENTS », « SOIT-TRANSMIS ». */
const TITRE_BORDEREAU_RE = /^(BORDEREAU|SOIT[- ]TRANSMIS)\b/i;
/** Le premier visa d'un acte : « Vu la Constitution », lu parfois « Mu - la Constitution ». */
const VISA_CONSTITUTION_RE = /^[VMN]u\s*[-–:]?\s*la\s+Constitution\b/i;
/** Pied de page : adresse, boîte postale, téléphone, courriel de la direction. */
const PIED_RE = /(Cit[ée]\s+Financi[èe]re|\bB\.?\s?P\.?\s?V?\s?\d{1,4}\b|\bT[ée]l\s*[.:]|\bFax\s*[.:]|\bE-?mail\s*:|\bCourriel\s*:|www\.|@[\w-]+\.\s?[a-z]{2,})/i;
/** Le lieu dans le pied de page, sur sa propre ligne : « Abidjan-Plateau », « Immeuble … - 19ème étage ». */
const PIED_LIEU_RE = /^(Abidjan\s?[-–]\s?Plateau|Plateau\b|Immeuble\s|Tour\s+\p{Lu}\b|Cocody\b|Treichville\b|Marcory\b|Adjam[ée]\b)/u;
/** Mention des pièces jointes : « PJ. Programme de la mission », « P.J : 2 », « Pièces-jointes : ». */
const PJ_RE = /^(?:p\.?\s?j\b\.?|pi[èe]ces?[\s-]+jointes?\b)\s*[:.]?\s*(.*)$/i;
// La devise nationale, en tête de chaque page officielle (« Union - Discipline - Travail »).
const DEVISE_IVOIRIENNE_RE = /^UNION\s*[-–—]\s*DISCIPLINE\b/i;
// La ligne qui clôt un bordereau ou un soit-transmis.
const OBSERVATIONS_RE = /^OBSERVATIONS?\s*:/i;
/** Le haut d'une nouvelle page officielle : devise, « REPUBLIQUE DE COTE D'IVOIRE », « MINISTERE DES … » en capitales. */
function enteteDePage(l: string): boolean {
  return (
    l.length < 90 &&
    (DEVISE_IVOIRIENNE_RE.test(l) || (l === l.toUpperCase() && /^(R[ÉE]PUBLIQUE\s+DE\s+C[ÔO]TE|MINIST[ÈE]RE\s+(DE|DU|DES)\b)/.test(l)))
  );
}
// Le tiret ou le numéro d'un élément de liste (« - », « • », « 1. », « 2) »).
const PUCE_RE = /^(?:[-•–*]|\d{1,2}\s?[.)-])\s*(?=\S)/;
/** Libellé en capitales d'un formulaire : « OBSERVATIONS : », « NOMBRE DE PIECES : ». */
const LIBELLE_CAPITALES_RE = /^\p{Lu}{3,}[\p{Lu}\s'’]*\s?:/u;
/** Villes reconnues dans le pied de page, quand le courrier n'a pas de ligne « Abidjan, le ». */
const VILLES_RE =
  /\b(Abidjan|Yamoussoukro|Bouak[ée]|Korhogo|Daloa|San[- ]P[ée]dro|Gagnoa|Abengourou|Odienn[ée]|S[ée]gu[ée]la|Bondoukou|Divo|Soubr[ée]|Agboville|Dabou|Grand[- ]Bassam|Bingerville|Dimbokro|Katiola|Ferkess[ée]dougou|Boundiali|Guiglo|Aboisso|Adzop[ée])\b/i;

/** Un bloc qui contient l'adresse du pied de page (« Plateau - Cité Financière… », « BP V 20 Abidjan - Tél… »). */
export function contientPiedDePage(bloc: string): boolean {
  return bloc.split("\n").some((l) => PIED_RE.test(l));
}

/** Une ligne du pied de page : l'adresse (« Tél : … », « BP V 57 … »), ou le lieu juste à côté d'elle. */
function estPied(trimmed: string[], k: number): boolean {
  const l = trimmed[k];
  if (!l) return false;
  if (PIED_RE.test(l)) return true;
  if (l.length > 90 || !PIED_LIEU_RE.test(l)) return false;
  const voisin = (pas: number) => {
    let j = k + pas;
    while (j >= 0 && j < trimmed.length && !trimmed[j]) j += pas;
    return trimmed[j] ?? "";
  };
  return PIED_RE.test(voisin(1)) || PIED_RE.test(voisin(-1));
}

/** Une ligne qui peut appartenir à la signature tapée : courte, sans « : » final, ni mention de pièce jointe,
 *  ni élément de liste, ni débris du scan (« P.O. », « P.I. » restent). */
function ligneSignature(l: string): boolean {
  return (
    l.length <= 60 &&
    !/:$/.test(l) &&
    !PJ_RE.test(l) &&
    !PUCE_RE.test(l) &&
    !PIED_RE.test(l) &&
    (/^P\s?[./]\s?[OI]\.?$/i.test(l) || !paragrapheParasite(l))
  );
}

type FinDeCourrier = { signature: string; ampliation: string; pied: string };

/**
 * La fin d'un modèle lue par une version précédente : pied de page suivi des débris du scan ou d'une page
 * annexée, « lateau » rogné, mention « PJ. … » ou annexe prise pour la signature. Rend les champs à remplacer
 * par la lecture actuelle `lu`. Seules les lignes venues du scan sont en cause : un champ où l'on a tapé
 * autre chose n'est pas touché.
 */
export function finAcorriger(m: FinDeCourrier & { texte: string }, lu: FinDeCourrier): Partial<FinDeCourrier> {
  const lignes = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);
  const duScan = (l: string) => m.texte.includes(l);
  const patch: Partial<FinDeCourrier> = {};

  const piedLu = lignes(m.pied);
  const piedNouveau = lignes(lu.pied);
  const enTrop = piedLu.filter((l) => !piedNouveau.includes(lignePied(l)));
  const rogne = piedLu.some((l) => lignePied(l) !== l);
  if (
    (enTrop.length || rogne) &&
    piedLu.some((l) => piedNouveau.includes(lignePied(l))) &&
    enTrop.every((l) => duScan(l) && !PIED_RE.test(l))
  )
    patch.pied = lu.pied;

  if (lignes(m.signature).some((l) => !ligneSignature(l) && duScan(l)) && m.signature.trim() !== lu.signature.trim()) {
    patch.signature = lu.signature;
    if (!m.ampliation.trim() && lu.ampliation) patch.ampliation = lu.ampliation;
  }
  if (lignes(m.ampliation).some((l) => PJ_RE.test(l) && duScan(l)) && m.ampliation.trim() !== lu.ampliation.trim())
    patch.ampliation = lu.ampliation;
  return patch;
}

/** Une référence dont le début a été mal lu (« IMFB/DGBF/DCB/ha »). */
export function referenceMalLue(refs: string): boolean {
  return /^(?:[I|l]|\/)\s?M[A-Z]{1,5}\s?\/\s?[A-Z]{2,}/m.test(refs);
}

/** Une ligne d'adresse du pied de page, au début parfois rogné par le scan (« lateau — Cité Financière… »). */
function lignePied(l: string): string {
  return l.replace(/^([a-zé]{2,6})(?=\s*[—–-]\s*Cit[ée]\s+Financi)/i, (m) => ("plateau".endsWith(m.toLowerCase()) ? "Plateau" : m));
}

/** « IMFB/DGBF/DCB/ha » : le numéro tamponné a été effacé et la barre lue « I ». */
function normaliserReference(l: string): string {
  return l.replace(/^(?:[I|l]|\/)\s?(?=M[A-Z]{1,5}\s?\/\s?[A-Z]{2,})/, "N° ______/");
}

/** Le texte d'une ligne pour la comparer à l'en-tête : capitales, sans accents ni ponctuation. */
function cle(l: string): string {
  return l
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}
/**
 * Titre d'un acte administratif, en capitales : « ORDRE DE MISSION », « DECISION N°… », « NOTE DE SERVICE »,
 * « ATTESTATION DE TRAVAIL »… Le libellé sert de type au modèle.
 */
const ACTES: [RegExp, string][] = [
  [/^ORDRE\s*DE\s*MISSION\b/, "Ordre de mission"],
  [/^ORDRE\s*DE\s*SERVICE\b/, "Ordre de service"],
  [/^NOTE\s*DE\s*SERVICE\b/, "Note de service"],
  [/^NOTE\s*CIRCULAIRE\b|^CIRCULAIRE\b/, "Circulaire"],
  [/^D[ÉE]CISION\b/, "Décision"],
  [/^ARR[ÊE]T[ÉE]\b/, "Arrêté"],
  [/^ATTESTATION\b/, "Attestation"],
  [/^CERTIFICAT\b/, "Certificat"],
  [/^AUTORISATION\b/, "Autorisation"],
  [/^COMMUNIQU[ÉE]\b/, "Communiqué"],
  [/^PROC[ÈE]S[- ]VERBAL\b/, "Procès-verbal"],
  [/^COMPTE[- ]RENDU\b/, "Compte rendu"],
  [/^CONVOCATION\b/, "Convocation"],
];
/** Ligne en capitales (au moins les trois quarts des lettres). */
function enCapitales(l: string): boolean {
  const lettres = l.match(/\p{L}/gu) ?? [];
  return lettres.length >= 6 && lettres.filter((c) => c === c.toUpperCase()).length >= 0.75 * lettres.length;
}
function titreActe(l: string): string {
  if (!enCapitales(l)) return "";
  const t = l.toUpperCase();
  return ACTES.find(([re]) => re.test(t))?.[1] ?? "";
}
/** Le titre d'un bordereau, en capitales. */
function titreBordereau(l: string): boolean {
  return TITRE_BORDEREAU_RE.test(l) && enCapitales(l);
}

/**
 * La sorte d'une ligne d'en-tête officiel : « REPUBLIQUE DE COTE D'IVOIRE », la devise, « MINISTERE DES … ».
 * Chaque document officiel en a une de chaque en haut de sa première page.
 */
function sorteEntete(l: string): "" | "republique" | "devise" | "ministere" {
  if (l.length >= 90) return "";
  if (DEVISE_IVOIRIENNE_RE.test(l)) return "devise";
  if (l !== l.toUpperCase()) return "";
  if (/^R[ÉE]PUBLIQUE\s+DE\s+C[ÔO]TE/.test(l)) return "republique";
  if (/^MINIST[ÈE]RE\s+(DE|DU|DES)\b/.test(l)) return "ministere";
  return "";
}

/** Une ligne qui montre que le document a commencé : destinataire, titre, objet, formule d'appel. */
function ligneDeContenu(l: string): boolean {
  return (
    DESTINATAIRE_RE.test(l) ||
    ADRESSE_A_RE.test(l) ||
    /^NOTE\s+(A|À)\b/i.test(l) ||
    /^(A|À)$/.test(l) ||
    /^objet\s*:/i.test(l) ||
    APPEL_RE.test(l) ||
    POLITESSE_RE.test(l) ||
    titreBordereau(l) ||
    titreActe(l) !== ""
  );
}

/** Le titre d'un acte, même précédé d'un guillemet lu sur le scan (« “ARRETE N°… »). */
function titreActeLu(l: string): string {
  return titreActe(l.replace(/^[«“"'‘’]\s*/, ""));
}

/**
 * Un fichier qui réunit plusieurs documents (un bordereau, le projet d'arrêté transmis, la lettre de rejet
 * du contrôleur…) : la ligne où commence le deuxième, ou -1. C'est un en-tête officiel déjà vu en haut du
 * premier (« REPUBLIQUE DE COTE D'IVOIRE », la devise, « MINISTERE DES … ») qui revient une fois le premier
 * document commencé, ou, après un courrier, le premier visa d'un acte (« Vu la Constitution »), précédé de
 * son titre.
 */
function debutDocumentSuivant(trimmed: string[]): { fin: number; premierEstActe: boolean } {
  const vues = new Set<string>();
  let commence = false;
  let premierEstActe = false;
  for (let i = 0; i < trimmed.length; i++) {
    const l = trimmed[i];
    if (!l) continue;
    const sorte = sorteEntete(l);
    if (sorte) {
      if (commence && vues.has(sorte)) return { fin: i, premierEstActe };
      vues.add(sorte);
      continue;
    }
    if (commence && !premierEstActe && VISA_CONSTITUTION_RE.test(l)) {
      for (let j = Math.max(0, i - 12); j < i; j++) if (titreActeLu(trimmed[j])) return { fin: j, premierEstActe };
      return { fin: i, premierEstActe };
    }
    if (!commence && ligneDeContenu(l)) {
      commence = true;
      premierEstActe = titreActe(l) !== "";
    }
  }
  return { fin: -1, premierEstActe };
}

/**
 * Où s'arrête le premier document du fichier. Quand il n'a ni objet ni formule d'appel avant le début du
 * suivant, et que la suite est bien un autre document (objet, formule d'appel, titre, visas), le découpage
 * ne garde que le premier : sinon l'en-tête avalerait tout jusqu'au premier « Objet : » du fichier.
 */
function finPremierDocument(trimmed: string[]): number {
  const { fin, premierEstActe } = debutDocumentSuivant(trimmed);
  if (fin <= 0) return trimmed.length;
  const avant = trimmed.slice(0, fin);
  const apres = trimmed.slice(fin);
  if (avant.some((l) => /^objet\s*:/i.test(l) || APPEL_RE.test(l))) return trimmed.length;
  // Après un acte, son titre peut revenir en haut de chaque page : seul un autre genre de document compte.
  const autreDocument = apres.some(
    (l) =>
      /^objet\s*:/i.test(l) ||
      APPEL_RE.test(l) ||
      titreBordereau(l) ||
      VISA_CONSTITUTION_RE.test(l) ||
      (!premierEstActe && titreActeLu(l) !== ""),
  );
  return autreDocument ? fin : trimmed.length;
}

/** Le fichier réunit-il plusieurs documents, dont seul le premier sert de modèle ? */
export function plusieursDocuments(text: string): boolean {
  const trimmed = text.replace(/\r/g, "").split("\n").map((l) => separerMotsColles(l).trim());
  return finPremierDocument(trimmed) < trimmed.length;
}

/** « Fait à Abidjan, le », « Abidjan, le 3 mars 2026 » : la ville et la date d'un acte, en bas de page. */
const FAIT_A_RE = /^Fait\s*[àa]\s+/i;
/** Une ligne de formulaire : « Grade : B3 », « Objet de la mission : … ». */
const LIBELLE_RE = /^[\p{L}][\p{L}'’ .()-]{1,40}\s?:/u;

function isDateLine(l: string) {
  return DATE_LINE_RE.test(l) && l.length < 60;
}

function sentences(text: string): string[] {
  return text
    .replace(/(\p{L})-[ \t]*\n\s*(\p{L})/gu, "$1-$2")
    .replace(/\s+/g, " ")
    // Un trait d'union suivi d'une espace vient d'une coupure de ligne : « CROU- B » redevient « CROU-B ».
    .replace(/(\p{L})- (\p{L})/gu, "$1-$2")
    .split(/(?<=[.!?])\s+(?=[A-ZÀ-Ý«])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 2);
}

/** Sépare une ligne à deux colonnes (« MINISTERE…<tabulations>REPUBLIQUE… »). */
function colonnes(l: string): [string, string] | null {
  const parts = l.split(/\t+|\s{4,}/).map((p) => p.trim()).filter(Boolean);
  return parts.length >= 2 ? [parts[0], parts.slice(1).join(" ")] : null;
}

/** Découpe un courrier en blocs : en-tête, références, date, destinataire, objet, appel, corps, politesse, ampliation. */
export function decouperCourrier(text: string) {
  // Les mots en capitales collés (« DESFINANCES ETDUBUDGET ») sont séparés avant le découpage.
  const tout = text.replace(/\r/g, "").split("\n").map(separerMotsColles);
  // Un fichier qui réunit plusieurs documents : seul le premier sert de modèle.
  const fin = finPremierDocument(tout.map((l) => l.trim()));
  const raw = tout.slice(0, fin);
  const trimmed = raw.map((l) => l.trim());
  const first = trimmed.find(Boolean) ?? "";
  const objetIdx = trimmed.findIndex((l) => /^objet\s*:/i.test(l));
  const appelIdx = trimmed.findIndex((l, i) => (objetIdx < 0 || i > objetIdx) && APPEL_RE.test(l));
  // Un bordereau sans objet : « BORDEREAU DE TRANSMISSION… », « Adressé à : … », puis la liste des pièces.
  const bordereauIdx = objetIdx < 0 && appelIdx < 0 ? trimmed.findIndex((l, i) => i < 40 && titreBordereau(l)) : -1;
  // Un acte (ordre de mission, décision…) : un titre en capitales avant tout « Objet : », sans formule d'appel.
  const titreIdx =
    appelIdx >= 0
      ? -1
      : trimmed.findIndex((l, i) => i < 40 && (objetIdx < 0 || i < objetIdx) && (bordereauIdx < 0 || i < bordereauIdx) && titreActe(l) !== "");
  if (titreIdx >= 0) return decouperActe(raw, trimmed, titreIdx);
  const headEnd =
    bordereauIdx >= 0
      ? finDuDestinataire(trimmed, bordereauIdx)
      : objetIdx >= 0
        ? objetIdx
        : appelIdx >= 0
          ? appelIdx
          : Math.min(trimmed.length, 30);

  // ── En-tête : lignes non vides avant l'objet, réparties entre les blocs.
  const left: string[] = [];
  const right: string[] = [];
  const refs: string[] = [];
  const dest: string[] = [];
  let lieu = "";
  let dateBlanche = false;
  let genre: GenreModele = "courrier";
  let mode: "left" | "right" | "dest" = "left";
  for (let i = 0; i < headEnd; i++) {
    const line = trimmed[i];
    if (!line || i === bordereauIdx) continue;
    const cols = colonnes(raw[i].trim());
    const l = cols ? cols[0] : line;
    if (cols && (REPUBLIQUE_RE.test(cols[1]) || DEVISE_RE.test(cols[1]) || SEPARATEUR_RE.test(cols[1]))) {
      right.push(cols[1]);
    }
    if (isDateLine(l)) {
      const m = l.match(DATE_LINE_RE)!;
      lieu = m[1].trim();
      dateBlanche = !m[2];
      if (mode === "right") mode = "left";
      continue;
    }
    if (REF_RE.test(l) || CODE_RE.test(l)) {
      refs.push(normaliserReference(l.replace(/\s{2,}/g, " ")));
      if (mode === "dest") mode = "left";
      continue;
    }
    const destinataireLibelle = l.match(DESTINATAIRE_RE) ?? l.match(ADRESSE_A_RE);
    if (destinataireLibelle) {
      mode = "dest";
      if (destinataireLibelle[1]) dest.push(destinataireLibelle[1]);
      continue;
    }
    if (/^NOTE\s+(A|À)\b/i.test(l)) {
      genre = "note";
      mode = "dest";
      dest.push(l);
      continue;
    }
    if (/^(A|À)$/.test(l) || (mode !== "dest" && !dest.length && CIVILITE_RE.test(l) && !APPEL_RE.test(l))) {
      mode = "dest";
      dest.push(l);
      continue;
    }
    if (REPUBLIQUE_RE.test(l)) {
      mode = "right";
      right.push(l);
      continue;
    }
    if (mode === "right" && (DEVISE_RE.test(l) || SEPARATEUR_RE.test(l)) && right.length < 4) {
      right.push(l);
      if (SEPARATEUR_RE.test(l)) mode = "left";
      continue;
    }
    if (mode === "dest") {
      if (dest.length < 8) dest.push(l);
      continue;
    }
    mode = "left";
    left.push(l);
  }
  // La ville en capitales espacées (« A B I D J A N ») reste séparée du reste par une ligne vide.
  const destinataire = dest
    .map((l, i) => (i > 0 && /^([A-ZÀ-Ý] ){2,}[A-ZÀ-Ý]$/.test(l) ? `\n${l}` : l))
    .join("\n");

  // ── Objet, éventuellement sur deux lignes.
  let objet = "";
  let bodyStart = appelIdx >= 0 ? appelIdx + 1 : headEnd;
  if (objetIdx >= 0) {
    const parts = [trimmed[objetIdx].replace(/^objet\s*:\s*/i, "")];
    let j = objetIdx + 1;
    let blanc = false;
    for (; j < trimmed.length && j < objetIdx + 6; j++) {
      const l = trimmed[j];
      if (!l) {
        blanc = true;
        continue;
      }
      if (
        APPEL_RE.test(l) ||
        // Après une ligne vide, une phrase complète est le corps d'un bordereau, pas la suite de l'objet.
        (blanc && /^[A-ZÀ-Ý]/.test(l) && /\.$/.test(l)) ||
        l.length > 70 ||
        /[.:]$/.test(parts[parts.length - 1]) ||
        /^(p\.\s?j|r[ée]f)/i.test(l) ||
        SEPARATEUR_RE.test(l) ||
        PIED_RE.test(l) ||
        LIBELLE_CAPITALES_RE.test(l)
      )
        break;
      parts.push(l);
    }
    objet = parts.join(" ").replace(/\s+/g, " ").trim();
    if (appelIdx < 0) bodyStart = j;
  }
  // Une formule d'appel mal lue (« Madame la Div<-striéé. ») : la première ligne courte après l'objet. Lue de
  // travers, elle est refaite d'après le destinataire.
  let appel = appelIdx >= 0 ? trimmed[appelIdx] : "";
  if (appelIdx < 0 && objetIdx >= 0) {
    let k = bodyStart;
    while (k < trimmed.length && !trimmed[k]) k++;
    const l = trimmed[k] ?? "";
    if (/^(Madame|Monsieur|Mesdames|Messieurs)\b/.test(l) && l.length <= 45 && /[,.;]$/.test(l) && !POLITESSE_RE.test(l)) {
      const net = /^[\p{L}' -]+[,.;]$/u.test(l);
      appel = net ? l.replace(/[.;]$/, ",") : appelDepuisDestinataire(destinataire) || l.replace(/[.;]$/, ",");
      bodyStart = k + 1;
    }
  }

  // ── Corps jusqu'à la formule de politesse (ou « Vos instructions m'obligeraient. »).
  const politesseIdx = trimmed.findIndex((l, i) => i >= bodyStart && POLITESSE_RE.test(l));
  // Sans formule de politesse (bordereau, soit-transmis), le courrier s'arrête à son pied de page, après le
  // paragraphe « OBSERVATIONS : … » qui le clôt, ou à l'en-tête de la page suivante (« UNION - DISCIPLINE -
  // TRAVAIL », « MINISTERE DES … ») : la suite est une pièce annexée (tableau, état) ou une autre page du scan.
  const piedIdx =
    politesseIdx >= 0
      ? -1
      : trimmed.findIndex((l, i) => i >= bodyStart && (estPied(trimmed, i) || (SEPARATEUR_RE.test(l) && PIED_RE.test(trimmed[i + 1] ?? trimmed[i + 2] ?? ""))));
  let annexeIdx = -1;
  if (politesseIdx < 0) {
    let vuCorps = false;
    for (let i = bodyStart; i < (piedIdx >= 0 ? piedIdx : trimmed.length); i++) {
      const l = trimmed[i];
      if (!l) continue;
      if (enteteDePage(l)) {
        if (vuCorps) {
          annexeIdx = i;
          break;
        }
        continue;
      }
      if (OBSERVATIONS_RE.test(l)) {
        let j = i + 1;
        while (j < trimmed.length && trimmed[j] && !enteteDePage(trimmed[j]) && !PIED_RE.test(trimmed[j]) && !SEPARATEUR_RE.test(trimmed[j])) j++;
        annexeIdx = j;
        break;
      }
      if (!SEPARATEUR_RE.test(l) && !paragrapheParasite(l)) vuCorps = true;
    }
  }
  let bodyEnd =
    politesseIdx >= 0 ? politesseIdx : Math.min(...[piedIdx, annexeIdx, trimmed.length].filter((i) => i >= 0));
  // Sans formule de politesse (bordereau) : le titre du signataire, seul en dernière ligne (« LE DIRECTEUR »),
  // est la signature et non un paragraphe.
  let signataire = "";
  if (politesseIdx < 0) {
    let k = bodyEnd - 1;
    while (k > bodyStart && !trimmed[k]) k--;
    const l = trimmed[k] ?? "";
    if (k > bodyStart && /^(P\s?\/?\s?)?(LE|LA)\s+\p{Lu}{4,}/u.test(l) && enCapitales(l) && l.length <= 60 && !/[:|]/.test(l)) {
      signataire = l;
      bodyEnd = k;
    }
  }
  let pj = trimmed.slice(bodyStart).find((l) => PJ_RE.test(l))?.match(PJ_RE)?.[1] ?? "";
  // L'en-tête répété en haut d'une page suivante, le pied de page, les filigranes et les débris du scan ne
  // font pas partie du corps.
  const enteteLu = cle([...left, ...right, ...refs].join(" "));
  const horsCorps = (p: string) =>
    SEPARATEUR_RE.test(p) ||
    PIED_RE.test(p) ||
    (cle(p).length >= 5 && enteteLu.includes(cle(p))) ||
    ((/^(R[ÉE]PUBLIQUE|MINIST[ÈE]RE)\b/i.test(p) || DEVISE_IVOIRIENNE_RE.test(p)) && p.length < 90) ||
    paragrapheParasite(p);
  // Un tableau du courrier reste un tableau : un paragraphe à lui seul, ses lignes gardées.
  const corps = morceaux(trimmed.slice(bodyStart, bodyEnd).join("\n")).flatMap((m) =>
    m.type === "tableau"
      ? [ecrireTableau(m.tableau)]
      : m.texte
          .split(/\n\s*\n/)
          .map((p) => p.replace(/\n/g, " ").replace(/\s+/g, " ").trim())
          .filter((p) => p && !PJ_RE.test(p) && !horsCorps(p)),
  );
  // Le titre du bordereau ouvre le corps, avant la liste des pièces.
  if (bordereauIdx >= 0) corps.unshift(trimmed[bordereauIdx]);

  // ── Politesse, signature tapée, ampliation. On s'arrête si l'en-tête se répète (deuxième courrier du fichier).
  let politesse = "";
  const signature: string[] = [];
  const ampliation: string[] = [];
  if (signataire) signature.push(signataire);
  const pied: string[] = [];
  if (politesseIdx >= 0) {
    let k = politesseIdx;
    const pol: string[] = [];
    for (; k < trimmed.length; k++) {
      if (!trimmed[k]) {
        if (pol.length) break;
        continue;
      }
      pol.push(trimmed[k]);
      if (/\.\s*$/.test(trimmed[k])) break;
    }
    politesse = pol.join(" ");
    // Après la formule de politesse : signature tapée, pièces jointes, ampliation, pied de page. Ce qui suit
    // la liste des pièces jointes, ou le pied de page, est une pièce annexée (programme, tableau) : ignoré.
    let zone: "signature" | "pj" | "ampliation" | "annexe" | "pied" = "signature";
    const pjLignes: string[] = [];
    let listePj = false;
    let tirets = false;
    for (k = k + 1; k < trimmed.length; k++) {
      const l = trimmed[k];
      if (!l) {
        if (zone === "pj" && pjLignes.length) zone = "annexe";
        if (zone === "signature" && signature.length) zone = "annexe";
        continue;
      }
      if (l === first) break;
      if (SEPARATEUR_RE.test(l)) {
        zone = "pied";
        continue;
      }
      if (estPied(trimmed, k)) zone = "pied";
      if (zone === "pied") {
        // Seule l'adresse de la direction est gardée ; numéro de page, date d'édition et titre d'une annexe
        // ne le sont pas, et après l'adresse vient une autre page du scan.
        if (estPied(trimmed, k)) {
          if (pied.length < 4) pied.push(lignePied(l));
          continue;
        }
        if (pied.length) break;
        continue;
      }
      const amp = l.match(AMPLIATION_RE);
      if (amp) {
        zone = "ampliation";
        if (amp[2]) ampliation.push(amp[2]);
        continue;
      }
      const mentionPj = l.match(PJ_RE);
      if (mentionPj) {
        zone = "pj";
        listePj = !mentionPj[1];
        if (mentionPj[1]) pjLignes.push(mentionPj[1]);
        continue;
      }
      if (zone === "pj") {
        // Une liste à tirets (ou numérotée) : une pièce par tiret, la ligne suivante d'une pièce trop longue
        // s'y recolle. Sans tirets : une pièce par ligne courte. Le reste est la pièce elle-même, annexée.
        const prec = pjLignes[pjLignes.length - 1];
        if (PUCE_RE.test(l)) {
          listePj = true;
          tirets = true;
          pjLignes.push(l.replace(PUCE_RE, ""));
        } else if (listePj && tirets && prec !== undefined && !/[.;]$/.test(prec)) pjLignes[pjLignes.length - 1] = `${prec} ${l}`;
        else if (listePj && !tirets && pjLignes.length < 8 && l.length <= 90 && !paragrapheParasite(l)) pjLignes.push(l);
        else zone = "annexe";
        continue;
      }
      if (zone === "ampliation") {
        if (ampliation.length < 8) ampliation.push(l);
        continue;
      }
      if (zone === "signature" && signature.length < 4 && ligneSignature(l)) {
        signature.push(l);
        continue;
      }
      if (zone === "signature") zone = "annexe";
    }
    if (pjLignes.length) pj = pjLignes.map((p) => p.replace(/\s+/g, " ").trim()).join("\n");
  }

  // Sans formule de politesse : le pied de page qui ferme le courrier.
  if (politesseIdx < 0 && piedIdx >= 0) {
    for (let k = piedIdx; k < trimmed.length && pied.length < 4; k++) {
      const l = trimmed[k];
      if (!l || SEPARATEUR_RE.test(l)) continue;
      if (!estPied(trimmed, k)) break;
      pied.push(lignePied(l));
    }
  }
  // Sans « Abidjan, le » (date tamponnée, bordereau) : la ville de l'adresse du pied de page.
  if (!lieu) {
    const ville = pied.join(" ").match(VILLES_RE)?.[1];
    if (ville) {
      lieu = ville.charAt(0).toUpperCase() + ville.slice(1);
      dateBlanche = true;
    }
  }

  return {
    genre,
    titre: "",
    entete: left.join("\n"),
    enteteDroite: right.join("\n"),
    refs: refs.join("\n"),
    lieu,
    dateBlanche,
    destinataire,
    objet,
    pj,
    appel,
    corps,
    politesse,
    signature: signature.join("\n"),
    ampliation: ampliation.join("\n"),
    pied: pied.join("\n"),
  };
}

/**
 * Un bordereau sans « Objet : » : l'en-tête s'arrête après son titre et le destinataire qui le suit
 * (« Adressé à : Monsieur le Contrôleur Financier … ABIDJAN ») ; la liste des pièces transmises fait le corps.
 */
function finDuDestinataire(trimmed: string[], titreIdx: number): number {
  let i = titreIdx + 1;
  while (i < trimmed.length && !trimmed[i]) i++;
  const l = trimmed[i] ?? "";
  const libelle = l.match(ADRESSE_A_RE) ?? l.match(DESTINATAIRE_RE);
  if (!libelle && !/^(A|À)\s*:?$/.test(l) && !CIVILITE_RE.test(l)) return titreIdx + 1;
  let n = libelle && !libelle[1] ? 0 : 1;
  for (i++; i < trimmed.length && n < 5; i++) {
    const s = trimmed[i];
    if (!s) {
      if (n) break;
      continue;
    }
    if (s.startsWith("|") || SEPARATEUR_RE.test(s) || PIED_RE.test(s) || /D[ÉE]SIGNATION|NOMBRE\b|N°\s*D['’]ORDRE/i.test(s)) break;
    n++;
    // La ville en capitales (« ABIDJAN », « A B I D J A N ») clôt l'adresse.
    if (VILLES_RE.test(s) && s === s.toUpperCase() && s.replace(/\s/g, "").length <= 20) {
      i++;
      break;
    }
  }
  return i;
}

/**
 * En-tête d'un document (lignes avant l'objet ou le titre) : timbre à gauche, République à droite, références,
 * ville et date, destinataire.
 */
function decouperEntete(raw: string[], trimmed: string[], headEnd: number) {
  const left: string[] = [];
  const right: string[] = [];
  const refs: string[] = [];
  let lieu = "";
  let dateBlanche = false;
  let mode: "left" | "right" = "left";
  for (let i = 0; i < headEnd; i++) {
    const line = trimmed[i];
    if (!line) continue;
    const cols = colonnes(raw[i].trim());
    const l = cols ? cols[0] : line;
    if (cols && (REPUBLIQUE_RE.test(cols[1]) || DEVISE_RE.test(cols[1]) || SEPARATEUR_RE.test(cols[1]))) right.push(cols[1]);
    if (isDateLine(l)) {
      const m = l.match(DATE_LINE_RE)!;
      lieu = m[1].replace(FAIT_A_RE, "").trim();
      dateBlanche = !m[2];
      continue;
    }
    if (REF_RE.test(l) || CODE_RE.test(l)) {
      refs.push(l.replace(/\s{2,}/g, " "));
      continue;
    }
    if (REPUBLIQUE_RE.test(l)) {
      mode = "right";
      right.push(l);
      continue;
    }
    if (mode === "right" && (DEVISE_RE.test(l) || SEPARATEUR_RE.test(l)) && right.length < 4) {
      right.push(l);
      if (SEPARATEUR_RE.test(l)) mode = "left";
      continue;
    }
    mode = "left";
    left.push(l);
  }
  return { left, right, refs, lieu, dateBlanche };
}

/**
 * Un acte : en-tête, titre (« ORDRE DE MISSION… »), corps gardé ligne à ligne (c'est souvent un formulaire :
 * « Grade : », « Fonction : »…), puis « Fait à Abidjan, le », signature, ampliation et pied de page.
 */
function decouperActe(raw: string[], trimmed: string[], titreIdx: number) {
  const tete = decouperEntete(raw, trimmed, titreIdx);
  let lieu = tete.lieu;
  let dateBlanche = tete.dateBlanche;
  // Fin du corps : « Fait à Abidjan, le », sinon la dernière ligne « Abidjan, le … » ; à défaut, le trait du
  // pied de page. (« de se rendre en mission à Bouaké, » n'est pas une date : il faut « Fait à » ou « le ».)
  let finIdx = trimmed.findIndex((l, i) => i > titreIdx && FAIT_A_RE.test(l) && l.length < 70);
  if (finIdx < 0) {
    for (let i = trimmed.length - 1; i > titreIdx; i--) {
      if (isDateLine(trimmed[i]) && /\ble\b|\d{4}\.?$/i.test(trimmed[i])) {
        finIdx = i;
        break;
      }
    }
  }
  if (finIdx >= 0) {
    const m = trimmed[finIdx].match(DATE_LINE_RE);
    if (m) {
      lieu = m[1].replace(FAIT_A_RE, "").trim();
      dateBlanche = !m[2];
    } else {
      lieu = trimmed[finIdx].replace(FAIT_A_RE, "").replace(/[,\s]+le\b.*$/i, "").trim();
      dateBlanche = true;
    }
  }
  const separateur = trimmed.findIndex((l, i) => i > titreIdx && SEPARATEUR_RE.test(l) && l.replace(/\s/g, "").length >= 6);
  const corpsFin = finIdx >= 0 ? finIdx : separateur >= 0 ? separateur : trimmed.length;

  // Corps : paragraphes séparés par une ligne vide ; dans un paragraphe, chaque ligne de formulaire reste à sa
  // place, et seule une phrase coupée en fin de ligne (la suite commence par une minuscule) est recollée.
  const corps: string[] = [];
  let bloc: string[] = [];
  const fermer = () => {
    if (bloc.length) corps.push(bloc.join("\n"));
    bloc = [];
  };
  for (let i = titreIdx; i < corpsFin; i++) {
    const l = trimmed[i];
    if (!l) {
      fermer();
      continue;
    }
    const prec = bloc[bloc.length - 1];
    if (prec && prec.length >= 60 && /^\p{Ll}/u.test(l) && !LIBELLE_RE.test(l) && !/[.:;]$/.test(prec)) bloc[bloc.length - 1] = `${prec} ${l}`;
    else bloc.push(l);
  }
  fermer();

  // Objet : la ligne « Objet de la mission : … » (ou « Objet : … ») et sa suite, sinon le titre.
  let objet = "";
  const lignesCorps = corps.flatMap((p) => p.split("\n"));
  const io = lignesCorps.findIndex((l) => /^objet\b[^:]{0,30}:/i.test(l));
  if (io >= 0) {
    const parts = [lignesCorps[io].replace(/^objet\b[^:]{0,30}:\s*/i, "")];
    for (let j = io + 1; j < lignesCorps.length && j < io + 4 && !LIBELLE_RE.test(lignesCorps[j]) && !/[.]$/.test(parts[parts.length - 1]); j++) {
      parts.push(lignesCorps[j]);
    }
    objet = parts.join(" ").replace(/\s+/g, " ").trim();
  }
  if (!objet) objet = trimmed[titreIdx];

  // Après « Fait à… » : signature (titre du signataire), ampliation, pied de page.
  const signature: string[] = [];
  const ampliation: string[] = [];
  const pied: string[] = [];
  let zone: "signature" | "ampliation" | "pied" = "signature";
  for (let k = (finIdx >= 0 ? finIdx + 1 : corpsFin); k < trimmed.length; k++) {
    const l = trimmed[k];
    if (!l) continue;
    if (SEPARATEUR_RE.test(l)) {
      zone = "pied";
      continue;
    }
    if (estPied(trimmed, k)) zone = "pied";
    if (zone === "pied") {
      // Seule l'adresse est gardée ; après elle vient une autre page du scan.
      if (estPied(trimmed, k)) {
        if (pied.length < 4) pied.push(lignePied(l));
        continue;
      }
      if (pied.length) break;
      continue;
    }
    const amp = l.match(AMPLIATION_RE);
    if (amp) {
      zone = "ampliation";
      if (amp[2]) ampliation.push(amp[2]);
      continue;
    }
    if (zone === "ampliation" && ampliation.length < 8) ampliation.push(l);
    else if (zone === "signature" && signature.length < 5) signature.push(l);
  }

  return {
    genre: "acte" as GenreModele,
    titre: titreActe(trimmed[titreIdx]),
    entete: tete.left.join("\n"),
    enteteDroite: tete.right.join("\n"),
    refs: tete.refs.join("\n"),
    lieu,
    dateBlanche,
    destinataire: "",
    objet,
    pj: "",
    appel: "",
    corps,
    politesse: "",
    signature: signature.join("\n"),
    ampliation: ampliation.join("\n"),
    pied: pied.join("\n"),
  };
}

const TYPES: [RegExp, string][] = [
  [/mise en demeure/i, "Mise en demeure"],
  [/convoqu|convocation/i, "Convocation"],
  [/\b(relance|second courrier|sans r[ée]ponse)\b/i, "Relance"],
  [/\b(atteste|attestation|certifie)\b/i, "Attestation"],
  [/(pas possible de r[ée]server une suite favorable|d[ée]favorable|rejet|refus|ne peut (?:[êe]tre )?(?:appliqu|impl[ée]ment|accord|retenu|admis|recevoir))/i, "Réponse défavorable"],
  [/(faire viser|r[ée]gularis|je vous sugg[èe]re de)/i, "Demande de régularisation"],
  [/(suite favorable|accord[ée]e?|j'ai le plaisir)/i, "Réponse favorable"],
  [/\b(transmets|transmission|bordereau|je vous prie de trouver ci-joint)\b/i, "Transmission"],
  [/(en r[ée]ponse|par courrier|par lettre|par soit transmis|suite à votre|vous avez sollicit)/i, "Réponse à une demande"],
];

export function typeDeCourrier(text: string, genre: Genre = "courrier"): string {
  if (genre === "note") {
    if (/d[ée]favorable|ne peut|irr[ée]gularit[ée]s? (?:ont|a) [ée]t[ée]/i.test(text)) return "Note – avis défavorable";
    if (/favorable|aucune irr[ée]gularit/i.test(text)) return "Note – avis favorable";
    return "Note au Directeur";
  }
  for (const [re, label] of TYPES) if (re.test(text)) return label;
  return "Courrier";
}

const TOURNURES = [
  "J'ai l'honneur",
  "Par courrier",
  "Par soit transmis",
  "Par décision",
  "En réponse",
  "porter à votre connaissance",
  "Après analyse",
  "Après vérification",
  "il ressort",
  "Or,",
  "Au vu de ce qui précède",
  "Au regard de ce qui précède",
  "Au total",
  "Par conséquent",
  "Toutefois",
  "je vous suggère",
  "Je vous prie de bien vouloir",
  "Vos instructions m'obligeraient",
];

/** Lecture d'un courrier signé en mode démo. */
export function analyserSigneDemo(text: string) {
  const b = decouperCourrier(text);
  // Le texte du corps, sans ses tableaux (ils sont décrits à part).
  const paragraphes = b.corps.map(sansTableaux).filter(Boolean);
  const tableaux = b.corps.filter(contientTableau).length;
  const corps = paragraphes.join("\n\n");
  const relevees = TOURNURES.filter((t) => corps.toLowerCase().includes(t.toLowerCase()) || b.politesse.includes(t));
  const moy = paragraphes.length ? Math.round(corps.split(/\s+/).length / paragraphes.length) : 0;
  const style = [
    relevees.length ? `Tournures relevées : ${relevees.map((t) => `« ${t}… »`).join(", ")}.` : "",
    paragraphes.length ? `${paragraphes.length} paragraphe${paragraphes.length > 1 ? "s" : ""} d'environ ${moy} mots.` : "",
    tableaux ? `${tableaux} tableau${tableaux > 1 ? "x" : ""} dans le corps.` : "",
  ]
    .filter(Boolean)
    .join(" ");
  return {
    genre: b.genre,
    type: b.genre === "acte" ? b.titre : typeDeCourrier(`${b.objet}\n${corps}`, b.genre),
    objet: b.objet,
    // Un acte : son titre (« ORDRE DE MISSION EN COTE D'IVOIRE ») ; un courrier : sa première phrase.
    resume: b.genre === "acte" ? (b.corps[0]?.split("\n")[0] ?? "") : (sentences(corps)[0] ?? ""),
    entete: b.entete,
    enteteDroite: b.enteteDroite,
    refs: b.refs,
    lieu: b.lieu,
    dateBlanche: b.dateBlanche,
    destinataire: b.destinataire,
    appel: b.appel,
    politesse: b.politesse,
    signature: b.signature,
    ampliation: b.ampliation,
    pied: b.pied,
    style,
  };
}

/** Les types qu'une lecture automatique donne à un modèle (et non ceux tapés dans « Réglages du modèle »). */
function typeAutomatique(t: string): boolean {
  return (
    !t.trim() ||
    t === "Courrier" ||
    /^Note (au Directeur|– avis (dé)?favorable)$/.test(t) ||
    TYPES.some(([, label]) => label === t) ||
    ACTES.some(([, label]) => label === t)
  );
}

type LectureModele = ReturnType<typeof analyserSigneDemo>;

/**
 * Un modèle déposé avant la 0.6.2, dont le fichier réunit plusieurs documents : les champs à remplacer par la
 * lecture du premier document seul (`lu`). Seuls les champs faits de lignes du scan (ou vides) sont
 * remplacés : ce qu'on a tapé soi-même dans « Réglages du modèle » reste tel quel.
 */
export function champsARelire(m: LectureModele & { texte: string }, lu: LectureModele): Partial<LectureModele> {
  const net = (t: string) => t.replace(/\s+/g, " ").trim();
  const scan = net(m.texte.replace(/\r/g, "").split("\n").map(separerMotsColles).join("\n"));
  const duScan = (champ: string) =>
    champ
      .split("\n")
      .map(net)
      .filter(Boolean)
      .every((l) => scan.includes(l));
  const patch: Partial<LectureModele> = {};
  const champs = ["objet", "resume", "entete", "enteteDroite", "refs", "destinataire", "appel", "politesse", "signature", "ampliation", "pied"] as const;
  for (const k of champs) if (net(m[k]) !== net(lu[k]) && duScan(m[k])) patch[k] = lu[k];
  if (m.lieu !== lu.lieu && duScan(m.lieu)) {
    patch.lieu = lu.lieu;
    patch.dateBlanche = lu.dateBlanche;
  }
  // Le genre, le type et les notes de style suivent la lecture, s'ils n'ont pas été retouchés.
  if (Object.keys(patch).length) {
    if (m.genre !== lu.genre && duScan(m.entete)) patch.genre = lu.genre;
    if (m.type !== lu.type && typeAutomatique(m.type)) patch.type = lu.type;
    const styleAuto = m.style
      .split(/(?<=\.)\s+/)
      .filter(Boolean)
      .every((p) => /^(Tournures relevées :|\d+ paragraphes? d'environ|\d+ tableaux? dans le corps)/.test(p));
    if (m.style !== lu.style && styleAuto) patch.style = lu.style;
  }
  return patch;
}

const DEMANDE_RE = /(je sollicite|je demande|je souhaite|je vous prie de|je vous serais reconnaissante?|pourriez-vous|pouvez-vous|merci de|je vous saurais gr[ée]|vous demande|solliciter|je me permets|serait-il possible|pour visa|aux fins de|en vue de)/i;
const IMPUTATION_RE = /(imput[ée]|imputation|pour attribution|pour suite [àa] donner|pour r[ée]ponse|pour avis|projet de r[ée]ponse|sous ma signature|[àa] la signature|pour information|pour traitement|urgent|me rendre compte|en parler|pour analyse|note explicative)/i;
const ECHEANCE_RE = /(avant le|au plus tard|dans un d[ée]lai|d[ée]lai\s*:|sous (?:\d+|quinze|huit|dix) (?:jours|heures)|\d+\s*(?:heures|h)\b|d'ici le|date limite|[ée]ch[ée]ance)/i;
const INSTITUTION_RE = /^(Centre|Universit[ée]|Fonds|Office|Agence|Institut|[ÉE]cole|Direction|Soci[ée]t[ée]|Caisse|Conseil|Mairie|Commune|Pr[ée]fecture|H[ôo]pital|CHU|Minist[èe]re|Cellule|Autorit[ée]|Haute|Lyc[ée]e|Coll[èe]ge|Programme|Projet)\b/i;
const TITRE_RE = /^(Le|La)\s+(Directeur|Directrice|Pr[ée]sident|Pr[ée]sidente|Maire|Doyen|Recteur|Rectrice|Secr[ée]taire g[ée]n[ée]ral|Administrateur|Administratrice|Chef|Coordonnateur|Coordonnatrice|Ministre|Pr[ée]fet)\b.*$/i;

function preposition(institution: string): string {
  if (/^[aeiouyhéèêâîôûœ]/i.test(institution)) return "de l'";
  if (/^(Direction|Soci[ée]t[ée]|Caisse|Mairie|Commune|Pr[ée]fecture|Cour|Chambre|Banque|Mutuelle|Cellule|Haute)\b/i.test(institution)) return "de la ";
  return "du ";
}

/** Ville d'expédition : « Bouaké, le 3 novembre 2026 », même collée aux références dans un PDF. */
function villeDuCourrier(text: string, b: ReturnType<typeof decouperCourrier>): string {
  if (b.lieu && !/^(le|la)$/i.test(b.lieu)) return b.lieu;
  const head = text.split("\n").slice(0, 30).join("\n");
  return head.match(new RegExp(`(?<![/\\p{L}])(\\p{Lu}[\\p{L}'-]+(?: \\p{Lu}[\\p{L}'-]+)?),\\s*le\\s+\\d{1,2}(?:er)?\\s+(?:${MOIS_RE})`, "u"))?.[1] ?? "";
}

/** Sigle de l'organisme cité dans le corps : « du CROU-B », « de l'UNA ». */
function sigleDuCourrier(text: string): string {
  const m = sentences(text).join(" ").match(/\b(?:du|de la|de l'|l'|au|le|la)\s*([A-Z][A-Z0-9]{1,9}(?:-[A-Z0-9]{1,4})?)\b(?![a-zà-ÿ])/);
  return m && !/^(MFB|DGBF|DCB|FCFA|MESRS|CFA)$/.test(m[1]) ? m[1] : "";
}

type Expediteur = { titre: string; institution: string; sigle: string; ville: string };

function expediteurDuCourrier(text: string, b: ReturnType<typeof decouperCourrier>): Expediteur | null {
  const lignes = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const head = lignes.slice(0, 25);
  const institution = head.find((l) => INSTITUTION_RE.test(l) && !/^Minist[èe]re/i.test(l) && l.length < 120);
  const titreLigne = [...b.signature.split("\n"), ...head].map((l) => l.trim()).find((l) => TITRE_RE.test(l));
  if (!institution || !titreLigne) return null;
  const m = titreLigne.match(TITRE_RE)!;
  return {
    titre: `${m[1].toLowerCase() === "la" ? "la" : "le"} ${m[2][0].toUpperCase()}${m[2].slice(1).toLowerCase()}`,
    institution: institution.replace(/[,;]$/, ""),
    sigle: sigleDuCourrier(text),
    ville: villeDuCourrier(text, b),
  };
}

/** Bloc destinataire de la réponse, à la manière des courriers signés : « A / Monsieur le Directeur / du … (SIGLE) / V I L L E ». */
function destinataireDepuisExpediteur(e: Expediteur | null): string {
  if (!e) return "";
  const civ = e.titre.startsWith("la ") ? "Madame la" : "Monsieur le";
  const sigle = e.sigle && !e.institution.includes(e.sigle) ? ` (${e.sigle})` : "";
  const ville = e.ville ? `\n\n${villeEspacee(e.ville)}` : "";
  return `A\n${civ} ${e.titre.replace(/^(le|la) /, "")}\n${preposition(e.institution)}${e.institution}${sigle}${ville}`;
}

/** « J'ai l'honneur de vous transmettre… » devient « Le Directeur du CROU-B transmet… ». */
function troisiemePersonne(phrase: string, sujet: string): string {
  const m = phrase.match(/^J'ai l'honneur de (?:vous )?(\p{L}+)\b\s*(.*)$/u);
  if (!m) return phrase;
  const verbe = m[1].toLowerCase();
  const conj = /mettre$/.test(verbe) ? verbe.replace(/mettre$/, "met") : /er$/.test(verbe) ? verbe.replace(/er$/, "e") : verbe;
  return `${sujet} ${conj}${m[2].startsWith(",") ? "" : " "}${m[2]}`.replace(/\s+/g, " ");
}

/** Analyse d'un dossier imputé en mode démo, à partir du texte lu dans les pièces. */
export function analyserDossierDemo(pieces: { nom: string; role: string; texte: string }[]): Analyse {
  const dossier = pieces.filter((p) => p.role === "dossier");
  const principal = dossier.find((p) => p.texte.length > 80) ?? pieces.find((p) => p.texte.length > 80);
  const text = principal?.texte ?? "";
  const all = pieces.map((p) => p.texte).join("\n\n");
  const b = decouperCourrier(text);

  const expediteur = expediteurDuCourrier(text, b);
  const demandeur = destinataireDepuisExpediteur(expediteur);
  const date = text.match(DATE_RE);
  const ref =
    text.match(/\bN°\s*([0-9][\w-]*\/[^\s,;]+)/)?.[1] ??
    text.match(/(?:n\s*\/\s*r[ée]f\.?|r[ée]f(?:[ée]rence)?|dossier n°)\s*[.:]?\s*([^\n]{2,60})/i)?.[1]?.trim() ??
    "";
  const ss = sentences(b.corps.join(" ") || text);
  const demandes = ss.filter((s) => DEMANDE_RE.test(s) || s.endsWith("?")).slice(0, 6);
  const lignesTout = all.split("\n").map((l) => l.trim());
  const instructionExplicite = all.match(/instructions?\s+(?:du|de M(?:onsieur|\.)\s+le)\s+directeur\s*:\s*([^\n]+(?:\n(?![^\n]*:)[^\n]+)*)/i)?.[1];
  const instruction =
    instructionExplicite?.replace(/\s+/g, " ").trim() ??
    lignesTout
      .filter((l) => IMPUTATION_RE.test(l) && l.length < 160 && !/^fiche d'imputation$/i.test(l) && !/^imput[ée]e? [àa]\b/i.test(l))
      .slice(0, 3)
      .join(" ");
  const echeance =
    lignesTout.find((l) => ECHEANCE_RE.test(l) && l.length < 120)?.replace(/^(d[ée]lai|[ée]ch[ée]ance)\s*:\s*/i, "") ??
    sentences(all).find((s) => ECHEANCE_RE.test(s)) ??
    "";
  const sansTexte = pieces.filter((p) => !p.texte.trim()).map((p) => p.nom);
  const dateTexte = date ? `${date[1]} ${date[2].toLowerCase()} ${date[3]}` : "";

  const points = [
    ...(sansTexte.length
      ? [
          `Pièces dont le texte n'a pas pu être lu (scan pâle ou photo floue) : ${sansTexte.join(", ")}. Déposez une version plus nette, ou le fichier Word.`,
        ]
      : []),
    demandeur ? "Vérifier le destinataire de la réponse." : "Compléter le destinataire de la réponse.",
    dateTexte ? "" : "Retrouver la date du courrier reçu.",
    ref ? "" : "Retrouver le numéro du courrier reçu.",
    instruction ? "" : "Relever l'instruction du Directeur portée sur la fiche d'imputation.",
  ].filter(Boolean);

  const sujet = expediteur
    ? `${expediteur.titre[0].toUpperCase()}${expediteur.titre.slice(1)} ${expediteur.sigle ? preposition(expediteur.sigle) + expediteur.sigle : preposition(expediteur.institution) + expediteur.institution}`
    : "L'expéditeur";
  const resume = ss
    .slice(0, 2)
    .map((x) => troisiemePersonne(x, sujet))
    .join(" ");

  return {
    resume: resume || "Aucun texte lisible dans les pièces.",
    demandeur,
    appel: demandeur ? appelDepuisDestinataire(demandeur) : "",
    dateCourrier: dateTexte,
    refCourrier: ref,
    objetCourrier: b.objet,
    demandes,
    instructionDirecteur: instruction,
    echeance,
    elements: pieces
      .filter((p) => p.role === "justificatif")
      .map((p) => `${p.nom} : ${sentences(p.texte)[0] ?? "pièce à examiner"}`),
    pieces: pieces.map((p) => ({ nom: p.nom, apport: sentences(p.texte)[0] ?? "Contenu non lu." })),
    pointsAVerifier: points,
    orientation: "Précisez dans les consignes la suite à donner : favorable, défavorable ou demande de régularisation.",
    objetReponse: b.objet ? (/^(votre|vos)\b/i.test(b.objet) ? b.objet : `Votre ${b.objet.charAt(0).toLowerCase()}${b.objet.slice(1)}`) : "",
    typeReponse: typeDeCourrier(dossier.map((p) => p.texte).join("\n\n") || all),
  };
}

/** La raison donnée après « Refuser : … » ou « Accorder, car … ». */
function motif(r: string): string {
  return r.replace(/^(car|parce que|puisque|en effet,?)\s+/i, "").replace(/[.;]\s*$/, "").trim();
}

/** « ne pas donner suite : le virement exige… » : la raison passe devant, avec « Or, », comme dans les courriers signés. */
function avecMotif(r: string, debut: string, lien = "Au regard de ce qui précède, il paraît indiqué de"): string {
  if (!r) return `${debut} [à compléter].`;
  const [action, ...raison] = r.split(/\s+:\s+/);
  return raison.length ? `Or, ${motif(raison.join(" : "))}. ${lien} ${action}.` : `${debut} ${r}.`;
}

const VERBES: [RegExp, (rest: string, genre: Genre) => string][] = [
  [/^(accepter|accorder|donner une suite favorable|valider|viser)\b\s*/i, (r, g) =>
    (r ? `L'examen du dossier fait ressortir que ${motif(r)}. ` : "") +
    (g === "note"
      ? `${r ? "Par conséquent" : "Au regard de ce qui précède"}, il paraît indiqué d'accorder une suite favorable à la demande.`
      : `${r ? "Par conséquent, j'ai" : "J'ai"} l'honneur de porter à votre connaissance qu'une suite favorable est réservée à votre demande.`)],
  [/^(refuser|rejeter|d[ée]cliner|ne pas donner suite)\b\s*/i, (r, g) =>
    (r ? `Or, ${motif(r)}. ` : "") +
    (g === "note"
      ? "Au regard de ce qui précède, il paraît indiqué de ne pas réserver une suite favorable à la demande."
      : "Au vu de ce qui précède, votre demande ne peut recevoir une suite favorable.")],
  [/^(sugg[ée]rer|inviter [àa]|conseiller)\b\s*(de\s+|d')?/i, (r) => avecMotif(r, "Toutefois, je vous suggère de", "A cet effet, je vous suggère de")],
  [/^(proposer)\b\s*(de\s+|d')?/i, (r) => avecMotif(r, "Au regard de ce qui précède, il paraît indiqué de")],
  [/^(demander|r[ée]clamer|solliciter)\b\s*/i, (r) => `Je vous saurais gré de bien vouloir me faire parvenir ${r || "[à compléter : pièces attendues]"}.`],
  [/^(rappeler)\b\s*(que\s+)?/i, (r) => `Je vous rappelle que ${r || "[à compléter]"}.`],
  [/^(informer|indiquer|pr[ée]ciser|signaler)\b\s*(que\s+)?/i, (r) => `J'ai l'honneur de porter à votre connaissance que ${r || "[à compléter]"}.`],
  [/^(transmettre|envoyer|joindre)\b\s*/i, (r) => `Je vous prie de trouver ci-joint ${r || "les pièces demandées"}.`],
];

/** Élision après « que » et « de » : « que aucune » devient « qu'aucune », « de informer » devient « d'informer ». */
function elider(t: string): string {
  return t.replace(/\b(qu|d)e ([aeiouyéèêëàâîïôûœAEIOUYÉÈÊÀÂÎÔÛŒ])/g, "$1'$2");
}

function phrase(consigne: string, genre: Genre): string {
  const c = consigne.trim().replace(/^[-•*]\s*/, "").replace(/[.;]\s*$/, "");
  for (const [re, build] of VERBES) {
    if (re.test(c)) return elider(build(c.replace(re, "").replace(/^[:,;–—-]\s*/, "").trim(), genre));
  }
  return `${c[0].toUpperCase()}${c.slice(1)}.`;
}

/** Sigle entre parenthèses dans un bloc destinataire : « (UNA) ». */
function sigle(dest: string): string | null {
  return dest.match(/\(([A-ZÀ-Ý0-9-]{2,})\)/)?.[1] ?? null;
}

/** « A / Monsieur le Directeur / du … (CROU-B) » devient « le Directeur du CROU-B ». */
function auteur(demandeur: string): string {
  const lignes = demandeur.split("\n").map((l) => l.trim()).filter(Boolean);
  const titre = lignes.find((l) => /^(Monsieur|Madame)\s+(le|la)\s+/i.test(l));
  const organisme = lignes.find((l) => /^(du|de la|de l'|des)\s*/i.test(l));
  if (!titre) return "[à compléter : auteur]";
  const qui = titre.replace(/^(Monsieur|Madame)\s+/i, "");
  const s = organisme ? sigle(organisme) : null;
  return `${qui}${organisme ? ` ${s ? preposition(s) + s : organisme}` : ""}`;
}

/** Projet de réponse ou de note en mode démo, assemblé à partir des consignes et de formules d'usage. */
export function redigerDemo(input: {
  genre: Genre;
  analyse: Analyse | null;
  consignes: string;
  ton: Ton;
  modele: { genre: Genre; appel: string; politesse: string; destinataire: string; ampliation: string } | null;
  pj: string[];
}): Redaction {
  const a = input.analyse;
  const note = input.genre === "note";
  // Un modèle d'un autre genre (une note pour un courrier, ou l'inverse) ne sert pas pour les formules.
  const modele = input.modele && input.modele.genre === input.genre ? input.modele : null;
  const destinataire = note
    ? modele?.destinataire || "NOTE A\nMONSIEUR LE DIRECTEUR"
    : a?.demandeur || "A\n[à compléter : destinataire]";
  const appel = note ? "" : a?.appel || "[à compléter : formule d'appel],";
  const corps: string[] = [];
  const acte = a?.refCourrier ? ` N°${a.refCourrier}` : "";
  const date = a?.dateCourrier ? ` en date du ${a.dateCourrier}` : "";
  const objet = a?.objetCourrier ? a.objetCourrier.charAt(0).toLowerCase() + a.objetCourrier.slice(1) : "";
  if (note) {
    corps.push(`Par courrier${acte}${date}, ${auteur(a?.demandeur ?? "")} a transmis ${objet ? `un dossier relatif à : ${objet}` : "[à compléter : objet]"}.`);
  } else {
    corps.push(`Par courrier${acte}${date}, vous m'avez transmis ${objet ? `votre ${objet.replace(/^(votre|vos)\s+/i, "")}` : "[à compléter : objet de votre demande]"}.`);
  }
  const consignes = input.consignes
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  const phrases = consignes.map((c) => phrase(c, input.genre));
  // Dans la note, la première observation suit « Après analyse, il ressort que… » au lieu d'un « Or, » isolé.
  if (note && phrases.length) {
    const m = phrases[0].match(/^(?:Or, |L'examen du dossier fait ressortir que )(.+)$/s);
    const libre = !VERBES.some(([re]) => re.test(consignes[0].replace(/^[-•*]\s*/, "")));
    if (m) phrases[0] = `Après analyse, il ressort que ${m[1]}`;
    else if (libre) phrases[0] = elider(`Après analyse, il ressort que ${phrases[0].charAt(0).toLowerCase()}${phrases[0].slice(1)}`);
  }
  if (phrases.length) corps.push(...phrases);
  else corps.push("[à compléter : analyse et réponse sur le fond. Indiquez vos consignes pour que Le rédacteur la prépare.]");
  if (input.ton === "ferme" && !note) corps.push("Je vous demande de bien vouloir prendre les dispositions nécessaires dans les meilleurs délais.");

  const politesse = note
    ? modele?.politesse || FORMULE_NOTE
    : modele?.politesse
      ? adapterPolitesse(modele.politesse, modele.appel, appel)
      : politesseDefaut(appel);

  // L'ampliation du modèle est adaptée au nouveau destinataire (« Contrôleur Budgétaire UNA » devient « … CROU-K »).
  let ampliation = modele?.ampliation?.split("\n").filter(Boolean) ?? [];
  const ancien = modele ? sigle(modele.destinataire) : null;
  const nouveau = sigle(destinataire);
  if (ancien && nouveau) ampliation = ampliation.map((l) => l.replaceAll(ancien, nouveau));
  else if (ancien) ampliation = ampliation.map((l) => (l.includes(ancien) ? l.replace(ancien, "[à compléter]") : l));

  return {
    objet: (note ? a?.objetCourrier : a?.objetReponse) || "[à compléter : objet]",
    vref: "",
    destinataire,
    appel,
    corps,
    politesse,
    pj: input.pj,
    ampliation: note ? [] : ampliation,
    remarques: [
      "Projet assemblé à partir de vos consignes et des formules de vos courriers signés : complétez et relisez le fond avant signature.",
      ...(a?.pointsAVerifier.filter((p) => !p.startsWith("Mode démo")) ?? []),
    ],
  };
}

/** Retouches possibles sans IA. */
export function retoucherDemo(r: Redaction, instruction: string): Redaction | null {
  const i = instruction.toLowerCase();
  if (/court|bref|concis|r[ée]sum/.test(i)) {
    return { ...r, corps: r.corps.filter((p) => !/^Je vous demande de bien vouloir prendre les dispositions/.test(p)) };
  }
  if (/ferme|s[ée]v[èe]re|strict/.test(i)) {
    return {
      ...r,
      corps: r.corps.map((p) =>
        p
          .replace(/Je vous saurais gré de bien vouloir/g, "Je vous demande de")
          .replace(/Je vous prie de bien vouloir/g, "Je vous demande de")
          .replace(/je vous suggère de/g, "je vous demande de"),
      ),
    };
  }
  if (/courtois|doux|aimable|poli/.test(i)) {
    return {
      ...r,
      corps: r.corps.map((p) => p.replace(/Je vous demande de/g, "Je vous saurais gré de bien vouloir").replace(/je vous demande de/g, "je vous suggère de")),
    };
  }
  return null;
}

/**
 * Un texte lu est-il lisible ? Sert à repérer :
 * - la couche de texte d'un PDF qui ne donne que des signes sans suite (polices mal encodées, texte d'un
 *   ancien scanner) : le PDF est alors lu comme un scan ;
 * - la lecture d'une page scannée de travers (couchée ou à l'envers) : la page est alors relue tournée.
 * Sans dépendance : utilisé par le serveur et par la page.
 */

/** Mots-outils du français : un vrai texte en contient beaucoup, une suite de signes presque jamais. */
const MOTS_OUTILS = new Set(
  (
    "a au aux avec ce ces cette d dans de des du elle en est et il je l la le les leur ma mon ne nos notre nous " +
    "on ou par pas pour qu que qui sa se ses son sur ta un une vos votre vous y ainsi afin apres avant comme " +
    "donc entre mais meme ni or plus selon sous si tout tous"
  ).split(" "),
);

const VOYELLE = /[aeiouyàâäéèêëîïôöùûüÿœæ]/i;

/** Un morceau de mot (entre deux « / », « - », « . » ou apostrophes) qui peut exister en français. */
function morceauPlausible(m: string): boolean {
  if (!m || /^\d+$/.test(m) || m.length <= 2) return true;
  if (/\d/.test(m)) return /^\d+(?:er|re|e|ème|eme|nd|nde|è)$/i.test(m) || /^n°\d+$/i.test(m);
  if (!/^\p{L}+$/u.test(m)) return false;
  // Sigle en capitales (DGBF, CROU, FNLS) ou mot avec une voyelle.
  return (m === m.toUpperCase() && m.length <= 12) || VOYELLE.test(m);
}

/** Les villes écrites en capitales espacées (« B O U A K E ») ne forment qu'un mot. */
function resserrer(texte: string): string {
  return texte.replace(/(?<![\p{L}\d])\p{Lu}(?: \p{Lu}){2,}(?![\p{L}\d])/gu, (m) => m.replace(/ /g, ""));
}

/** Mesures sur les mots d'un texte : part de mots-outils, de nombres et de suites de signes. */
export function mesurer(texte: string): { mots: number; outils: number; nombres: number; signes: number } {
  const jetons = resserrer(texte.normalize("NFC"))
    .split(/[\s ]+/)
    .map((j) => j.replace(/^[«"“(\[]+|[»"”)\].,;:!?…]+$/g, ""))
    .filter(Boolean);
  let outils = 0;
  let nombres = 0;
  let signes = 0;
  for (const j of jetons) {
    // Caractères de contrôle, zone privée d'Unicode, caractère de remplacement : police mal encodée.
    if (/[\u0000-\u0008\u000e-\u001f-�]/u.test(j)) {
      signes++;
      continue;
    }
    // Nombres, montants, et traits ou blancs à remplir (« __________ », « ---------- »).
    if (/^[\d\s.,/%°-]+$/u.test(j) || /^[_\-–—.]{3,}$/u.test(j)) {
      nombres++;
      continue;
    }
    // Une lettre isolée (hors « à », « a », « y ») est le plus souvent un débris de lecture.
    if (j.length === 1 && !/^[àay]$/i.test(j)) {
      signes++;
      continue;
    }
    const morceaux = j.split(/[/.\-'’°_]+/);
    if (j.length > 1 && morceaux.some((p) => MOTS_OUTILS.has(p.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")))) outils++;
    // Un mot, un sigle ou une référence (« MFB/DGBF/DCB », « N°033/MERS/UNA ») : lettres, chiffres et séparateurs.
    const mot = /^[\p{L}\d'’.\-/°_]+$/u.test(j) && morceaux.filter(morceauPlausible).length >= 0.75 * morceaux.length;
    if (!mot) signes++;
  }
  return { mots: jetons.length, outils, nombres, signes };
}

/**
 * Note de lisibilité, de 0 à 100 : mots du français, nombres et références comptent ; les suites de signes
 * sans voyelle ni sens font baisser la note.
 */
export function noteLisibilite(texte: string): number {
  const m = mesurer(texte);
  if (!m.mots) return 0;
  const propres = 1 - m.signes / m.mots;
  // Un courrier compte environ un quart de mots-outils. Un tableau en compte peu, mais il est fait de nombres
  // propres : ils ne comptent que si le texte n'est pas encombré de débris.
  const outils = m.outils / m.mots / 0.12;
  const nombres = propres >= 0.85 ? m.nombres / m.mots / 0.4 : 0;
  return Math.round(100 * propres * Math.min(1, Math.max(outils, nombres)));
}

/** Seuil sous lequel un texte est jugé illisible. */
export const SEUIL_LISIBLE = 55;

export function lisible(texte: string): boolean {
  return noteLisibilite(texte) >= SEUIL_LISIBLE;
}

/**
 * Retire d'un texte lu sur un scan les lignes faites de débris (tampons, signatures, armoiries, traits) :
 * une ligne dont la moitié des éléments ne sont ni des mots ni des nombres.
 */
export function sansDebris(texte: string): string {
  return texte
    .split("\n")
    .filter((ligne) => {
      const t = resserrer(ligne.trim());
      if (!t || /^[AÀ]$/.test(t)) return true;
      const m = mesurer(t);
      // Une ligne utile a peu de débris et au moins un vrai mot, un nombre ou un trait à remplir.
      return m.signes / m.mots < 0.5 && /\p{L}{3,}|\d{2,}|[_\-–—]{3,}/u.test(t);
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

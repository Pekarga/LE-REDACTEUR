/**
 * OCR : lecture des scans sur l'ordinateur, sans Internet ni clé. pdf.js affiche les pages d'un PDF,
 * Tesseract (reconnaissance de caractères, français) en lit le texte. Les fichiers viennent de
 * public/ocr (copiés par scripts/copier-ocr.mjs). La lecture tourne en arrière-plan (LecteurScans) pour
 * les modèles et les pièces, et à la demande dans la page OCR.
 * Une page scannée couchée ou à l'envers donne une suite de signes : elle est relue tournée.
 */
import { SEUIL_LISIBLE, noteLisibilite } from "@/lib/lisibilite";
import { affinerTraits, effacerFilets, retirerPoussieres } from "@/lib/nettoyage-image";
import { texteMisEnPage, type LigneLue } from "@/lib/ocr-texte";
import { pageAFilets, texteDePagePdf, type ItemPdf } from "@/lib/tableaux-pdf";

type PdfPage = {
  getViewport: (o: { scale: number }) => { width: number; height: number };
  getTextContent: () => Promise<{ items: ItemPdf[] }>;
  getOperatorList?: () => Promise<{ fnArray: ArrayLike<number>; argsArray: unknown[] }>;
  view?: number[];
  render: (o: { canvasContext: CanvasRenderingContext2D; viewport: unknown; canvas?: HTMLCanvasElement }) => {
    promise: Promise<void>;
  };
  cleanup?: () => void;
};
type PdfDoc = { numPages: number; getPage: (n: number) => Promise<PdfPage> };
type PdfTache = { promise: Promise<PdfDoc>; destroy?: () => Promise<void> };
type PdfJs = {
  GlobalWorkerOptions: { workerSrc: string };
  OPS?: { constructPath?: number };
  getDocument: (o: { data: Uint8Array } & Record<string, unknown>) => PdfTache;
};
type TessBoite = { x0: number; y0: number; x1: number; y1: number };
type TessBloc = {
  paragraphs?: { lines?: { words?: { text: string; confidence: number; bbox: TessBoite }[] }[] }[];
};
type TessWorker = {
  recognize: (
    image: HTMLCanvasElement | Blob,
    options?: Record<string, unknown>,
    output?: Record<string, boolean>,
  ) => Promise<{ data: { text: string; blocks?: TessBloc[] | null } }>;
  terminate: () => Promise<void>;
};
type Tess = { createWorker: (lang: string, oem: number, options: Record<string, unknown>) => Promise<TessWorker> };

/** Pages lues au plus par fichier en arrière-plan : un courrier signé tient en quelques pages. */
const PAGES_MAX = 8;
/** Largeur de rendu d'une page (en pixels) : environ 200 points par pouce pour une page A4. */
const LARGEUR = 1700;
/** Plus grand côté d'une photo, une fois mise à l'échelle. */
const COTE_MAX = 3200;

const url = (p: string) => new URL(p, window.location.href).href;

let pdfjsCharge: Promise<PdfJs> | null = null;
function pdfjs(): Promise<PdfJs> {
  // Import d'un module servi tel quel (public/ocr), hors de l'assemblage de l'appli.
  const importer = new Function("u", "return import(u)") as (u: string) => Promise<PdfJs>;
  pdfjsCharge ??= importer(url("/ocr/pdf.min.mjs")).then((m) => {
    m.GlobalWorkerOptions.workerSrc = url("/ocr/pdf.worker.min.mjs");
    return m;
  });
  return pdfjsCharge;
}

let tesseractCharge: Promise<Tess> | null = null;
function tesseract(): Promise<Tess> {
  tesseractCharge ??= new Promise<Tess>((resolve, reject) => {
    const w = window as unknown as { Tesseract?: Tess };
    if (w.Tesseract) return resolve(w.Tesseract);
    const s = document.createElement("script");
    s.src = url("/ocr/tesseract.min.js");
    s.onload = () => (w.Tesseract ? resolve(w.Tesseract) : reject(new Error("Lecture des scans indisponible.")));
    s.onerror = () => reject(new Error("Lecture des scans indisponible."));
    document.head.appendChild(s);
  });
  return tesseractCharge;
}

async function nouveauLecteur(): Promise<TessWorker> {
  const T = await tesseract();
  return T.createWorker("fra", 1, {
    workerPath: url("/ocr/worker.min.js"),
    corePath: url("/ocr/core"),
    langPath: url("/ocr/lang"),
    gzip: true,
    cacheMethod: "none",
  });
}

const estPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);

async function pageEnImage(page: PdfPage): Promise<HTMLCanvasElement> {
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(4, LARGEUR / base.width) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport, canvas }).promise;
  return canvas;
}

/** Une photo, redressée selon son orientation (téléphone) et mise à une taille lisible. */
async function imageEnCanvas(fichier: File): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(fichier, { imageOrientation: "from-image" });
  // Une petite image est agrandie (les lettres doivent faire une vingtaine de pixels), une grande réduite.
  const echelle = Math.min(COTE_MAX / Math.max(bmp.width, bmp.height), Math.max(1, Math.min(2, LARGEUR / Math.min(bmp.width, bmp.height))));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * echelle);
  canvas.height = Math.round(bmp.height * echelle);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return canvas;
}

function tourner(source: HTMLCanvasElement, angle: 90 | 180 | 270): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = angle === 180 ? source.width : source.height;
  canvas.height = angle === 180 ? source.height : source.width;
  const ctx = canvas.getContext("2d")!;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((angle * Math.PI) / 180);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return canvas;
}

/**
 * Prépare une page avant la lecture :
 * - les cachets, dates tamponnées et signatures à l'encre bleue ou violette sont effacés (ils se superposent
 *   au texte et donnent des signes sans suite). Le texte imprimé, noir ou gris, n'est pas touché ; le rouge
 *   et le vert (drapeau, en-tête) non plus ;
 * - sur une photocopie ou un fax, les points isolés sont effacés et les traits épaissis amincis
 *   (lib/nettoyage-image.ts). Un scan propre n'est pas modifié.
 */
function preparerPage(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return false;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  let change = false;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const max = r > g ? (r > b ? r : b) : g > b ? g : b;
    const min = r < g ? (r < b ? r : b) : g < b ? g : b;
    const chroma = max - min;
    // Bleu (le bleu domine, sans être le bleu marine très sombre d'un texte imprimé) ou violet (rouge et
    // bleu forts, vert faible).
    const bleu = chroma >= 45 && max === b && b >= 110;
    const violet = chroma >= 45 && r > g + 30 && b > g + 30 && b >= r - 40;
    if (!bleu && !violet) continue;
    d[i] = d[i + 1] = d[i + 2] = 255;
    change = true;
  }
  // Les filets d'un tableau, avant les poussières : coupés en morceaux, ils passeraient pour des taches.
  const grille = effacerFilets(d, canvas.width, canvas.height) > 0;
  if (grille) change = true;
  if (retirerPoussieres(d, canvas.width, canvas.height)) change = true;
  if (affinerTraits(d, canvas.width, canvas.height)) change = true;
  if (change) ctx.putImageData(img, 0, 0);
  return grille;
}

function lignesDe(blocs: TessBloc[] | null | undefined): LigneLue[] {
  const lignes: LigneLue[] = [];
  let paragraphe = 0;
  for (const b of blocs ?? []) {
    for (const p of b.paragraphs ?? []) {
      paragraphe++;
      for (const l of p.lines ?? []) {
        lignes.push({
          paragraphe,
          mots: (l.words ?? []).map((w) => ({ texte: w.text, confiance: w.confidence, boite: w.bbox })),
        });
      }
    }
  }
  return lignes;
}

/**
 * Le texte d'une image, remis en forme d'après la position des mots (colonnes, marges, paragraphes), et
 * sa note de lisibilité. La note est prise sur le texte brut : le tri des mots douteux rendrait presque
 * lisible la lecture d'une page tournée, et le bon sens de lecture ne serait plus reconnu.
 */
async function reconnaitre(image: HTMLCanvasElement, lecteur: TessWorker, grille: boolean): Promise<{ texte: string; note: number; brut: string }> {
  const { data } = await lecteur.recognize(image, {}, { text: true, blocks: true });
  const lignes = lignesDe(data.blocks);
  const texte = lignes.length ? texteMisEnPage(lignes, image.width, image.height, grille) : data.text;
  return { texte, note: noteLisibilite(data.text), brut: data.text };
}

/**
 * Lit une page. Si le texte obtenu n'est qu'une suite de signes (page couchée ou à l'envers dans le
 * scanner), la page est relue tournée d'un quart de tour, dans l'autre sens, puis retournée, et la
 * lecture la plus lisible est gardée.
 */
async function lirePage(page: HTMLCanvasElement, lecteur: TessWorker): Promise<string> {
  const grille = preparerPage(page);
  let meilleur = await reconnaitre(page, lecteur, grille);
  // Une page blanche ou presque n'a pas besoin d'être retournée.
  if (meilleur.note >= SEUIL_LISIBLE || meilleur.brut.replace(/\s/g, "").length < 30) return meilleur.texte;
  for (const angle of [90, 270, 180] as const) {
    const tournee = tourner(page, angle);
    const lu = await reconnaitre(tournee, lecteur, grille);
    tournee.width = tournee.height = 0;
    if (lu.note > meilleur.note) meilleur = lu;
    if (meilleur.note >= SEUIL_LISIBLE) break;
  }
  return meilleur.texte;
}

function nettoyer(texte: string): string {
  return texte
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Le texte d'une page de PDF qui en contient un vrai (PDF tiré de Word) : inutile de la lire en image. */
async function coucheTexte(page: PdfPage, chemin?: number): Promise<string> {
  try {
    const { items } = await page.getTextContent();
    const texte = items.map((i) => (i.str ?? "") + (i.hasEOL ? "\n" : "")).join("");
    if (texte.replace(/\s/g, "").length < 40 || noteLisibilite(texte) < SEUIL_LISIBLE) return "";
    // Ses tableaux, en lignes et colonnes (lib/tableaux-pdf.ts).
    let grille = false;
    if (chemin !== undefined && page.getOperatorList) {
      const ops = await page.getOperatorList().catch(() => null);
      if (ops) grille = pageAFilets(ops.fnArray, ops.argsArray, chemin);
    }
    return page.view ? texteDePagePdf(items, page.view[3], grille) : texte;
  } catch {
    return "";
  }
}

/** Lecteur de texte (Tesseract, français), gardé ouvert pour lire une série de fichiers. */
export type Lecteur = TessWorker;

export async function ouvrirLecteur(): Promise<Lecteur> {
  return nouveauLecteur();
}

export type Lu = { texte: string; pages: number; pagesTotal: number };

/**
 * Lit le texte d'un scan (PDF, page par page) ou d'une photo. etat reçoit la page en cours, pour l'afficher.
 * Les pages d'un PDF qui ont déjà un vrai texte sont reprises telles quelles.
 */
export async function lireDocument(
  fichier: File,
  lecteur: Lecteur,
  etat?: (page: string) => void,
  pagesMax = PAGES_MAX,
): Promise<Lu> {
  if (!estPdf(fichier)) {
    etat?.("");
    const image = await imageEnCanvas(fichier);
    try {
      return { texte: nettoyer(await lirePage(image, lecteur)), pages: 1, pagesTotal: 1 };
    } finally {
      image.width = image.height = 0;
    }
  }
  const lib = await pdfjs();
  const tache = lib.getDocument({
    data: new Uint8Array(await fichier.arrayBuffer()),
    // Décodeurs des images en noir et blanc (CCITT, JBIG2) et JPEG 2000 : sans eux, la page scannée
    // par un photocopieur s'affiche blanche et rien n'est lu.
    wasmUrl: url("/ocr/wasm/"),
    iccUrl: url("/ocr/iccs/"),
    cMapUrl: url("/ocr/cmaps/"),
    cMapPacked: true,
    standardFontDataUrl: url("/ocr/standard_fonts/"),
  });
  try {
    const doc = await tache.promise;
    const n = Math.min(doc.numPages, pagesMax);
    const textes: string[] = [];
    for (let p = 1; p <= n; p++) {
      etat?.(n > 1 ? `page ${p}/${n}` : "");
      const page = await doc.getPage(p);
      const deja = await coucheTexte(page, lib.OPS?.constructPath);
      if (deja) {
        textes.push(deja);
      } else {
        const canvas = await pageEnImage(page);
        textes.push(await lirePage(canvas, lecteur));
        canvas.width = canvas.height = 0;
      }
      page.cleanup?.();
    }
    return { texte: nettoyer(textes.join("\n\n")), pages: n, pagesTotal: doc.numPages };
  } finally {
    await tache.destroy?.().catch(() => {});
  }
}

/** Lit le texte d'un scan (PDF sans texte, ses 8 premières pages) ou d'une photo. */
export async function lireFichier(fichier: File, lecteur: Lecteur, etat?: (page: string) => void): Promise<string> {
  return (await lireDocument(fichier, lecteur, etat)).texte;
}

/*
 * Une lecture demandée par l'agent (page OCR) passe avant la lecture des scans en arrière-plan : celle-ci
 * attend, entre deux fichiers, que l'agent ait fini. Deux lectures à la fois ralentiraient tout l'ordinateur.
 */
let demandes = 0;
let reveils: (() => void)[] = [];

/** Signale une lecture demandée ; la fonction rendue la termine. */
export function lectureDemandee(): () => void {
  demandes++;
  let fini = false;
  return () => {
    if (fini) return;
    fini = true;
    demandes--;
    if (!demandes) {
      const r = reveils;
      reveils = [];
      r.forEach((f) => f());
    }
  };
}

export function lecturesDemandees(): boolean {
  return demandes > 0;
}

export function apresLecturesDemandees(): Promise<void> {
  return demandes ? new Promise((ok) => reveils.push(ok)) : Promise.resolve();
}

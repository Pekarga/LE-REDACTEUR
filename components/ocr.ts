/**
 * OCR : lecture des scans sur l'ordinateur, sans Internet ni clé. pdf.js affiche les pages d'un PDF,
 * Tesseract (reconnaissance de caractères, français) en lit le texte. Les fichiers viennent de
 * public/ocr (copiés par scripts/copier-ocr.mjs). La lecture tourne en arrière-plan (LecteurScans) pour
 * les modèles et les pièces, et à la demande dans la page OCR.
 * Une page scannée couchée ou à l'envers donne une suite de signes : elle est relue tournée.
 */
import { SEUIL_LISIBLE, noteLisibilite } from "@/lib/lisibilite";

type PdfPage = {
  getViewport: (o: { scale: number }) => { width: number; height: number };
  getTextContent: () => Promise<{ items: { str?: string; hasEOL?: boolean }[] }>;
  render: (o: { canvasContext: CanvasRenderingContext2D; viewport: unknown; canvas?: HTMLCanvasElement }) => {
    promise: Promise<void>;
  };
  cleanup?: () => void;
};
type PdfDoc = { numPages: number; getPage: (n: number) => Promise<PdfPage> };
type PdfTache = { promise: Promise<PdfDoc>; destroy?: () => Promise<void> };
type PdfJs = {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (o: { data: Uint8Array }) => PdfTache;
};
type TessWorker = {
  recognize: (image: HTMLCanvasElement | Blob) => Promise<{ data: { text: string } }>;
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
 * Lit une page. Si le texte obtenu n'est qu'une suite de signes (page couchée ou à l'envers dans le
 * scanner), la page est relue tournée d'un quart de tour, dans l'autre sens, puis retournée, et la
 * lecture la plus lisible est gardée.
 */
async function lirePage(page: HTMLCanvasElement, lecteur: TessWorker): Promise<string> {
  let meilleur = (await lecteur.recognize(page)).data.text;
  let note = noteLisibilite(meilleur);
  // Une page blanche ou presque n'a pas besoin d'être retournée.
  if (note >= SEUIL_LISIBLE || meilleur.replace(/\s/g, "").length < 30) return meilleur;
  for (const angle of [90, 270, 180] as const) {
    const tournee = tourner(page, angle);
    const texte = (await lecteur.recognize(tournee)).data.text;
    tournee.width = tournee.height = 0;
    const n = noteLisibilite(texte);
    if (n > note) {
      meilleur = texte;
      note = n;
    }
    if (note >= SEUIL_LISIBLE) break;
  }
  return meilleur;
}

function nettoyer(texte: string): string {
  return texte
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Le texte d'une page de PDF qui en contient un vrai (PDF tiré de Word) : inutile de la lire en image. */
async function coucheTexte(page: PdfPage): Promise<string> {
  try {
    const { items } = await page.getTextContent();
    const texte = items.map((i) => (i.str ?? "") + (i.hasEOL ? "\n" : "")).join("");
    return texte.replace(/\s/g, "").length >= 40 && noteLisibilite(texte) >= SEUIL_LISIBLE ? texte : "";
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
  const tache = lib.getDocument({ data: new Uint8Array(await fichier.arrayBuffer()) });
  try {
    const doc = await tache.promise;
    const n = Math.min(doc.numPages, pagesMax);
    const textes: string[] = [];
    for (let p = 1; p <= n; p++) {
      etat?.(n > 1 ? `page ${p}/${n}` : "");
      const page = await doc.getPage(p);
      const deja = await coucheTexte(page);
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

"use client";
import { useEffect, useRef, useState } from "react";
import { DropZone } from "@/components/DropZone";
import { AlertIcon, CheckIcon, FileIcon, ScanIcon, StarIcon, WordIcon } from "@/components/Icons";
import { lectureDemandee, lireDocument, ouvrirLecteur, type Lecteur } from "@/components/ocr";
import { useShellActions, useShellStatus } from "@/components/Shell";
import { uploadForm } from "@/components/upload";
import { noteLisibilite, sansDebris } from "@/lib/lisibilite";

/** Formats que l'OCR sait lire : PDF et images. */
const ACCEPTES = ".pdf,.jpg,.jpeg,.png,.webp,.bmp,.gif,application/pdf,image/jpeg,image/png,image/webp,image/bmp,image/gif";
const LISIBLE = /\.(pdf|jpe?g|png|webp|bmp|gif)$/i;
/** Pages lues au plus par fichier. */
const PAGES_MAX = 30;
/** Le lecteur (environ 100 Mo de mémoire) est fermé après une minute sans lecture. */
const REPOS = 60_000;

type Doc = {
  id: number;
  fichier: File;
  etat: "attente" | "lecture" | "lu" | "echec";
  page: string;
  texte: string;
  note: number;
  pages: number;
  pagesTotal: number;
  secondes: number;
  ajoute: boolean;
  copie: boolean;
};

const mots = (t: string) => (t.match(/[\p{L}\d]+/gu) ?? []).length;

function qualite(note: number): { label: string; cls: string } {
  if (note >= 85) return { label: "Lecture nette", cls: "pill-ok" };
  if (note >= 55) return { label: "Lecture correcte, à relire", cls: "" };
  return { label: "Lecture difficile", cls: "pill-red" };
}

function enregistrer(blob: Blob, nom: string) {
  const u = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = u;
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60_000);
}

const sansExtension = (nom: string) => nom.replace(/\.[^.]+$/, "") || "Texte lu";

export default function OcrPage() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [choisi, setChoisi] = useState<number | null>(null);
  const [refuses, setRefuses] = useState<string[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const attente = useRef<Doc[]>([]);
  const enCours = useRef(false);
  const lecteur = useRef<Lecteur | null>(null);
  const fermeture = useRef<ReturnType<typeof setTimeout> | null>(null);
  const actif = useRef(true);
  const prochainId = useRef(1);

  const maj = (id: number, champs: Partial<Doc>) => setDocs((ds) => ds.map((d) => (d.id === id ? { ...d, ...champs } : d)));

  const fermer = () => {
    lecteur.current?.terminate().catch(() => {});
    lecteur.current = null;
  };

  useEffect(() => {
    actif.current = true;
    return () => {
      actif.current = false;
      attente.current = [];
      if (fermeture.current) clearTimeout(fermeture.current);
      fermer();
    };
  }, []);

  async function lire(d: Doc): Promise<void> {
    maj(d.id, { etat: "lecture", page: "" });
    const debut = performance.now();
    // Deux essais : si le lecteur s'est arrêté en route, on en ouvre un neuf.
    for (let essai = 1; ; essai++) {
      try {
        lecteur.current ??= await ouvrirLecteur();
        const lu = await lireDocument(d.fichier, lecteur.current, (page) => maj(d.id, { page }), PAGES_MAX);
        // Les tampons, signatures et armoiries ne donnent que des débris : on les retire.
        const texte = sansDebris(lu.texte) || lu.texte;
        maj(d.id, {
          etat: texte ? "lu" : "echec",
          texte,
          note: noteLisibilite(texte),
          pages: lu.pages,
          pagesTotal: lu.pagesTotal,
          secondes: Math.max(1, Math.round((performance.now() - debut) / 1000)),
        });
        setChoisi((c) => c ?? d.id);
        return;
      } catch (err) {
        console.warn("[ocr]", d.fichier.name, err);
        fermer();
        if (essai >= 2) {
          maj(d.id, { etat: "echec" });
          return;
        }
      }
    }
  }

  async function boucle() {
    if (enCours.current) return;
    enCours.current = true;
    if (fermeture.current) clearTimeout(fermeture.current);
    // La lecture des scans en arrière-plan attend que celle-ci soit finie.
    const fin = lectureDemandee();
    try {
      for (let d = attente.current.shift(); d && actif.current; d = attente.current.shift()) await lire(d);
    } finally {
      fin();
      enCours.current = false;
      if (actif.current) fermeture.current = setTimeout(fermer, REPOS);
    }
  }

  function deposer(files: File[]) {
    setErreur(null);
    const bons = files.filter((f) => LISIBLE.test(f.name) || /^(application\/pdf|image\/(jpeg|png|webp|bmp|gif))$/.test(f.type));
    setRefuses(files.filter((f) => !bons.includes(f)).map((f) => f.name));
    if (!bons.length) return;
    const nouveaux: Doc[] = bons.map((fichier) => ({
      id: prochainId.current++,
      fichier,
      etat: "attente",
      page: "",
      texte: "",
      note: 0,
      pages: 0,
      pagesTotal: 0,
      secondes: 0,
      ajoute: false,
      copie: false,
    }));
    attente.current.push(...nouveaux);
    // Le dernier dépôt s'affiche en haut.
    setDocs((ds) => [...nouveaux.slice().reverse(), ...ds]);
    void boucle();
  }

  async function copier(d: Doc) {
    try {
      await navigator.clipboard.writeText(d.texte);
      maj(d.id, { copie: true });
      setTimeout(() => maj(d.id, { copie: false }), 2000);
    } catch {
      setErreur("Le texte n'a pas pu être copié : sélectionnez-le dans le cadre, puis Ctrl+C.");
    }
  }

  async function word(d: Doc) {
    setErreur(null);
    const res = await fetch("/api/ocr/docx", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nom: d.fichier.name, texte: d.texte }),
    }).catch(() => null);
    if (!res?.ok) {
      setErreur("Le document Word n'a pas pu être préparé.");
      return;
    }
    enregistrer(await res.blob(), `${sansExtension(d.fichier.name)}.docx`);
  }

  function texte(d: Doc) {
    // Fins de ligne de Windows, et marque UTF-8 pour que le Bloc-notes garde les accents.
    const contenu = `\ufeff${d.texte.replace(/\r?\n/g, "\r\n")}`;
    enregistrer(new Blob([contenu], { type: "text/plain;charset=utf-8" }), `${sansExtension(d.fichier.name)}.txt`);
  }

  async function modele(d: Doc) {
    setErreur(null);
    const form = new FormData();
    form.append("file", d.fichier);
    form.append("ocr", JSON.stringify({ nom: d.fichier.name, texte: d.texte }));
    try {
      await uploadForm("/api/signes", form);
      maj(d.id, { ajoute: true });
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "L'envoi a échoué.");
    }
  }

  function retirer(d: Doc) {
    attente.current = attente.current.filter((x) => x.id !== d.id);
    setDocs((ds) => ds.filter((x) => x.id !== d.id));
    if (choisi === d.id) setChoisi(null);
  }

  const courant = docs.find((d) => d.id === choisi && d.etat === "lu") ?? docs.find((d) => d.etat === "lu") ?? null;
  const lecture = docs.find((d) => d.etat === "lecture");
  const enAttente = docs.filter((d) => d.etat === "attente").length;

  // La barre d'outils (Exporter Word) et la barre d'état suivent le texte choisi.
  useShellActions(courant ? { word: () => word(courant) } : null);
  useShellStatus({
    message: lecture
      ? `OCR : lecture de « ${lecture.fichier.name} »${lecture.page ? `, ${lecture.page}` : ""}${enAttente ? ` · ${enAttente} en attente` : ""}`
      : null,
    compteurs: courant
      ? { lignes: courant.texte.split("\n").length, mots: mots(courant.texte), caracteres: courant.texte.length }
      : null,
  });

  return (
    <>
      <section className="card panel">
        <h2 className="panel-head">
          <ScanIcon size={20} /> OCR : lire le texte d&apos;un scan ou d&apos;une photo
        </h2>
        <p className="lead">
          Déposez un courrier scanné, un PDF ou une photo prise au téléphone : Le rédacteur en lit le texte sur cet ordinateur,
          sans Internet. Vous pouvez ensuite le corriger, le copier, l&apos;enregistrer en Word ou l&apos;ajouter à vos modèles
          signés.
        </p>
        <DropZone
          className="lucarne"
          onFiles={deposer}
          accept={ACCEPTES}
          icon={<ScanIcon size={30} />}
          title="Déposez ici le scan, le PDF ou la photo"
          hint="PDF, JPG ou PNG. Plusieurs fichiers à la fois : ils sont lus l'un après l'autre."
        />
        <p className="small muted">
          Les pages couchées ou à l&apos;envers sont redressées. Jusqu&apos;à {PAGES_MAX} pages par fichier, environ 5 à 15
          secondes par page. Les scans déposés dans les Modèles et les dossiers sont lus de la même façon, en arrière-plan.
        </p>
        {refuses.length > 0 && (
          <div className="error-box">
            Non lu : {refuses.join(", ")}. L&apos;OCR lit les PDF et les images (JPG, PNG). Un scan en TIFF : enregistrez-le en
            PDF ou en JPG depuis le logiciel du scanner.
          </div>
        )}
        {erreur && <div className="error-box">{erreur}</div>}
      </section>

      {docs.map((d) => {
        const q = qualite(d.note);
        return (
          <section key={d.id} className="card panel compact ocr-doc" onFocus={() => d.etat === "lu" && setChoisi(d.id)}>
            <h3 className="panel-head clair">
              <FileIcon size={18} /> {d.fichier.name}
              <span className="spacer small">
                {d.etat === "attente" && <span className="pill">En attente</span>}
                {d.etat === "lecture" && (
                  <span className="pill">
                    <span className="spinner" /> Lecture{d.page ? `, ${d.page}` : "…"}
                  </span>
                )}
                {d.etat === "lu" && <span className={`pill ${q.cls}`}>{q.label}</span>}
                {d.etat === "echec" && <span className="pill pill-red">Lecture impossible</span>}
              </span>
            </h3>

            {d.etat === "echec" && (
              <div className="error-box">
                Aucun texte n&apos;a pu être lu dans ce fichier. Vérifiez qu&apos;il s&apos;agit bien d&apos;un document écrit, puis
                scannez-le à nouveau (300 ppp, page bien à plat) ou reprenez la photo de face, en pleine lumière.
              </div>
            )}

            {d.etat === "lu" && (
              <>
                <p className="small muted">
                  {d.pages} page{d.pages > 1 ? "s" : ""}
                  {d.pagesTotal > d.pages ? ` lues sur ${d.pagesTotal}` : ""} · {mots(d.texte)} mots · lu en {d.secondes} s
                </p>
                {d.note < 55 && (
                  <div className="warn-box">
                    <AlertIcon size={18} />
                    <span>
                      Le texte est difficile à lire : relisez-le avant de vous en servir. Pour une meilleure lecture, scannez en 300
                      ppp, page bien à plat et sans ombre, ou prenez la photo de face, en pleine lumière.
                    </span>
                  </div>
                )}
                <textarea
                  className="input"
                  rows={16}
                  value={d.texte}
                  onChange={(e) => maj(d.id, { texte: e.target.value })}
                  aria-label={`Texte lu dans ${d.fichier.name}`}
                  spellCheck
                  lang="fr"
                />
                <div className="toolbar">
                  <button className="btn btn-primary btn-sm" onClick={() => copier(d)} disabled={!d.texte.trim()}>
                    {d.copie ? (
                      <>
                        <CheckIcon size={16} /> Copié
                      </>
                    ) : (
                      "Copier le texte"
                    )}
                  </button>
                  <button className="btn btn-sm" onClick={() => word(d)} disabled={!d.texte.trim()}>
                    <WordIcon size={18} /> Enregistrer en Word
                  </button>
                  <button className="btn btn-sm" onClick={() => texte(d)} disabled={!d.texte.trim()}>
                    Enregistrer en texte (.txt)
                  </button>
                  <button className="btn btn-sm" onClick={() => modele(d)} disabled={d.ajoute || !d.texte.trim()}>
                    <StarIcon size={16} filled={d.ajoute} /> {d.ajoute ? "Ajouté aux modèles signés" : "Ajouter aux modèles signés"}
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => retirer(d)}>
                    Retirer
                  </button>
                </div>
              </>
            )}

            {(d.etat === "attente" || d.etat === "echec") && (
              <div className="toolbar">
                <button className="btn btn-ghost btn-sm" onClick={() => retirer(d)}>
                  Retirer
                </button>
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}

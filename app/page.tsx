"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DropZone } from "@/components/DropZone";
import { BulbIcon, CloseIcon, FolderIcon, PenIcon, SearchIcon, StarIcon, UploadIcon } from "@/components/Icons";
import { Pagination, usePagination } from "@/components/Pagination";
import { formatDate } from "@/components/time";
import { envoyerParLots, uploadForm } from "@/components/upload";
import type { DossierSummary, SigneCompteurs } from "@/lib/types";

function Etat({ d }: { d: DossierSummary }) {
  if (d.status === "processing")
    return (
      <span className="pill">
        <span className="spinner" /> En cours…
      </span>
    );
  if (d.status === "error") return <span className="pill pill-red">Erreur</span>;
  if (d.courriers > 0) return <span className="pill pill-ok">Réponse préparée</span>;
  if (d.status === "ready") return <span className="pill">Analysé</span>;
  return <span className="pill">À rédiger</span>;
}

export default function DossiersPage() {
  const router = useRouter();
  const [dossiers, setDossiers] = useState<DossierSummary[] | null>(null);
  const [total, setTotal] = useState(0);
  const pg = usePagination("dossiers");
  const { parPage, decalage } = pg;
  const [compteurs, setCompteurs] = useState<SigneCompteurs | null>(null);
  const [modeleInstalle, setModeleInstalle] = useState<boolean | null>(null);
  const [query, setQuery] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      if (!parPage) return;
      const res = await fetch(`/api/dossiers?q=${encodeURIComponent(query)}&limite=${parPage}&decalage=${decalage}`);
      if (!res.ok || cancelled) return;
      const data = (await res.json()) as { dossiers: DossierSummary[]; total: number };
      setDossiers(data.dossiers);
      setTotal(data.total);
      if (data.dossiers.some((d) => d.status === "processing")) timer = setTimeout(load, 2500);
    };
    const debounce = setTimeout(load, query ? 250 : 0);
    return () => {
      cancelled = true;
      clearTimeout(debounce);
      clearTimeout(timer);
    };
  }, [query, parPage, decalage]);

  useEffect(() => {
    fetch("/api/signes?limite=1")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { compteurs: SigneCompteurs } | null) => setCompteurs(d?.compteurs ?? null));
    fetch("/api/modele")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { installe: boolean } | null) => setModeleInstalle(d?.installe ?? null));
  }, []);

  async function deposer(files: File[]) {
    setError(null);
    setProgress(0);
    // Le premier lot crée le dossier ; les suivants (gros dossiers) s'y ajoutent.
    let id = "";
    try {
      await envoyerParLots(
        files,
        async (form, rang, progression) => {
          if (rang === 0) id = (await uploadForm<{ id: string }>("/api/dossiers", form, progression)).id;
          else {
            form.append("role", "dossier");
            await uploadForm(`/api/dossiers/${id}/pieces`, form, progression);
          }
        },
        setProgress,
      );
      router.push(`/dossiers/${id}`);
    } catch (e) {
      setProgress(null);
      setError(e instanceof Error ? e.message : "L'envoi a échoué.");
      if (id) router.push(`/dossiers/${id}`);
    }
  }

  async function courrierLibre() {
    const form = new FormData();
    form.append("libre", "1");
    try {
      const { id } = await uploadForm<{ id: string }>("/api/dossiers", form);
      router.push(`/dossiers/${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "La création a échoué.");
    }
  }

  const sansModele = compteurs !== null && compteurs.prets === 0;

  return (
    <div className="grid-2">
      <div className="stack">
        <section className="card panel lucarne-wrap">
          <h2 className="panel-head">
            <FolderIcon size={20} /> Lucarne des dossiers imputés
          </h2>
          <DropZone
            className="lucarne"
            onFiles={deposer}
            disabled={progress !== null}
            icon={<FolderIcon size={34} />}
            title="Déposez ici le dossier imputé par le Directeur"
            hint={
              <>
                Le courrier reçu, la fiche d&apos;imputation et les pièces jointes, en une fois : PDF, Word, photos ou scans.
                <br />
                Le rédacteur l&apos;analyse et prépare le projet de réponse.
              </>
            }
          />
          {progress !== null && (
            <div className="upload-strip">
              <span>Envoi… {progress}%</span>
              <div className="progress">
                <div style={{ width: `${progress}%` }} />
              </div>
            </div>
          )}
          {error && <div className="error-box">{error}</div>}
          <div className="lucarne-actions">
            <button className="btn btn-sm" onClick={courrierLibre}>
              <PenIcon size={15} /> Rédiger un courrier sans dossier
            </button>
          </div>
        </section>

        <section className="card panel">
          <h2 className="panel-head vert">
            <FolderIcon size={20} /> Dossiers
            <span className="spacer small">{dossiers ? `${total} dossier${total > 1 ? "s" : ""}` : ""}</span>
          </h2>
          <div className="search">
            <SearchIcon />
            <input
              className="input"
              placeholder="Rechercher un dossier, un nom, un objet…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                pg.setPage(1);
              }}
              aria-label="Rechercher"
            />
            {query && (
              <button
                className="icon-btn search-close"
                onClick={() => {
                  setQuery("");
                  pg.setPage(1);
                }}
                aria-label="Effacer la recherche"
              >
                <CloseIcon size={16} />
              </button>
            )}
          </div>
          {dossiers === null ? (
            <p className="muted">Chargement…</p>
          ) : dossiers.length === 0 ? (
            <div className="empty">
              {query ? (
                <p>Aucun dossier ne contient « {query} ».</p>
              ) : (
                <p>Aucun dossier pour l&apos;instant. Déposez le premier dans la lucarne ci-dessus.</p>
              )}
            </div>
          ) : (
            <>
            {parPage && (
              <Pagination haut total={total} page={pg.page} parPage={parPage} onPage={pg.setPage} onParPage={pg.changerParPage} />
            )}
            <ul className="note-list">
              {dossiers.map((d) => (
                <li key={d.id}>
                  <Link href={`/dossiers/${d.id}`} className="note-item">
                    <span className="kind kind-dossier">
                      <FolderIcon size={18} />
                    </span>
                    <span className="note-item-main">
                      <span className="note-item-title">{d.titre}</span>
                      <span className="note-item-sub">
                        {formatDate(d.createdAt)}
                        {d.pieces > 0 && (
                          <span>
                            · {d.pieces} pièce{d.pieces > 1 ? "s" : ""}
                          </span>
                        )}
                      </span>
                    </span>
                    <span className="note-item-meta">
                      <Etat d={d} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            {parPage && (
              <Pagination total={total} page={pg.page} parPage={parPage} onPage={pg.setPage} onParPage={pg.changerParPage} />
            )}
            </>
          )}
        </section>
      </div>

      <aside className="stack">
        <section className="card panel compact">
          <h2 className="panel-head vert">
            <StarIcon size={20} filled /> Vos modèles signés
          </h2>
          {compteurs === null ? (
            <p className="muted small">Chargement…</p>
          ) : sansModele ? (
            <p className="small">
              Aucun modèle pour l&apos;instant. Déposez vos courriers signés : Le rédacteur reprendra leur en-tête, leurs formules
              et leur ton dans chaque réponse.
            </p>
          ) : (
            <p className="small">
              <strong>{compteurs.prets - compteurs.notes}</strong> courrier(s) de réponse et <strong>{compteurs.notes}</strong>{" "}
              note(s) au Directeur servent de modèles.
              {compteurs.aLire + compteurs.enCours > 0 && (
                <> {compteurs.aLire + compteurs.enCours} autre(s) en cours de lecture.</>
              )}
            </p>
          )}
          <Link href="/signes" className="btn btn-sm">
            <UploadIcon size={15} /> {sansModele ? "Déposer mes courriers signés" : "Gérer les modèles"}
          </Link>
        </section>
        {modeleInstalle === false && (
          <section className="card panel compact">
            <h2 className="panel-head clair">
              <PenIcon size={20} /> Rédaction sur l&apos;ordinateur
            </h2>
            <p className="small">
              Installez le modèle de rédaction (5,2 Go, une seule fois) : les projets seront rédigés comme vos courriers,
              sans Internet.
            </p>
            <Link href="/reglages#modele" className="btn btn-sm">
              Installer le modèle
            </Link>
          </section>
        )}
        <section className="conseil">
          <BulbIcon size={26} />
          <div>
            <strong>Comment ça marche</strong>
            <ol className="steps">
              <li>Déposez vos courriers signés dans Modèles.</li>
              <li>Glissez le dossier imputé dans la lucarne.</li>
              <li>Ajoutez les pièces justificatives et vos consignes.</li>
              <li>Relisez le projet, puis exportez-le en Word ou en PDF.</li>
            </ol>
          </div>
        </section>
      </aside>
    </div>
  );
}

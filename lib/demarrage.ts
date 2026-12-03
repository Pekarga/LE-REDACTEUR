import { relireModelesScannes, relireTextesIllisibles, remettreScansEnLecture, travauxInterrompus } from "./db";
import { corrigerModeles059, corrigerModeles0510, corrigerModeles0512, corrigerModeles062, lancerCourrier, lancerDossier, lancerSigne } from "./process";
import { sauvegardeAuto } from "./sauvegarde";

/**
 * Au démarrage du serveur : reprend les traitements interrompus (appli fermée pendant une lecture ou une
 * analyse), remet en lecture les scans restés en erreur dans les versions précédentes, et planifie la
 * sauvegarde automatique.
 */
export function demarrer(): void {
  const g = globalThis as typeof globalThis & { __redacteurDemarre?: boolean };
  if (g.__redacteurDemarre) return;
  g.__redacteurDemarre = true;
  setTimeout(() => {
    try {
      const repris = remettreScansEnLecture();
      if (repris) console.log(`[démarrage] ${repris} courrier(s) scanné(s) remis en lecture`);
      const relus = relireTextesIllisibles();
      if (relus.signes || relus.pieces) {
        console.log(`[démarrage] textes illisibles remis en lecture : ${relus.signes} courrier(s) signé(s), ${relus.pieces} pièce(s)`);
      }
      const modeles = relireModelesScannes();
      if (modeles) console.log(`[démarrage] ${modeles} modèle(s) scanné(s) relu(s) avec la nouvelle lecture`);
      const corriges = corrigerModeles059();
      if (corriges.actes || corriges.decolles) {
        console.log(`[démarrage] modèles corrigés : ${corriges.actes} acte(s) relu(s), ${corriges.decolles} en-tête(s) aux mots décollés`);
      }
      const completes = corrigerModeles0510();
      if (completes) console.log(`[démarrage] ${completes} modèle(s) complété(s) par le nouveau découpage`);
      const fins = corrigerModeles0512();
      if (fins) console.log(`[démarrage] ${fins} modèle(s) : pied de page, pièces jointes et signature corrigés`);
      const separes = corrigerModeles062();
      if (separes) console.log(`[démarrage] ${separes} modèle(s) relu(s) sur leur premier document (fichier à plusieurs documents)`);
      const t = travauxInterrompus();
      for (const id of t.dossiers) lancerDossier(id);
      for (const c of t.courriers) lancerCourrier(c.id, c.dossierId);
      for (const id of t.signes) lancerSigne(id);
      sauvegardeAuto();
    } catch (err) {
      console.error("[démarrage]", err);
    }
    setInterval(sauvegardeAuto, 3 * 3600_000).unref();
  }, 1500).unref();
}

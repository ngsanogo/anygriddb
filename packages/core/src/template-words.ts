import type { NameLocale } from "./made-names";
import type { BaseTemplate } from "./templates";

/**
 * The words of the base templates in each language AnyGridDB writes in
 * but English, their source. Labels name tables, fields, links, views,
 * and forms; values fill options and sample rows. They are apart because
 * one English word can be both ("Industry", a field and an option).
 */
type Words = Record<string, Record<Exclude<NameLocale, "en">, string>>;

const LABELS: Words = {
  Companies: { fr: "Entreprises", de: "Unternehmen" },
  Name: { fr: "Nom", de: "Name" },
  Industry: { fr: "Secteur", de: "Branche" },
  Website: { fr: "Site web", de: "Webseite" },
  City: { fr: "Ville", de: "Stadt" },
  Contacts: { fr: "Contacts", de: "Kontakte" },
  Email: { fr: "Email", de: "E-Mail" },
  Phone: { fr: "Téléphone", de: "Telefon" },
  Role: { fr: "Rôle", de: "Rolle" },
  Deals: { fr: "Affaires", de: "Abschlüsse" },
  Title: { fr: "Titre", de: "Titel" },
  Amount: { fr: "Montant", de: "Betrag" },
  Stage: { fr: "Étape", de: "Phase" },
  "Expected close": { fr: "Clôture prévue", de: "Voraussichtlicher Abschluss" },
  Probability: { fr: "Probabilité", de: "Wahrscheinlichkeit" },
  "Weighted amount": { fr: "Montant pondéré", de: "Gewichteter Betrag" },
  Pipeline: { fr: "Pipeline", de: "Pipeline" },
  "Due dates": { fr: "Échéances", de: "Fälligkeiten" },
  Company: { fr: "Entreprise", de: "Unternehmen" },
  "Total amount": { fr: "Montant total", de: "Gesamtbetrag" },
  Projects: { fr: "Projets", de: "Projekte" },
  Start: { fr: "Début", de: "Beginn" },
  End: { fr: "Fin", de: "Ende" },
  Status: { fr: "Statut", de: "Status" },
  Timeline: { fr: "Chronologie", de: "Zeitachse" },
  Tasks: { fr: "Tâches", de: "Aufgaben" },
  Task: { fr: "Tâche", de: "Aufgabe" },
  "Due date": { fr: "Échéance", de: "Fälligkeit" },
  "Estimate (h)": { fr: "Estimation (h)", de: "Schätzung (h)" },
  Priority: { fr: "Priorité", de: "Priorität" },
  Board: { fr: "Tableau", de: "Tafel" },
  Project: { fr: "Projet", de: "Projekt" },
  "Workload (h)": { fr: "Charge (h)", de: "Auslastung (h)" },
  "Task count": { fr: "Nombre de tâches", de: "Anzahl Aufgaben" },
  Suppliers: { fr: "Fournisseurs", de: "Lieferanten" },
  "Lead time (days)": { fr: "Délai (jours)", de: "Lieferzeit (Tage)" },
  Products: { fr: "Produits", de: "Produkte" },
  Product: { fr: "Produit", de: "Produkt" },
  SKU: { fr: "Référence", de: "Artikelnummer" },
  Stock: { fr: "Stock", de: "Bestand" },
  "Reorder point": { fr: "Seuil de commande", de: "Meldebestand" },
  "Unit price": { fr: "Prix unitaire", de: "Stückpreis" },
  Reorder: { fr: "À commander", de: "Nachbestellen" },
  "Stock value": { fr: "Valeur du stock", de: "Bestandswert" },
  Supplier: { fr: "Fournisseur", de: "Lieferant" },
  Tickets: { fr: "Tickets", de: "Tickets" },
  Description: { fr: "Description", de: "Beschreibung" },
  Severity: { fr: "Gravité", de: "Schweregrad" },
  Assignee: { fr: "Responsable", de: "Zuständige Person" },
  "Reported on": { fr: "Signalé le", de: "Gemeldet am" },
  "No.": { fr: "N°", de: "Nr." },
  "By status": { fr: "Par statut", de: "Nach Status" },
  "Report an issue": { fr: "Signaler un problème", de: "Problem melden" },
  Sessions: { fr: "Sessions", de: "Sitzungen" },
  Format: { fr: "Format", de: "Format" },
  Calendar: { fr: "Calendrier", de: "Kalender" },
  Venues: { fr: "Lieux", de: "Veranstaltungsorte" },
  Venue: { fr: "Lieu", de: "Veranstaltungsort" },
  Capacity: { fr: "Capacité", de: "Kapazität" },
  Attendees: { fr: "Participants", de: "Teilnehmende" },
  Ticket: { fr: "Billet", de: "Ticket" },
  Register: { fr: "S’inscrire", de: "Anmelden" },
  "Attendee count": { fr: "Nombre de participants", de: "Anzahl Teilnehmende" },
  Positions: { fr: "Postes", de: "Stellen" },
  Position: { fr: "Poste", de: "Stelle" },
  Team: { fr: "Équipe", de: "Team" },
  Open: { fr: "Ouvert", de: "Offen" },
  Candidates: { fr: "Candidats", de: "Bewerber" },
  "Applied on": { fr: "Candidature le", de: "Beworben am" },
  "Candidate count": { fr: "Nombre de candidats", de: "Anzahl Bewerber" },
};

const VALUES: Words = {
  Industry: { fr: "Industrie", de: "Industrie" },
  Services: { fr: "Services", de: "Dienstleistungen" },
  Public: { fr: "Public", de: "Öffentlich" },
  Retail: { fr: "Commerce", de: "Einzelhandel" },
  "City of Sète": { fr: "Ville de Sète", de: "Stadt Sète" },
  Purchasing: { fr: "Achats", de: "Einkauf" },
  Executive: { fr: "Direction", de: "Geschäftsleitung" },
  Prospect: { fr: "Prospect", de: "Interessent" },
  Qualified: { fr: "Qualifié", de: "Qualifiziert" },
  Proposal: { fr: "Proposition", de: "Angebot" },
  Won: { fr: "Gagné", de: "Gewonnen" },
  Lost: { fr: "Perdu", de: "Verloren" },
  "Production line": { fr: "Ligne de production", de: "Produktionslinie" },
  "Annual audit": { fr: "Audit annuel", de: "Jahresprüfung" },
  "Citizen portal": { fr: "Portail citoyen", de: "Bürgerportal" },
  "Not started": { fr: "Pas commencé", de: "Nicht begonnen" },
  "In progress": { fr: "En cours", de: "In Arbeit" },
  Completed: { fr: "Terminé", de: "Abgeschlossen" },
  "Website redesign": {
    fr: "Refonte du site web",
    de: "Neugestaltung der Webseite",
  },
  "Data migration": { fr: "Migration des données", de: "Datenmigration" },
  "To do": { fr: "À faire", de: "Zu erledigen" },
  "In review": { fr: "En revue", de: "In Prüfung" },
  Done: { fr: "Fait", de: "Erledigt" },
  Mockups: { fr: "Maquettes", de: "Entwürfe" },
  Integration: { fr: "Intégration", de: "Integration" },
  "Acceptance testing": { fr: "Recette", de: "Abnahme" },
  "Central Office Supply": {
    fr: "Papeterie centrale",
    de: "Bürobedarf Zentral",
  },
  "A4 paper ream": { fr: "Ramette de papier A4", de: "Paket A4-Papier" },
  "Blue pens": { fr: "Stylos bleus", de: "Blaue Stifte" },
  Minor: { fr: "Mineure", de: "Gering" },
  Major: { fr: "Majeure", de: "Erheblich" },
  Critical: { fr: "Critique", de: "Kritisch" },
  New: { fr: "Nouveau", de: "Neu" },
  Investigating: { fr: "En analyse", de: "In Analyse" },
  Fixed: { fr: "Corrigé", de: "Behoben" },
  Closed: { fr: "Fermé", de: "Geschlossen" },
  "CSV export is empty": {
    fr: "L’export CSV est vide",
    de: "Der CSV-Export ist leer",
  },
  "Typo on the home page": {
    fr: "Coquille sur la page d’accueil",
    de: "Tippfehler auf der Startseite",
  },
  Talk: { fr: "Conférence", de: "Vortrag" },
  Workshop: { fr: "Atelier", de: "Workshop" },
  Panel: { fr: "Table ronde", de: "Podium" },
  "Opening keynote": { fr: "Conférence d’ouverture", de: "Eröffnungsvortrag" },
  "Hands-on lab": { fr: "Atelier pratique", de: "Praxisworkshop" },
  "Closing panel": { fr: "Table ronde de clôture", de: "Abschlussdiskussion" },
  "Main hall": { fr: "Grande salle", de: "Großer Saal" },
  "Workshop room": { fr: "Salle d’atelier", de: "Workshopraum" },
  Standard: { fr: "Standard", de: "Standard" },
  Student: { fr: "Étudiant", de: "Studierende" },
  Speaker: { fr: "Intervenant", de: "Vortragende" },
  Product: { fr: "Produit", de: "Produkt" },
  Engineering: { fr: "Ingénierie", de: "Entwicklung" },
  Operations: { fr: "Opérations", de: "Betrieb" },
  "Product designer": { fr: "Designer produit", de: "Produktdesigner" },
  "Backend engineer": { fr: "Développeur backend", de: "Backend-Entwickler" },
  Applied: { fr: "Candidature reçue", de: "Eingegangen" },
  Screening: { fr: "Présélection", de: "Vorauswahl" },
  Interview: { fr: "Entretien", de: "Gespräch" },
  Offer: { fr: "Offre", de: "Angebot" },
  Hired: { fr: "Embauché", de: "Eingestellt" },
  Declined: { fr: "Refusé", de: "Abgelehnt" },
};

/**
 * A template written in a language: what a person who reads the app in it
 * finds in the base it makes. Names (of tables, fields, links) stay as
 * they are, so views and rollups find what they name; a formula names its
 * fields by their labels, which follow.
 */
export function localizeTemplate(
  template: BaseTemplate,
  locale: NameLocale,
): BaseTemplate {
  if (locale === "en") return template;
  const label = (text: string) => LABELS[text]?.[locale] ?? text;
  const value = (text: string) => VALUES[text]?.[locale] ?? text;
  const cell = (item: unknown): unknown =>
    typeof item === "string"
      ? value(item)
      : Array.isArray(item)
        ? item.map(cell)
        : item;
  return {
    ...template,
    tables: template.tables.map((table) => ({
      ...table,
      name: label(table.name),
      columns: table.columns.map((column) => {
        const config = column.config as
          { options?: Array<{ name: string }> } | undefined;
        return {
          ...column,
          ...(column.label ? { label: label(column.label) } : {}),
          ...(column.formulaSource
            ? {
                formulaSource: column.formulaSource.replace(
                  /\{([^{}]+)\}/g,
                  (_, name: string) => `{${label(name)}}`,
                ),
              }
            : {}),
          ...(config?.options
            ? {
                config: {
                  ...config,
                  options: config.options.map((option) => ({
                    ...option,
                    name: value(option.name),
                  })),
                },
              }
            : {}),
        };
      }),
      ...(table.rows
        ? {
            rows: table.rows.map(
              (row) =>
                Object.fromEntries(
                  Object.entries(row).map(([key, item]) => [key, cell(item)]),
                ) as typeof row,
            ),
          }
        : {}),
      ...(table.views
        ? {
            views: table.views.map((view) => {
              const form = view.config?.form as { title?: string } | undefined;
              return {
                ...view,
                name: label(view.name),
                ...(form?.title
                  ? {
                      config: {
                        ...view.config,
                        form: { ...form, title: label(form.title) },
                      },
                    }
                  : {}),
              };
            }),
          }
        : {}),
    })),
    ...(template.links
      ? {
          links: template.links.map((link) => ({
            ...link,
            label: label(link.label),
            inverseLabel: label(link.inverseLabel),
          })),
        }
      : {}),
    ...(template.computed
      ? {
          computed: template.computed.map((computed) => ({
            ...computed,
            label: label(computed.label),
          })),
        }
      : {}),
  };
}
